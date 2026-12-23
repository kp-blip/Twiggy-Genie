import crypto from 'crypto';
import { PoolClient } from 'pg';
import { pool, query } from '../db';
import {
  CartItemView,
  CartSummary,
  DietType,
  DishRecord,
  MenuFilters,
  OrderPreview,
  OrderRecord,
  OrderStatus,
  RestaurantRecord,
  RestaurantSearchFilters,
} from '../types';
import { AppError } from '../utils/errors';
import { calculateEta } from '../utils/eta';
import {
  HIGH_BUDGET_THRESHOLD,
  enforceCartSafetyGuardrails,
  enforceDishSafetyGuardrails,
  enforceHighBudgetConfirmation,
  enforceUserBudgetGuardrail,
  evaluateBudgetGuardrail,
  sanitizeDishRecord,
  sanitizeUntrustedText,
} from './guardrails';

export { HIGH_BUDGET_THRESHOLD };

export const DELIVERY_FEE = 30;
export const FREE_DELIVERY_THRESHOLD = 499;
export const CONFIRMATION_TTL_MINUTES = 10;
export const MAX_ITEM_QUANTITY = 100;

export const ORDER_STATUS_SEQUENCE: readonly OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const CANCELLABLE_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'PLACED',
  'ACCEPTED',
  'PREPARING',
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

interface UserLocation {
  id: string;
  city: string | null;
  address: string | null;
  diet: DietType;
  allergens: string[];
  budget: number | null;
}

type DbExecutor = Pick<PoolClient, 'query'>;

async function getUserLocation(
  executor: DbExecutor,
  userId?: string
): Promise<UserLocation | null> {
  if (!userId) return null;
  const result = await executor.query<UserLocation>(
    'SELECT id, city, address, diet, allergens, budget FROM users WHERE id = $1',
    [userId]
  );
  return result.rows[0] ?? null;
}

function buildDietClause(diet: DietType, alias: string): string | null {
  switch (diet) {
    case 'jain':
      return `(${alias}.veg_type = 'veg' AND ${alias}.jain_friendly = TRUE)`;
    case 'veg':
      return `${alias}.veg_type = 'veg'`;
    case 'egg':
    case 'eggetarian':
      return `${alias}.veg_type IN ('veg', 'egg')`;
    case 'nonveg':
      return null;
  }
}

export function calculateDeliveryFee(subtotal: number): number {
  if (subtotal <= 0) return 0;
  return subtotal > FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE;
}

export function computeCartHash(
  userId: string,
  restaurantId: string,
  items: Pick<CartItemView, 'dish_id' | 'quantity' | 'unit_price'>[],
  totalAmount: number
): string {
  const normalizedItems = [...items]
    .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
    .map((item) => ({
      dish_id: item.dish_id,
      quantity: item.quantity,
      unit_price: item.unit_price,
    }));

  const payload = JSON.stringify({
    user_id: userId,
    restaurant_id: restaurantId,
    items: normalizedItems,
    total_amount: totalAmount,
  });

  return crypto.createHash('sha256').update(payload).digest('hex');
}

function hashesEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function invalidatePendingConfirmations(
  client: PoolClient,
  userId: string
): Promise<void> {
  await client.query(
    `
    UPDATE order_confirmations
    SET status = 'expired'
    WHERE user_id = $1 AND status = 'pending'
    `,
    [userId]
  );
}

interface RawCartRow {
  id: string;
  dish_id: string;
  restaurant_id: string;
  dish_name: string;
  veg_type: DishRecord['veg_type'];
  jain_friendly: boolean;
  allergens: string[] | null;
  prep_minutes: number;
  quantity: number;
  unit_price: number;
  current_price: number;
  restaurant_name: string;
  restaurant_city: string;
  restaurant_is_open: boolean;
  restaurant_lat: number;
  restaurant_lng: number;
}

async function loadRawCart(
  executor: DbExecutor,
  userId: string
): Promise<{ user: UserLocation | null; rows: RawCartRow[]; summary: CartSummary }> {
  const user = await getUserLocation(executor, userId);

  const result = await executor.query<RawCartRow>(
    `
    SELECT
      ci.id,
      ci.dish_id,
      ci.restaurant_id,
      d.name AS dish_name,
      d.veg_type,
      d.jain_friendly,
      d.allergens,
      d.prep_minutes,
      ci.quantity,
      d.price AS current_price,
      ci.unit_price,
      r.name AS restaurant_name,
      r.city AS restaurant_city,
      r.is_open AS restaurant_is_open,
      r.lat AS restaurant_lat,
      r.lng AS restaurant_lng
    FROM cart_items ci
    JOIN dishes d ON d.id = ci.dish_id
    JOIN restaurants r ON r.id = ci.restaurant_id
    WHERE ci.user_id = $1
    ORDER BY ci.created_at ASC, ci.dish_id ASC
    `,
    [userId]
  );

  if (result.rows.length === 0) {
    const budgetEval = evaluateBudgetGuardrail(0, user?.budget);
    return {
      user,
      rows: [],
      summary: {
        user_id: userId,
        restaurant: null,
        items: [],
        item_count: 0,
        subtotal: 0,
        delivery_fee: 0,
        free_delivery_threshold: FREE_DELIVERY_THRESHOLD,
        total: 0,
        prep_minutes: 0,
        travel_minutes: 0,
        distance_km: 0,
        eta_minutes: 0,
        exceeds_user_budget: budgetEval.exceeds_user_budget,
        user_budget: budgetEval.user_budget,
        budget_warning: budgetEval.budget_warning,
      },
    };
  }

  const first = result.rows[0];
  const restaurant = {
    id: first.restaurant_id,
    name: sanitizeUntrustedText(first.restaurant_name),
    city: first.restaurant_city,
    is_open: first.restaurant_is_open,
    lat: first.restaurant_lat,
    lng: first.restaurant_lng,
  };

  const items: CartItemView[] = result.rows.map((row) => ({
    id: row.id,
    dish_id: row.dish_id,
    restaurant_id: row.restaurant_id,
    dish_name: sanitizeUntrustedText(row.dish_name),
    veg_type: row.veg_type,
    jain_friendly: row.jain_friendly,
    allergens: Array.isArray(row.allergens) ? row.allergens : [],
    prep_minutes: row.prep_minutes,
    quantity: row.quantity,
    unit_price: row.unit_price,
    line_total: row.unit_price * row.quantity,
  }));

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce((sum, item) => sum + item.line_total, 0);
  const deliveryFee = calculateDeliveryFee(subtotal);
  const total = subtotal + deliveryFee;
  const maxPrepMinutes = Math.max(...items.map((item) => item.prep_minutes));

  const eta = calculateEta(
    maxPrepMinutes,
    { lat: restaurant.lat, lng: restaurant.lng },
    user?.city,
    user?.address,
    restaurant.city
  );

  const budgetEval = evaluateBudgetGuardrail(total, user?.budget);

  return {
    user,
    rows: result.rows,
    summary: {
      user_id: userId,
      restaurant,
      items,
      item_count: itemCount,
      subtotal,
      delivery_fee: deliveryFee,
      free_delivery_threshold: FREE_DELIVERY_THRESHOLD,
      total,
      prep_minutes: eta.prep_minutes,
      travel_minutes: eta.travel_minutes,
      distance_km: eta.distance_km,
      eta_minutes: eta.eta_minutes,
      exceeds_user_budget: budgetEval.exceeds_user_budget,
      user_budget: budgetEval.user_budget,
      budget_warning: budgetEval.budget_warning,
    },
  };
}

async function buildCartSummary(
  executor: DbExecutor,
  userId: string
): Promise<CartSummary> {
  const { summary } = await loadRawCart(executor, userId);
  return summary;
}

export async function searchRestaurants(
  userId: string | undefined,
  filters: RestaurantSearchFilters = {}
) {
  const user = await getUserLocation(pool, userId);

  const restaurantConditions: string[] = [];
  const dishConditions: string[] = [];
  const values: unknown[] = [];

  const requestedCity = filters.city?.trim();
  const effectiveCity =
    requestedCity !== undefined
      ? requestedCity.toLowerCase() === 'all' || requestedCity === ''
        ? null
        : requestedCity
      : user?.city ?? null;

  if (effectiveCity) {
    values.push(effectiveCity);
    restaurantConditions.push(`LOWER(r.city) = LOWER($${values.length})`);
  }

  if (filters.cuisine && filters.cuisine.trim() !== '') {
    values.push(`%${filters.cuisine.trim()}%`);
    restaurantConditions.push(`r.cuisine ILIKE $${values.length}`);
  }

  if (typeof filters.min_rating === 'number' && Number.isFinite(filters.min_rating)) {
    values.push(filters.min_rating);
    restaurantConditions.push(`r.rating >= $${values.length}`);
  }

  if (typeof filters.is_open === 'boolean') {
    values.push(filters.is_open);
    restaurantConditions.push(`r.is_open = $${values.length}`);
  }

  if (filters.q && filters.q.trim() !== '') {
    values.push(`%${filters.q.trim()}%`);
    const idx = values.length;
    restaurantConditions.push(
      `(r.name ILIKE $${idx} OR r.cuisine ILIKE $${idx} OR r.description ILIKE $${idx})`
    );
  }

  if (filters.diet) {
    const clause = buildDietClause(filters.diet, 'd');
    if (clause) dishConditions.push(clause);
  }

  if (filters.veg_type) {
    values.push(filters.veg_type);
    dishConditions.push(`d.veg_type = $${values.length}`);
  }

  if (typeof filters.max_price === 'number' && Number.isFinite(filters.max_price)) {
    values.push(filters.max_price);
    dishConditions.push(`d.price <= $${values.length}`);
  }

  const hasDishFilters = dishConditions.length > 0;
  const whereRestaurant =
    restaurantConditions.length > 0 ? `WHERE ${restaurantConditions.join(' AND ')}` : '';
  const whereDishExtra = hasDishFilters ? `AND ${dishConditions.join(' AND ')}` : '';

  interface RestaurantSearchRow extends RestaurantRecord {
    avg_prep_minutes: number;
    min_dish_price: number;
    matching_dish_count: number;
  }

  const sql = `
    SELECT
      r.id,
      r.name,
      r.city,
      r.cuisine,
      r.description,
      r.lat,
      r.lng,
      r.rating,
      r.open_hours,
      r.is_open,
      r.price_band,
      COALESCE(ROUND(AVG(d.prep_minutes))::int, 15) AS avg_prep_minutes,
      COALESCE(MIN(d.price), 0)::int AS min_dish_price,
      COUNT(d.id)::int AS matching_dish_count
    FROM restaurants r
    ${hasDishFilters ? 'JOIN' : 'LEFT JOIN'} dishes d
      ON d.restaurant_id = r.id ${whereDishExtra}
    ${whereRestaurant}
    GROUP BY r.id
    ORDER BY r.is_open DESC, r.rating DESC, r.id ASC
  `;

  const result = await query<RestaurantSearchRow>(sql, values);

  const enriched = result.rows
    .map((r) => {
      const eta = calculateEta(
        r.avg_prep_minutes,
        { lat: r.lat, lng: r.lng },
        user?.city,
        user?.address,
        r.city
      );
      return {
        ...r,
        name: sanitizeUntrustedText(r.name),
        cuisine: sanitizeUntrustedText(r.cuisine),
        description: sanitizeUntrustedText(r.description),
        distance_km: eta.distance_km,
        travel_minutes: eta.travel_minutes,
        eta_minutes: eta.eta_minutes,
      };
    })
    .filter((r) => {
      if (typeof filters.max_eta === 'number' && Number.isFinite(filters.max_eta)) {
        return r.eta_minutes <= filters.max_eta;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
      if (b.rating !== a.rating) return b.rating - a.rating;
      return a.eta_minutes - b.eta_minutes;
    });

  return {
    city_filter: effectiveCity,
    count: enriched.length,
    restaurants: enriched,
  };
}

export async function getMenu(
  restaurantId: string,
  filters: MenuFilters = {},
  userId?: string
) {
  const cleanId = restaurantId?.trim();
  if (!cleanId) {
    throw new AppError(400, 'restaurantId is required', 'INVALID_RESTAURANT_ID');
  }

  const restaurantRes = await query<RestaurantRecord>(
    `
    SELECT id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band
    FROM restaurants
    WHERE id = $1
    `,
    [cleanId]
  );

  if (restaurantRes.rows.length === 0) {
    throw new AppError(404, `Restaurant ${cleanId} not found`, 'RESTAURANT_NOT_FOUND');
  }

  const rawRestaurant = restaurantRes.rows[0];
  const restaurant: RestaurantRecord = {
    ...rawRestaurant,
    name: sanitizeUntrustedText(rawRestaurant.name),
    cuisine: sanitizeUntrustedText(rawRestaurant.cuisine),
    description: sanitizeUntrustedText(rawRestaurant.description),
  };

  const user = await getUserLocation(pool, userId);

  const conditions: string[] = ['d.restaurant_id = $1'];
  const values: unknown[] = [cleanId];

  if (filters.diet) {
    const clause = buildDietClause(filters.diet, 'd');
    if (clause) conditions.push(clause);
  }

  if (filters.veg_type) {
    values.push(filters.veg_type);
    conditions.push(`d.veg_type = $${values.length}`);
  }

  if (typeof filters.jain_friendly === 'boolean') {
    values.push(filters.jain_friendly);
    conditions.push(`d.jain_friendly = $${values.length}`);
  }

  if (typeof filters.spice_level === 'number' && Number.isInteger(filters.spice_level)) {
    values.push(filters.spice_level);
    conditions.push(`d.spice_level = $${values.length}`);
  }

  if (
    typeof filters.min_spice_level === 'number' &&
    Number.isInteger(filters.min_spice_level)
  ) {
    values.push(filters.min_spice_level);
    conditions.push(`d.spice_level >= $${values.length}`);
  }

  if (
    typeof filters.max_spice_level === 'number' &&
    Number.isInteger(filters.max_spice_level)
  ) {
    values.push(filters.max_spice_level);
    conditions.push(`d.spice_level <= $${values.length}`);
  }

  if (typeof filters.max_price === 'number' && Number.isFinite(filters.max_price)) {
    values.push(filters.max_price);
    conditions.push(`d.price <= $${values.length}`);
  }

  if (Array.isArray(filters.allergens) && filters.allergens.length > 0) {
    const normalizedAllergens = filters.allergens
      .map((a) => a.trim().toLowerCase())
      .filter((a) => a.length > 0);
    if (normalizedAllergens.length > 0) {
      values.push(normalizedAllergens);
      conditions.push(`NOT (d.allergens && $${values.length}::text[])`);
    }
  }

  if (
    typeof filters.max_prep_time === 'number' &&
    Number.isFinite(filters.max_prep_time)
  ) {
    values.push(filters.max_prep_time);
    conditions.push(`d.prep_minutes <= $${values.length}`);
  }

  if (filters.q && filters.q.trim() !== '') {
    values.push(`%${filters.q.trim()}%`);
    conditions.push(`d.name ILIKE $${values.length}`);
  }

  const dishesRes = await query<DishRecord>(
    `
    SELECT
      d.id, d.restaurant_id, d.name, d.veg_type, d.jain_friendly,
      d.spice_level, d.allergens, d.price, d.prep_minutes, d.rating
    FROM dishes d
    WHERE ${conditions.join(' AND ')}
    ORDER BY d.rating DESC, d.price ASC, d.id ASC
    `,
    values
  );

  const dishesWithEta = dishesRes.rows.map((dish) => {
    const sanitized = sanitizeDishRecord(dish);
    const eta = calculateEta(
      dish.prep_minutes,
      { lat: rawRestaurant.lat, lng: rawRestaurant.lng },
      user?.city,
      user?.address,
      rawRestaurant.city
    );
    return {
      ...sanitized,
      travel_minutes: eta.travel_minutes,
      eta_minutes: eta.eta_minutes,
    };
  });

  return {
    restaurant,
    dish_count: dishesWithEta.length,
    dishes: dishesWithEta,
  };
}

export async function viewCart(userId: string): Promise<CartSummary> {
  return buildCartSummary(pool, userId);
}

export async function addToCart(
  userId: string,
  dishId: string,
  quantity: number
): Promise<CartSummary> {
  const cleanDishId = dishId?.trim();
  if (!cleanDishId) {
    throw new AppError(400, 'dish_id is required', 'INVALID_DISH_ID');
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ITEM_QUANTITY) {
    throw new AppError(
      400,
      `quantity must be an integer between 1 and ${MAX_ITEM_QUANTITY}`,
      'INVALID_QUANTITY'
    );
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const user = await getUserLocation(client, userId);
    if (!user) {
      throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
    }

    const dishRes = await client.query<{
      id: string;
      restaurant_id: string;
      name: string;
      veg_type: DishRecord['veg_type'];
      jain_friendly: boolean;
      allergens: string[] | null;
      price: number;
      is_open: boolean;
      restaurant_name: string;
    }>(
      `
      SELECT
        d.id, d.restaurant_id, d.name, d.veg_type, d.jain_friendly, d.allergens,
        d.price, r.is_open, r.name AS restaurant_name
      FROM dishes d
      JOIN restaurants r ON r.id = d.restaurant_id
      WHERE d.id = $1
      `,
      [cleanDishId]
    );

    if (dishRes.rows.length === 0) {
      throw new AppError(404, `Dish ${cleanDishId} not found`, 'DISH_NOT_FOUND');
    }

    const dish = dishRes.rows[0];
    if (!dish.is_open) {
      throw new AppError(
        400,
        `Restaurant ${dish.restaurant_name} (${dish.restaurant_id}) is currently closed and not accepting orders`,
        'RESTAURANT_CLOSED'
      );
    }

    // Hardcoded code-level safety guardrails (Allergen + Diet)
    enforceDishSafetyGuardrails(user, {
      id: dish.id,
      name: dish.name,
      veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
      allergens: dish.allergens,
    });

    const existingCartRes = await client.query<{ restaurant_id: string }>(
      'SELECT DISTINCT restaurant_id FROM cart_items WHERE user_id = $1',
      [userId]
    );

    if (
      existingCartRes.rows.length > 0 &&
      existingCartRes.rows[0].restaurant_id !== dish.restaurant_id
    ) {
      throw new AppError(
        409,
        `Cart already contains items from restaurant ${existingCartRes.rows[0].restaurant_id}. Clear your cart before adding items from ${dish.restaurant_id}.`,
        'DIFFERENT_RESTAURANT'
      );
    }

    await client.query(
      `
      INSERT INTO cart_items (id, user_id, dish_id, restaurant_id, quantity, unit_price)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (user_id, dish_id) DO UPDATE SET
        quantity = cart_items.quantity + EXCLUDED.quantity,
        unit_price = EXCLUDED.unit_price,
        updated_at = NOW()
      `,
      [crypto.randomUUID(), userId, dish.id, dish.restaurant_id, quantity, dish.price]
    );

    await invalidatePendingConfirmations(client, userId);

    const cart = await buildCartSummary(client, userId);
    enforceUserBudgetGuardrail(cart.subtotal + cart.delivery_fee, user.budget);
    await client.query('COMMIT');
    return cart;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function updateCartItem(
  userId: string,
  itemIdOrDishId: string,
  quantity: number
): Promise<CartSummary> {
  const target = itemIdOrDishId?.trim();
  if (!target) {
    throw new AppError(400, 'Cart item id or dish_id is required', 'INVALID_ITEM_ID');
  }
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_ITEM_QUANTITY) {
    throw new AppError(
      400,
      `quantity must be an integer between 0 and ${MAX_ITEM_QUANTITY}`,
      'INVALID_QUANTITY'
    );
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const findQuery = isUuid(target)
      ? `SELECT ci.id, ci.dish_id, d.price, r.is_open, r.name AS restaurant_name
         FROM cart_items ci
         JOIN dishes d ON d.id = ci.dish_id
         JOIN restaurants r ON r.id = ci.restaurant_id
         WHERE ci.user_id = $1 AND ci.id = $2`
      : `SELECT ci.id, ci.dish_id, d.price, r.is_open, r.name AS restaurant_name
         FROM cart_items ci
         JOIN dishes d ON d.id = ci.dish_id
         JOIN restaurants r ON r.id = ci.restaurant_id
         WHERE ci.user_id = $1 AND ci.dish_id = $2`;

    const existing = await client.query<{
      id: string;
      dish_id: string;
      price: number;
      is_open: boolean;
      restaurant_name: string;
    }>(findQuery, [userId, target]);

    if (existing.rows.length === 0) {
      throw new AppError(404, 'Cart item not found', 'CART_ITEM_NOT_FOUND');
    }

    const row = existing.rows[0];
    if (quantity === 0) {
      await client.query('DELETE FROM cart_items WHERE id = $1 AND user_id = $2', [
        row.id,
        userId,
      ]);
    } else {
      if (!row.is_open) {
        throw new AppError(
          400,
          `Restaurant ${row.restaurant_name} is currently closed`,
          'RESTAURANT_CLOSED'
        );
      }
      await client.query(
        `
        UPDATE cart_items
        SET quantity = $1, unit_price = $2, updated_at = NOW()
        WHERE id = $3 AND user_id = $4
        `,
        [quantity, row.price, row.id, userId]
      );
    }

    await invalidatePendingConfirmations(client, userId);

    const cart = await buildCartSummary(client, userId);
    await client.query('COMMIT');
    return cart;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function removeCartItem(
  userId: string,
  itemIdOrDishId: string
): Promise<CartSummary> {
  const target = itemIdOrDishId?.trim();
  if (!target) {
    throw new AppError(400, 'Cart item id or dish_id is required', 'INVALID_ITEM_ID');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const deleteQuery = isUuid(target)
      ? 'DELETE FROM cart_items WHERE user_id = $1 AND id = $2 RETURNING id'
      : 'DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2 RETURNING id';

    const deleted = await client.query<{ id: string }>(deleteQuery, [userId, target]);
    if (deleted.rows.length === 0) {
      throw new AppError(404, 'Cart item not found', 'CART_ITEM_NOT_FOUND');
    }

    await invalidatePendingConfirmations(client, userId);

    const cart = await buildCartSummary(client, userId);
    await client.query('COMMIT');
    return cart;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function clearCart(userId: string): Promise<CartSummary> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM cart_items WHERE user_id = $1', [userId]);
    await invalidatePendingConfirmations(client, userId);
    const cart = await buildCartSummary(client, userId);
    await client.query('COMMIT');
    return cart;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function previewOrder(userId: string): Promise<OrderPreview> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { user, rows, summary: cart } = await loadRawCart(client, userId);
    if (!user) {
      throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
    }

    if (!cart.restaurant || cart.items.length === 0) {
      throw new AppError(400, 'Cart is empty', 'EMPTY_CART');
    }

    const restaurantIds = new Set(cart.items.map((item) => item.restaurant_id));
    if (restaurantIds.size > 1) {
      throw new AppError(
        409,
        'Cart contains items from multiple restaurants',
        'MULTIPLE_RESTAURANTS'
      );
    }

    if (!cart.restaurant.is_open) {
      throw new AppError(
        400,
        `Restaurant ${cart.restaurant.name} (${cart.restaurant.id}) is currently closed and not accepting orders`,
        'RESTAURANT_CLOSED'
      );
    }

    // Hardcoded code-level safety guardrails on preview_order (raw allergen metadata preserved!)
    enforceCartSafetyGuardrails(
      user,
      rows.map((row) => ({
        id: row.dish_id,
        name: row.dish_name,
        veg_type: row.veg_type,
        jain_friendly: row.jain_friendly,
        allergens: row.allergens,
      }))
    );

    await invalidatePendingConfirmations(client, userId);

    const confirmationId = crypto.randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MINUTES * 60 * 1000);
    const budgetEval = evaluateBudgetGuardrail(cart.total, user.budget);
    const cartHash = computeCartHash(userId, cart.restaurant.id, cart.items, cart.total);
    const deliveryAddress =
      user.address ?? (user.city ? `${user.city} (default city center)` : 'Address not set');

    await client.query(
      `
      INSERT INTO order_confirmations (
        id,
        user_id,
        restaurant_id,
        cart_snapshot,
        cart_hash,
        total_amount,
        requires_reconfirm,
        confirmation_code,
        status,
        expires_at
      )
      VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, 'pending', $9)
      `,
      [
        crypto.randomUUID(),
        userId,
        cart.restaurant.id,
        JSON.stringify({
          restaurant: cart.restaurant,
          items: cart.items,
          subtotal: cart.subtotal,
          delivery_fee: cart.delivery_fee,
          total: cart.total,
          eta_minutes: cart.eta_minutes,
          delivery_address: deliveryAddress,
        }),
        cartHash,
        cart.total,
        budgetEval.requires_high_budget_confirmation,
        confirmationId,
        expiresAt.toISOString(),
      ]
    );

    await client.query('COMMIT');

    return {
      confirmation_id: confirmationId,
      expires_at: expiresAt.toISOString(),
      requires_high_budget_confirmation: budgetEval.requires_high_budget_confirmation,
      exceeds_user_budget: budgetEval.exceeds_user_budget,
      user_budget: budgetEval.user_budget,
      budget_warning: budgetEval.budget_warning,
      delivery_address: deliveryAddress,
      restaurant: cart.restaurant,
      items: cart.items,
      subtotal: cart.subtotal,
      delivery_fee: cart.delivery_fee,
      total: cart.total,
      prep_minutes: cart.prep_minutes,
      travel_minutes: cart.travel_minutes,
      distance_km: cart.distance_km,
      eta_minutes: cart.eta_minutes,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

interface ConfirmationRow {
  id: string;
  user_id: string;
  restaurant_id: string | null;
  cart_hash: string | null;
  total_amount: number;
  confirmation_code: string;
  status: string;
  expires_at: string;
}

export interface PlaceOrderOptions {
  high_budget_confirmed?: boolean;
}

export async function placeOrder(
  userId: string,
  confirmationId: string | undefined | null,
  options: PlaceOrderOptions = {}
): Promise<OrderRecord> {
  const cleanConfirmationId =
    typeof confirmationId === 'string' ? confirmationId.trim() : '';
  if (!cleanConfirmationId) {
    throw new AppError(
      400,
      'confirmation_id is required. Call preview_order first to obtain a valid single-use confirmation_id.',
      'MISSING_CONFIRMATION_ID'
    );
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const confRes = await client.query<ConfirmationRow>(
      `
      SELECT id, user_id, restaurant_id, cart_hash, total_amount, confirmation_code, status, expires_at
      FROM order_confirmations
      WHERE confirmation_code = $1
      FOR UPDATE
      `,
      [cleanConfirmationId]
    );

    if (confRes.rows.length === 0) {
      throw new AppError(400, 'Invalid confirmation_id', 'INVALID_CONFIRMATION_ID');
    }

    const confirmation = confRes.rows[0];
    if (confirmation.user_id !== userId) {
      throw new AppError(
        403,
        'This confirmation_id does not belong to the authenticated user',
        'CONFIRMATION_USER_MISMATCH'
      );
    }

    if (confirmation.status === 'used' || confirmation.status === 'confirmed') {
      throw new AppError(
        409,
        'This confirmation_id has already been used',
        'CONFIRMATION_ALREADY_USED'
      );
    }

    if (confirmation.status !== 'pending') {
      throw new AppError(
        409,
        `This confirmation_id is no longer valid (status: ${confirmation.status})`,
        'CONFIRMATION_INVALID'
      );
    }

    if (new Date(confirmation.expires_at).getTime() <= Date.now()) {
      await client.query(
        `UPDATE order_confirmations SET status = 'expired' WHERE id = $1`,
        [confirmation.id]
      );
      await client.query('COMMIT');
      throw new AppError(
        410,
        'This confirmation_id has expired. Please call preview_order again.',
        'CONFIRMATION_EXPIRED'
      );
    }

    const { user, rows, summary: cart } = await loadRawCart(client, userId);
    if (!user) {
      throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
    }
    if (!cart.restaurant || cart.items.length === 0) {
      throw new AppError(400, 'Cart is empty', 'EMPTY_CART');
    }

    if (!cart.restaurant.is_open) {
      throw new AppError(
        400,
        `Restaurant ${cart.restaurant.name} (${cart.restaurant.id}) is currently closed and not accepting orders`,
        'RESTAURANT_CLOSED'
      );
    }

    // Hardcoded code-level safety guardrails on place_order (raw allergen metadata preserved!)
    enforceCartSafetyGuardrails(
      user,
      rows.map((row) => ({
        id: row.dish_id,
        name: row.dish_name,
        veg_type: row.veg_type,
        jain_friendly: row.jain_friendly,
        allergens: row.allergens,
      }))
    );

    const currentCartHash = computeCartHash(
      userId,
      cart.restaurant.id,
      cart.items,
      cart.total
    );

    if (
      !confirmation.cart_hash ||
      !hashesEqual(confirmation.cart_hash, currentCartHash) ||
      confirmation.restaurant_id !== cart.restaurant.id ||
      confirmation.total_amount !== cart.total
    ) {
      await client.query(
        `UPDATE order_confirmations SET status = 'expired' WHERE id = $1`,
        [confirmation.id]
      );
      await client.query('COMMIT');
      throw new AppError(
        409,
        'Cart has changed since preview_order was called. Please preview the order again.',
        'CART_CHANGED'
      );
    }

    // Enforce explicit high-budget confirmation if total > ₹2,000
    enforceHighBudgetConfirmation(cart.total, options.high_budget_confirmed);

    const orderId = crypto.randomUUID();
    const deliveryAddress =
      user.address ?? (user.city ? `${user.city} (default city center)` : 'Address not set');

    const insertedOrder = await client.query<OrderRecord>(
      `
      INSERT INTO orders (
        id,
        user_id,
        restaurant_id,
        items,
        subtotal,
        delivery_fee,
        total_amount,
        delivery_address,
        eta_minutes,
        confirmation_id,
        status
      )
      VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10, 'PLACED')
      RETURNING
        id, user_id, restaurant_id, items, subtotal, delivery_fee,
        total_amount, delivery_address, eta_minutes, confirmation_id,
        status, created_at, updated_at
      `,
      [
        orderId,
        userId,
        cart.restaurant.id,
        JSON.stringify(cart.items),
        cart.subtotal,
        cart.delivery_fee,
        cart.total,
        deliveryAddress,
        cart.eta_minutes,
        confirmation.confirmation_code,
      ]
    );

    await client.query(
      `
      UPDATE order_confirmations
      SET status = 'used', used_at = NOW(), confirmed_at = NOW()
      WHERE id = $1
      `,
      [confirmation.id]
    );

    await client.query('DELETE FROM cart_items WHERE user_id = $1', [userId]);

    await client.query('COMMIT');

    return {
      ...insertedOrder.rows[0],
      restaurant_name: cart.restaurant.name,
      restaurant_city: cart.restaurant.city,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function listOrders(userId: string): Promise<OrderRecord[]> {
  const result = await query<OrderRecord>(
    `
    SELECT
      o.id, o.user_id, o.restaurant_id, r.name AS restaurant_name, r.city AS restaurant_city,
      o.items, o.subtotal, o.delivery_fee, o.total_amount, o.delivery_address,
      o.eta_minutes, o.confirmation_id, o.status, o.created_at, o.updated_at
    FROM orders o
    JOIN restaurants r ON r.id = o.restaurant_id
    WHERE o.user_id = $1
    ORDER BY o.created_at DESC
    `,
    [userId]
  );
  return result.rows.map((order) => ({
    ...order,
    restaurant_name: order.restaurant_name
      ? sanitizeUntrustedText(order.restaurant_name)
      : order.restaurant_name,
  }));
}

export async function trackOrder(
  userId: string,
  orderId: string
): Promise<
  OrderRecord & {
    status_stage: number;
    status_sequence: readonly OrderStatus[];
    cancellable: boolean;
  }
> {
  const cleanOrderId = orderId?.trim();
  if (!cleanOrderId || !isUuid(cleanOrderId)) {
    throw new AppError(404, 'Order not found', 'ORDER_NOT_FOUND');
  }

  const result = await query<OrderRecord>(
    `
    SELECT
      o.id, o.user_id, o.restaurant_id, r.name AS restaurant_name, r.city AS restaurant_city,
      o.items, o.subtotal, o.delivery_fee, o.total_amount, o.delivery_address,
      o.eta_minutes, o.confirmation_id, o.status, o.created_at, o.updated_at
    FROM orders o
    JOIN restaurants r ON r.id = o.restaurant_id
    WHERE o.id = $1 AND o.user_id = $2
    `,
    [cleanOrderId, userId]
  );

  if (result.rows.length === 0) {
    throw new AppError(404, 'Order not found', 'ORDER_NOT_FOUND');
  }

  const order = result.rows[0];
  return {
    ...order,
    restaurant_name: order.restaurant_name
      ? sanitizeUntrustedText(order.restaurant_name)
      : order.restaurant_name,
    status_stage: ORDER_STATUS_SEQUENCE.indexOf(order.status),
    status_sequence: ORDER_STATUS_SEQUENCE,
    cancellable: CANCELLABLE_STATUSES.has(order.status),
  };
}

export async function cancelOrder(userId: string, orderId: string): Promise<OrderRecord> {
  const cleanOrderId = orderId?.trim();
  if (!cleanOrderId || !isUuid(cleanOrderId)) {
    throw new AppError(404, 'Order not found', 'ORDER_NOT_FOUND');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existing = await client.query<{ id: string; status: OrderStatus }>(
      'SELECT id, status FROM orders WHERE id = $1 AND user_id = $2 FOR UPDATE',
      [cleanOrderId, userId]
    );

    if (existing.rows.length === 0) {
      throw new AppError(404, 'Order not found', 'ORDER_NOT_FOUND');
    }

    const currentStatus = existing.rows[0].status;
    if (currentStatus === 'CANCELLED') {
      throw new AppError(409, 'Order is already cancelled', 'ORDER_ALREADY_CANCELLED');
    }
    if (!CANCELLABLE_STATUSES.has(currentStatus)) {
      throw new AppError(
        409,
        `Order cannot be cancelled once it is ${currentStatus}`,
        'ORDER_NOT_CANCELLABLE'
      );
    }

    const updated = await client.query<OrderRecord>(
      `
      UPDATE orders
      SET status = 'CANCELLED', updated_at = NOW()
      WHERE id = $1 AND user_id = $2
      RETURNING
        id, user_id, restaurant_id, items, subtotal, delivery_fee,
        total_amount, delivery_address, eta_minutes, confirmation_id,
        status, created_at, updated_at
      `,
      [cleanOrderId, userId]
    );

    await client.query('COMMIT');
    return updated.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
