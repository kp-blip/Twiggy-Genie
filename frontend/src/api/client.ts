import type {
  CartSummary,
  DietType,
  Dish,
  OrderPreview,
  OrderRecord,
  Restaurant,
  UserProfile,
  VegType,
} from '../types';

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
).replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
  } = {}
): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data.error ?? `Request failed (${res.status})`,
      data.code
    );
  }
  return data as T;
}

export const authApi = {
  signup(payload: {
    email: string;
    password: string;
    city?: string | null;
    address?: string | null;
    diet?: DietType;
    allergens?: string[];
    budget?: number | null;
  }) {
    return request<{ token: string; user: UserProfile }>('/api/auth/signup', {
      method: 'POST',
      body: payload,
    });
  },

  login(payload: { email: string; password: string }) {
    return request<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: payload,
    });
  },

  getProfile(token: string) {
    return request<{ user: UserProfile }>('/api/auth/profile', { token });
  },

  updateProfile(
    token: string,
    payload: Partial<{
      city: string | null;
      address: string | null;
      diet: DietType;
      allergens: string[];
      budget: number | null;
    }>
  ) {
    return request<{ user: UserProfile; token: string }>('/api/auth/profile', {
      method: 'PUT',
      token,
      body: payload,
    });
  },
};

export interface RestaurantQuery {
  city?: string;
  cuisine?: string;
  diet?: DietType | '';
  veg_type?: VegType | '';
  max_price?: string;
  min_rating?: string;
  max_eta?: string;
  is_open?: boolean;
  q?: string;
}

export interface MenuQuery {
  diet?: DietType | '';
  veg_type?: VegType | '';
  jain_friendly?: boolean;
  max_spice_level?: string;
  max_price?: string;
  allergens?: string[];
  max_prep_time?: string;
  q?: string;
}

function toQueryString(params: Record<string, string | number | boolean | undefined>) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export const commerceApi = {
  searchRestaurants(token: string, q: RestaurantQuery = {}) {
    const qs = toQueryString({
      city: q.city,
      cuisine: q.cuisine,
      diet: q.diet || undefined,
      veg_type: q.veg_type || undefined,
      max_price: q.max_price,
      min_rating: q.min_rating,
      max_eta: q.max_eta,
      is_open: q.is_open ? 'true' : undefined,
      q: q.q,
    });
    return request<{
      city_filter: string | null;
      count: number;
      restaurants: Restaurant[];
    }>(`/api/commerce/restaurants${qs}`, { token });
  },

  getMenu(token: string, restaurantId: string, q: MenuQuery = {}) {
    const qs = toQueryString({
      diet: q.diet || undefined,
      veg_type: q.veg_type || undefined,
      jain_friendly: q.jain_friendly ? 'true' : undefined,
      max_spice_level: q.max_spice_level,
      max_price: q.max_price,
      allergens: q.allergens && q.allergens.length > 0 ? q.allergens.join(',') : undefined,
      max_prep_time: q.max_prep_time,
      q: q.q,
    });
    return request<{
      restaurant: Restaurant;
      dish_count: number;
      dishes: Dish[];
    }>(`/api/commerce/restaurants/${encodeURIComponent(restaurantId)}/menu${qs}`, { token });
  },

  getCart(token: string) {
    return request<CartSummary>('/api/commerce/cart', { token });
  },

  addToCart(token: string, dishId: string, quantity = 1) {
    return request<CartSummary>('/api/commerce/cart', {
      method: 'POST',
      token,
      body: { dish_id: dishId, quantity },
    });
  },

  updateCartItem(token: string, dishId: string, quantity: number) {
    return request<CartSummary>(`/api/commerce/cart/${encodeURIComponent(dishId)}`, {
      method: 'PUT',
      token,
      body: { quantity },
    });
  },

  removeCartItem(token: string, dishId: string) {
    return request<CartSummary>(`/api/commerce/cart/${encodeURIComponent(dishId)}`, {
      method: 'DELETE',
      token,
    });
  },

  clearCart(token: string) {
    return request<CartSummary>('/api/commerce/cart', {
      method: 'DELETE',
      token,
    });
  },

  previewOrder(token: string) {
    return request<OrderPreview>('/api/commerce/orders/preview', {
      method: 'POST',
      token,
    });
  },

  placeOrder(token: string, confirmationId: string, highBudgetConfirmed = false) {
    return request<{ order: OrderRecord }>('/api/commerce/orders', {
      method: 'POST',
      token,
      body: {
        confirmation_id: confirmationId,
        high_budget_confirmed: highBudgetConfirmed,
      },
    });
  },

  listOrders(token: string) {
    return request<{ count: number; orders: OrderRecord[] }>('/api/commerce/orders', {
      token,
    });
  },

  cancelOrder(token: string, orderId: string) {
    return request<{ order: OrderRecord }>(
      `/api/commerce/orders/${encodeURIComponent(orderId)}/cancel`,
      { method: 'POST', token }
    );
  },

  resetChatHistory(token: string) {
    return request<{ status: string }>('/api/chat/history', {
      method: 'DELETE',
      token,
    });
  },
};

export interface ChatSseHandlers {
  onToolCall?: (data: { id: string; name: string; args: Record<string, unknown> }) => void;
  onToolResult?: (data: {
    id: string;
    name: string;
    result: unknown;
    isError: boolean;
  }) => void;
  onOrderPreview?: (preview: OrderPreview) => void;
  onText?: (delta: string) => void;
  onDone?: (data: {
    reply: string;
    cart_updated: boolean;
    order_updated: boolean;
  }) => void;
  onError?: (data: { error: string; code?: string }) => void;
}

export async function streamChatMessage(
  token: string,
  message: string,
  handlers: ChatSseHandlers,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ message }),
    signal,
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, data.error ?? `Chat request failed (${res.status})`);
  }

  if (!res.body) {
    throw new Error('Streaming response body missing');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatchBlock = (block: string) => {
    const lines = block.split('\n');
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice('data:'.length).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join('\n');
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      parsed = rawData;
    }

    switch (eventName) {
      case 'tool_call':
        handlers.onToolCall?.(
          parsed as { id: string; name: string; args: Record<string, unknown> }
        );
        break;
      case 'tool_result':
        handlers.onToolResult?.(
          parsed as { id: string; name: string; result: unknown; isError: boolean }
        );
        break;
      case 'order_preview':
        handlers.onOrderPreview?.(parsed as OrderPreview);
        break;
      case 'text':
        handlers.onText?.((parsed as { delta: string }).delta ?? '');
        break;
      case 'done':
        handlers.onDone?.(
          parsed as { reply: string; cart_updated: boolean; order_updated: boolean }
        );
        break;
      case 'error':
        handlers.onError?.(parsed as { error: string; code?: string });
        break;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex = buffer.indexOf('\n\n');
    while (sepIndex !== -1) {
      const block = buffer.slice(0, sepIndex).trim();
      buffer = buffer.slice(sepIndex + 2);
      if (block) dispatchBlock(block);
      sepIndex = buffer.indexOf('\n\n');
    }
  }

  const remaining = buffer.trim();
  if (remaining) dispatchBlock(remaining);
}
