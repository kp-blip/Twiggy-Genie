-- Twiggy Genie Database Schema (Modules 1 & 2)

CREATE TABLE IF NOT EXISTS restaurants (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  city         TEXT NOT NULL,
  cuisine      TEXT NOT NULL,
  description  TEXT NOT NULL,
  lat          DOUBLE PRECISION NOT NULL,
  lng          DOUBLE PRECISION NOT NULL,
  rating       DOUBLE PRECISION NOT NULL CHECK (rating >= 0 AND rating <= 5),
  open_hours   TEXT NOT NULL,
  is_open      BOOLEAN NOT NULL DEFAULT TRUE,
  price_band   SMALLINT NOT NULL CHECK (price_band BETWEEN 1 AND 4)
);

CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants (city);
CREATE INDEX IF NOT EXISTS idx_restaurants_cuisine ON restaurants (cuisine);
CREATE INDEX IF NOT EXISTS idx_restaurants_is_open ON restaurants (is_open);

CREATE TABLE IF NOT EXISTS dishes (
  id             TEXT PRIMARY KEY,
  restaurant_id  TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  veg_type       TEXT NOT NULL CHECK (veg_type IN ('veg', 'egg', 'nonveg')),
  jain_friendly  BOOLEAN NOT NULL DEFAULT FALSE,
  spice_level    SMALLINT NOT NULL CHECK (spice_level BETWEEN 0 AND 5),
  allergens      TEXT[] NOT NULL DEFAULT '{}',
  price          INTEGER NOT NULL CHECK (price >= 0),
  prep_minutes   INTEGER NOT NULL CHECK (prep_minutes >= 0),
  rating         DOUBLE PRECISION NOT NULL CHECK (rating >= 0 AND rating <= 5)
);

CREATE INDEX IF NOT EXISTS idx_dishes_restaurant_id ON dishes (restaurant_id);
CREATE INDEX IF NOT EXISTS idx_dishes_veg_type ON dishes (veg_type);
CREATE INDEX IF NOT EXISTS idx_dishes_jain_friendly ON dishes (jain_friendly);
CREATE INDEX IF NOT EXISTS idx_dishes_price ON dishes (price);
CREATE INDEX IF NOT EXISTS idx_dishes_allergens ON dishes USING GIN (allergens);

CREATE TABLE IF NOT EXISTS users (
  id             UUID PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  city           TEXT,
  address        TEXT,
  diet           TEXT NOT NULL DEFAULT 'veg' CHECK (diet IN ('veg', 'jain', 'egg', 'eggetarian', 'nonveg')),
  allergens      TEXT[] NOT NULL DEFAULT '{}',
  budget         INTEGER CHECK (budget IS NULL OR budget >= 0),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cart_items (
  id             UUID PRIMARY KEY,
  user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dish_id        TEXT NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  restaurant_id  TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  quantity       INTEGER NOT NULL CHECK (quantity > 0),
  unit_price     INTEGER NOT NULL CHECK (unit_price >= 0),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, dish_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_items_user_id ON cart_items (user_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_restaurant_id ON cart_items (restaurant_id);

CREATE TABLE IF NOT EXISTS orders (
  id                UUID PRIMARY KEY,
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id     TEXT NOT NULL REFERENCES restaurants(id),
  items             JSONB NOT NULL,
  subtotal          INTEGER NOT NULL CHECK (subtotal >= 0),
  delivery_fee      INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee >= 0),
  total_amount      INTEGER NOT NULL CHECK (total_amount >= 0),
  delivery_address  TEXT NOT NULL,
  eta_minutes       INTEGER CHECK (eta_minutes IS NULL OR eta_minutes >= 0),
  confirmation_id   TEXT,
  status            TEXT NOT NULL DEFAULT 'PLACED'
                      CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders (user_id);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant_id ON orders (restaurant_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);

CREATE TABLE IF NOT EXISTS order_confirmations (
  id                 UUID PRIMARY KEY,
  user_id            UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id      TEXT REFERENCES restaurants(id),
  cart_snapshot      JSONB NOT NULL,
  cart_hash          TEXT,
  total_amount       INTEGER NOT NULL CHECK (total_amount >= 0),
  requires_reconfirm BOOLEAN NOT NULL DEFAULT FALSE,
  confirmation_code  TEXT NOT NULL UNIQUE,
  status             TEXT NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending', 'used', 'confirmed', 'expired', 'cancelled')),
  expires_at         TIMESTAMPTZ NOT NULL,
  used_at            TIMESTAMPTZ,
  confirmed_at       TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_confirmations_user_id ON order_confirmations (user_id);
CREATE INDEX IF NOT EXISTS idx_order_confirmations_status ON order_confirmations (status);

-- Idempotent migrations for databases initialized with Module 1 schema
ALTER TABLE orders ADD COLUMN IF NOT EXISTS confirmation_id TEXT;
ALTER TABLE order_confirmations ADD COLUMN IF NOT EXISTS cart_hash TEXT;
ALTER TABLE order_confirmations ADD COLUMN IF NOT EXISTS used_at TIMESTAMPTZ;

UPDATE orders
SET status = CASE UPPER(status)
  WHEN 'PENDING' THEN 'PLACED'
  WHEN 'CONFIRMED' THEN 'ACCEPTED'
  WHEN 'PLACED' THEN 'PLACED'
  WHEN 'ACCEPTED' THEN 'ACCEPTED'
  WHEN 'PREPARING' THEN 'PREPARING'
  WHEN 'OUT_FOR_DELIVERY' THEN 'OUT_FOR_DELIVERY'
  WHEN 'DELIVERED' THEN 'DELIVERED'
  WHEN 'CANCELLED' THEN 'CANCELLED'
  ELSE 'PLACED'
END
WHERE status NOT IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED');

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'));
ALTER TABLE orders ALTER COLUMN status SET DEFAULT 'PLACED';

ALTER TABLE order_confirmations DROP CONSTRAINT IF EXISTS order_confirmations_status_check;
ALTER TABLE order_confirmations ADD CONSTRAINT order_confirmations_status_check
  CHECK (status IN ('pending', 'used', 'confirmed', 'expired', 'cancelled'));

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_diet_check;
ALTER TABLE users ADD CONSTRAINT users_diet_check
  CHECK (diet IN ('veg', 'jain', 'egg', 'eggetarian', 'nonveg'));
