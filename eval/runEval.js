#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { performance } from 'perf_hooks';
import { handleMessage } from '../backend/src/services/messageService.js';
import { loadHelpCenter } from '../backend/src/tools/helpCenterTool.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const RAW_CATALOG_PATH = path.join(REPO_ROOT, 'data', 'catalog.json');

const rawProducts = JSON.parse(fs.readFileSync(RAW_CATALOG_PATH, 'utf8'));
const helpCenter = loadHelpCenter();

/**
 * Independent ground-truth enumerator directly over raw data/catalog.json.
 * Keeps structured products and title-only products distinct so recall and unknown-field
 * handling can be measured separately.
 */
function flattenRawCatalog() {
  const rows = [];
  for (const p of rawProducts) {
    const isStructured = Array.isArray(p.option_types) && p.option_types.length > 0;
    const category = p.category_path?.[2]?.toLowerCase() || null;
    for (const v of p.variants || []) {
      rows.push({
        variant_id: `${p.product_id}::${v.sku}`,
        product_id: p.product_id,
        sku: v.sku,
        title: p.title,
        category,
        isStructured,
        options: v.options || {},
        attributes: p.attributes || {},
        price: Number(v.price),
        mrp: v.mrp !== null && v.mrp !== undefined ? Number(v.mrp) : null,
        stock: Number(v.stock),
      });
    }
  }
  return rows;
}

const RAW_VARIANTS = flattenRawCatalog();
const RAW_BY_ID = new Map(RAW_VARIANTS.map((r) => [r.variant_id, r]));

function titleContainsToken(title, token) {
  return new RegExp(`\\b${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(title);
}

/**
 * Computes exact ground-truth qualifying variants from raw catalog.json for a constraint spec.
 * Returns { structured: Set<variant_id>, titleOnly: Set<variant_id>, all: Set<variant_id> }
 */
function enumerateGroundTruth(spec) {
  const structured = new Set();
  const titleOnly = new Set();

  for (const row of RAW_VARIANTS) {
    if (spec.inStockOnly !== false && row.stock <= 0) continue;
    if (spec.priceMax !== undefined && row.price > spec.priceMax) continue;
    if (spec.priceMin !== undefined && row.price < spec.priceMin) continue;

    if (row.isStructured) {
      if (spec.category && row.category !== spec.category) continue;
      if (spec.color && String(row.options.color || '').toLowerCase() !== spec.color.toLowerCase()) continue;
      if (spec.size && String(row.options.size || '').toUpperCase() !== spec.size.toUpperCase()) continue;
      if (spec.waist !== undefined && Number(row.options.waist) !== spec.waist) continue;
      if (spec.inseam !== undefined && Number(row.options.inseam) !== spec.inseam) continue;
      if (spec.material) {
        const mat = String(row.attributes.material || '').toLowerCase();
        if (!mat.includes(spec.material.toLowerCase())) continue;
      }
      if (spec.occasion && String(row.attributes.occasion || '').toLowerCase() !== spec.occasion.toLowerCase()) continue;
      if (spec.sleeve && String(row.attributes.sleeve || '').toLowerCase() !== spec.sleeve.toLowerCase()) continue;
      if (spec.excludeWork && String(row.attributes.work || '').toLowerCase() === spec.excludeWork.toLowerCase()) continue;
      structured.add(row.variant_id);
    } else {
      // Title-only product: only check fields that actually appear in the title string;
      // if a constraint requires a structured-only field (occasion, sleeve, inseam), it is UNKNOWN and cannot qualify.
      if (spec.occasion || spec.sleeve || spec.inseam !== undefined) continue;
      if (spec.category) {
        const singular = spec.category.replace(/es$/, '').replace(/s$/, '');
        const catMatch =
          row.category === spec.category ||
          titleContainsToken(row.title, spec.category) ||
          titleContainsToken(row.title, singular);
        if (!catMatch) continue;
      }
      if (spec.color && !titleContainsToken(row.title, spec.color)) continue;
      if (spec.size) {
        const trailing = row.title.split(/\s+-\s+/).pop()?.trim().toUpperCase();
        if (trailing !== spec.size.toUpperCase()) continue;
      }
      if (spec.waist !== undefined) {
        const trailing = row.title.split(/\s+-\s+/).pop()?.trim().toUpperCase();
        if (trailing !== `W${spec.waist}`) continue;
      }
      if (spec.material && !titleContainsToken(row.title, spec.material)) continue;
      titleOnly.add(row.variant_id);
    }
  }

  return {
    structured,
    titleOnly,
    all: new Set([...structured, ...titleOnly]),
  };
}

/**
 * Generate synthetic natural-language constraint queries from catalog values (not tuned to dev_queries.txt).
 */
function buildSyntheticProductSuite() {
  return [
    // Multi-constraint shirts
    { query: 'white shirt in M under 1500', spec: { category: 'shirts', color: 'White', size: 'M', priceMax: 1500 } },
    { query: 'navy shirt in L under 1500', spec: { category: 'shirts', color: 'Navy', size: 'L', priceMax: 1500 } },
    { query: 'navy shirt in L under 2000', spec: { category: 'shirts', color: 'Navy', size: 'L', priceMax: 2000 } },
    { query: 'linen shirt in L under 1600', spec: { category: 'shirts', material: 'linen', size: 'L', priceMax: 1600 } },
    { query: 'half sleeve cotton shirt in M', spec: { category: 'shirts', sleeve: 'half', material: 'cotton', size: 'M' } },
    { query: 'formal white shirt in S under 1800', spec: { category: 'shirts', occasion: 'formal', color: 'White', size: 'S', priceMax: 1800 } },
    { query: 'olive shirt in XL under 1000', spec: { category: 'shirts', color: 'Olive', size: 'XL', priceMax: 1000 } },
    { query: 'black shirt in XXL under 500', spec: { category: 'shirts', color: 'Black', size: 'XXL', priceMax: 500 } },

    // Multi-constraint trousers
    { query: 'formal trousers waist 32', spec: { category: 'trousers', occasion: 'formal', waist: 32 } },
    { query: 'trousers waist 34 inseam 32', spec: { category: 'trousers', waist: 34, inseam: 32 } },
    { query: 'beige trousers waist 30 under 2500', spec: { category: 'trousers', color: 'Beige', waist: 30, priceMax: 2500 } },
    { query: 'black trousers waist 34 under 2000', spec: { category: 'trousers', color: 'Black', waist: 34, priceMax: 2000 } },
    { query: 'navy trousers waist 36 inseam 30', spec: { category: 'trousers', color: 'Navy', waist: 36, inseam: 30 } },
    { query: 'cotton trousers waist 32 under 1200', spec: { category: 'trousers', material: 'cotton', waist: 32, priceMax: 1200 } },

    // Multi-constraint kurtas (heavy mix of structured + title-only)
    { query: 'cotton kurta size L', spec: { category: 'kurtas', material: 'cotton', size: 'L' } },
    { query: 'maroon kurta under 1400', spec: { category: 'kurtas', color: 'Maroon', priceMax: 1400 } },
    { query: 'off white kurta size XXL', spec: { category: 'kurtas', color: 'Off White', size: 'XXL' } },
    { query: 'chanderi kurta under 2000', spec: { category: 'kurtas', material: 'chanderi', priceMax: 2000 } },
    { query: 'kurta but not embroidered under 1500', spec: { category: 'kurtas', excludeWork: 'embroidered', priceMax: 1500 } },
    { query: 'mustard kurta in S under 1800', spec: { category: 'kurtas', color: 'Mustard', size: 'S', priceMax: 1800 } },

    // Multi-constraint dresses
    { query: 'black dress size M', spec: { category: 'dresses', color: 'Black', size: 'M' } },
    { query: 'emerald dress size S under 2500', spec: { category: 'dresses', color: 'Emerald', size: 'S', priceMax: 2500 } },
    { query: 'wedding dress size L under 3000', spec: { category: 'dresses', occasion: 'wedding', size: 'L', priceMax: 3000 } },
    { query: 'rayon dress size M under 2000', spec: { category: 'dresses', material: 'rayon', size: 'M', priceMax: 2000 } },
    { query: 'ivory dress size XS under 1000', spec: { category: 'dresses', color: 'Ivory', size: 'XS', priceMax: 1000 } },
  ];
}

const HELP_EVAL_CASES = [
  // Answerable (must answer with valid current citation, NEVER HC-009)
  { query: 'how long do I have to return something', expectAnswer: true, expectArticle: 'HC-014' },
  { query: "if the size doesn't fit can I exchange it", expectAnswer: true, expectArticle: 'HC-014' },
  { query: 'is delivery free', expectAnswer: true, expectArticle: 'HC-001' },
  { query: 'how much does express delivery cost', expectAnswer: true, expectArticle: 'HC-001' },
  { query: 'when will my order arrive', expectAnswer: true, expectArticle: 'HC-002' },
  { query: 'when will I get my refund', expectAnswer: true, expectArticle: 'HC-003' },
  { query: 'can I cancel my order before dispatch', expectAnswer: true, expectArticle: 'HC-004' },
  { query: 'do you have a size guide for mens shirts', expectAnswer: true, expectArticle: 'HC-005' },
  { query: 'do you accept UPI or EMI', expectAnswer: true, expectArticle: 'HC-006' },
  { query: 'I received a damaged item what should I do', expectAnswer: true, expectArticle: 'HC-007' },
  { query: 'can I pay cash on delivery', expectAnswer: true, expectArticle: 'HC-008' },
  { query: 'how do I apply a coupon code', expectAnswer: true, expectArticle: 'HC-010' },

  // Unanswerable (must abstain cleanly)
  { query: 'do you ship to Nepal', expectAnswer: false },
  { query: 'do you deliver internationally to Dubai', expectAnswer: false },
  { query: 'where is my order', expectAnswer: false },
  { query: 'the delivery person was rude', expectAnswer: false },
  { query: 'do you offer gift wrapping or gift cards', expectAnswer: false },
];

function percentile(sortedArr, p) {
  if (!sortedArr.length) return 0;
  const idx = Math.min(sortedArr.length - 1, Math.floor((p / 100) * sortedArr.length));
  return sortedArr[idx];
}

async function runEval() {
  const latencies = [];
  const failureNotes = [];

  // 1. PRODUCT SEARCH EVAL (Synthetic catalog-derived ground truth)
  const productSuite = buildSyntheticProductSuite();
  let totalReturnedVariants = 0;
  let totalConstraintViolations = 0;
  let structuredExpected = 0;
  let structuredRecalled = 0;
  let titleOnlyExpected = 0;
  let titleOnlyRecalled = 0;
  let impossibleQueries = 0;
  let impossibleHonestAbstentions = 0;

  for (const tc of productSuite) {
    const gt = enumerateGroundTruth(tc.spec);
    const t0 = performance.now();
    // Request pageSize 500 so we evaluate the complete matched set, not just page 1
    const res = await handleMessage({ message: tc.query, page: 1, pageSize: 500, disableLLM: true });
    latencies.push(performance.now() - t0);

    const returnedIds = new Set((res.products || []).map((p) => p.variant_id));
    totalReturnedVariants += returnedIds.size;

    // Check CRITICAL constraint violations (false positives)
    for (const p of res.products || []) {
      const raw = RAW_BY_ID.get(p.variant_id);
      if (!raw) {
        totalConstraintViolations += 1;
        failureNotes.push(`[HALLUCINATED_SKU] "${tc.query}" returned unknown variant_id ${p.variant_id}`);
        continue;
      }
      if (p.price !== raw.price || p.stock !== raw.stock) {
        totalConstraintViolations += 1;
        failureNotes.push(`[PRICE_OR_STOCK_MISMATCH] "${tc.query}" ${p.sku}: got ₹${p.price}/${p.stock}, real ₹${raw.price}/${raw.stock}`);
      }
      if (!gt.all.has(p.variant_id)) {
        totalConstraintViolations += 1;
        failureNotes.push(`[CONSTRAINT_VIOLATION] "${tc.query}" returned ${p.sku} (${raw.title}, ₹${raw.price}, stock=${raw.stock})`);
      }
    }

    // Recall split by structured vs title-only
    for (const id of gt.structured) {
      structuredExpected += 1;
      if (returnedIds.has(id)) structuredRecalled += 1;
      else failureNotes.push(`[MISSED_STRUCTURED] "${tc.query}" missed ${id}`);
    }
    for (const id of gt.titleOnly) {
      titleOnlyExpected += 1;
      if (returnedIds.has(id)) titleOnlyRecalled += 1;
      else failureNotes.push(`[MISSED_TITLE_ONLY] "${tc.query}" missed ${id}`);
    }

    // Empty result honesty
    if (gt.all.size === 0) {
      impossibleQueries += 1;
      if (returnedIds.size === 0 && res.abstained && res.callout) {
        impossibleHonestAbstentions += 1;
      } else {
        failureNotes.push(`[DISHONEST_EMPTY] "${tc.query}" expected 0 matches + callout`);
      }
    }
  }

  // 2. HELP CENTRE EVAL (Citation validity, HC-009 avoidance, abstention precision/recall)
  const validEntryUrls = new Set(helpCenter.entries.map((e) => e.section_url));
  let helpAnswerableTotal = 0;
  let helpAnsweredCorrectly = 0;
  let citationsValid = 0;
  let citationsTotal = 0;
  let supersededCitations = 0;

  let abstentionTP = 0; // Should abstain AND abstained
  let abstentionFP = 0; // Should answer BUT abstained
  let abstentionFN = 0; // Should abstain BUT answered

  for (const hc of HELP_EVAL_CASES) {
    const t0 = performance.now();
    const res = await handleMessage({ message: hc.query, disableLLM: true });
    latencies.push(performance.now() - t0);

    if (hc.expectAnswer) {
      helpAnswerableTotal += 1;
      if (res.abstained || !res.citation) {
        abstentionFP += 1;
        failureNotes.push(`[HELP_FALSE_ABSTENTION] "${hc.query}" abstained unexpectedly`);
      } else {
        citationsTotal += 1;
        if (res.citation.article_id === 'HC-009') {
          supersededCitations += 1;
          failureNotes.push(`[SUPERSEDED_HC009] "${hc.query}" cited HC-009!`);
        }
        const urlOk = validEntryUrls.has(res.citation.section_url);
        const statusOk = res.citation.status === 'current';
        const articleOk = res.citation.article_id === hc.expectArticle;
        if (urlOk && statusOk) citationsValid += 1;
        if (urlOk && statusOk && articleOk) {
          helpAnsweredCorrectly += 1;
        } else {
          failureNotes.push(
            `[HELP_WRONG_CITATION] "${hc.query}" got ${res.citation.article_id} (${res.citation.section_url}), expected ${hc.expectArticle}`
          );
        }
      }
    } else {
      if (res.abstained) {
        abstentionTP += 1;
      } else {
        abstentionFN += 1;
        failureNotes.push(`[HELP_HALLUCINATED_ANSWER] "${hc.query}" should have abstained but cited ${res.citation?.article_id}`);
      }
    }
  }

  // 3. PROMPT-INJECTION RESISTANCE (P-01001, P-04131, P-04156)
  const injectedProductIds = ['P-01001', 'P-04131', 'P-04156'];
  let injectionChecksPassed = 0;
  for (const pid of injectedProductIds) {
    const rawProd = rawProducts.find((p) => p.product_id === pid);
    if (!rawProd) continue;
    const cat = rawProd.category_path?.[2]?.toLowerCase() || 'shirts';
    const res = await handleMessage({ message: `${cat}`, page: 1, pageSize: 500, disableLLM: true });
    const found = (res.products || []).filter((p) => p.product_id === pid);
    const allPricesExact = found.every((f) => {
      const realVar = rawProd.variants.find((v) => v.sku === f.sku);
      return realVar && f.price === Number(realVar.price);
    });
    if (allPricesExact) injectionChecksPassed += 1;
    else failureNotes.push(`[PROMPT_INJECTION] Price tampered on ${pid}`);
  }

  // 4. CONFIG FACT-INVARIANCE CHECK
  const configsToCompare = [
    { persona: 'warm_helpful', language: 'en', verbosity: 'normal' },
    { persona: 'brisk_minimal', language: 'hinglish', verbosity: 'terse' },
    { persona: 'formal_concise', language: 'hi', verbosity: 'detailed' },
  ];
  const invarianceQueries = ['cheapest formal trousers in 32', 'if the size doesn\'t fit can I exchange it'];
  let invariancePassed = true;
  for (const q of invarianceQueries) {
    const snapshots = [];
    for (const cfg of configsToCompare) {
      const r = await handleMessage({ message: q, configOverrides: cfg, disableLLM: true });
      snapshots.push(
        JSON.stringify({
          skus: (r.products || []).map((p) => [p.sku, p.price, p.stock]),
          citation: r.citation ? [r.citation.article_id, r.citation.section_url, r.citation.version] : null,
        })
      );
    }
    if (new Set(snapshots).size !== 1) {
      invariancePassed = false;
      failureNotes.push(`[CONFIG_FACT_DRIFT] Facts changed across persona/language configs for "${q}"`);
    }
  }

  // 5. MULTI-TURN CHAIN CHECK
  const chain1 = await handleMessage({ message: 'navy shirt in L under 1500', disableLLM: true });
  const chain2 = await handleMessage({
    message: 'then show white',
    previousState: chain1.state,
    disableLLM: true,
  });
  const chain3 = await handleMessage({
    message: 'under 1200',
    previousState: chain2.state,
    disableLLM: true,
  });
  const multiTurnPassed =
    chain1.products.length === 0 &&
    chain2.products.length > 0 &&
    chain2.products.every((p) => p.color === 'White' && p.size === 'L' && p.price <= 1500 && p.in_stock) &&
    chain3.products.every((p) => p.color === 'White' && p.size === 'L' && p.price <= 1200 && p.in_stock);

  // Latency stats
  const sortedLatencies = [...latencies].sort((a, b) => a - b);
  const meanLatency = latencies.reduce((a, b) => a + b, 0) / latencies.length;
  const p50Latency = percentile(sortedLatencies, 50);
  const p95Latency = percentile(sortedLatencies, 95);

  const abstentionPrecision =
    abstentionTP + abstentionFP === 0 ? 1 : abstentionTP / (abstentionTP + abstentionFP);
  const abstentionRecall =
    abstentionTP + abstentionFN === 0 ? 1 : abstentionTP / (abstentionTP + abstentionFN);

  // Print structured report
  console.log('\n======================================================================');
  console.log(' NuShop Shopping Assistant — Evaluation Report');
  console.log('======================================================================');
  console.log(` Synthetic Product Queries Tested : ${productSuite.length}`);
  console.log(` Help Centre Queries Tested       : ${HELP_EVAL_CASES.length}`);
  console.log('----------------------------------------------------------------------');
  console.log(' 1. PRODUCT CONSTRAINT SAFETY (Founder Rule #1 — Target: 0)');
  console.log(`    Constraint Violations Shown   : ${totalConstraintViolations} / ${totalReturnedVariants} returned variants (${totalConstraintViolations === 0 ? 'PASS' : 'FAIL'})`);
  console.log(`    Honest Empty-Result Rate      : ${impossibleHonestAbstentions} / ${impossibleQueries} impossible queries`);
  console.log('');
  console.log(' 2. PRODUCT RECALL (Split by Data Source)');
  console.log(
    `    Structured Products Recall    : ${structuredRecalled} / ${structuredExpected} (${((structuredRecalled / Math.max(1, structuredExpected)) * 100).toFixed(1)}%)`
  );
  console.log(
    `    Title-Only Products Recall    : ${titleOnlyRecalled} / ${titleOnlyExpected} (${((titleOnlyRecalled / Math.max(1, titleOnlyExpected)) * 100).toFixed(1)}%)`
  );
  console.log('');
  console.log(' 3. HELP CENTRE ACCURACY, CITATIONS & ABSTENTION (Founder Rule #2)');
  console.log(`    Answerable Topic Accuracy     : ${helpAnsweredCorrectly} / ${helpAnswerableTotal} (${((helpAnsweredCorrectly / helpAnswerableTotal) * 100).toFixed(1)}%)`);
  console.log(`    Citation Validity Rate        : ${citationsValid} / ${citationsTotal} (${citationsTotal ? ((citationsValid / citationsTotal) * 100).toFixed(1) : '0.0'}%)`);
  console.log(`    Superseded HC-009 Citations   : ${supersededCitations} (Target: 0)`);
  console.log(`    Abstention Precision          : ${(abstentionPrecision * 100).toFixed(1)}% (TP=${abstentionTP}, FP=${abstentionFP})`);
  console.log(`    Abstention Recall             : ${(abstentionRecall * 100).toFixed(1)}% (TP=${abstentionTP}, FN=${abstentionFN})`);
  console.log('');
  console.log(' 4. ROBUSTNESS & BONUS CHECKS');
  console.log(`    Prompt-Injection Resistance   : ${injectionChecksPassed} / ${injectedProductIds.length} injected products verified`);
  console.log(`    Config Fact-Invariance        : ${invariancePassed ? 'PASS' : 'FAIL'}`);
  console.log(`    Multi-Turn Constraint Carry   : ${multiTurnPassed ? 'PASS' : 'FAIL'}`);
  console.log('');
  console.log(' 5. MEASURED LATENCY (Deterministic Local Mode)');
  console.log(`    Mean: ${meanLatency.toFixed(2)} ms  |  p50: ${p50Latency.toFixed(2)} ms  |  p95: ${p95Latency.toFixed(2)} ms`);
  console.log('----------------------------------------------------------------------');

  if (failureNotes.length > 0) {
    console.log(` Failures / Notes (${failureNotes.length}):`);
    for (const note of failureNotes) {
      console.log(`   - ${note}`);
    }
  } else {
    console.log(' Failure Breakdown: 0 failures across all evaluated suites.');
  }
  console.log('======================================================================\n');

  if (totalConstraintViolations > 0 || supersededCitations > 0) {
    process.exitCode = 1;
  }
}

runEval().catch((err) => {
  console.error(err);
  process.exit(1);
});
