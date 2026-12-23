export type DietType = 'veg' | 'jain' | 'egg' | 'eggetarian' | 'nonveg';
export type VegType = 'veg' | 'egg' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface RestaurantRecord {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface DishRecord {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface UserProfile {
  id: string;
  email: string;
  city: string | null;
  address: string | null;
  diet: DietType;
  allergens: string[];
  budget: number | null;
  created_at: string;
  updated_at: string;
}

export interface UserRow extends UserProfile {
  password_hash: string;
}

export interface AuthTokenPayload {
  sub: string;
  email: string;
  diet: DietType;
  allergens: string[];
  city: string | null;
  budget: number | null;
}

export interface RestaurantSearchFilters {
  city?: string;
  cuisine?: string;
  diet?: DietType;
  veg_type?: VegType;
  max_price?: number;
  min_rating?: number;
  max_eta?: number;
  is_open?: boolean;
  q?: string;
}

export interface MenuFilters {
  diet?: DietType;
  veg_type?: VegType;
  jain_friendly?: boolean;
  spice_level?: number;
  min_spice_level?: number;
  max_spice_level?: number;
  max_price?: number;
  allergens?: string[];
  max_prep_time?: number;
  q?: string;
}

export interface EtaBreakdown {
  distance_km: number;
  prep_minutes: number;
  travel_minutes: number;
  eta_minutes: number;
}

export interface CartItemView {
  id: string;
  dish_id: string;
  restaurant_id: string;
  dish_name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  allergens: string[];
  prep_minutes: number;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface CartSummary {
  user_id: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    is_open: boolean;
    lat: number;
    lng: number;
  } | null;
  items: CartItemView[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  free_delivery_threshold: number;
  total: number;
  prep_minutes: number;
  travel_minutes: number;
  distance_km: number;
  eta_minutes: number;
  exceeds_user_budget: boolean;
  user_budget: number | null;
  budget_warning: string | null;
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  requires_high_budget_confirmation: boolean;
  exceeds_user_budget: boolean;
  user_budget: number | null;
  budget_warning: string | null;
  delivery_address: string;
  restaurant: NonNullable<CartSummary['restaurant']>;
  items: CartItemView[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  prep_minutes: number;
  travel_minutes: number;
  distance_km: number;
  eta_minutes: number;
}

export interface OrderRecord {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name?: string;
  restaurant_city?: string;
  items: CartItemView[];
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  delivery_address: string;
  eta_minutes: number | null;
  confirmation_id: string | null;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthTokenPayload;
    }
  }
}
