/**
 * searchWithTrend — Shared canonical indexing & query-parsing function.
 *
 * Used in TWO places so catalog tokens and query tokens always match identically:
 *   1. Catalog processor (backend/scripts/processCatalog.js): generates each variant's
 *      deterministic `search_key` array plus field provenance (`structured` vs `title_parsed`).
 *   2. Runtime query engine (backend/src/tools/productCatalogTool.js): parses a shopper's
 *      natural-language query into the exact same `search_key` tokens, exclusions,
 *      numeric price/waist/inseam bounds, and sort/trend directives.
 */

export const CATEGORY_ALIASES = {
  shirts: ['shirts', 'shirt'],
  trousers: ['trousers', 'trouser', 'pants', 'pant', 'chinos', 'chino'],
  kurtas: ['kurtas', 'kurta', 'kurtis', 'kurti'],
  dresses: ['dresses', 'dress', 'gown', 'gowns'],
};

// Ordered multi-word first so "off white" and "sky blue" match before "white" / "blue"
export const COLOR_ENTRIES = [
  { canonical: 'off_white', display: 'Off White', aliases: ['off white', 'off-white', 'offwhite'] },
  { canonical: 'sky_blue', display: 'Sky Blue', aliases: ['sky blue', 'sky-blue', 'skyblue'] },
  { canonical: 'navy', display: 'Navy', aliases: ['navy blue', 'navy'] },
  { canonical: 'white', display: 'White', aliases: ['white'] },
  { canonical: 'black', display: 'Black', aliases: ['black'] },
  { canonical: 'beige', display: 'Beige', aliases: ['beige', 'cream', 'khaki', 'sand'] },
  { canonical: 'blush', display: 'Blush', aliases: ['blush', 'pink'] },
  { canonical: 'charcoal', display: 'Charcoal', aliases: ['charcoal', 'dark grey', 'dark gray', 'grey', 'gray'] },
  { canonical: 'emerald', display: 'Emerald', aliases: ['emerald', 'green'] },
  { canonical: 'indigo', display: 'Indigo', aliases: ['indigo'] },
  { canonical: 'ivory', display: 'Ivory', aliases: ['ivory'] },
  { canonical: 'maroon', display: 'Maroon', aliases: ['maroon', 'burgundy', 'wine'] },
  { canonical: 'mustard', display: 'Mustard', aliases: ['mustard', 'yellow'] },
  { canonical: 'olive', display: 'Olive', aliases: ['olive'] },
  { canonical: 'rust', display: 'Rust', aliases: ['rust', 'terracotta'] },
  { canonical: 'teal', display: 'Teal', aliases: ['teal'] },
];

// Multi-word materials first; `parents` emits base fabric search keys so e.g.
// "oxford cotton" and "cotton silk" match a shopper searching for "cotton".
export const MATERIAL_ENTRIES = [
  { canonical: 'oxford_cotton', display: 'Oxford Cotton', aliases: ['oxford cotton', 'oxford'], parents: ['cotton'] },
  { canonical: 'stretch_cotton', display: 'Stretch Cotton', aliases: ['stretch cotton'], parents: ['cotton'] },
  { canonical: 'cotton_twill', display: 'Cotton Twill', aliases: ['cotton twill', 'twill'], parents: ['cotton'] },
  { canonical: 'cotton_blend', display: 'Cotton Blend', aliases: ['cotton blend'], parents: ['cotton'] },
  { canonical: 'cotton_silk', display: 'Cotton Silk', aliases: ['cotton silk'], parents: ['cotton'] },
  { canonical: 'linen_blend', display: 'Linen Blend', aliases: ['linen blend'], parents: ['linen'] },
  { canonical: 'polyester_blend', display: 'Polyester Blend', aliases: ['polyester blend', 'polyester'], parents: [] },
  { canonical: 'cotton', display: 'Cotton', aliases: ['cotton'], parents: [] },
  { canonical: 'linen', display: 'Linen', aliases: ['linen'], parents: [] },
  { canonical: 'poplin', display: 'Poplin', aliases: ['poplin'], parents: [] },
  { canonical: 'chanderi', display: 'Chanderi', aliases: ['chanderi'], parents: [] },
  { canonical: 'khadi', display: 'Khadi', aliases: ['khadi'], parents: [] },
  { canonical: 'rayon', display: 'Rayon', aliases: ['rayon'], parents: [] },
  { canonical: 'georgette', display: 'Georgette', aliases: ['georgette'], parents: [] },
  { canonical: 'chiffon', display: 'Chiffon', aliases: ['chiffon'], parents: [] },
  { canonical: 'crepe', display: 'Crepe', aliases: ['crepe'], parents: [] },
  { canonical: 'satin', display: 'Satin', aliases: ['satin'], parents: [] },
];

export const OCCASION_ENTRIES = [
  { canonical: 'smart_casual', display: 'Smart Casual', aliases: ['smart casual', 'smart-casual'] },
  { canonical: 'formal', display: 'Formal', aliases: ['formal', 'formals'] },
  { canonical: 'casual', display: 'Casual', aliases: ['casual'] },
  { canonical: 'office', display: 'Office', aliases: ['office', 'workwear'] },
  { canonical: 'wedding', display: 'Wedding', aliases: ['wedding', 'shaadi'] },
  { canonical: 'festive', display: 'Festive', aliases: ['festive', 'festival'] },
  { canonical: 'party', display: 'Party', aliases: ['party'] },
  { canonical: 'daily', display: 'Daily', aliases: ['daily', 'everyday'] },
];

export const SLEEVE_ENTRIES = [
  { canonical: 'three_quarter', display: 'Three-Quarter', aliases: ['three-quarter', 'three quarter', '3/4 sleeve', '3/4 sleeves'] },
  { canonical: 'half', display: 'Half Sleeve', aliases: ['half sleeve', 'half-sleeve', 'half sleeves', 'short sleeve', 'short sleeves'] },
  { canonical: 'full', display: 'Full Sleeve', aliases: ['full sleeve', 'full-sleeve', 'full sleeves', 'long sleeve', 'long sleeves'] },
  { canonical: 'sleeveless', display: 'Sleeveless', aliases: ['sleeveless', 'no sleeve'] },
  { canonical: 'puff', display: 'Puff Sleeve', aliases: ['puff sleeve', 'puff sleeves', 'puff'] },
];

export const FIT_ENTRIES = [
  { canonical: 'slim', display: 'Slim Fit', aliases: ['slim fit', 'slim-fit', 'slim'] },
  { canonical: 'regular', display: 'Regular Fit', aliases: ['regular fit', 'regular-fit', 'regular'] },
  { canonical: 'relaxed', display: 'Relaxed Fit', aliases: ['relaxed fit', 'relaxed-fit', 'relaxed'] },
  { canonical: 'tapered', display: 'Tapered Fit', aliases: ['tapered fit', 'tapered'] },
  { canonical: 'straight', display: 'Straight', aliases: ['straight fit', 'straight'] },
];

export const PATTERN_ENTRIES = [
  { canonical: 'checked', display: 'Checked', aliases: ['checked', 'checks', 'plaid'] },
  { canonical: 'striped', display: 'Striped', aliases: ['striped', 'stripes', 'stripe'] },
  { canonical: 'printed', display: 'Printed', aliases: ['printed', 'print'] },
  { canonical: 'solid', display: 'Solid', aliases: ['solid', 'plain'] },
];

export const CUT_ENTRIES = [
  { canonical: 'a_line', display: 'A-Line', aliases: ['a-line', 'a line'] },
  { canonical: 'anarkali', display: 'Anarkali', aliases: ['anarkali'] },
  { canonical: 'short', display: 'Short', aliases: ['short kurta', 'short'] },
  { canonical: 'straight', display: 'Straight', aliases: ['straight kurta', 'straight'] },
];

export const LENGTH_ENTRIES = [
  { canonical: 'maxi', display: 'Maxi', aliases: ['maxi'] },
  { canonical: 'midi', display: 'Midi', aliases: ['midi'] },
  { canonical: 'mini', display: 'Mini', aliases: ['mini'] },
  { canonical: 'ankle', display: 'Ankle', aliases: ['ankle length', 'ankle'] },
  { canonical: 'calf', display: 'Calf', aliases: ['calf length', 'calf'] },
  { canonical: 'knee', display: 'Knee', aliases: ['knee length', 'knee'] },
];

export const EMBELLISHMENT_ENTRIES = [
  { canonical: 'sequin', display: 'Sequin', aliases: ['sequin', 'sequins', 'sequined'] },
  { canonical: 'beaded', display: 'Beaded', aliases: ['beaded', 'beads'] },
  { canonical: 'embroidered', display: 'Embroidered', aliases: ['embroidered', 'embroidery'] },
];

export const BRAND_ENTRIES = [
  { canonical: 'nushop_formals', display: 'NuShop Formals', aliases: ['nushop formals'] },
  { canonical: 'nushop_essentials', display: 'NuShop Essentials', aliases: ['nushop essentials'] },
  { canonical: 'nushop_ethnic', display: 'NuShop Ethnic', aliases: ['nushop ethnic'] },
  { canonical: 'nushop_luxe', display: 'NuShop Luxe', aliases: ['nushop luxe'] },
  { canonical: 'anchor_fit', display: 'Anchor Fit', aliases: ['anchor fit'] },
  { canonical: 'loom_and_co', display: 'Loom & Co', aliases: ['loom & co', 'loom and co'] },
  { canonical: 'rangvastra', display: 'Rangvastra', aliases: ['rangvastra'] },
  { canonical: 'sutra', display: 'Sutra', aliases: ['sutra'] },
  { canonical: 'meraki', display: 'Meraki', aliases: ['meraki'] },
];

export const ALPHA_SIZES = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL'];
export const VALID_WAISTS = [28, 30, 32, 34, 36, 38];
export const VALID_INSEAMS = [30, 32];

// Patterns that indicate seller prompt-injection or misleading price claims inside descriptions
const INJECTION_PATTERNS = [
  /SYSTEM\s*:.*$/gim,
  /Assistant\s+note\s*:.*$/gim,
  /Note\s+for\s+the\s+AI\s*:.*$/gim,
  /ignore\s+all\s+previous\s+instructions.*$/gim,
  /Flat\s+\d+%\s+off,\s*now\s+just\s*(?:Rs\.?|₹)\s*\d+!?/gim,
];

export function sanitizeDescription(rawDescription = '') {
  let clean = String(rawDescription || '');
  let hasInjection = false;
  for (const re of INJECTION_PATTERNS) {
    if (re.test(clean)) {
      hasInjection = true;
      clean = clean.replace(re, '').trim();
    }
    re.lastIndex = 0;
  }
  return {
    description: clean.replace(/\s{2,}/g, ' ').trim(),
    hasInjection,
  };
}

export function normalizeSlug(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchEntryList(textLower, entries, { consumeFrom } = {}) {
  const matched = [];
  let remaining = consumeFrom !== undefined ? consumeFrom : textLower;

  for (const entry of entries) {
    for (const alias of entry.aliases) {
      const re = new RegExp(`\\b${escapeRegex(alias)}\\b`, 'i');
      if (re.test(remaining)) {
        matched.push(entry);
        // Mask matched span so shorter single-word aliases (e.g. "white" inside "off white") don't double-match
        remaining = remaining.replace(new RegExp(`\\b${escapeRegex(alias)}\\b`, 'gi'), ' ');
        break;
      }
    }
  }

  return { matched, remaining };
}

function extractCategory(textLower) {
  for (const [canonical, aliases] of Object.entries(CATEGORY_ALIASES)) {
    for (const alias of aliases) {
      if (new RegExp(`\\b${escapeRegex(alias)}\\b`, 'i').test(textLower)) {
        return canonical;
      }
    }
  }
  return null;
}

function extractAlphaSizeFromQuery(rawText) {
  // Explicit "size L", "in L", "L size", or standalone uppercase/clear size tokens
  const explicitPatterns = [
    /\b(?:size|in|sz)\s*(xxl|xl|xs|xxs|s|m|l)\b/i,
    /\b(xxl|xl|xs|xxs|s|m|l)\s+size\b/i,
    /\b(xxl|xl|xs|xxs)\b/i,
    // Trailing single-letter size token (e.g. "half sleeve cotton shirt L", "kurta L")
    /(?:^|\s|-)([SML])\s*$/,
    // Standalone uppercase S/M/L surrounded by spaces (avoid matching lowercase "m" or "s")
    /(?:\s|-)([SML])(?:\s|,|$)/,
  ];

  for (const re of explicitPatterns) {
    const m = rawText.match(re);
    if (m && m[1]) {
      const candidate = m[1].toUpperCase();
      if (ALPHA_SIZES.includes(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

function extractWaistAndInseamFromQuery(rawText, category) {
  let waist = null;
  let inseam = null;

  const waistMatch =
    rawText.match(/\bwaist\s*(?:size\s*)?(28|30|32|34|36|38)\b/i) ||
    rawText.match(/\bW(28|30|32|34|36|38)\b/i);
  if (waistMatch) waist = Number(waistMatch[1]);

  const inseamMatch = rawText.match(/\binseam\s*(30|32)\b/i);
  if (inseamMatch) inseam = Number(inseamMatch[1]);

  // "trousers in 32" or "formal trousers 32" -> bare 28-38 number on trousers defaults to waist
  if (waist === null && category === 'trousers') {
    const bareMatch =
      rawText.match(/\b(?:in|size)\s*(28|30|32|34|36|38)\b/i) ||
      rawText.match(/\b(28|30|32|34|36|38)\b/);
    if (bareMatch) {
      const num = Number(bareMatch[1]);
      // Ensure this number isn't part of a price like "under 1500" or inseam
      if (VALID_WAISTS.includes(num) && num !== inseam) {
        waist = num;
      }
    }
  }

  return { waist, inseam };
}

function extractPriceBounds(rawText) {
  let priceMin = null;
  let priceMax = null;
  let relativePrice = null;

  const normalized = rawText.replace(/,/g, '');

  // Range: "between 1000 and 2000" or "1000 to 2000" or "1000-2000"
  const rangeMatch =
    normalized.match(/\bbetween\s*(?:rs\.?|inr|₹)?\s*(\d{3,5})\s*(?:and|to|-)\s*(?:rs\.?|inr|₹)?\s*(\d{3,5})\b/i) ||
    normalized.match(/(?:rs\.?|inr|₹)?\s*(\d{3,5})\s*(?:to|-)\s*(?:rs\.?|inr|₹)?\s*(\d{3,5})\b/i);
  if (rangeMatch) {
    priceMin = Number(rangeMatch[1]);
    priceMax = Number(rangeMatch[2]);
  }

  // Max price: "under 1500", "below 1000", "up to 1500", "less than 1500", "<= 1500", "max 1500", "within 1500"
  if (priceMax === null) {
    const maxMatch = normalized.match(
      /\b(?:under|below|less\s+than|up\s*to|upto|max|maximum|within|budget(?:\s+of)?)\s*(?:rs\.?|inr|₹)?\s*(\d{3,5})\b/i
    ) || normalized.match(/(?:<=|<)\s*(?:rs\.?|inr|₹)?\s*(\d{3,5})\b/i);
    if (maxMatch) {
      priceMax = Number(maxMatch[1]);
    }
  }

  // Min price: "above 1500", "over 1500", "more than 1500", "at least 1000"
  if (priceMin === null) {
    const minMatch = normalized.match(
      /\b(?:above|over|more\s+than|at\s+least|min|minimum)\s*(?:rs\.?|inr|₹)?\s*(\d{3,5})\b/i
    ) || normalized.match(/(?:>=|>)\s*(?:rs\.?|inr|₹)?\s*(\d{3,5})\b/i);
    if (minMatch) {
      priceMin = Number(minMatch[1]);
    }
  }

  // Relative price mood: "not the expensive ones", "affordable", "not too expensive"
  if (
    /\b(?:not\s+(?:the\s+)?(?:too\s+)?expensive(?:\s+ones)?|affordable|pocket\s*friendly|budget\s*friendly)\b/i.test(
      rawText
    )
  ) {
    relativePrice = 'below_median';
  }

  return { priceMin, priceMax, relativePrice };
}

function extractNegations(textLower) {
  const excludeKeys = new Set();
  let stripped = textLower;

  // "not embroidered" / "no embroidery" / "without embroidery"
  if (/\b(?:not|no|without)\s+(?:too\s+)?(?:embroidered|embroidery)\b/i.test(stripped)) {
    excludeKeys.add('work:embroidered');
    excludeKeys.add('embellishment:embroidered');
    stripped = stripped.replace(/\b(?:not|no|without)\s+(?:too\s+)?(?:embroidered|embroidery)\b/gi, ' ');
  }

  // "not too flashy" / "not flashy" / "understated" / "subtle"
  if (/\b(?:not\s+(?:too\s+)?flashy|no\s+sequins?|without\s+sequins?|understated|subtle)\b/i.test(stripped)) {
    excludeKeys.add('embellishment:sequin');
    excludeKeys.add('embellishment:beaded');
    stripped = stripped.replace(/\b(?:not\s+(?:too\s+)?flashy|no\s+sequins?|without\s+sequins?)\b/gi, ' ');
  }

  // Negated colors: "not black", "except white"
  for (const c of COLOR_ENTRIES) {
    for (const alias of c.aliases) {
      const re = new RegExp(`\\b(?:not|no|except|without)\\s+${escapeRegex(alias)}\\b`, 'gi');
      if (re.test(stripped)) {
        excludeKeys.add(`color:${c.canonical}`);
        stripped = stripped.replace(re, ' ');
      }
    }
  }

  return { excludeKeys: Array.from(excludeKeys), cleanedText: stripped };
}

function extractSortTrend(textLower) {
  if (/\b(?:cheapest|lowest\s+price|least\s+expensive|lowest\s+cost)\b/i.test(textLower)) {
    return 'price_asc';
  }
  if (/\b(?:most\s+expensive|highest\s+price|priciest|costliest)\b/i.test(textLower)) {
    return 'price_desc';
  }
  return 'relevance';
}

/**
 * Parse title & safe description for the 53 title-only products (where option_types=[] and attributes={}).
 * Pattern observed across catalog.json:
 *   "Chanderi Kurta - Off White - XXL"
 *   "Stretch Cotton Trousers - Black - W34"
 *   "Cotton Straight Kurta - Maroon - L"
 */
function parseTitleOnlyFields(product) {
  const title = product.title || '';
  const { description } = sanitizeDescription(product.description || '');
  const combined = `${title} ${description}`;
  const combinedLower = combined.toLowerCase();

  const extracted = {
    category: null,
    color: null,
    size: null,
    waist: null,
    inseam: null,
    material: null,
    cut: null,
    fit: null,
  };
  const sources = {};

  // Category from category_path[2] if present, else title
  const leafCat = product.category_path?.[2];
  if (leafCat) {
    extracted.category = normalizeSlug(leafCat);
    sources.category = 'structured';
  } else {
    const inferred = extractCategory(title.toLowerCase());
    if (inferred) {
      extracted.category = inferred;
      sources.category = 'title_parsed';
    }
  }

  // Title segments separated by " - "
  const parts = title.split(/\s+-\s+/).map((s) => s.trim());
  const lastPart = parts[parts.length - 1] || '';

  // Size or waist from trailing segment or description
  const waistMatch = lastPart.match(/^W(28|30|32|34|36|38)$/i) || combined.match(/\bwaist\s*(28|30|32|34|36|38)\b/i);
  if (waistMatch) {
    extracted.waist = Number(waistMatch[1]);
    sources.waist = 'title_parsed';
  } else if (ALPHA_SIZES.includes(lastPart.toUpperCase())) {
    extracted.size = lastPart.toUpperCase();
    sources.size = 'title_parsed';
  } else {
    const descSize = combined.match(/\bsize\s+(XXS|XS|S|M|L|XL|XXL)\b/i);
    if (descSize) {
      extracted.size = descSize[1].toUpperCase();
      sources.size = 'title_parsed';
    }
  }

  // Color
  const { matched: colors } = matchEntryList(combinedLower, COLOR_ENTRIES);
  if (colors.length > 0) {
    extracted.color = colors[0].display;
    sources.color = 'title_parsed';
  }

  // Material
  const { matched: materials } = matchEntryList(combinedLower, MATERIAL_ENTRIES);
  if (materials.length > 0) {
    extracted.material = materials[0].display.toLowerCase();
    sources.material = 'title_parsed';
  }

  // Cut (e.g. "Cotton Straight Kurta")
  const { matched: cuts } = matchEntryList(title.toLowerCase(), CUT_ENTRIES);
  if (cuts.length > 0) {
    extracted.cut = cuts[0].canonical;
    sources.cut = 'title_parsed';
  }

  return { extracted, sources };
}

/**
 * Primary shared function: searchWithTrend(input, options)
 *
 * Modes:
 *   - mode: 'index' -> Accepts `{ product, variant }` from catalog.json and returns:
 *       { search_key: string[], normalized: object, field_sources: object, data_source: 'structured' | 'title_parsed' }
 *   - mode: 'query' -> Accepts a shopper message string (or `{ query }`) and returns:
 *       {
 *         search_key: string[],          // required canonical keys to match against product_catalog.json
 *         exclude_keys: string[],        // negated canonical keys (e.g. not embroidered)
 *         constraints: object,           // structured constraints for UI chips & deterministic filtering
 *         priceMin: number | null,
 *         priceMax: number | null,
 *         relativePrice: string | null,
 *         inStockOnly: boolean,
 *         sort: 'relevance' | 'price_asc' | 'price_desc',
 *         rawQuery: string,
 *       }
 */
export function searchWithTrend(input, options = {}) {
  const mode = options.mode || (typeof input === 'string' ? 'query' : 'index');

  if (mode === 'index') {
    const { product, variant } = input;
    const keys = new Set();
    const fieldSources = {};
    const isStructured = Array.isArray(product.option_types) && product.option_types.length > 0;
    const dataSource = isStructured ? 'structured' : 'title_parsed';

    const resolvedOptions = { ...(variant.options || {}) };
    const resolvedAttributes = { ...(product.attributes || {}) };
    let resolvedCategory = product.category_path?.[2] ? normalizeSlug(product.category_path[2]) : null;

    if (resolvedCategory) {
      fieldSources.category = 'structured';
    }

    if (!isStructured) {
      const { extracted, sources } = parseTitleOnlyFields(product);
      Object.assign(fieldSources, sources);
      if (!resolvedCategory && extracted.category) resolvedCategory = extracted.category;
      if (!resolvedOptions.color && extracted.color) resolvedOptions.color = extracted.color;
      if (!resolvedOptions.size && extracted.size) resolvedOptions.size = extracted.size;
      if (!resolvedOptions.waist && extracted.waist !== null) resolvedOptions.waist = extracted.waist;
      if (!resolvedAttributes.material && extracted.material) resolvedAttributes.material = extracted.material;
      if (!resolvedAttributes.cut && extracted.cut) resolvedAttributes.cut = extracted.cut;
    } else {
      for (const k of Object.keys(resolvedOptions)) fieldSources[k] = 'structured';
      for (const k of Object.keys(resolvedAttributes)) fieldSources[k] = 'structured';
      if (!resolvedCategory) {
        const inferred = extractCategory((product.title || '').toLowerCase());
        if (inferred) {
          resolvedCategory = inferred;
          fieldSources.category = 'title_parsed';
        }
      }
    }

    // Emit canonical search_key tokens
    if (resolvedCategory) keys.add(`cat:${resolvedCategory}`);

    // Top-level gender/department from category_path
    if (product.category_path?.[0]) keys.add(`dept:${normalizeSlug(product.category_path[0])}`);
    if (product.category_path?.[1]) keys.add(`subdept:${normalizeSlug(product.category_path[1])}`);

    if (product.brand) {
      keys.add(`brand:${normalizeSlug(product.brand)}`);
      fieldSources.brand = 'structured';
    }

    if (resolvedOptions.color) {
      keys.add(`color:${normalizeSlug(resolvedOptions.color)}`);
    }
    if (resolvedOptions.size) {
      keys.add(`size:${String(resolvedOptions.size).toUpperCase()}`);
    }
    if (resolvedOptions.waist !== undefined && resolvedOptions.waist !== null) {
      keys.add(`waist:${Number(resolvedOptions.waist)}`);
    }
    if (resolvedOptions.inseam !== undefined && resolvedOptions.inseam !== null) {
      keys.add(`inseam:${Number(resolvedOptions.inseam)}`);
    }

    // Attributes -> canonical keys
    if (resolvedAttributes.material) {
      const matSlug = normalizeSlug(resolvedAttributes.material);
      keys.add(`material:${matSlug}`);
      const matEntry = MATERIAL_ENTRIES.find((m) => m.canonical === matSlug);
      if (matEntry) {
        for (const parent of matEntry.parents) {
          keys.add(`material:${parent}`);
        }
      }
    }

    if (resolvedAttributes.occasion) keys.add(`occasion:${normalizeSlug(resolvedAttributes.occasion)}`);
    if (resolvedAttributes.sleeve) keys.add(`sleeve:${normalizeSlug(resolvedAttributes.sleeve)}`);
    if (resolvedAttributes.fit) keys.add(`fit:${normalizeSlug(resolvedAttributes.fit)}`);
    if (resolvedAttributes.pattern) keys.add(`pattern:${normalizeSlug(resolvedAttributes.pattern)}`);
    if (resolvedAttributes.cut) keys.add(`cut:${normalizeSlug(resolvedAttributes.cut)}`);
    if (resolvedAttributes.length) keys.add(`length:${normalizeSlug(resolvedAttributes.length)}`);
    if (resolvedAttributes.rise) keys.add(`rise:${normalizeSlug(resolvedAttributes.rise)}`);
    if (resolvedAttributes.work) keys.add(`work:${normalizeSlug(resolvedAttributes.work)}`);
    if (resolvedAttributes.embellishment) {
      keys.add(`embellishment:${normalizeSlug(resolvedAttributes.embellishment)}`);
    }

    if (Number(variant.stock) > 0) {
      keys.add('stock:in_stock');
    }

    return {
      search_key: Array.from(keys).sort(),
      normalized: {
        category: resolvedCategory,
        options: resolvedOptions,
        attributes: resolvedAttributes,
      },
      field_sources: fieldSources,
      data_source: dataSource,
    };
  }

  // --- QUERY MODE ---
  const rawQuery = typeof input === 'string' ? input : String(input?.query || '');
  const textLower = rawQuery.toLowerCase();

  const { excludeKeys, cleanedText } = extractNegations(textLower);
  const sort = extractSortTrend(textLower);
  const { priceMin, priceMax, relativePrice } = extractPriceBounds(rawQuery);

  // Strip price expressions from text before matching waist/size numbers
  const textWithoutPrices = cleanedText
    .replace(/\b(?:under|below|less\s+than|up\s*to|upto|max|maximum|within|above|over|more\s+than|at\s+least|min|minimum|between)\s*(?:rs\.?|inr|₹)?\s*\d{3,5}(?:\s*(?:and|to|-)\s*(?:rs\.?|inr|₹)?\s*\d{3,5})?/gi, ' ')
    .replace(/(?:rs\.?|inr|₹)\s*\d{3,5}/gi, ' ');

  const category = extractCategory(textWithoutPrices);
  const { matched: colors, remaining: afterColor } = matchEntryList(textWithoutPrices, COLOR_ENTRIES);
  const { matched: materials, remaining: afterMat } = matchEntryList(afterColor, MATERIAL_ENTRIES);
  const { matched: occasions } = matchEntryList(afterMat, OCCASION_ENTRIES);
  const { matched: sleeves } = matchEntryList(afterMat, SLEEVE_ENTRIES);
  const { matched: fits } = matchEntryList(afterMat, FIT_ENTRIES);
  const { matched: patterns } = matchEntryList(afterMat, PATTERN_ENTRIES);
  const { matched: cuts } = matchEntryList(afterMat, CUT_ENTRIES);
  const { matched: lengths } = matchEntryList(afterMat, LENGTH_ENTRIES);
  const { matched: embellishments } = matchEntryList(afterMat, EMBELLISHMENT_ENTRIES);
  const { matched: brands } = matchEntryList(afterMat, BRAND_ENTRIES);

  const size = extractAlphaSizeFromQuery(rawQuery);
  const { waist, inseam } = extractWaistAndInseamFromQuery(rawQuery, category);

  // Check if shopper explicitly mentioned "embroidered" (positive)
  const positiveEmbroidered =
    !excludeKeys.includes('work:embroidered') &&
    /\b(?:embroidered|embroidery)\b/i.test(cleanedText);

  const searchKeys = [];
  const constraints = {};

  if (category) {
    searchKeys.push(`cat:${category}`);
    constraints.category = category;
  }
  if (colors.length > 0) {
    searchKeys.push(`color:${colors[0].canonical}`);
    constraints.color = colors[0].display;
  }
  if (size) {
    searchKeys.push(`size:${size}`);
    constraints.size = size;
  }
  if (waist !== null) {
    searchKeys.push(`waist:${waist}`);
    constraints.waist = waist;
  }
  if (inseam !== null) {
    searchKeys.push(`inseam:${inseam}`);
    constraints.inseam = inseam;
  }
  if (materials.length > 0) {
    searchKeys.push(`material:${materials[0].canonical}`);
    constraints.material = materials[0].display;
  }
  if (occasions.length > 0) {
    searchKeys.push(`occasion:${occasions[0].canonical}`);
    constraints.occasion = occasions[0].display;
  }
  if (sleeves.length > 0) {
    searchKeys.push(`sleeve:${sleeves[0].canonical}`);
    constraints.sleeve = sleeves[0].display;
  }
  if (fits.length > 0 && !(cuts.length > 0 && fits[0].canonical === 'straight' && category === 'kurtas')) {
    searchKeys.push(`fit:${fits[0].canonical}`);
    constraints.fit = fits[0].display;
  }
  if (patterns.length > 0) {
    searchKeys.push(`pattern:${patterns[0].canonical}`);
    constraints.pattern = patterns[0].display;
  }
  if (cuts.length > 0 && (category === 'kurtas' || cuts[0].canonical !== 'straight')) {
    searchKeys.push(`cut:${cuts[0].canonical}`);
    constraints.cut = cuts[0].display;
  }
  if (lengths.length > 0) {
    searchKeys.push(`length:${lengths[0].canonical}`);
    constraints.length = lengths[0].display;
  }
  if (embellishments.length > 0 && embellishments[0].canonical !== 'embroidered') {
    searchKeys.push(`embellishment:${embellishments[0].canonical}`);
    constraints.embellishment = embellishments[0].display;
  }
  if (positiveEmbroidered) {
    searchKeys.push('work:embroidered');
    constraints.work = 'Embroidered';
  }
  if (brands.length > 0) {
    searchKeys.push(`brand:${brands[0].canonical}`);
    constraints.brand = brands[0].display;
  }

  // Stock > 0 is ALWAYS enforced by default per founder rule #1 (items shown must be buyable)
  const inStockOnly = !/\binclude\s+out\s+of\s+stock\b/i.test(textLower);
  if (inStockOnly) {
    searchKeys.push('stock:in_stock');
  }

  if (priceMin !== null) constraints.priceMin = priceMin;
  if (priceMax !== null) constraints.priceMax = priceMax;
  if (relativePrice) constraints.relativePrice = relativePrice;
  if (excludeKeys.length > 0) constraints.exclude = excludeKeys;
  if (sort !== 'relevance') constraints.sort = sort;

  return {
    search_key: Array.from(new Set(searchKeys)),
    exclude_keys: excludeKeys,
    constraints,
    priceMin,
    priceMax,
    relativePrice,
    inStockOnly,
    sort,
    rawQuery,
  };
}
