import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildHelpCenter } from '../../scripts/processHelpCenter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const HELP_CENTER_PATH = path.resolve(__dirname, '..', '..', 'data', 'help_center.json');

let cachedHelpCenter = null;

export function loadHelpCenter(forceReload = false) {
  if (!cachedHelpCenter || forceReload) {
    if (!fs.existsSync(HELP_CENTER_PATH)) {
      buildHelpCenter();
    }
    cachedHelpCenter = JSON.parse(fs.readFileSync(HELP_CENTER_PATH, 'utf8'));
  }
  return cachedHelpCenter;
}

/**
 * OpenAI-compatible tool definition for help_center.json retrieval.
 */
export const HELP_CENTER_TOOL_DEF = {
  type: 'function',
  function: {
    name: 'search_help_center',
    description:
      'Retrieve the most relevant current NuShop Help Centre policy section with exact clickable URL and version metadata. Abstains with HC-UNKNOWN when the help centre does not cover the question.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'The shopper help/policy question.',
        },
        topic: {
          type: 'string',
          description: 'Optional classified help topic.',
        },
      },
      required: ['query'],
    },
  },
};

// Explicit rules for questions that MUST abstain (not covered by help_centre/ or require live data/human)
const ABSTAIN_PATTERNS = [
  {
    topic: 'international_shipping',
    reason: 'not_in_help_centre',
    regex: /\b(?:nepal|international|abroad|overseas|outside\s+india|foreign|usa|united\s+states|uk|united\s+kingdom|dubai|uae|singapore|canada|australia|pakistan|bangladesh|sri\s+lanka|bhutan|europe)\b/i,
    message:
      "I don't have anything on international shipping in our help pages, so I don't want to guess. Support can confirm:",
  },
  {
    topic: 'order_tracking',
    reason: 'no_order_data',
    regex: /\b(?:where\s+is\s+my\s+order|track\s+(?:my\s+)?order|order\s+status|has\s+my\s+order\s+shipped|where\s+is\s+my\s+package|my\s+parcel)\b/i,
    message:
      "I don't have access to live order tracking or your order details, so I can't check where your package is. Please check My Orders or reach out to support:",
    routeToContactArticle: true,
  },
  {
    topic: 'support_complaint',
    reason: 'requires_human_support',
    regex: /\b(?:rude|misbehaved|complaint|complain|harass|unprofessional|delivery\s+(?:person|guy|boy|agent|driver))\b/i,
    message:
      "I'm sorry you had a bad experience. I don't have a help article for filing delivery complaints, and our support team should handle this directly:",
    routeToContactArticle: true,
  },
  {
    topic: 'gift_wrap',
    reason: 'not_in_help_centre',
    regex: /\b(?:gift\s*wrap|gift\s*card|gift\s*voucher|store\s*credit|loyalty\s*points|membership)\b/i,
    message:
      "I don't have information on gift wrapping, gift cards, or loyalty programs in our help pages, so I don't want to guess. Support can confirm:",
  },
];

// Topic -> preferred section IDs (strictly current articles only)
const TOPIC_TO_ENTRY_HINTS = {
  size_exchange: ['HC-014#exchanging-for-a-different-size'],
  returns: ['HC-014#returning-for-a-refund', 'HC-014#how-to-start-one'],
  delivery_charges: ['HC-001#when-delivery-is-free', 'HC-001#express-delivery'],
  delivery_timelines: ['HC-002#standard-delivery', 'HC-002#delays'],
  refund_timelines: ['HC-003#when-the-money-reaches-you', 'HC-003#after-we-receive-the-item'],
  cancel_order: ['HC-004#before-dispatch', 'HC-004#after-dispatch'],
  size_guide: ['HC-005#mens-shirts', 'HC-005#mens-trousers', 'HC-005#womens-kurtas-and-dresses'],
  payment_methods: ['HC-006#what-we-accept', 'HC-006#emi'],
  emi: ['HC-006#emi'],
  damaged_item: ['HC-007#what-to-do', 'HC-007#what-happens-next'],
  cod: ['HC-008#cash-on-delivery'],
  offers_coupons: ['HC-010#using-a-coupon', 'HC-010#sale-items'],
  contact: ['HC-011#contact-us'],
};

const TOPIC_DETECTORS = [
  { topic: 'size_exchange', regex: /\b(?:exchange|swap\s+size|different\s+size|size\s+doesn'?t\s+fit|wrong\s+size|change\s+size)\b/i },
  { topic: 'returns', regex: /\b(?:return|returns|returning|send\s+back|return\s+policy|how\s+long.*return)\b/i },
  { topic: 'refund_timelines', regex: /\b(?:refund|money\s+back|when.*refund|refund\s+timeline)\b/i },
  { topic: 'delivery_charges', regex: /\b(?:delivery\s+free|free\s+delivery|free\s+shipping|shipping\s+cost|delivery\s+charge|delivery\s+fee|express\s+delivery)\b/i },
  { topic: 'cancel_order', regex: /\b(?:cancel|cancellation)\b/i },
  { topic: 'delivery_timelines', regex: /\b(?:when\s+will.*arrive|delivery\s+time|how\s+long.*deliver|how\s+many\s+days.*deliver|dispatch|shipping\s+time|arrive)\b/i },
  { topic: 'cod', regex: /\b(?:cod|cash\s+on\s+delivery|pay\s+cash|pay\s+on\s+delivery)\b/i },
  { topic: 'emi', regex: /\b(?:emi|installment|instalment)\b/i },
  { topic: 'payment_methods', regex: /\b(?:payment|pay\s+with|upi|credit\s+card|debit\s+card|net\s*banking|wallet)\b/i },
  { topic: 'damaged_item', regex: /\b(?:damaged|broken|torn|defective|wrong\s+item|stain|missing\s+item)\b/i },
  { topic: 'offers_coupons', regex: /\b(?:coupon|promo\s*code|discount\s*code|offer|sale\s+item)\b/i },
  { topic: 'size_guide', regex: /\b(?:size\s+guide|size\s+chart|measurements|chest\s+size|how\s+to\s+measure)\b/i },
  { topic: 'contact', regex: /\b(?:contact|customer\s+care|customer\s+support|helpline|phone\s+number|email\s+support)\b/i },
];

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function formatDateReadable(isoDate) {
  if (!isoDate) return '';
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function detectHelpTopic(query) {
  for (const rule of ABSTAIN_PATTERNS) {
    if (rule.regex.test(query)) return rule.topic;
  }
  for (const det of TOPIC_DETECTORS) {
    if (det.regex.test(query)) return det.topic;
  }
  return 'general_help';
}

function formatEntryCitation(entry) {
  return {
    article_id: entry.article_id,
    title: entry.title,
    section: entry.section,
    url: entry.url,
    section_url: entry.section_url,
    display_url: entry.section_url.replace(/^https?:\/\//, ''),
    version: entry.version,
    last_updated: entry.last_updated,
    last_updated_readable: formatDateReadable(entry.last_updated),
    status: entry.status,
  };
}

/**
 * Deterministic retrieval over help_center.json (current articles only).
 */
export function searchHelpCenter({ query, topic: explicitTopic } = {}) {
  const helpCenter = loadHelpCenter();
  // Defensive filter: strictly current articles only (HC-009 is excluded at build time AND here)
  const currentEntries = (helpCenter.entries || []).filter((e) => e.status === 'current');
  const fallback = helpCenter.unknown_help_fallback;

  const detectedTopic = explicitTopic || detectHelpTopic(query);

  // 1. Check explicit abstention / out-of-scope rules first
  for (const rule of ABSTAIN_PATTERNS) {
    if (rule.regex.test(query)) {
      const contactEntry = currentEntries.find((e) => e.article_id === 'HC-011') || null;
      return {
        found: false,
        abstained: true,
        reason: rule.reason,
        topic: rule.topic,
        answer: rule.message,
        citation: rule.routeToContactArticle && contactEntry ? formatEntryCitation(contactEntry) : null,
        not_found_card: {
          title: 'NOTHING FOUND IN HELP CENTRE',
          body: rule.message,
          contact_url: fallback.contact_url,
          display_url: fallback.contact_url.replace(/^https?:\/\//, ''),
        },
        understood_as: [
          { key: 'route', label: 'route = help_centre', status: 'info' },
          { key: 'topic', label: `topic = ${rule.topic}`, status: 'info' },
        ],
      };
    }
  }

  // 2. Score current help sections
  const queryTokens = tokenize(query);
  const queryLower = String(query || '').toLowerCase();
  const preferredIds = TOPIC_TO_ENTRY_HINTS[detectedTopic] || [];

  const scored = currentEntries.map((entry) => {
    let score = 0;

    // Strong boost for exact topic mapping
    const prefIdx = preferredIds.indexOf(entry.id);
    if (prefIdx === 0) score += 12;
    else if (prefIdx > 0) score += 8;

    // Specific sub-section disambiguation (e.g., express delivery vs free delivery; after dispatch vs before dispatch)
    if (entry.id === 'HC-001#express-delivery' && /\bexpress\b/i.test(queryLower)) score += 10;
    if (entry.id === 'HC-004#after-dispatch' && /\b(?:after\s+dispatch|already\s+shipped|dispatched)\b/i.test(queryLower)) score += 10;
    if (entry.id === 'HC-005#mens-trousers' && /\b(?:trouser|pant|waist|inseam)\b/i.test(queryLower)) score += 10;
    if (entry.id === 'HC-005#womens-kurtas-and-dresses' && /\b(?:kurta|dress|women)\b/i.test(queryLower)) score += 10;
    if (entry.id === 'HC-010#sale-items' && /\bsale\b/i.test(queryLower)) score += 6;

    const entryText = `${entry.title} ${entry.section} ${entry.content}`.toLowerCase();
    const entryKeywords = new Set(entry.keywords || []);

    for (const tok of queryTokens) {
      if (entryKeywords.has(tok)) score += 2.5;
      else if (tok.length >= 4 && entryText.includes(tok)) score += 1.2;
    }

    return { entry, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];

  // 3. Abstain if no section reaches confidence threshold
  if (!best || best.score < 4.5) {
    const body = fallback.message_template;
    return {
      found: false,
      abstained: true,
      reason: 'below_confidence_threshold',
      topic: detectedTopic,
      answer: body,
      citation: null,
      not_found_card: {
        title: 'NOTHING FOUND IN HELP CENTRE',
        body,
        contact_url: fallback.contact_url,
        display_url: fallback.contact_url.replace(/^https?:\/\//, ''),
      },
      understood_as: [
        { key: 'route', label: 'route = help_centre', status: 'info' },
        { key: 'topic', label: `topic = ${detectedTopic}`, status: 'info' },
      ],
    };
  }

  const chosen = best.entry;
  // Clean markdown bold markers for plain text if needed while preserving exact policy facts
  const cleanAnswer = chosen.content.replace(/\n+/g, ' ').replace(/\s{2,}/g, ' ').trim();

  return {
    found: true,
    abstained: false,
    reason: 'matched_current_article',
    topic: detectedTopic,
    score: Number(best.score.toFixed(2)),
    answer: cleanAnswer,
    citation: formatEntryCitation(chosen),
    not_found_card: null,
    understood_as: [
      { key: 'route', label: 'route = help_centre', status: 'info' },
      { key: 'topic', label: `topic = ${detectedTopic}`, status: 'info' },
    ],
  };
}
