# Aqiq Tech POS — v0.1

Cloud POS (multi-business, multi-branch) built on Supabase + plain HTML/CSS/JS.

## Repo layout
```
db/01_schema.sql       tables
db/02_logic.sql        functions & triggers (orders, VAT, stock, shifts, reports)
db/03_security.sql     row level security + function permissions
db/04_sample_data.sql  load_sample_menu() for testing
app/index.html         cashier screen
app/style.css
app/config.js          your Supabase URL + publishable key
app/app.js
```

## Setup
1. Create the Supabase project on the Aqiq Tech account (region: Middle East / Bahrain or Europe for lower latency).
2. SQL Editor → run `01`, `02`, `03`, `04` in that order.
3. Authentication → Providers → Email: on. For quick testing you can turn off "Confirm email".
4. Project Settings → API → copy the URL and publishable (anon) key into `app/config.js`.
5. Push to GitHub and deploy `app/` (Vercel, or upload to a Hostinger subdomain such as pos.aqiqtech.com).
6. Open the site → Create account → Set up your business (tick "Load a sample menu") → Open shift → sell.

## What's in v0.1
- Sign-up creates a business + main branch; owner role
- VAT on/off, rate and included/added — changeable any time; every order keeps a snapshot
- Menu: categories, products (Arabic name, calories, image), add-ons (free or priced), combos
- Cashier: shift open/close with cash count and difference, order types, cash / card / cash+card, change, 80mm receipt print
- Stock: recipes deduct inventory per sale (combos and add-ons included), purchases add stock, void puts it back
- Low-stock alerts to the cashier; reorder suggestions (`reorder_suggestions`); sales summary (`sales_summary`)
- Supplier purchases with paid / partial / unpaid status

## Next
Back office (menu, add-ons, combos, inventory, suppliers, purchases, staff invites), reports page with Excel/PDF export, offers, e-menu.
