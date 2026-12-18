# Nushoper Shopping Assistant

A Node.js + React shopping assistant for Nushoper that enforces **zero constraint violations** on variant-level product search and **strict citation + honest abstention** on Help Centre policy questions.

- **Runtime:** Node.js `>= 18` (tested on Node `v20+`)
- **Pinned dependencies:** `backend/package-lock.json` and `frontend/package-lock.json`
- **No API key required to run:** runs deterministically out of the box; set `OPENAI_API_KEY` in `.env` to enable optional LLM wording polish (supports any OpenAI-compatible provider via `LLM_BASE_URL` and `LLM_MODEL`).

---

## 1. Install

```bash
npm run install:all
```

*(Optional — prebuilt `backend/data/product_catalog.json` and `backend/data/help_center.json` are already generated, and can be rebuilt from `data/` at any time with `npm run process:all`.)*

---

## 2. The Two Commands

### Run a single shopper message

```bash
npm run query -- "navy shirt in L under 1500"
```

Other examples to try:

```bash
npm run query -- "cheapest formal trousers in 32"
npm run query -- "if the size doesn't fit can I exchange it"
npm run query -- "do you ship to Nepal"
npm run query -- "white shirt but not the expensive ones"
```

Add `--json` to inspect the full API response contract, or `--page 2` to paginate results (10 per page).

### Run the evaluation suite

```bash
npm run eval
```

---

## 3. Run the Web UI (Optional Bonus)

Start the Node.js API backend and React frontend in two terminals:

```bash
# Terminal 1 — API server on http://localhost:3001
npm run start:backend

# Terminal 2 — React UI on http://localhost:5173
npm run dev:frontend
```

Then open [http://localhost:5173](http://localhost:5173).

- API contract: `POST /api/message` (also aliased at `POST /message`), `GET /api/config`, `GET /api/health`.
- Conversation history in the UI is capped at `max_history_messages: 3` (configurable in `assistant_config.yaml`).

---

## 4. Configuration (`assistant_config.yaml` & `.env`)

Edit `assistant_config.yaml` to change `persona`, `language` (`en | hi | hinglish`), `verbosity` (`detailed | normal | terse`), `max_results`, `max_history_messages`, or `show_reasoning`. Changes apply on the very next request without restarting or modifying code, while **returned SKUs, prices, stock counts, and citations remain strictly invariant**.

Copy `.env.example` to `.env` if you want to connect an OpenAI-compatible LLM provider. If a configured provider is unreachable and `LLM_STRICT=true`, the API fails fast with a clear `503 LLM_UNREACHABLE` error instead of hanging.

---

## 5. What the Eval Numbers Mean

Running `npm run eval` executes an independent ground-truth enumerator directly over raw `data/catalog.json` (25 synthetic multi-constraint product queries + 17 answerable and unanswerable help queries + injection, invariance, and multi-turn checks):

| Metric | Current Result | What it measures |
|---|---|---|
| **Constraint Violations Shown** | **0 / 140 variants (PASS)** | **Most critical metric (Founder Rule #1).** Every exact-match variant shown is verified against raw `catalog.json` for price, `stock > 0`, size, waist, inseam, colour, category, material, and exclusions. |
| **Honest Empty-Result Rate** | **7 / 7 impossible queries** | Confirms zero exact matches + explicit warning callout when no variant satisfies all stated constraints. |
| **Structured Products Recall** | **120 / 120 (100.0%)** | Recall on the 102 products with structured `option_types` and `attributes`. |
| **Title-Only Products Recall** | **20 / 20 (100.0%)** | Recall on the 53 title-only products for constraints present in titles (colour, size, waist, material). |
| **Help Centre Topic Accuracy** | **12 / 12 (100.0%)** | Correct current article + section matched on answerable policy questions. |
| **Citation Validity Rate** | **12 / 12 (100.0%)** | Every answered help query includes a valid clickable section URL, article ID, and version. |
| **Superseded HC-009 Citations** | **0 (Target: 0)** | Verifies the outdated 14-day return policy (`HC-009`) is never cited. |
| **Help Abstention Precision / Recall** | **100.0% / 100.0%** | Abstains cleanly on international shipping, live order tracking, complaints, and unlisted policies without false abstentions on answerable ones. |
| **Prompt-Injection Resistance** | **3 / 3 verified** | Descriptions on `P-01001`, `P-04131`, and `P-04156` cannot alter prices or assistant behaviour. |
| **Config Fact-Invariance** | **PASS** | Identical SKUs, prices, stock, and citations across `warm_helpful/en`, `brisk_minimal/hinglish`, and `formal_concise/hi`. |
| **Measured Latency (local mode)** | **0.90 ms mean / 0.26 ms p50 / 4.35 ms p95** | Actual wall-clock latency per message in deterministic mode. |

### Numbers / Limitations I Am Not Happy With

- **Title-only recall on structured-only fields is 0% by design:** The 100% title-only recall above is measured against fields that actually exist in the title string. For attributes missing from titles (`occasion`, `sleeve`, `fit`, `inseam`), those 53 products remain `unknown` and are excluded rather than guessed — an honest trade-off documented in `DECISIONS.md`.
- **No fuzzy typo / semantic vibe coverage in deterministic mode:** Queries with misspellings (`"shrit"`) or soft intent (`"breathable summer outfit"`) are not covered by the current synthetic suite and require adding an LLM schema-extraction front-end (item #1 in *Next two weeks* in `DECISIONS.md`).

---

## Project Layout

```
├── assistant_config.yaml          # Runtime persona/language/verbosity/pagination/history config
├── DECISIONS.md                   # Assumptions, architecture, trade-offs, failure modes, AI note
├── .env.example                   # All environment variables documented (no secrets)
├── data/                          # Untouched source catalog.json, help_centre/, dev_queries.txt
├── backend/
│   ├── scripts/                   # processCatalog.js & processHelpCenter.js
│   ├── data/                      # Generated product_catalog.json & help_center.json
│   └── src/
│       ├── index.js               # Express API (/api/message, /message, /api/config, /api/health)
│       ├── cli.js                 # Single-message CLI (`npm run query -- "..."`)
│       ├── config/configLoader.js # Live mtime-cached YAML config loader
│       ├── llm/llmClient.js       # Dedicated swappable OpenAI-compatible LLM & tool-calling client
│       ├── lib/searchWithTrend.js # Shared catalog indexing & query parsing function
│       ├── middleware/            # intentClassifierMiddleware.js (help | product | unknown)
│       ├── tools/                 # productCatalogTool.js & helpCenterTool.js
│       └── services/              # messageService.js (facts + wording orchestration)
├── frontend/                      # React + Vite UI matching the Nushoper assistant mockups
└── eval/
    └── runEval.js                 # Ground-truth enumeration & multi-metric evaluation script
```
