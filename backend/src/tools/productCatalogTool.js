import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { searchWithTrend, normalizeSlug } from '../lib/searchWithTrend.js';
import { buildProductCatalog } from '../../scripts/processCatalog.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CATALOG_PATH = path.resolve(__dirname, '..', '..', 'data', 'product_catalog.json');

let cachedCatalog = null;

export function loadProductCatalog(forceReload = false) {
  if (!cachedCatalog || forceReload) {
    if (!fs.existsSync(CATALOG_PATH)) {
      buildProductCatalog();
    }
    cachedCatalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  }
  return cachedCatalog;
}

/**
 * OpenAI-compatible tool definition so llmClient.js can invoke product search via function calling.
 */
export const PRODUCT_SEARCH_TOOL_DEF = {
  type: 'function',
  function: {
    name: 'search_product_catalog',
    description:
      'Deterministically search NuShop product_catalog.json at the variant level. Enforces price, size, colour, waist, inseam, material, occasion, and stock > 0 constraints with zero false positives and pagination of 10.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Original shopper search query text.',
        },
        page: {
          type: 'integer',
          description: '1-based pagination page number (default 1).',
        },
        pageSize: {
          type: 'integer',
          description: 'Number of results per page (default 10).',
        },
      },
      required: ['query'],
    },
  },
};

function computeMedian(numbers) {
  if (!numbers.length) return null;
  const sorted = [...numbers].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  }
  return sorted[mid];
}

function buildSearchKeysFromConstraints(constraints, inStockOnly) {
  const keys = [];
  if (constraints.category) keys.push(`cat:${normalizeSlug(constraints.category)}`);
  if (constraints.color) keys.push(`color:${normalizeSlug(constraints.color)}`);
  if (constraints.size) keys.push(`size:${String(constraints.size).toUpperCase()}`);
  if (constraints.waist !== undefined && constraints.waist !== null) keys.push(`waist:${Number(constraints.waist)}`);
  if (constraints.inseam !== undefined && constraints.inseam !== null) keys.push(`inseam:${Number(constraints.inseam)}`);
  if (constraints.material) keys.push(`material:${normalizeSlug(constraints.material)}`);
  if (constraints.occasion) keys.push(`occasion:${normalizeSlug(constraints.occasion)}`);
  if (constraints.sleeve) keys.push(`sleeve:${normalizeSlug(constraints.sleeve)}`);
  if (constraints.fit) keys.push(`fit:${normalizeSlug(constraints.fit)}`);
  if (constraints.pattern) keys.push(`pattern:${normalizeSlug(constraints.pattern)}`);
  if (constraints.cut) keys.push(`cut:${normalizeSlug(constraints.cut)}`);
  if (constraints.length) keys.push(`length:${normalizeSlug(constraints.length)}`);
  if (constraints.embellishment) keys.push(`embellishment:${normalizeSlug(constraints.embellishment)}`);
  if (constraints.work) keys.push(`work:${normalizeSlug(constraints.work)}`);
  if (constraints.brand) keys.push(`brand:${normalizeSlug(constraints.brand)}`);
  if (inStockOnly) keys.push('stock:in_stock');
  return Array.from(new Set(keys));
}

function filterItems(items, { requiredKeys, excludeKeys, priceMin, priceMax, inStockOnly }) {
  return items.filter((item) => {
    if (inStockOnly && item.stock <= 0) return false;
    if (priceMin !== null && priceMin !== undefined && item.price < priceMin) return false;
    if (priceMax !== null && priceMax !== undefined && item.price > priceMax) return false;

    for (const reqKey of requiredKeys) {
      if (!item.search_key.includes(reqKey)) return false;
    }

    for (const exKey of excludeKeys) {
      if (item.search_key.includes(exKey)) return false;
    }

    return true;
  });
}

function sortItems(items, sortMode) {
  const copy = [...items];
  if (sortMode === 'price_asc') {
    copy.sort((a, b) => a.price - b.price || b.stock - a.stock || a.sku.localeCompare(b.sku));
  } else if (sortMode === 'price_desc') {
    copy.sort((a, b) => b.price - a.price || b.stock - a.stock || a.sku.localeCompare(b.sku));
  } else {
    // Relevance: in-stock first, structured before title_parsed, then lower price
    copy.sort((a, b) => {
      if (a.in_stock !== b.in_stock) return a.in_stock ? -1 : 1;
      if (a.data_source !== b.data_source) return a.data_source === 'structured' ? -1 : 1;
      return a.price - b.price || a.sku.localeCompare(b.sku);
    });
  }
  return copy;
}

function formatVariantForFE(item, note = null) {
  return {
    variant_id: item.variant_id,
    product_id: item.product_id,
    sku: item.sku,
    name: item.name,
    brand: item.brand,
    category: item.category,
    color: item.color,
    size: item.size,
    waist: item.waist,
    inseam: item.inseam,
    material: item.material,
    fit: item.fit,
    occasion: item.occasion,
    sleeve: item.sleeve,
    pattern: item.pattern,
    cut: item.cut,
    length: item.length,
    work: item.work,
    embellishment: item.embellishment,
    price: item.price,
    mrp: item.mrp_valid ? item.mrp : null,
    stock: item.stock,
    in_stock: item.in_stock,
    data_source: item.data_source,
    field_sources: item.field_sources,
    note,
  };
}

function buildUnderstoodChips(constraints, { inStockOnly, medianThreshold, violatedKeys = new Set() }) {
  const chips = [];
  const pushChip = (key, label) => {
    chips.push({
      key,
      label,
      status: violatedKeys.has(key) ? 'violated' : 'matched',
    });
  };

  if (constraints.category) pushChip('category', `category = ${constraints.category}`);
  if (constraints.brand) pushChip('brand', `brand = ${constraints.brand}`);
  if (constraints.color) pushChip('color', `color = ${constraints.color}`);
  if (constraints.size) pushChip('size', `size = ${constraints.size}`);
  if (constraints.waist !== undefined && constraints.waist !== null) pushChip('waist', `waist = ${constraints.waist}`);
  if (constraints.inseam !== undefined && constraints.inseam !== null) pushChip('inseam', `inseam = ${constraints.inseam}`);
  if (constraints.material) pushChip('material', `material = ${constraints.material}`);
  if (constraints.occasion) pushChip('occasion', `occasion = ${constraints.occasion}`);
  if (constraints.sleeve) pushChip('sleeve', `sleeve = ${constraints.sleeve}`);
  if (constraints.fit) pushChip('fit', `fit = ${constraints.fit}`);
  if (constraints.pattern) pushChip('pattern', `pattern = ${constraints.pattern}`);
  if (constraints.cut) pushChip('cut', `cut = ${constraints.cut}`);
  if (constraints.length) pushChip('length', `length = ${constraints.length}`);
  if (constraints.embellishment) pushChip('embellishment', `embellishment = ${constraints.embellishment}`);
  if (constraints.work) pushChip('work', `work = ${constraints.work}`);

  if (constraints.priceMin !== undefined && constraints.priceMin !== null) {
    pushChip('priceMin', `price ≥ ${constraints.priceMin}`);
  }
  if (constraints.priceMax !== undefined && constraints.priceMax !== null) {
    pushChip('priceMax', `price ≤ ${constraints.priceMax}`);
  }
  if (constraints.relativePrice === 'below_median') {
    const label = medianThreshold ? `price ≤ ${medianThreshold} (below median)` : 'price = below median';
    pushChip('relativePrice', label);
  }
  if (Array.isArray(constraints.exclude) && constraints.exclude.length > 0) {
    const readable = constraints.exclude
      .map((k) => k.split(':')[1]?.replace(/_/g, ' '))
      .filter(Boolean);
    const uniqueReadable = Array.from(new Set(readable));
    pushChip('exclude', `exclude = ${uniqueReadable.join(', ')}`);
  }
  if (inStockOnly) {
    pushChip('stock', 'stock > 0');
  }
  if (constraints.sort === 'price_asc') {
    chips.push({ key: 'sort', label: 'sort = cheapest', status: 'info' });
  } else if (constraints.sort === 'price_desc') {
    chips.push({ key: 'sort', label: 'sort = highest price', status: 'info' });
  }

  return chips;
}

/**
 * Merges a follow-up turn's parsed constraints onto the previous turn's state.
 * E.g. "navy shirt in L under 1500" -> "then show white" replaces color=White while keeping category=shirts, size=L, priceMax=1500.
 */
export function mergeFollowUpConstraints(previousState, currentParsed) {
  if (!previousState || !previousState.constraints) {
    return currentParsed;
  }

  const prev = previousState.constraints;
  const curr = currentParsed.constraints;

  // If the user explicitly changed category (e.g. shirts -> trousers), start fresh instead of carrying shirt size/sleeve
  if (curr.category && prev.category && curr.category !== prev.category) {
    return currentParsed;
  }

  const merged = { ...prev, ...curr };
  if (curr.exclude && prev.exclude) {
    merged.exclude = Array.from(new Set([...prev.exclude, ...curr.exclude]));
  }

  const inStockOnly = currentParsed.inStockOnly;
  const priceMin = merged.priceMin ?? null;
  const priceMax = merged.priceMax ?? null;
  const relativePrice = merged.relativePrice ?? null;
  const sort = merged.sort || 'relevance';
  const exclude_keys = merged.exclude || [];
  const search_key = buildSearchKeysFromConstraints(merged, inStockOnly);

  return {
    ...currentParsed,
    constraints: merged,
    search_key,
    exclude_keys,
    priceMin,
    priceMax,
    relativePrice,
    inStockOnly,
    sort,
  };
}

/**
 * Compute honest, clearly-labeled relaxed alternatives when 0 exact matches exist.
 */
function computeRelaxation(items, parsed, currencySymbol = '₹') {
  const { constraints, exclude_keys, priceMin, priceMax, inStockOnly, sort } = parsed;

  // Check if variants matching all non-price/non-stock attributes exist (for clear explanation)
  const attrOnlyKeys = buildSearchKeysFromConstraints(constraints, false);
  const attrMatches = sortItems(
    filterItems(items, {
      requiredKeys: attrOnlyKeys,
      excludeKeys: exclude_keys,
      priceMin: null,
      priceMax: null,
      inStockOnly: false,
    }),
    'price_asc'
  );

  // Build explanation of why exact match failed
  let calloutBody = '';
  const unavailableExact = [];

  if (attrMatches.length > 0) {
    const oosItems = attrMatches.filter((i) => !i.in_stock);
    const overBudgetInStock = attrMatches.filter(
      (i) => i.in_stock && priceMax !== null && i.price > priceMax
    );
    const overBudgetAndOos = attrMatches.filter(
      (i) => !i.in_stock && priceMax !== null && i.price > priceMax
    );

    const subjectParts = [];
    if (constraints.color) subjectParts.push(constraints.color);
    if (constraints.size) subjectParts.push(`in ${constraints.size}`);
    if (constraints.waist) subjectParts.push(`in waist ${constraints.waist}`);
    if (constraints.inseam) subjectParts.push(`inseam ${constraints.inseam}`);
    const subject = subjectParts.length > 0 ? subjectParts.join(' ') : 'Matching variants';

    if (overBudgetInStock.length > 0 && overBudgetAndOos.length > 0) {
      const cheapest = overBudgetInStock[0];
      calloutBody = `${subject} starts at ${currencySymbol}${cheapest.price.toLocaleString('en-IN')} (over your ${currencySymbol}${priceMax.toLocaleString('en-IN')} limit), and some variants are sold out.`;
    } else if (overBudgetInStock.length > 0) {
      const cheapest = overBudgetInStock[0];
      calloutBody = `${subject} starts at ${currencySymbol}${cheapest.price.toLocaleString('en-IN')}, which is above your ${currencySymbol}${priceMax.toLocaleString('en-IN')} budget.`;
    } else if (overBudgetAndOos.length > 0) {
      const sample = overBudgetAndOos[0];
      calloutBody = `${subject} is ${currencySymbol}${sample.price.toLocaleString('en-IN')} and currently sold out.`;
    } else if (oosItems.length > 0) {
      calloutBody = `${subject} exists in our catalog, but all matching variants are currently out of stock.`;
    }

    // Highlight up to 1 unavailable/over-budget exact-attribute item clearly tagged (like image.png)
    const sampleUnavailable = overBudgetAndOos[0] || oosItems[0] || overBudgetInStock[0];
    if (sampleUnavailable) {
      const reasons = [];
      if (priceMax !== null && sampleUnavailable.price > priceMax) reasons.push('over budget');
      if (!sampleUnavailable.in_stock) reasons.push('unavailable');
      unavailableExact.push(formatVariantForFE(sampleUnavailable, reasons.join(' and ') || null));
    }
  } else {
    calloutBody = 'No variant in our catalog matches that exact combination of constraints.';
  }

  // Try relaxing one constraint at a time, preferring in-stock matches
  const relaxCandidates = [];

  if (constraints.color) {
    const next = { ...constraints };
    delete next.color;
    const matched = sortItems(
      filterItems(items, {
        requiredKeys: buildSearchKeysFromConstraints(next, true),
        excludeKeys: exclude_keys,
        priceMin,
        priceMax,
        inStockOnly: true,
      }),
      sort === 'relevance' ? 'price_asc' : sort
    );
    if (matched.length > 0) {
      const kept = [];
      if (constraints.size) kept.push(`size ${constraints.size}`);
      if (constraints.waist) kept.push(`waist ${constraints.waist}`);
      if (priceMax !== null) kept.push(`${currencySymbol}${priceMax}`);
      const keptText = kept.length > 0 ? ` if you keep ${kept.join(' and ')}, and change colour` : ' if you change colour';
      relaxCandidates.push({
        relaxed: ['color'],
        label: `Closest match${keptText}:`,
        items: matched.slice(0, 3).map((m) => formatVariantForFE(m)),
        followUp:
          priceMax !== null && attrMatches.some((a) => a.in_stock)
            ? `Want me to keep ${constraints.color.toLowerCase()} and go over ${currencySymbol}${priceMax}, or stay in budget?`
            : `Would you like to see other colours in stock, or adjust another filter?`,
      });
    }
  }

  if (priceMax !== null) {
    const matched = sortItems(
      filterItems(items, {
        requiredKeys: buildSearchKeysFromConstraints(constraints, true),
        excludeKeys: exclude_keys,
        priceMin,
        priceMax: null,
        inStockOnly: true,
      }),
      'price_asc'
    );
    if (matched.length > 0) {
      relaxCandidates.push({
        relaxed: ['priceMax'],
        label: `Closest in-stock match if we relax the ${currencySymbol}${priceMax} budget:`,
        items: matched.slice(0, 3).map((m) => formatVariantForFE(m, 'over budget')),
        followUp: `Want me to keep your exact filters and raise the budget to ${currencySymbol}${matched[0].price}, or relax another filter?`,
      });
    }
  }

  if (constraints.size || constraints.waist || constraints.inseam) {
    const next = { ...constraints };
    const relaxedFields = [];
    if (next.inseam) {
      delete next.inseam;
      relaxedFields.push('inseam');
    } else if (next.size) {
      delete next.size;
      relaxedFields.push('size');
    } else if (next.waist) {
      delete next.waist;
      relaxedFields.push('waist');
    }
    const matched = sortItems(
      filterItems(items, {
        requiredKeys: buildSearchKeysFromConstraints(next, true),
        excludeKeys: exclude_keys,
        priceMin,
        priceMax,
        inStockOnly: true,
      }),
      sort === 'relevance' ? 'price_asc' : sort
    );
    if (matched.length > 0) {
      relaxCandidates.push({
        relaxed: relaxedFields,
        label: `Closest in-stock match if you relax ${relaxedFields.join(' / ')}:`,
        items: matched.slice(0, 3).map((m) => formatVariantForFE(m)),
        followUp: `Want to see other available ${relaxedFields.join('/')} options?`,
      });
    }
  }

  if (constraints.material || constraints.occasion || constraints.sleeve || constraints.fit) {
    const dropField = constraints.sleeve
      ? 'sleeve'
      : constraints.fit
        ? 'fit'
        : constraints.material
          ? 'material'
          : 'occasion';
    const next = { ...constraints };
    delete next[dropField];
    const matched = sortItems(
      filterItems(items, {
        requiredKeys: buildSearchKeysFromConstraints(next, true),
        excludeKeys: exclude_keys,
        priceMin,
        priceMax,
        inStockOnly: true,
      }),
      sort === 'relevance' ? 'price_asc' : sort
    );
    if (matched.length > 0) {
      relaxCandidates.push({
        relaxed: [dropField],
        label: `Closest in-stock match if you relax ${dropField}:`,
        items: matched.slice(0, 3).map((m) => formatVariantForFE(m)),
        followUp: `Would you like to browse these alternatives without the ${dropField} filter?`,
      });
    }
  }

  const bestRelax = relaxCandidates[0] || null;
  const violatedKeys = new Set();
  if (constraints.color) violatedKeys.add('color');
  if (constraints.size) violatedKeys.add('size');
  if (constraints.waist !== undefined) violatedKeys.add('waist');
  if (constraints.inseam !== undefined) violatedKeys.add('inseam');
  if (priceMax !== null) violatedKeys.add('priceMax');
  if (priceMin !== null) violatedKeys.add('priceMin');
  if (inStockOnly) violatedKeys.add('stock');

  return {
    callout: {
      type: 'warning',
      title: 'No variant satisfies all of these.',
      body: calloutBody,
    },
    violatedKeys,
    relaxed: bestRelax
      ? {
          label: bestRelax.label,
          relaxed_constraints: bestRelax.relaxed,
          items: bestRelax.items,
          unavailable_exact: unavailableExact,
        }
      : unavailableExact.length > 0
        ? {
            label: 'Unavailable matching variant in catalog:',
            relaxed_constraints: ['stock', ...(priceMax !== null ? ['priceMax'] : [])],
            items: [],
            unavailable_exact: unavailableExact,
          }
        : null,
    followUp:
      bestRelax?.followUp ||
      'Try relaxing one of the filters (such as colour, size, or budget) and I can check again.',
  };
}

/**
 * Main deterministic product search tool backed by product_catalog.json + searchWithTrend.
 */
export function searchProducts({
  query,
  page = 1,
  pageSize = 10,
  previousState = null,
  isFollowUp = false,
  currencySymbol = '₹',
  showRelaxedAlternatives = true,
} = {}) {
  const catalog = loadProductCatalog();
  const baseParsed = searchWithTrend(query, { mode: 'query' });
  const parsed = isFollowUp && previousState ? mergeFollowUpConstraints(previousState, baseParsed) : baseParsed;

  const { search_key, exclude_keys, constraints, priceMin, priceMax, relativePrice, inStockOnly, sort } = parsed;

  // Step 1: Deterministic exact-constraint filtering
  let matched = filterItems(catalog.items, {
    requiredKeys: search_key,
    excludeKeys: exclude_keys,
    priceMin,
    priceMax,
    inStockOnly,
  });

  // Step 2: Relative price rule ("not the expensive ones" -> <= median of matched set)
  let medianThreshold = null;
  if (relativePrice === 'below_median' && matched.length > 0) {
    medianThreshold = computeMedian(matched.map((m) => m.price));
    matched = matched.filter((m) => m.price <= medianThreshold);
  }

  // Step 3: Deterministic sorting
  const sorted = sortItems(matched, sort);

  // Step 4: Pagination (default 10 per page)
  const safePageSize = Math.max(1, Math.min(50, Number(pageSize) || 10));
  const total = sorted.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / safePageSize);
  const safePage = totalPages === 0 ? 1 : Math.max(1, Math.min(totalPages, Number(page) || 1));
  const startIdx = (safePage - 1) * safePageSize;
  const pageItems = sorted.slice(startIdx, startIdx + safePageSize).map((item) => formatVariantForFE(item));

  // Count how many title-parsed items were matched or excluded due to unknown fields
  const titleParsedMatchedCount = sorted.filter((i) => i.data_source === 'title_parsed').length;

  // Step 5: Honest empty result + relaxation if 0 matches
  let callout = null;
  let relaxed = null;
  let followUp = null;
  let violatedKeys = new Set();

  if (total === 0) {
    const relaxationResult = computeRelaxation(catalog.items, parsed, currencySymbol);
    callout = relaxationResult.callout;
    violatedKeys = relaxationResult.violatedKeys;
    relaxed = showRelaxedAlternatives ? relaxationResult.relaxed : null;
    followUp = relaxationResult.followUp;
  }

  const understoodAs = buildUnderstoodChips(constraints, {
    inStockOnly,
    medianThreshold,
    violatedKeys,
  });

  return {
    parsed,
    understood_as: understoodAs,
    products: pageItems,
    all_matched_skus: sorted.map((i) => i.sku),
    pagination: {
      page: safePage,
      pageSize: safePageSize,
      total,
      totalPages,
      hasMore: safePage < totalPages,
    },
    callout,
    relaxed,
    follow_up: followUp,
    diagnostics: {
      title_parsed_matched: titleParsedMatchedCount,
      median_threshold: medianThreshold,
    },
    state: {
      route: 'product_search',
      constraints: parsed.constraints,
      inStockOnly: parsed.inStockOnly,
    },
  };
}
