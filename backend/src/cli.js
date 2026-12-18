#!/usr/bin/env node
import { handleMessage } from './services/messageService.js';

function printVariant(v, symbol = '₹') {
  const details = [v.color, v.size ? `Size ${v.size}` : null, v.waist ? `W${v.waist}` : null, v.inseam ? `L${v.inseam}` : null, v.material, v.fit]
    .filter(Boolean)
    .join(' · ');
  const mrpStr = v.mrp ? ` (MRP ${symbol}${v.mrp.toLocaleString('en-IN')})` : '';
  const stockStr = v.in_stock ? `${v.stock} in stock` : 'Out of stock';
  const noteStr = v.note ? ` [${v.note}]` : '';
  console.log(`  - ${v.name}`);
  console.log(`    ${details}${noteStr}`);
  console.log(`    ${symbol}${v.price.toLocaleString('en-IN')}${mrpStr} · ${stockStr} · SKU: ${v.sku}`);
}

async function main() {
  const args = process.argv.slice(2);
  const jsonFlag = args.includes('--json');
  const pageIdx = args.indexOf('--page');
  const page = pageIdx !== -1 && args[pageIdx + 1] ? Number(args[pageIdx + 1]) : 1;

  const queryParts = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--json') continue;
    if (args[i] === '--page') {
      i += 1;
      continue;
    }
    queryParts.push(args[i]);
  }

  const query = queryParts.join(' ').trim();
  if (!query) {
    console.error('Usage: npm run query -- "navy shirt in L under 1500" [--page 1] [--json]');
    process.exit(1);
  }

  const result = await handleMessage({ message: query, page });

  if (jsonFlag) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  const sym = result.meta?.config?.currency_symbol || '₹';
  console.log('\n============================================================');
  console.log(`NuShop Shopping Assistant  |  Query: "${result.query}"`);
  console.log('============================================================');

  if (result.understood_as?.length > 0) {
    console.log(
      `UNDERSTOOD AS: ${result.understood_as.map((c) => `[${c.label}]`).join(' ')}`
    );
  }

  if (result.callout) {
    console.log(`\n! ${result.callout.title} ${result.callout.body}`);
  } else if (result.message) {
    console.log(`\n${result.message}`);
  }

  if (result.products?.length > 0) {
    console.log('');
    for (const v of result.products) {
      printVariant(v, sym);
    }
    if (result.pagination) {
      console.log(
        `\nPage ${result.pagination.page}/${result.pagination.totalPages} · Showing ${result.products.length} of ${result.pagination.total} matching variants`
      );
    }
  }

  if (result.relaxed) {
    if (result.relaxed.items?.length > 0) {
      console.log(`\n${result.relaxed.label}`);
      for (const v of result.relaxed.items) {
        printVariant(v, sym);
      }
    }
    if (result.relaxed.unavailable_exact?.length > 0) {
      console.log('\nExact-attribute variant (unavailable / over budget):');
      for (const v of result.relaxed.unavailable_exact) {
        printVariant(v, sym);
      }
    }
  }

  if (result.citation) {
    console.log('\nANSWERED FROM:');
    console.log(`  ${result.citation.title}`);
    console.log(`  Section: ${result.citation.section}`);
    console.log(`  URL: ${result.citation.section_url}`);
    console.log(
      `  ${result.citation.article_id} · v${result.citation.version} · updated ${result.citation.last_updated_readable}`
    );
  }

  if (result.not_found_card) {
    console.log(`\n[${result.not_found_card.title}]`);
    console.log(`  ${result.not_found_card.body}`);
    console.log(`  ${result.not_found_card.contact_url}`);
  }

  if (result.follow_up) {
    console.log(`\n${result.follow_up}`);
  }

  console.log(
    `\n(route=${result.route} | mode=${result.meta.mode} | latency=${result.meta.latency_ms}ms)\n`
  );
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
