export type DietType = 'veg' | 'nonveg' | 'jain' | 'eggetarian' | 'egg';
export type VegType = 'veg' | 'egg' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export const CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Pune',
  'Chennai',
] as const;

export const CUISINES = [
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
] as const;

export const KNOWN_ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;

export const DIET_OPTIONS: { value: DietType; label: string; desc: string }[] = [
  { value: 'veg', label: 'Veg', desc: 'Strictly vegetarian' },
  { value: 'jain', label: 'Jain', desc: 'Jain-friendly veg only' },
  { value: 'eggetarian', label: 'Eggetarian', desc: 'Veg & egg, no meat/seafood' },
  { value: 'nonveg', label: 'Non-Veg', desc: 'All dishes allowed' },
];

export const ORDER_STAGES: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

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

export interface Restaurant {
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
  avg_prep_minutes?: number;
  min_dish_price?: number;
  matching_dish_count?: number;
  distance_km?: number;
  travel_minutes?: number;
  eta_minutes?: number;
}

export interface Dish {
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
  travel_minutes?: number;
  eta_minutes?: number;
}

export interface CartItem {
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
  items: CartItem[];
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
  items: CartItem[];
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
  items: CartItem[];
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

export interface ToolTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result?: unknown;
  isError?: boolean;
  status: 'running' | 'done';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  toolTraces?: ToolTrace[];
  preview?: OrderPreview;
  previewStatus?: 'pending' | 'confirmed' | 'dismissed';
  isStreaming?: boolean;
  error?: string;
  createdAt: number;
}
