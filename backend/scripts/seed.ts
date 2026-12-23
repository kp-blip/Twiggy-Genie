import fs from 'fs';
import path from 'path';
import { PoolClient } from 'pg';
import { closePool, pool } from '../src/db';
import { initializeDatabase } from '../src/db/init';
import { DishRecord, RestaurantRecord, VegType } from '../src/types';

const EXPECTED_RESTAURANT_COUNT = 120;
const EXPECTED_DISH_COUNT = 3000;
const EXPECTED_DISHES_PER_RESTAURANT = 25;
const ALLOWED_VEG_TYPES: ReadonlySet<VegType> = new Set(['veg', 'egg', 'nonveg']);
const CHUNK_SIZE = 250;

function resolveDatasetDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../dataset'),
    path.resolve(__dirname, '../../../dataset'),
  ];
  for (const candidate of candidates) {
    if (
      fs.existsSync(path.join(candidate, 'restaurants.json')) &&
      fs.existsSync(path.join(candidate, 'dishes.json'))
    ) {
      return candidate;
    }
  }
  throw new Error(`Could not locate dataset directory. Checked: ${candidates.join(', ')}`);
}

function readJsonArray<T>(filePath: string): T[] {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error(`Expected JSON array in ${filePath}`);
  }
  return parsed as T[];
}

export function validateSourceData(
  restaurants: RestaurantRecord[],
  dishes: DishRecord[]
): void {
  if (restaurants.length !== EXPECTED_RESTAURANT_COUNT) {
    throw new Error(
      `Expected exactly ${EXPECTED_RESTAURANT_COUNT} restaurants, found ${restaurants.length}`
    );
  }
  if (dishes.length !== EXPECTED_DISH_COUNT) {
    throw new Error(
      `Expected exactly ${EXPECTED_DISH_COUNT} dishes, found ${dishes.length}`
    );
  }

  const restaurantIds = new Set<string>();
  for (const r of restaurants) {
    if (
      typeof r.id !== 'string' ||
      !r.id ||
      typeof r.name !== 'string' ||
      typeof r.city !== 'string' ||
      typeof r.cuisine !== 'string' ||
      typeof r.description !== 'string' ||
      typeof r.lat !== 'number' ||
      typeof r.lng !== 'number' ||
      typeof r.rating !== 'number' ||
      r.rating < 0 ||
      r.rating > 5 ||
      typeof r.open_hours !== 'string' ||
      typeof r.is_open !== 'boolean' ||
      !Number.isInteger(r.price_band) ||
      r.price_band < 1 ||
      r.price_band > 4
    ) {
      throw new Error(`Invalid restaurant record: ${JSON.stringify(r)}`);
    }
    if (restaurantIds.has(r.id)) {
      throw new Error(`Duplicate restaurant id found: ${r.id}`);
    }
    restaurantIds.add(r.id);
  }

  const dishIds = new Set<string>();
  const dishesPerRestaurant = new Map<string, number>();

  for (const d of dishes) {
    if (
      typeof d.id !== 'string' ||
      !d.id ||
      typeof d.restaurant_id !== 'string' ||
      !restaurantIds.has(d.restaurant_id) ||
      typeof d.name !== 'string' ||
      !ALLOWED_VEG_TYPES.has(d.veg_type) ||
      typeof d.jain_friendly !== 'boolean' ||
      !Number.isInteger(d.spice_level) ||
      d.spice_level < 0 ||
      d.spice_level > 5 ||
      !Array.isArray(d.allergens) ||
      !d.allergens.every((a) => typeof a === 'string') ||
      !Number.isInteger(d.price) ||
      d.price < 0 ||
      !Number.isInteger(d.prep_minutes) ||
      d.prep_minutes < 0 ||
      typeof d.rating !== 'number' ||
      d.rating < 0 ||
      d.rating > 5
    ) {
      throw new Error(`Invalid dish record: ${JSON.stringify(d)}`);
    }
    if (dishIds.has(d.id)) {
      throw new Error(`Duplicate dish id found: ${d.id}`);
    }
    dishIds.add(d.id);
    dishesPerRestaurant.set(
      d.restaurant_id,
      (dishesPerRestaurant.get(d.restaurant_id) ?? 0) + 1
    );
  }

  for (const restaurantId of restaurantIds) {
    const count = dishesPerRestaurant.get(restaurantId) ?? 0;
    if (count !== EXPECTED_DISHES_PER_RESTAURANT) {
      throw new Error(
        `Restaurant ${restaurantId} has ${count} dishes, expected ${EXPECTED_DISHES_PER_RESTAURANT}`
      );
    }
  }
}

async function upsertRestaurants(
  client: PoolClient,
  restaurants: RestaurantRecord[]
): Promise<void> {
  const columns = 11;
  for (let i = 0; i < restaurants.length; i += CHUNK_SIZE) {
    const chunk = restaurants.slice(i, i + CHUNK_SIZE);
    const values: unknown[] = [];
    const placeholders = chunk.map((r, rowIdx) => {
      const base = rowIdx * columns;
      values.push(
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
        r.price_band
      );
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11})`;
    });

    await client.query(
      `
      INSERT INTO restaurants (
        id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band
      )
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        city = EXCLUDED.city,
        cuisine = EXCLUDED.cuisine,
        description = EXCLUDED.description,
        lat = EXCLUDED.lat,
        lng = EXCLUDED.lng,
        rating = EXCLUDED.rating,
        open_hours = EXCLUDED.open_hours,
        is_open = EXCLUDED.is_open,
        price_band = EXCLUDED.price_band
      `,
      values
    );
  }
}

async function upsertDishes(client: PoolClient, dishes: DishRecord[]): Promise<void> {
  const columns = 10;
  for (let i = 0; i < dishes.length; i += CHUNK_SIZE) {
    const chunk = dishes.slice(i, i + CHUNK_SIZE);
    const values: unknown[] = [];
    const placeholders = chunk.map((d, rowIdx) => {
      const base = rowIdx * columns;
      values.push(
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly,
        d.spice_level,
        d.allergens,
        d.price,
        d.prep_minutes,
        d.rating
      );
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10})`;
    });

    await client.query(
      `
      INSERT INTO dishes (
        id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating
      )
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (id) DO UPDATE SET
        restaurant_id = EXCLUDED.restaurant_id,
        name = EXCLUDED.name,
        veg_type = EXCLUDED.veg_type,
        jain_friendly = EXCLUDED.jain_friendly,
        spice_level = EXCLUDED.spice_level,
        allergens = EXCLUDED.allergens,
        price = EXCLUDED.price,
        prep_minutes = EXCLUDED.prep_minutes,
        rating = EXCLUDED.rating
      `,
      values
    );
  }
}

async function validateImportedData(
  client: PoolClient,
  expectedRestaurantIds: string[],
  expectedDishIds: string[]
): Promise<void> {
  const restaurantCountRes = await client.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM restaurants'
  );
  const dishCountRes = await client.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM dishes'
  );
  const matchedRestaurantsRes = await client.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM restaurants WHERE id = ANY($1::text[])',
    [expectedRestaurantIds]
  );
  const matchedDishesRes = await client.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM dishes WHERE id = ANY($1::text[])',
    [expectedDishIds]
  );
  const orphanDishesRes = await client.query<{ count: string }>(
    `
    SELECT COUNT(*)::text AS count
    FROM dishes d
    LEFT JOIN restaurants r ON r.id = d.restaurant_id
    WHERE r.id IS NULL
    `
  );
  const perRestaurantRes = await client.query<{
    restaurant_id: string;
    dish_count: string;
  }>(
    `
    SELECT restaurant_id, COUNT(*)::text AS dish_count
    FROM dishes
    GROUP BY restaurant_id
    HAVING COUNT(*) <> $1
    `,
    [EXPECTED_DISHES_PER_RESTAURANT]
  );

  const totalRestaurants = Number(restaurantCountRes.rows[0].count);
  const totalDishes = Number(dishCountRes.rows[0].count);
  const matchedRestaurants = Number(matchedRestaurantsRes.rows[0].count);
  const matchedDishes = Number(matchedDishesRes.rows[0].count);
  const orphanDishes = Number(orphanDishesRes.rows[0].count);

  if (totalRestaurants !== EXPECTED_RESTAURANT_COUNT) {
    throw new Error(
      `Validation failed: restaurants table has ${totalRestaurants} rows (expected ${EXPECTED_RESTAURANT_COUNT})`
    );
  }
  if (totalDishes !== EXPECTED_DISH_COUNT) {
    throw new Error(
      `Validation failed: dishes table has ${totalDishes} rows (expected ${EXPECTED_DISH_COUNT})`
    );
  }
  if (matchedRestaurants !== EXPECTED_RESTAURANT_COUNT) {
    throw new Error(
      `Validation failed: matched ${matchedRestaurants} expected restaurant IDs (expected ${EXPECTED_RESTAURANT_COUNT})`
    );
  }
  if (matchedDishes !== EXPECTED_DISH_COUNT) {
    throw new Error(
      `Validation failed: matched ${matchedDishes} expected dish IDs (expected ${EXPECTED_DISH_COUNT})`
    );
  }
  if (orphanDishes !== 0) {
    throw new Error(`Validation failed: found ${orphanDishes} orphan dishes`);
  }
  if (perRestaurantRes.rows.length > 0) {
    throw new Error(
      `Validation failed: unexpected dish counts for restaurants: ${JSON.stringify(perRestaurantRes.rows)}`
    );
  }
}

export async function runSeed(): Promise<void> {
  const datasetDir = resolveDatasetDir();
  const restaurants = readJsonArray<RestaurantRecord>(
    path.join(datasetDir, 'restaurants.json')
  );
  const dishes = readJsonArray<DishRecord>(path.join(datasetDir, 'dishes.json'));

  validateSourceData(restaurants, dishes);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await initializeDatabase(client);
    await upsertRestaurants(client, restaurants);
    await upsertDishes(client, dishes);
    await validateImportedData(
      client,
      restaurants.map((r) => r.id),
      dishes.map((d) => d.id)
    );
    await client.query('COMMIT');

    console.log(
      `Seed complete and validated: ${restaurants.length} restaurants (R001-R120), ${dishes.length} dishes (D0001-D3000), 25 dishes per restaurant.`
    );
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  runSeed()
    .then(async () => {
      await closePool();
    })
    .catch(async (error: unknown) => {
      console.error('Seed failed:', error);
      await closePool();
      process.exit(1);
    });
}
