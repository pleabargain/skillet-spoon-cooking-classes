# Skillet & Spoon — cooking classes with a Blood admin engine

Live app: <https://skillet-and-spoon-cooking-classes-0oiju2.freebuff.site>

A WebAssembly application with two views:

- **Classes** — a storefront that shows eight cooking classes across six cuisines.
- **Admin window** — a back-office calculator that estimates profit, break-even
  participants, ingredient cost, estimated ingredient cost, marketing cost, the
  time needed to fill a class, how many pieces of promotion material a dense
  commercial market needs, and profit per owner hour after counting prep,
  teaching, marketing and clean-up time.

All class data and every calculation live in the Blood package in this repo.
The browser loads the compiled `site/blood.wasm` module and calls its exported
functions; no calculation is written in JavaScript.

## Blood package

```
package.blood      package manifest and FFI export names
src/model.blood    class catalog, ingredients, venue and marketing parameters
src/engine.blood   formulas, tests, and the three WebAssembly exports
```

### WebAssembly exports

| Export | Inputs | Output |
| --- | --- | --- |
| `catalog_json` | output buffer | JSON array of public classes |
| `admin_overview_json` | output buffer | JSON rows for every class at full capacity |
| `estimate_json` | class id, participants, ticket cents, market density (bp), output buffer | JSON estimate for one class |

Every export writes UTF-8 JSON into a caller buffer allocated with
`blood_alloc(size, 16)` and returns the byte count. Free the buffer with
`blood_free(ptr, size)`.

### Formulas (all integer cents and basis points)

- **Ingredient cost per participant**: for each ingredient,
  `ceil(qty * pack_cents / pack_qty)`, summed.
- **Ingredient cost**: `per_head * participants + pantry_cents`.
- **Estimated ingredient cost**:
  `ceil(ingredient_cost * (10000 + waste_bp + price_swing_bp) / 10000)`.
- **Venue cost**: `venue_fixed_cents + venue_per_head_cents * participants`.
- **Marketing plan for N participants**:
  - leads = `ceil(N * 10000 / lead_to_booking_bp)`
  - clicks = `ceil(leads * 10000 / click_to_lead_bp)`
  - ad spend = `clicks * ad_cpc_cents`; marketing cost = ad spend + campaign base
  - daily clicks = `daily_reach * click_through_bp / 10000`
  - days to fill = `setup_days + ceil(clicks / daily_clicks)`
- **Promotion pieces**:
  `ceil(leads * touches * density_bp / piece_yield_bp)`, split into flyers
  (35%), posters (10%), social posts (30%) and partner drops (25%).
  `density_bp` is 10000 for a normal market and 20000+ for a dense commercial
  one, so a denser market needs more pieces for the same seats.
- **Profit**: `revenue - (ingredient cost + venue + chef + supplies + marketing)`.
- **Operating break-even**: `ceil(fixed / (ticket - per-head ingredient - venue per head))`.
- **Break-even with marketing**: repeats the operating break-even while
  replacing the fixed cost with `fixed + marketing cost for N`, until `N` stops
  changing. Returns 0 when the ticket does not cover per-seat costs.
- **Owner hours**: each class has `prep_min`, `duration_min` (teaching) and
  `clean_min`. Marketing minutes are
  `days_to_fill * market_min_per_day + market_setup_min`. Total owner minutes
  are the sum of prep, teaching, marketing and clean-up.
- **Profit per owner hour**: `profit * 60 / total_owner_minutes` (estimated
  profit and revenue per hour use the same divisor).

## Build

Needs Blood 0.0.26+, Clang 18+ and `wasm-ld` (see
<https://github.com/anomalyco/blood>).

```sh
blood test
blood check
blood lint
blood build cookcalc --emit cdylib --target wasm32-unknown-unknown -o site/blood.wasm
```

Or run `scripts/build-wasm.sh`. The GitHub Actions workflow in
`.github/workflows/build-wasm.yml` runs the same steps, uploads the built
`blood.wasm` artifact, and commits `site/blood.wasm` and the class photos back
to `main` when they change, so the repository runs on its own.

## Site

- `site/` — `index.html`, `styles.css`, `app.js`, built `blood.wasm` and class photos in `img/`.
- `worker.js` — Cloudflare Worker that serves the assets.
- `deploy.json` — Sites deploy manifest.

The Pasta, Bread and Chocolate cards do not have photos and use styled
fallbacks.

Live site: hosted on Freebuff Sites. Site id: `d5d974be-8d81-4d83-8cf0-57150c0a37ea`
(saved in `site-id.txt`).
