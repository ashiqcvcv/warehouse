import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { searchWithTrend, sanitizeDescription } from '../src/lib/searchWithTrend.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const SOURCE_CATALOG_PATH = path.join(REPO_ROOT, 'data', 'catalog.json');
const OUTPUT_DIR = path.join(REPO_ROOT, 'backend', 'data');
const OUTPUT_PATH = path.join(OUTPUT_DIR, 'product_catalog.json');

export function buildProductCatalog() {
  const rawProducts = JSON.parse(fs.readFileSync(SOURCE_CATALOG_PATH, 'utf8'));

  const items = [];
  const skuCounts = new Map();
  let titleParsedCount = 0;
  let injectionFlaggedCount = 0;
  let mrpAnomalyCount = 0;
  let inStockCount = 0;

  for (const product of rawProducts) {
    const { description: safeDescription, hasInjection } = sanitizeDescription(product.description);
    if (hasInjection) injectionFlaggedCount += 1;

    const isStructured = Array.isArray(product.option_types) && product.option_types.length > 0;
    if (!isStructured) titleParsedCount += 1;

    for (const variant of product.variants || []) {
      const seen = (skuCounts.get(variant.sku) || 0) + 1;
      skuCounts.set(variant.sku, seen);

      const indexed = searchWithTrend({ product, variant }, { mode: 'index' });
      const opts = indexed.normalized.options;
      const attrs = indexed.normalized.attributes;

      const price = Number(variant.price);
      const rawMrp = variant.mrp !== null && variant.mrp !== undefined ? Number(variant.mrp) : null;
      const mrpValid = rawMrp !== null && rawMrp > price;
      if (rawMrp !== null && rawMrp <= price) {
        mrpAnomalyCount += 1;
      }

      const stock = Number(variant.stock);
      const inStock = stock > 0;
      if (inStock) inStockCount += 1;

      items.push({
        // Unique variant identifier (disambiguates the 3 duplicate SKUs in catalog.json)
        variant_id: `${product.product_id}::${variant.sku}`,
        product_id: product.product_id,
        sku: variant.sku,

        // Dedicated frontend-ready general fields
        name: product.title,
        brand: product.brand || null,
        category: indexed.normalized.category,
        category_path: product.category_path || [],
        description: safeDescription,
        price,
        mrp: mrpValid ? rawMrp : null,
        raw_mrp: rawMrp,
        mrp_valid: mrpValid,
        stock,
        in_stock: inStock,

        // Promoted option & attribute fields for fast FE badges & filtering
        color: opts.color || null,
        size: opts.size || null,
        waist: opts.waist !== undefined ? Number(opts.waist) : null,
        inseam: opts.inseam !== undefined ? Number(opts.inseam) : null,
        material: attrs.material || null,
        fit: attrs.fit || null,
        occasion: attrs.occasion || null,
        sleeve: attrs.sleeve || null,
        pattern: attrs.pattern || null,
        cut: attrs.cut || null,
        length: attrs.length || null,
        work: attrs.work || null,
        embellishment: attrs.embellishment || null,

        options: opts,
        attributes: attrs,

        // Provenance & safety metadata
        data_source: indexed.data_source,
        field_sources: indexed.field_sources,
        has_injection_warning: hasInjection,

        // Shared searchWithTrend canonical key array
        search_key: indexed.search_key,
      });
    }
  }

  const duplicateSkus = Array.from(skuCounts.entries())
    .filter(([, count]) => count > 1)
    .map(([sku, count]) => ({ sku, count }));

  const output = {
    meta: {
      generated_at: new Date().toISOString(),
      source: 'data/catalog.json',
      total_products: rawProducts.length,
      total_variants: items.length,
      in_stock_variants: inStockCount,
      out_of_stock_variants: items.length - inStockCount,
      title_parsed_products: titleParsedCount,
      duplicate_skus_resolved: duplicateSkus,
      sanitized_descriptions: injectionFlaggedCount,
      mrp_anomalies_flagged: mrpAnomalyCount,
    },
    items,
  };

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf8');
  return output;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const result = buildProductCatalog();
  console.log(`Processed catalog -> ${OUTPUT_PATH}`);
  console.log(JSON.stringify(result.meta, null, 2));
}
