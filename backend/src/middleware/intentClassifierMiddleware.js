import { searchWithTrend } from '../lib/searchWithTrend.js';
import { detectHelpTopic } from '../tools/helpCenterTool.js';

const GREETING_REGEX = /^(?:hi|hello|hey|namaste|good\s+(?:morning|afternoon|evening)|yo|hola|thanks|thank\s+you)[\s!.,?]*$/i;

const HELP_INTENT_REGEX =
  /\b(?:return|returns|returning|exchange|swap\s+size|different\s+size|size\s+doesn'?t\s+fit|refund|delivery|shipping|ship\s+to|arrive|dispatch|cod|cash\s+on\s+delivery|payment|upi|emi|credit\s+card|debit\s+card|cancel|cancellation|damaged|defective|wrong\s+item|coupon|promo\s*code|size\s+guide|size\s+chart|where\s+is\s+my\s+order|track\s+my\s+order|order\s+status|contact|customer\s+(?:care|support)|helpline|rude|complaint|gift\s*wrap|gift\s*card|international)\b/i;

const DANGLING_REFERENCE_REGEX =
  /^(?:is\s+(?:this|it|that)\s+(?:available|in\s+stock)|do\s+you\s+have\s+(?:this|it|that)|does\s+(?:this|it|that)\s+come)\b/i;

const FOLLOW_UP_LEAD_REGEX =
  /^(?:then|actually|what\s+about|how\s+about|any\s+in|show\s+me\s+in|instead|make\s+it|only|under|below|above|over|in\s+(?:waist|size|white|black|navy|beige|maroon|olive|ivory|teal|blush|charcoal|emerald|indigo|mustard|rust))\b/i;

/**
 * Pure intent classifier shared by the Express middleware, CLI, and Eval runner.
 * Routes every message into one of three routes:
 *   - 'help_centre'
 *   - 'product_search'
 *   - 'unknown'
 */
export function classifyIntent({ message = '', previousState = null } = {}) {
  const trimmed = String(message || '').trim();

  if (!trimmed) {
    return {
      route: 'unknown',
      topic: 'empty_message',
      confidence: 1.0,
      isFollowUp: false,
      reason: 'Empty message.',
    };
  }

  // 1. Pure greeting / smalltalk
  if (GREETING_REGEX.test(trimmed)) {
    return {
      route: 'unknown',
      topic: 'greeting',
      confidence: 0.99,
      isFollowUp: false,
      reason: 'Greeting or social message.',
    };
  }

  // 2. Help / policy / support intent
  if (HELP_INTENT_REGEX.test(trimmed)) {
    const topic = detectHelpTopic(trimmed);
    return {
      route: 'help_centre',
      topic,
      confidence: 0.95,
      isFollowUp: false,
      reason: `Matched help-centre intent (${topic}).`,
    };
  }

  // 3. Dangling reference ("is this available in XL") with no prior product context
  if (DANGLING_REFERENCE_REGEX.test(trimmed) && !previousState) {
    return {
      route: 'unknown',
      topic: 'ambiguous_reference',
      confidence: 0.95,
      isFollowUp: false,
      reason: 'Refers to an unspecified product ("this"/"it") with no product in context.',
    };
  }

  // 4. Inspect parsed product signals using shared searchWithTrend
  const parsed = searchWithTrend(trimmed, { mode: 'query' });
  const constraintKeys = Object.keys(parsed.constraints);
  const hasProductSignals = constraintKeys.length > 0;

  // Check if this is a multi-turn follow-up on a previous product search
  const isFollowUp =
    Boolean(previousState && previousState.route === 'product_search') &&
    (FOLLOW_UP_LEAD_REGEX.test(trimmed) ||
      (hasProductSignals && !parsed.constraints.category));

  if (hasProductSignals || isFollowUp) {
    return {
      route: 'product_search',
      topic: parsed.constraints.category || (isFollowUp ? previousState?.constraints?.category || 'follow_up' : 'catalog_search'),
      confidence: hasProductSignals ? 0.95 : 0.85,
      isFollowUp,
      reason: isFollowUp
        ? 'Follow-up constraint refinement on active product search.'
        : `Extracted product constraints: ${constraintKeys.join(', ')}.`,
    };
  }

  // 5. Fallback: neither product nor help (e.g. "500ml doodh chahiye", nonsense, off-catalog)
  return {
    route: 'unknown',
    topic: 'out_of_scope',
    confidence: 0.9,
    isFollowUp: false,
    reason: 'Message does not match NuShop clothing catalog attributes or Help Centre policies.',
  };
}

/**
 * Express middleware that classifies every incoming /message request before hitting route handlers.
 * Attaches `req.intentClassification` with `{ route, topic, confidence, isFollowUp, reason }`.
 */
export function intentClassifierMiddleware(req, res, next) {
  const message = req.body?.message ?? req.body?.query ?? '';
  const previousState = req.body?.previousState || null;

  req.intentClassification = classifyIntent({ message, previousState });
  next();
}
