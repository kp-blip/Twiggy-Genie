import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Request, Response, Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import {
  addToCart,
  cancelOrder,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from '../services/commerceService';
import { AppError } from '../utils/errors';

const DietSchema = z.enum(['veg', 'jain', 'egg', 'eggetarian', 'nonveg']);
const VegTypeSchema = z.enum(['veg', 'egg', 'nonveg']);
const OrderStatusSchema = z.enum([
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
]);

const RestaurantSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number(),
  avg_prep_minutes: z.number(),
  min_dish_price: z.number(),
  matching_dish_count: z.number(),
  distance_km: z.number(),
  travel_minutes: z.number(),
  eta_minutes: z.number(),
});

const RestaurantBaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number(),
});

const DishOutputSchema = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: VegTypeSchema,
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  price: z.number(),
  prep_minutes: z.number(),
  rating: z.number(),
  travel_minutes: z.number(),
  eta_minutes: z.number(),
});

const CartItemSchema = z.object({
  id: z.string(),
  dish_id: z.string(),
  restaurant_id: z.string(),
  dish_name: z.string(),
  veg_type: VegTypeSchema,
  jain_friendly: z.boolean(),
  allergens: z.array(z.string()),
  prep_minutes: z.number(),
  quantity: z.number(),
  unit_price: z.number(),
  line_total: z.number(),
});

const CartRestaurantSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  is_open: z.boolean(),
  lat: z.number(),
  lng: z.number(),
});

const CartOutputSchema = z.object({
  user_id: z.string(),
  restaurant: CartRestaurantSchema.nullable(),
  items: z.array(CartItemSchema),
  item_count: z.number(),
  subtotal: z.number(),
  delivery_fee: z.number(),
  free_delivery_threshold: z.number(),
  total: z.number(),
  prep_minutes: z.number(),
  travel_minutes: z.number(),
  distance_km: z.number(),
  eta_minutes: z.number(),
  exceeds_user_budget: z.boolean(),
  user_budget: z.number().nullable(),
  budget_warning: z.string().nullable(),
});

const OrderOutputSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string().optional(),
  restaurant_city: z.string().optional(),
  items: z.array(CartItemSchema),
  subtotal: z.number(),
  delivery_fee: z.number(),
  total_amount: z.number(),
  delivery_address: z.string(),
  eta_minutes: z.number().nullable(),
  confirmation_id: z.string().nullable(),
  status: OrderStatusSchema,
  created_at: z.any(),
  updated_at: z.any(),
});

function toToolSuccess<T extends Record<string, unknown>>(payload: T) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

function toToolError(error: unknown) {
  if (error instanceof AppError) {
    return {
      isError: true as const,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            error: error.message,
            code: error.code,
            statusCode: error.statusCode,
          }),
        },
      ],
    };
  }
  const message = error instanceof Error ? error.message : 'Internal server error';
  return {
    isError: true as const,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({
          error: message,
          code: 'INTERNAL_ERROR',
          statusCode: 500,
        }),
      },
    ],
  };
}

function normalizeDates<T extends { created_at: unknown; updated_at: unknown }>(obj: T) {
  return {
    ...obj,
    created_at:
      obj.created_at instanceof Date ? obj.created_at.toISOString() : String(obj.created_at),
    updated_at:
      obj.updated_at instanceof Date ? obj.updated_at.toISOString() : String(obj.updated_at),
  };
}

/**
 * Builds an isolated McpServer instance scoped exclusively to the authenticated userId.
 */
export function createUserMcpServer(userId: string): McpServer {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  });

  // 1. search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      description:
        'Search restaurants filtered by city (defaults to authenticated user city), cuisine, diet, veg_type, max_price, min_rating, max_eta, is_open, and query text. Descriptions are sanitized against prompt injection.',
      inputSchema: {
        city: z.string().optional(),
        cuisine: z.string().optional(),
        diet: DietSchema.optional(),
        veg_type: VegTypeSchema.optional(),
        max_price: z.number().nonnegative().optional(),
        min_rating: z.number().min(0).max(5).optional(),
        max_eta: z.number().nonnegative().optional(),
        is_open: z.boolean().optional(),
        q: z.string().optional(),
      },
      outputSchema: {
        city_filter: z.string().nullable(),
        count: z.number(),
        restaurants: z.array(RestaurantSummarySchema),
      },
    },
    async (args) => {
      try {
        const result = await searchRestaurants(userId, args);
        return toToolSuccess(result);
      } catch (error) {
        return toToolError(error);
      }
    }
  );

  // 2. get_menu
  server.registerTool(
    'get_menu',
    {
      description:
        'Get a restaurant menu with optional filters for diet, veg_type, jain_friendly, spice_level, max_price, excluded allergens, max_prep_time, and query text. All text fields are sanitized against prompt injection.',
      inputSchema: {
        restaurant_id: z.string().min(1),
        diet: DietSchema.optional(),
        veg_type: VegTypeSchema.optional(),
        jain_friendly: z.boolean().optional(),
        spice_level: z.number().int().min(0).max(5).optional(),
        min_spice_level: z.number().int().min(0).max(5).optional(),
        max_spice_level: z.number().int().min(0).max(5).optional(),
        max_price: z.number().nonnegative().optional(),
        allergens: z.array(z.string()).optional(),
        max_prep_time: z.number().nonnegative().optional(),
        q: z.string().optional(),
      },
      outputSchema: {
        restaurant: RestaurantBaseSchema,
        dish_count: z.number(),
        dishes: z.array(DishOutputSchema),
      },
    },
    async ({ restaurant_id, ...filters }) => {
      try {
        const result = await getMenu(restaurant_id, filters, userId);
        return toToolSuccess(result);
      } catch (error) {
        return toToolError(error);
      }
    }
  );

  // 3. add_to_cart
  server.registerTool(
    'add_to_cart',
    {
      description:
        'Add a dish to the authenticated user cart. Strictly enforces closed-restaurant, allergen safety, diet safety, and single-restaurant cart guardrails.',
      inputSchema: {
        dish_id: z.string().min(1),
        quantity: z.number().int().min(1).max(100).default(1),
      },
      outputSchema: CartOutputSchema.shape,
    },
    async ({ dish_id, quantity }) => {
      try {
        const cart = await addToCart(userId, dish_id, quantity);
        return toToolSuccess(cart as unknown as Record<string, unknown>);
      } catch (error) {
        return toToolError(error);
      }
    }
  );

  // 4. view_cart
  server.registerTool(
    'view_cart',
    {
      description:
        'View the authenticated user cart including items, subtotal, delivery fee, total, ETA, and budget warnings.',
      inputSchema: {},
      outputSchema: CartOutputSchema.shape,
    },
    async () => {
      try {
        const cart = await viewCart(userId);
        return toToolSuccess(cart as unknown as Record<string, unknown>);
      } catch (error) {
        return toToolError(error);
      }
    }
  );

  // 5. preview_order
  server.registerTool(
    'preview_order',
    {
      description:
        'Validate the cart against safety guardrails (closed restaurant, allergens, diet, budget) and generate a cryptographically secure, single-use confirmation_id valid for 10 minutes.',
      inputSchema: {},
      outputSchema: {
        confirmation_id: z.string(),
        expires_at: z.string(),
        requires_high_budget_confirmation: z.boolean(),
        exceeds_user_budget: z.boolean(),
        user_budget: z.number().nullable(),
        budget_warning: z.string().nullable(),
        delivery_address: z.string(),
        restaurant: CartRestaurantSchema,
        items: z.array(CartItemSchema),
        subtotal: z.number(),
        delivery_fee: z.number(),
        total: z.number(),
        prep_minutes: z.number(),
        travel_minutes: z.number(),
        distance_km: z.number(),
        eta_minutes: z.number(),
      },
    },
    async () => {
      try {
        const preview = await previewOrder(userId);
        return toToolSuccess(preview as unknown as Record<string, unknown>);
      } catch (error) {
        return toToolError(error);
      }
    }
  );

  // 6. place_order
  server.registerTool(
    'place_order',
    {
      description:
        'Place an order using a valid, unused confirmation_id from preview_order. Re-enforces allergen, diet, closed-restaurant, cart-integrity, and high-budget (> ₹2,000 requires high_budget_confirmed: true) guardrails.',
      inputSchema: {
        confirmation_id: z.string().min(1),
        high_budget_confirmed: z.boolean().optional(),
      },
      outputSchema: {
        order: OrderOutputSchema,
      },
    },
    async ({ confirmation_id, high_budget_confirmed }) => {
      try {
        const order = await placeOrder(userId, confirmation_id, {
          high_budget_confirmed,
        });
        return toToolSuccess({ order: normalizeDates(order) });
      } catch (error) {
        return toToolError(error);
      }
    }
  );

  // 7. track_order
  server.registerTool(
    'track_order',
    {
      description:
        'Track an order belonging to the authenticated user, returning current status stage, status sequence, and cancellability.',
      inputSchema: {
        order_id: z.string().min(1),
      },
      outputSchema: {
        order: OrderOutputSchema.extend({
          status_stage: z.number(),
          status_sequence: z.array(OrderStatusSchema),
          cancellable: z.boolean(),
        }),
      },
    },
    async ({ order_id }) => {
      try {
        const order = await trackOrder(userId, order_id);
        return toToolSuccess({
          order: {
            ...normalizeDates(order),
            status_sequence: [...order.status_sequence],
          },
        });
      } catch (error) {
        return toToolError(error);
      }
    }
  );

  // 8. cancel_order
  server.registerTool(
    'cancel_order',
    {
      description:
        'Cancel an order belonging to the authenticated user. Only allowed before status reaches OUT_FOR_DELIVERY.',
      inputSchema: {
        order_id: z.string().min(1),
      },
      outputSchema: {
        order: OrderOutputSchema,
      },
    },
    async ({ order_id }) => {
      try {
        const order = await cancelOrder(userId, order_id);
        return toToolSuccess({ order: normalizeDates(order) });
      } catch (error) {
        return toToolError(error);
      }
    }
  );

  return server;
}

const router = Router();
router.use(requireAuth);

router.post('/', async (req: Request, res: Response) => {
  const userId = req.user!.sub;
  const server = createUserMcpServer(userId);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on('close', () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    console.error('[MCP] Request handling error:', error);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal server error' },
        id: null,
      });
    }
  }
});

router.get('/', (_req: Request, res: Response) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed in stateless Streamable HTTP mode.' },
    id: null,
  });
});

router.delete('/', (_req: Request, res: Response) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed in stateless Streamable HTTP mode.' },
    id: null,
  });
});

export default router;
