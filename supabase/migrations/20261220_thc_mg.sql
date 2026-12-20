-- THC in milligrams, for products where a percentage doesn't fit (edibles, tinctures,
-- capsules). The app requires THC % or THC mg on every product saved or imported from now
-- on. That rule is not a database constraint on purpose: older products without THC must
-- still sell, and place_order updates their stock.
-- Additive only. Run this in the Supabase SQL editor BEFORE deploying the code that uses it.

alter table products add column if not exists thc_mg numeric(10, 2)
  check (thc_mg is null or (thc_mg >= 0 and thc_mg < 100000));

comment on column products.thc_mg is 'Total THC per package/unit in mg; app requires this or thc_percentage';
