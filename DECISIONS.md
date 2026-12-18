# NuShop Shopping Assistant — Design Decisions

## 1. Assumptions

Every ambiguous product decision was resolved explicitly so behaviour is predictable and testable:

- **Variant-level constraint checking & stock > 0 by default:** Price and stock live on the variant (`537` variants across `155` products), not the product. Every stated constraint (size, colour, waist, inseam, price, stock) is evaluated on the exact purchasable variant. Variants with `stock === 0` (`101` in the catalog) are excluded by default unless a shopper explicitly asks to include out-of-stock items.
- **Inclusive price bounds (`<=` / `>=`):** `"under 1500"` is treated as `price <= 1500` so a ₹1,500 item is not unexpectedly excluded.
- **Strict size matching:** `"size L"` matches only `size === "L"` (never silently widening to `XL` or `M`), and is scale-aware across shirt/kurta alpha scales (`XXS`–`XXL`) and trouser waist/inseam scales.
- **Bare trouser numbers default to waist:** In `"cheapest formal trousers in 32"`, `32` is interpreted as `waist = 32` (since waist is the primary sizing axis and title-only trousers encode `W32` with no inseam). Explicit `"inseam 32"` targets `inseam`.
- **Relative price (`"not the expensive ones"`):** Computed deterministically as `price <= median(matched_in_stock_variants)` and surfaced explicitly to the shopper in `UNDERSTOOD AS` (e.g. `price ≤ 1299 (below median)`).
- **`"cheapest"` is a sort, not a filter:** It sorts qualifying variants by `price` ascending within the shopper's active constraints rather than returning a single global minimum.
- **Negations & moods (`"not too flashy"`, `"not embroidered"`):** Mapped to explicit exclusion keys (`embellishment:sequin`, `embellishment:beaded`, `work:embroidered`).
- **MRP is untrusted:** `12` variants have `price >= mrp` and `53` have `mrp: null`. Invalid MRPs are nulled out at indexing time (`mrp_valid: false`) and never used to invent `"% off"` claims.
- **Three distinct states (`unknown` vs `false` vs `0`):** A missing attribute on a title-only product is `null` (`unknown`), distinct from an explicit negative value (`false`) or zero stock (`0`). Unknown fields never silently pass a positive constraint.
- **Help centre precedence:** Only articles with `status: current` are indexed. `HC-009` (`status: superseded` by `HC-014`) is stripped at build time and re-checked at query time so it can never be cited.
- **Out-of-scope, dangling, and non-catalog queries:** `"is this available in XL"` without a prior product asks which item the shopper means; `"where is my order"` admits there is no live order-tracking source and routes to `HC-011` (`nushop.in/help/contact`); `"500ml doodh chahiye"` politely explains NuShop only sells clothing. Typos and free-form Hinglish product queries are deliberately not fuzzy-matched in deterministic mode to avoid false-positive constraint violations (see *Where it breaks*).

---

## 2. How It Works

```
Shopper Message (+ optional previousState)
        │
        ▼
[1] intentClassifierMiddleware  ──►  route: product_search | help_centre | unknown
        │
        ├── product_search ──► searchWithTrend(query, mode='query')
        │                           │
        │                           ▼
        │                      productCatalogTool.js (over backend/data/product_catalog.json)
        │                      • Deterministic exact filtering + relative-price median + sort
        │                      • Pagination (10 per page)
        │                      • If 0 matches: honest callout + single-constraint relaxation
        │
        ├── help_centre ────► helpCenterTool.js (over backend/data/help_center.json)
        │                      • Strictly status='current' sections (HC-009 excluded)
        │                      • Explicit abstention rules (international shipping, live tracking, complaints)
        │                      • Returns clickable section URL + version + last_updated, or HC-UNKNOWN
        │
        └── unknown ────────► Guardrail reply (greeting / missing product ref / out-of-catalog)
        │
        ▼
[2] Facts Layer (invariant)  +  Wording Layer (assistant_config.yaml + optional llmClient.js)
        │
        ▼
Structured JSON Response (Express /api/message, CLI, React UI, Eval)
```

- **Build-time data scripts** (`backend/scripts/processCatalog.js` and `processHelpCenter.js`) derive `product_catalog.json` and `help_center.json` from the untouched `data/` files, stripping prompt-injection text (`P-01001`, `P-04131`, `P-04156`), disambiguating the `3` duplicate SKUs via `variant_id = product_id::sku`, and chunking current help articles by `##` heading with clickable anchors.
- **Shared `searchWithTrend` function** (`backend/src/lib/searchWithTrend.js`) generates canonical `search_key` arrays at index time AND parses shopper messages at query time so index tokens and query tokens cannot drift.
- **Dynamic configuration** (`assistant_config.yaml`) is re-read via `mtime` check on every request. Persona, language (`en`/`hi`/`hinglish`), verbosity, pagination size, and UI history limit (`max_history_messages: 3`) change without code edits, while SKUs, prices, stock, and citations remain strictly invariant.

---

## 3. Why Each Part Is Built the Way It Is

| Component | Machinery Used | Why this — and what was rejected |
|---|---|---|
| **Product filtering, price/stock checks, sorting, pagination** | Plain deterministic code over `product_catalog.json` | A wrong price or out-of-stock variant breaks customer trust (Founder Rule #1). Putting filtering inside an LLM prompt or vector search risks silent constraint violations and hallucinated prices. |
| **Title-only product enrichment (53 products)** | Rule-based title parser with provenance tracking (`field_sources`) | Structured `option_types` are empty on 34% of products. Deterministic parsing recovers category, colour, size/waist, and material without LLM hallucination, while leaving unstated fields (`inseam`, `occasion`, `sleeve`) explicitly `null`. |
| **Help centre retrieval & citations** | Section-chunked keyword + topic scorer over `status: current` JSON + explicit abstention guardrails | With 11 active articles (22 sections), deterministic section retrieval is sub-millisecond, offline-safe, and guarantees 100% valid section anchors and zero `HC-009` leaks. Heavy vector DBs add latency and blur abstention thresholds for 22 small chunks. |
| **Wording / persona adaptation** | Separate wording layer (`messageService.js`) with optional OpenAI-compatible `llmClient.js` | Keeps facts completely isolated from tone/language. Swapping models (`LLM_MODEL`, `LLM_BASE_URL`) requires only an env var change, and if no key is set the system still runs deterministically with zero external dependency. |

---

## 4. Trade-offs

1. **Title-only products: rule-based parsing vs excluding them (the trade-off I am least happy about).**
   Fifty-three products (~34% of the catalog) have empty `attributes` and `option_types`. Excluding them would silently drop a third of the store; parsing their titles recovers recall on colour, size, waist, and material, *but* they still have `null` for `occasion`, `sleeve`, `fit`, and `inseam`. As a result, a query like `"formal trousers waist 32"` cannot include a title-only trouser whose title doesn't state `"formal"`. We chose **honest unknown-over-guessing** (never assume a missing attribute passes), accepting lower recall on structured-only attributes in exchange for zero false positives.
2. **Deterministic query parsing vs always-on LLM parsing.**
   Deterministic parsing via `searchWithTrend` gives sub-millisecond latency, $0 cost, and 0% hallucination on clean English queries, but handles spelling typos (`"shrit"`, `"trusers"`) and free-form conversational phrasing (`"something breathable for humid Mumbai summers"`) poorly unless an LLM parser is enabled in front of it.
3. **Showing relaxed alternatives on zero exact matches.**
   Strictly showing an empty screen is safe, but unhelpful. We return `products: []` (zero exact matches), display an explicit amber warning naming why no variant qualified, and present clearly separated `relaxed` alternatives stating which constraint was dropped.

---

## 5. Where It Breaks & What to Monitor

- **Known failure modes:**
  1. **Typos & unseen synonyms** (e.g. `"kurtaa"`, `"maroonish"`, `"under 1.5k"`) are missed by exact regex/alias tables and can fall through to `unknown` or drop a constraint.
  2. **Semantic / vibe queries** without explicit catalog tags (e.g. `"office appropriate for summer heat"`) cannot be resolved purely by `searchWithTrend` keyword rules.
  3. **Title-only products with structured-only filters** (`occasion`, `sleeve`, `inseam`, `fit`) have 0% recall because those fields are genuinely absent from the source catalog.
  4. **Multi-turn resets** when a shopper switches topics subtly without a new category keyword can occasionally carry an unwanted prior constraint.
- **What to monitor in production:**
  - **Zero-result rate** by category/constraint (catches parser blind spots and catalog gaps).
  - **Constraint-violation audit** (automated post-filter assertion that every returned variant satisfies every parsed constraint — alert immediately if `> 0`).
  - **`unknown` route rate & help abstention rate** (spikes reveal missing help articles or new shopper vocabulary).
  - **Click-through on relaxed alternatives vs exact matches** and **p95 latency / LLM fallback rate**.

---

## 6. Next Two Weeks (Priority Order)

1. **LLM structured-extraction parser with strict JSON schema validation** (behind `llmClient.js`) *in front of* the deterministic filter: handles typos, `"1.5k"`, Hinglish product queries, and vibe-to-attribute mapping while keeping 100% of filtering in plain code.
2. **Offline catalog enrichment pipeline** (human-reviewed) to backfill missing `attributes` (`occasion`, `fit`, `sleeve`) on the 53 title-only products, eliminating the biggest recall gap.
3. **Hybrid semantic + lexical retrieval for Help Centre** (cached local embeddings + calibrated abstention threshold) so paraphrased policy questions still hit the right section as ops grows the help centre beyond 11 articles.
4. **Expanded adversarial & regression eval gate in CI** covering typos, multi-constraint edge cases, and paraphrases of unanswerable help questions.

---

## Note on AI Tool Use

Built with Cursor (AI coding agent) for scaffolding the Express routes, React UI components, catalog/help preprocessors, and evaluation harness. One concrete change rejected and rewritten: the initial help-centre topic detector placed `delivery_timelines` (matching the word `dispatch`) above `cancel_order`, which caused `"can I cancel my order before dispatch"` to cite `HC-002` (Delivery timelines) instead of `HC-004` (Cancelling an order). Our evaluation script caught this immediately (`11/12` topic accuracy), and we reordered topic precedence so explicit cancellation intent always takes priority over generic dispatch terms, verified by re-running `npm run eval`.
