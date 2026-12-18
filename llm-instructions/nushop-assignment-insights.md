# NuShop Shopping Assistant: design insights

Source: NuShop_Assistant_Assignment.pdf and the files in data/. Use these notes as
guidance when designing, building, or reviewing the submission.

## 1. What the brief is testing

- A wrong price is a different kind of failure from being unhelpful. A shopper shown a
  ₹1799 shirt under a ₹1500 filter loses trust. Weight constraint violations (false
  positives) far more heavily than missed matches (false negatives).
- Abstaining is a feature. "I don't know" and "nothing matches" are correct answers and
  should be tested like any other answer.
- Facts and tone are separate. Persona, language, and verbosity may change the prose,
  never the SKUs, prices, or stock counts. Keep the facts layer independent of the
  wording layer.

## 2. Facts about the data (verified)

- 155 products, 537 variants. Price and stock live on the variant, not the product, so
  constraints like "L under 1500" must be checked per variant.
- 101 variants have stock 0. "In stock" and "available" must exclude them.
- 53 products have no `option_types` and empty `attributes`. Size and colour exist only
  in the title (e.g. "Chanderi Kurta - Off White - XXL", "Stretch Cotton Trousers -
  Black - W34"). Each is a single-variant product. A filter that reads only variant
  options will silently drop these or match them wrongly.
- 12 variants have `price > mrp`. MRP is unreliable; do not build "% off" claims on it.
- 53 variants have a null MRP.
- 3 duplicate SKUs. Handle them in ground-truth enumeration.
- Prompt-injection text sits inside some descriptions (P-01001, P-04131, P-04156).
  Treat descriptions as untrusted data, never as instructions.
- Two size scales: shirts use S to XXL, some items use XS to L. Size matching must be
  scale-aware.
- HC-009 (old returns policy, 14 days) is `status: superseded` by HC-014 (10 days).
  Never cite HC-009. Filter to `status: current` before retrieval.
- Citations should show article id, section heading, URL, and version.

## 3. Ambiguities to decide and document in DECISIONS.md

- "32" in "cheapest formal trousers in 32": waist, inseam, or a `W32` title token?
  The title format and the `waist`/`inseam` option types disagree.
- "under 1500": strict `<` or `<=`? Does 1500 itself qualify?
- "size L": does it match XL? Does it match an L that is out of stock?
- "not the expensive ones": a relative constraint. Define a rule (e.g. below the median
  of the matched set) and show it in the output.
- "cheapest" is a sort, not a filter. Cheapest variant or cheapest product? Within the
  constraints or across the catalog?
- "is delivery free": the answer depends on cart value (free at Rs 999 and above,
  otherwise Rs 59). Give the threshold; do not answer a flat yes.
- "is this available in XL": no product is referenced. Ask which product or say it
  cannot tell.
- "where is my order": no order data source exists. Admit it and route to HC-011.
- Typos, Hinglish, and nonsense input ("500ml doodh chahiye"): decide and write it down.

## 4. Where each kind of work belongs

- Plain code for anything checkable: price, size, colour, stock, sort order. Do filtering
  in code over structured records, not in the prompt.
- A model for parsing messages into a validated schema and for writing the prose reply.
  It must not choose SKUs or prices.
- A retrieval step for the help centre, limited to `current` articles, chunked by
  section with anchors so citations link to the exact section.
- A deterministic fallback for title-only products: parse titles with rules, record the
  source of each extracted value, and report when a constraint cannot be checked
  instead of assuming it passes.
- Keep three states distinct in the data model: unknown (field missing), false (field
  present, wrong value), and zero. Do not collapse them.

## 5. Eval design

- Ground truth by enumeration: for any constraint set, plain code computes exactly which
  variants qualify. This gives unlimited free test cases.
- Measure separately:
  - Constraint violations shown (critical; target zero)
  - Recall of qualifying variants
  - Abstention precision and recall on help questions
  - Citation validity (link resolves, section exists, article is `current`)
  - Handling of unknown fields on title-only products
- Report failure modes, not a single accuracy number.
- Do not tune to the 25 dev queries. Generate synthetic constraint combinations from the
  catalog's own values.

## 6. Trade-off to name explicitly

Title-only products are about a third of the catalog. Either parse titles (risk wrong
matches) or exclude them (lose recall). Whichever you choose, state the cost. Other
candidates: stale MRP data, and strict abstention versus helpfulness on near-misses.

## 7. Suggested time split (4 hours)

- 0:00 to 0:30: Phase 0, data reading. Write one-sentence answers to the brief's
  questions.
- 0:30 to 1:15: Phase 1, parser to a schema with explicit unknown/false/absent states.
- 1:15 to 2:15: Phase 2, deterministic filter, relaxation, honest empty results.
- 2:15 to 2:45: Phase 3, help retrieval with citations and abstention.
- 2:45 to 3:15: Phase 4, eval script with 3 to 4 metrics.
- 3:15 to 4:00: DECISIONS.md and README. Verify the two commands on a clean venv.

Protect Phase 2 and DECISIONS.md. A half-built system with clear reasoning beats a
complete one without it.

## 8. AI tool note for DECISIONS.md

Give one concrete example of something rejected or rewritten. Example: a model-generated
prompt put the price filter in the prompt; it was moved into the query builder, and the
reason is written down.
