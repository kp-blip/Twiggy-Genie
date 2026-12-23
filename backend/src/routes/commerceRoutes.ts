import { NextFunction, Request, Response, Router } from 'express';
import { requireAuth } from '../middleware/auth';
import {
  addToCart,
  cancelOrder,
  clearCart,
  getMenu,
  listOrders,
  placeOrder,
  previewOrder,
  removeCartItem,
  searchRestaurants,
  trackOrder,
  updateCartItem,
  viewCart,
} from '../services/commerceService';
import { MenuFilters, RestaurantSearchFilters, VegType } from '../types';
import { AppError } from '../utils/errors';
import { normalizeDiet } from '../utils/validation';

const ALLOWED_VEG_TYPES: ReadonlySet<VegType> = new Set(['veg', 'egg', 'nonveg']);

function parseNumberParam(value: unknown, fieldName: string): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new AppError(400, `${fieldName} must be a valid number`, 'INVALID_PARAM');
  }
  return num;
}

function parseIntParam(value: unknown, fieldName: string): number | undefined {
  const num = parseNumberParam(value, fieldName);
  if (num === undefined) return undefined;
  if (!Number.isInteger(num)) {
    throw new AppError(400, `${fieldName} must be an integer`, 'INVALID_PARAM');
  }
  return num;
}

function parseBooleanParam(value: unknown, fieldName: string): boolean | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') return true;
  if (normalized === 'false' || normalized === '0') return false;
  throw new AppError(400, `${fieldName} must be a boolean`, 'INVALID_PARAM');
}

function parseVegTypeParam(value: unknown): VegType | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const normalized = String(value).trim().toLowerCase() as VegType;
  if (!ALLOWED_VEG_TYPES.has(normalized)) {
    throw new AppError(400, 'veg_type must be one of: veg, egg, nonveg', 'INVALID_PARAM');
  }
  return normalized;
}

function parseAllergensParam(value: unknown): string[] | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (Array.isArray(value)) {
    return value
      .flatMap((entry) => String(entry).split(','))
      .map((s) => s.trim().toLowerCase())
      .filter((s) => s.length > 0);
  }
  return String(value)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length > 0);
}

function handleError(res: Response, error: unknown, next: NextFunction): void {
  if (error instanceof AppError) {
    res.status(error.statusCode).json({ error: error.message, code: error.code });
    return;
  }
  next(error);
}

const router = Router();
router.use(requireAuth);

// GET /api/commerce/restaurants
router.get('/restaurants', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const dietRaw = req.query.diet;
    let diet = undefined;
    if (dietRaw !== undefined && dietRaw !== '') {
      const parsed = normalizeDiet(String(dietRaw));
      if (!parsed) {
        throw new AppError(
          400,
          'diet must be one of: veg, jain, egg, eggetarian, nonveg',
          'INVALID_PARAM'
        );
      }
      diet = parsed;
    }

    const filters: RestaurantSearchFilters = {
      city: typeof req.query.city === 'string' ? req.query.city : undefined,
      cuisine: typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined,
      diet,
      veg_type: parseVegTypeParam(req.query.veg_type),
      max_price: parseNumberParam(req.query.max_price, 'max_price'),
      min_rating: parseNumberParam(req.query.min_rating, 'min_rating'),
      max_eta: parseNumberParam(req.query.max_eta, 'max_eta'),
      is_open: parseBooleanParam(req.query.is_open, 'is_open'),
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
    };

    const result = await searchRestaurants(req.user!.sub, filters);
    res.status(200).json(result);
  } catch (error) {
    handleError(res, error, next);
  }
});

// GET /api/commerce/restaurants/:restaurantId/menu (and /menu/:restaurantId alias)
const getMenuHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const dietRaw = req.query.diet;
    let diet = undefined;
    if (dietRaw !== undefined && dietRaw !== '') {
      const parsed = normalizeDiet(String(dietRaw));
      if (!parsed) {
        throw new AppError(
          400,
          'diet must be one of: veg, jain, egg, eggetarian, nonveg',
          'INVALID_PARAM'
        );
      }
      diet = parsed;
    }

    const allergenFilter =
      parseAllergensParam(req.query.allergens) ??
      parseAllergensParam(req.query.exclude_allergens);

    const filters: MenuFilters = {
      diet,
      veg_type: parseVegTypeParam(req.query.veg_type),
      jain_friendly: parseBooleanParam(req.query.jain_friendly, 'jain_friendly'),
      spice_level: parseIntParam(req.query.spice_level, 'spice_level'),
      min_spice_level: parseIntParam(req.query.min_spice_level, 'min_spice_level'),
      max_spice_level: parseIntParam(req.query.max_spice_level, 'max_spice_level'),
      max_price: parseNumberParam(req.query.max_price, 'max_price'),
      allergens: allergenFilter,
      max_prep_time: parseNumberParam(req.query.max_prep_time, 'max_prep_time'),
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
    };

    const result = await getMenu(req.params.restaurantId, filters, req.user!.sub);
    res.status(200).json(result);
  } catch (error) {
    handleError(res, error, next);
  }
};

router.get('/restaurants/:restaurantId/menu', getMenuHandler);
router.get('/menu/:restaurantId', getMenuHandler);

// Cart endpoints
router.get('/cart', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const cart = await viewCart(req.user!.sub);
    res.status(200).json(cart);
  } catch (error) {
    handleError(res, error, next);
  }
});

const addCartHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const dishId = req.body?.dish_id ?? req.body?.dishId;
    const rawQty = req.body?.quantity ?? 1;
    const quantity = Number(rawQty);
    const cart = await addToCart(req.user!.sub, String(dishId ?? ''), quantity);
    res.status(201).json(cart);
  } catch (error) {
    handleError(res, error, next);
  }
};

router.post('/cart', addCartHandler);
router.post('/cart/items', addCartHandler);

const updateCartHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawQty = req.body?.quantity;
    if (rawQty === undefined || rawQty === null || rawQty === '') {
      throw new AppError(400, 'quantity is required and must be an integer', 'INVALID_QUANTITY');
    }
    const quantity = Number(rawQty);
    const cart = await updateCartItem(req.user!.sub, req.params.itemId, quantity);
    res.status(200).json(cart);
  } catch (error) {
    handleError(res, error, next);
  }
};

router.put('/cart/:itemId', updateCartHandler);
router.patch('/cart/:itemId', updateCartHandler);
router.put('/cart/items/:itemId', updateCartHandler);
router.patch('/cart/items/:itemId', updateCartHandler);

const removeCartHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const cart = await removeCartItem(req.user!.sub, req.params.itemId);
    res.status(200).json(cart);
  } catch (error) {
    handleError(res, error, next);
  }
};

router.delete('/cart/:itemId', removeCartHandler);
router.delete('/cart/items/:itemId', removeCartHandler);

router.delete('/cart', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const cart = await clearCart(req.user!.sub);
    res.status(200).json(cart);
  } catch (error) {
    handleError(res, error, next);
  }
});

// Order endpoints
router.post('/orders/preview', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const preview = await previewOrder(req.user!.sub);
    res.status(200).json(preview);
  } catch (error) {
    handleError(res, error, next);
  }
});

const placeOrderHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const confirmationId = req.body?.confirmation_id ?? req.body?.confirmationId;
    const highBudgetConfirmed =
      req.body?.high_budget_confirmed === true ||
      req.body?.highBudgetConfirmed === true;
    const order = await placeOrder(req.user!.sub, confirmationId, {
      high_budget_confirmed: highBudgetConfirmed,
    });
    res.status(201).json({ order });
  } catch (error) {
    handleError(res, error, next);
  }
};

router.post('/orders', placeOrderHandler);
router.post('/orders/place', placeOrderHandler);

router.get('/orders', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orders = await listOrders(req.user!.sub);
    res.status(200).json({ count: orders.length, orders });
  } catch (error) {
    handleError(res, error, next);
  }
});

router.get('/orders/:orderId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const order = await trackOrder(req.user!.sub, req.params.orderId);
    res.status(200).json({ order });
  } catch (error) {
    handleError(res, error, next);
  }
});

router.post(
  '/orders/:orderId/cancel',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const order = await cancelOrder(req.user!.sub, req.params.orderId);
      res.status(200).json({ order });
    } catch (error) {
      handleError(res, error, next);
    }
  }
);

export default router;
