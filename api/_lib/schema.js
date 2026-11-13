// Database schema. db.js applies this automatically (once, under a lock)
// whenever SCHEMA_VERSION is higher than the version stored in tz_meta.
// Every statement is idempotent, so re-running is safe. To change the
// schema later: add ALTER statements at the end and bump SCHEMA_VERSION.
const SCHEMA_VERSION = 1;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS tz_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id              BIGSERIAL PRIMARY KEY,
  name            TEXT NOT NULL,
  email           TEXT NOT NULL,
  phone           TEXT NOT NULL,
  whatsapp_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS customers_phone_idx ON customers (phone);
CREATE INDEX IF NOT EXISTS customers_email_idx ON customers (email);

CREATE TABLE IF NOT EXISTS orders (
  id                     BIGSERIAL PRIMARY KEY,
  order_number           TEXT NOT NULL UNIQUE,
  customer_id            BIGINT NOT NULL REFERENCES customers (id),
  idempotency_key        TEXT UNIQUE,
  status                 TEXT NOT NULL CHECK (status IN ('PENDING_PAYMENT', 'CONFIRMED', 'PAYMENT_FAILED', 'CANCELLED')),
  payment_method         TEXT NOT NULL CHECK (payment_method IN ('PREPAID', 'COD')),
  payment_status         TEXT NOT NULL CHECK (payment_status IN ('PENDING', 'PAID', 'FAILED', 'UNPAID')),
  subtotal               INTEGER NOT NULL,
  ship_name              TEXT NOT NULL,
  ship_email             TEXT NOT NULL,
  ship_phone             TEXT NOT NULL,
  ship_address           TEXT NOT NULL,
  ship_landmark          TEXT NOT NULL DEFAULT '',
  ship_city              TEXT NOT NULL,
  ship_state             TEXT NOT NULL,
  ship_pincode           TEXT NOT NULL,
  address_verified       BOOLEAN NOT NULL DEFAULT FALSE,
  whatsapp_opt_in        BOOLEAN NOT NULL DEFAULT FALSE,
  razorpay_order_id      TEXT UNIQUE,
  razorpay_payment_id    TEXT,
  payment_error          TEXT,
  fulfilment_status      TEXT NOT NULL DEFAULT 'NOT_STARTED' CHECK (fulfilment_status IN ('NOT_STARTED', 'CREATING', 'CREATED', 'FAILED')),
  fulfilment_attempts    INTEGER NOT NULL DEFAULT 0,
  fulfilment_started_at  TIMESTAMPTZ,
  fulfilment_error       TEXT,
  shiprocket_order_id    TEXT,
  shiprocket_shipment_id TEXT,
  awb_code               TEXT,
  courier_name           TEXT,
  tracking_url           TEXT,
  shipment_status        TEXT,
  delivery_status        TEXT NOT NULL DEFAULT 'PROCESSING' CHECK (delivery_status IN ('PROCESSING', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RETURNED', 'CANCELLED')),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at                TIMESTAMPTZ,
  shipped_at             TIMESTAMPTZ,
  delivered_at           TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS orders_customer_idx ON orders (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_created_idx ON orders (created_at DESC);
CREATE INDEX IF NOT EXISTS orders_shiprocket_idx ON orders (shiprocket_order_id);
CREATE INDEX IF NOT EXISTS orders_awb_idx ON orders (awb_code);
CREATE INDEX IF NOT EXISTS orders_phone_idx ON orders (ship_phone, created_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
  id         BIGSERIAL PRIMARY KEY,
  order_id   BIGINT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  name       TEXT NOT NULL,
  qty        INTEGER NOT NULL,
  unit_price INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items (order_id);

CREATE TABLE IF NOT EXISTS notifications (
  id                  BIGSERIAL PRIMARY KEY,
  order_id            BIGINT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  channel             TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  event               TEXT NOT NULL CHECK (event IN ('order_confirmed', 'shipped', 'out_for_delivery', 'delivered')),
  status              TEXT NOT NULL CHECK (status IN ('SENDING', 'SENT', 'FAILED', 'SKIPPED')),
  attempts            INTEGER NOT NULL DEFAULT 1,
  provider_message_id TEXT,
  error               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (order_id, channel, event)
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id          BIGSERIAL PRIMARY KEY,
  source      TEXT NOT NULL,
  event_id    TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source, event_id)
);

CREATE TABLE IF NOT EXISTS admin_login_attempts (
  id           BIGSERIAL PRIMARY KEY,
  ip           TEXT NOT NULL,
  succeeded    BOOLEAN NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_login_attempts_idx ON admin_login_attempts (ip, attempted_at DESC);
`;

module.exports = { SCHEMA_VERSION, SCHEMA_SQL };
