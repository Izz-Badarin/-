-- Rawafid Renewable Energy Co. — Warehouse, Suppliers & Immutable Audit Schema
-- Target Dialect: PostgreSQL 15+

CREATE TABLE IF NOT EXISTS suppliers (
  id VARCHAR(120) PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  company_name VARCHAR(180),
  contact_person VARCHAR(140),
  phone VARCHAR(40),
  email VARCHAR(160),
  address VARCHAR(255),
  notes TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  country VARCHAR(120) DEFAULT 'فلسطين - الخليل',
  payment_term VARCHAR(20) NOT NULL DEFAULT 'cheque' CHECK (payment_term IN ('cash', 'cheque', 'credit')),
  payment_days INTEGER NOT NULL DEFAULT 60 CHECK (payment_days >= 0),
  balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id VARCHAR(120) PRIMARY KEY,
  sku VARCHAR(80) UNIQUE,
  supplier_id VARCHAR(120) NOT NULL REFERENCES suppliers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  name VARCHAR(220) NOT NULL,
  category VARCHAR(40) NOT NULL CHECK (
    category IN ('panels', 'inverters', 'batteries', 'wind', 'breakers', 'cables', 'mounting', 'accessories')
  ),
  brand VARCHAR(120) NOT NULL,
  model VARCHAR(140) NOT NULL,
  specs TEXT,
  purchase_price NUMERIC(12, 2) NOT NULL CHECK (purchase_price >= 0),
  profit_percentage NUMERIC(7, 2) NOT NULL DEFAULT 15,
  selling_price NUMERIC(12, 2) NOT NULL CHECK (selling_price >= 0),
  stock_qty NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  reserved_qty NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0),
  min_limit NUMERIC(12, 2) NOT NULL DEFAULT 5 CHECK (min_limit >= 0),
  unit VARCHAR(40) NOT NULL DEFAULT 'قطعة',
  warranty VARCHAR(160),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  connection_type VARCHAR(40) DEFAULT 'هجين',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_products_brand_model UNIQUE (brand, model)
);

CREATE TABLE IF NOT EXISTS price_audit_logs (
  id VARCHAR(120) PRIMARY KEY,
  product_id VARCHAR(120) NOT NULL REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  old_purchase_price NUMERIC(12, 2) NOT NULL,
  new_purchase_price NUMERIC(12, 2) NOT NULL,
  old_sale_price NUMERIC(12, 2) NOT NULL,
  new_sale_price NUMERIC(12, 2) NOT NULL,
  old_profit_percentage NUMERIC(7, 2) NOT NULL,
  new_profit_percentage NUMERIC(7, 2) NOT NULL,
  reason TEXT NOT NULL,
  changed_by VARCHAR(160) NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_audit_logs (
  id VARCHAR(120) PRIMARY KEY,
  product_id VARCHAR(120) NOT NULL REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  operation_type VARCHAR(40) NOT NULL CHECK (
    operation_type IN ('stock_added', 'stock_deducted', 'stock_reserved', 'reservation_released', 'stock_reset')
  ),
  old_qty NUMERIC(12, 2) NOT NULL,
  new_qty NUMERIC(12, 2) NOT NULL,
  quantity_delta NUMERIC(12, 2) NOT NULL,
  reason TEXT NOT NULL,
  performed_by VARCHAR(160) NOT NULL,
  performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id VARCHAR(120) PRIMARY KEY,
  entity_type VARCHAR(30) NOT NULL CHECK (
    entity_type IN ('product', 'price', 'inventory', 'supplier', 'user', 'security')
  ),
  entity_id VARCHAR(120) NOT NULL,
  entity_name VARCHAR(240) NOT NULL,
  operation_type VARCHAR(40) NOT NULL,
  field_changed VARCHAR(100),
  old_value TEXT,
  new_value TEXT,
  reason TEXT,
  performed_by VARCHAR(160) NOT NULL,
  performed_by_role VARCHAR(40),
  status VARCHAR(20) NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_supplier_id ON products(supplier_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_price_audit_product_time ON price_audit_logs(product_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_audit_product_time ON inventory_audit_logs(product_id, performed_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_time ON audit_logs(entity_type, created_at DESC);
