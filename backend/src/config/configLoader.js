import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
export const CONFIG_PATH = path.join(REPO_ROOT, 'assistant_config.yaml');

const DEFAULT_CONFIG = {
  persona: 'warm_helpful',
  language: 'en',
  verbosity: 'normal',
  max_results: 10,
  max_history_messages: 3,
  currency: 'INR',
  currency_symbol: '₹',
  show_reasoning: true,
  show_relaxed_alternatives: true,
};

let cachedMtime = 0;
let cachedConfig = { ...DEFAULT_CONFIG };

/**
 * Dynamically loads assistant_config.yaml on every call (with mtime cache).
 * Editing assistant_config.yaml takes effect immediately without restarting or changing code.
 */
export function loadAssistantConfig(overrides = {}) {
  try {
    const stat = fs.statSync(CONFIG_PATH);
    if (stat.mtimeMs !== cachedMtime) {
      const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
      const parsed = yaml.load(raw) || {};
      cachedConfig = {
        ...DEFAULT_CONFIG,
        ...parsed,
      };
      cachedMtime = stat.mtimeMs;
    }
  } catch {
    cachedConfig = { ...DEFAULT_CONFIG };
  }

  return {
    ...cachedConfig,
    ...overrides,
  };
}
