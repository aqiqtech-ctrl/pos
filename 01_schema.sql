-- =====================================================================
--  Aqiq Tech POS  —  01_schema.sql
--  Multi-tenant cloud POS. Every business-owned row carries business_id.
--  Run order: 01_schema.sql -> 02_logic.sql -> 03_security.sql -> 04_sample_data.sql
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Businesses & people ----------------------------------------

create table public.businesses (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  name_ar       text,
  business_type text not null default 'restaurant'
                check (business_type in ('coffee_shop','restaurant','drive_thru','dine_in','convenience_store','other')),
  currency      text not null default 'SAR',
  -- VAT is configurable at any time; orders keep a snapshot of what applied.
  vat_enabled   boolean not null default true,
  vat_rate      numeric(5,2) not null default 15.00 check (vat_rate >= 0 and vat_rate <= 100),
  vat_mode      text not null default 'inclusive' check (vat_mode in ('inclusive','exclusive')),
  vat_number    text,
  created_at    timestamptz not null default now()
);

create table public.business_members (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        text not null default 'cashier' check (role in ('owner','manager','cashier')),
  full_name   text,
  created_at  timestamptz not null default now(),
  primary key (business_id, user_id)
);

create table public.branches (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null,
  name_ar     text,
  is_main     boolean not null default false,
  phone       text,
  whatsapp    text,
  address     text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);
-- only one main branch per business
create unique index branches_one_main on public.branches(business_id) where is_main;

-- ---------- Menu --------------------------------------------------------

create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null,
  name_ar     text,
  sort_order  int  not null default 0,
  is_active   boolean not null default true
);

create table public.products (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  name        text not null,
  name_ar     text,
  description text,
  price       numeric(10,2) not null default 0 check (price >= 0),
  calories    int check (calories >= 0),
  image_url   text,
  is_combo    boolean not null default false,
  is_active   boolean not null default true,
  show_on_emenu boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);

-- Add-on options the owner manages (tomato, onion, jalapeño ...). Free by default.
create table public.addon_options (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null,
  name_ar     text,
  price       numeric(10,2) not null default 0 check (price >= 0),
  is_active   boolean not null default true
);

-- Which add-ons a product offers (optional per-product price)
create table public.product_addons (
  business_id    uuid not null references public.businesses(id) on delete cascade,
  product_id     uuid not null references public.products(id) on delete cascade,
  addon_id       uuid not null references public.addon_options(id) on delete cascade,
  price_override numeric(10,2) check (price_override >= 0),
  primary key (product_id, addon_id)
);

-- A combo is a product (is_combo = true) built from other products
create table public.combo_items (
  business_id      uuid not null references public.businesses(id) on delete cascade,
  combo_product_id uuid not null references public.products(id) on delete cascade,
  item_product_id  uuid not null references public.products(id) on delete restrict,
  qty              numeric(10,2) not null default 1 check (qty > 0),
  primary key (combo_product_id, item_product_id),
  check (combo_product_id <> item_product_id)
);

-- ---------- Inventory & suppliers --------------------------------------

create table public.inventory_items (
  id                  uuid primary key default gen_random_uuid(),
  business_id         uuid not null references public.businesses(id) on delete cascade,
  name                text not null,          -- e.g. French fries
  name_ar             text,
  brand               text,                   -- e.g. Americana, Sunbulah
  unit                text not null default 'pcs',  -- pcs, kg, box, bag ...
  low_stock_threshold numeric(12,3) not null default 0,  -- alert the cashier at or below this
  is_active           boolean not null default true
);

-- Stock on hand per branch
create table public.branch_stock (
  business_id       uuid not null references public.businesses(id) on delete cascade,
  branch_id         uuid not null references public.branches(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  qty               numeric(12,3) not null default 0,
  updated_at        timestamptz not null default now(),
  primary key (branch_id, inventory_item_id)
);

-- What one unit of a product uses from inventory (1 burger = 1 bun + 1 patty ...)
create table public.recipes (
  business_id       uuid not null references public.businesses(id) on delete cascade,
  product_id        uuid not null references public.products(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  qty               numeric(12,3) not null check (qty > 0),
  primary key (product_id, inventory_item_id)
);

-- Optional: what an add-on uses from inventory (extra cheese = 1 slice)
create table public.addon_recipes (
  business_id       uuid not null references public.businesses(id) on delete cascade,
  addon_id          uuid not null references public.addon_options(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  qty               numeric(12,3) not null check (qty > 0),
  primary key (addon_id, inventory_item_id)
);

-- Every stock change, for audit (purchase, sale, manual adjustment)
create table public.stock_movements (
  id                bigint generated always as identity primary key,
  business_id       uuid not null references public.businesses(id) on delete cascade,
  branch_id         uuid not null references public.branches(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  qty_change        numeric(12,3) not null,
  reason            text not null check (reason in ('purchase','sale','adjustment','waste','void')),
  ref_id            uuid,
  created_by        uuid,
  created_at        timestamptz not null default now()
);

create table public.suppliers (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null,
  phone       text,
  vat_number  text,
  notes       text,
  is_active   boolean not null default true
);

-- Purchase invoice from a supplier, per branch, with how it was paid
create table public.purchases (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses(id) on delete cascade,
  branch_id      uuid not null references public.branches(id) on delete restrict,
  supplier_id    uuid references public.suppliers(id) on delete set null,
  invoice_no     text,
  purchase_date  date not null default current_date,
  total          numeric(12,2) not null default 0,   -- kept in sync from lines by trigger
  paid_amount    numeric(12,2) not null default 0 check (paid_amount >= 0),
  payment_method text not null default 'cash' check (payment_method in ('cash','bank_transfer','card','credit','mixed')),
  payment_status text generated always as (
                   case when paid_amount <= 0 then 'unpaid'
                        when paid_amount < total then 'partial'
                        else 'paid' end) stored,
  notes          text,
  created_by     uuid,
  created_at     timestamptz not null default now()
);

create table public.purchase_lines (
  id                uuid primary key default gen_random_uuid(),
  business_id       uuid not null references public.businesses(id) on delete cascade,
  purchase_id       uuid not null references public.purchases(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  qty               numeric(12,3) not null check (qty > 0),
  unit_cost         numeric(12,2) not null default 0 check (unit_cost >= 0),
  line_total        numeric(12,2) generated always as (round(qty * unit_cost, 2)) stored
);

-- ---------- Sales -------------------------------------------------------

create table public.customers (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text,
  phone       text,
  created_at  timestamptz not null default now(),
  unique (business_id, phone)
);

create table public.shifts (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references public.businesses(id) on delete cascade,
  branch_id     uuid not null references public.branches(id) on delete restrict,
  cashier_id    uuid not null references auth.users(id),
  opened_at     timestamptz not null default now(),
  opening_cash  numeric(12,2) not null default 0,
  closed_at     timestamptz,
  closing_cash  numeric(12,2),
  expected_cash numeric(12,2),     -- filled by close_shift()
  notes         text
);
-- a cashier can have only one open shift at a time
create unique index shifts_one_open on public.shifts(cashier_id) where closed_at is null;

-- per-branch daily order counter (order numbers restart every day)
create table public.order_counters (
  branch_id  uuid not null references public.branches(id) on delete cascade,
  day        date not null,
  last_no    int  not null default 0,
  primary key (branch_id, day)
);

create table public.orders (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses(id) on delete cascade,
  branch_id      uuid not null references public.branches(id) on delete restrict,
  shift_id       uuid references public.shifts(id) on delete set null,
  order_no       int  not null,
  order_type     text not null default 'takeaway'
                 check (order_type in ('dine_in','takeaway','drive_thru','pickup','delivery')),
  channel        text not null default 'pos' check (channel in ('pos','emenu','keeta','hungerstation','whatsapp')),
  customer_id    uuid references public.customers(id) on delete set null,
  status         text not null default 'paid' check (status in ('open','paid','void')),
  -- VAT snapshot at time of sale
  vat_enabled    boolean not null,
  vat_rate       numeric(5,2) not null,
  vat_mode       text not null,
  subtotal       numeric(12,2) not null,   -- before VAT
  vat_amount     numeric(12,2) not null,
  total          numeric(12,2) not null,   -- what the customer pays
  payment_method text not null default 'cash' check (payment_method in ('cash','card','mixed','online')),
  cash_amount    numeric(12,2) not null default 0,
  card_amount    numeric(12,2) not null default 0,
  note           text,
  created_by     uuid,
  created_at     timestamptz not null default now(),
  voided_at      timestamptz,
  voided_by      uuid
);
create index orders_branch_day on public.orders(branch_id, created_at);

create table public.order_lines (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  order_id    uuid not null references public.orders(id) on delete cascade,
  product_id  uuid references public.products(id) on delete set null,
  name        text not null,          -- snapshot
  name_ar     text,
  qty         numeric(10,2) not null check (qty > 0),
  unit_price  numeric(10,2) not null, -- product price + add-ons, as charged
  line_total  numeric(12,2) not null,
  note        text
);

create table public.order_line_addons (
  business_id   uuid not null references public.businesses(id) on delete cascade,
  order_line_id uuid not null references public.order_lines(id) on delete cascade,
  addon_id      uuid references public.addon_options(id) on delete set null,
  name          text not null,
  name_ar       text,
  price         numeric(10,2) not null default 0
);

-- helpful indexes for the business_id lookups RLS does on every query
create index on public.branches(business_id);
create index on public.categories(business_id);
create index on public.products(business_id);
create index on public.addon_options(business_id);
create index on public.inventory_items(business_id);
create index on public.suppliers(business_id);
create index on public.purchases(business_id, purchase_date);
create index on public.purchase_lines(purchase_id);
create index on public.order_lines(order_id);
create index on public.order_line_addons(order_line_id);
create index on public.stock_movements(branch_id, inventory_item_id, created_at);
