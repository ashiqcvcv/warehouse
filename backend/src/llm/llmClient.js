import OpenAI from 'openai';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

dotenv.config({ path: path.join(REPO_ROOT, '.env') });

/**
 * Mutable runtime configuration so the model or provider can be swapped on the fly
 * without touching any caller code.
 */
const runtimeConfig = {
  apiKey: process.env.OPENAI_API_KEY || '',
  model: process.env.LLM_MODEL || 'gpt-4o-mini',
  baseURL: process.env.LLM_BASE_URL || 'https://api.openai.com/v1',
  timeoutMs: Number(process.env.LLM_TIMEOUT_MS) || 15000,
  strict: String(process.env.LLM_STRICT || 'false').toLowerCase() === 'true',
};

let cachedClient = null;
let cachedClientKey = '';

/**
 * Swap model, provider baseURL, or API key on the fly.
 */
export function configureLLM({ apiKey, model, baseURL, timeoutMs, strict } = {}) {
  if (apiKey !== undefined) runtimeConfig.apiKey = apiKey;
  if (model !== undefined) runtimeConfig.model = model;
  if (baseURL !== undefined) runtimeConfig.baseURL = baseURL;
  if (timeoutMs !== undefined) runtimeConfig.timeoutMs = Number(timeoutMs);
  if (strict !== undefined) runtimeConfig.strict = Boolean(strict);
  cachedClient = null;
  cachedClientKey = '';
}

export function isLLMConfigured() {
  return Boolean(runtimeConfig.apiKey && runtimeConfig.apiKey.trim().length > 0);
}

export function getActiveModelInfo() {
  return {
    provider: runtimeConfig.baseURL.includes('openai.com') ? 'openai' : 'openai-compatible',
    model: runtimeConfig.model,
    baseURL: runtimeConfig.baseURL,
    configured: isLLMConfigured(),
    strict: runtimeConfig.strict,
  };
}

function getClient() {
  const key = `${runtimeConfig.apiKey}::${runtimeConfig.baseURL}::${runtimeConfig.timeoutMs}`;
  if (!cachedClient || cachedClientKey !== key) {
    cachedClient = new OpenAI({
      apiKey: runtimeConfig.apiKey,
      baseURL: runtimeConfig.baseURL,
      timeout: runtimeConfig.timeoutMs,
      maxRetries: 1,
    });
    cachedClientKey = key;
  }
  return cachedClient;
}

/**
 * Dedicated LLM call function built against the OpenAI Chat Completions API.
 * Designed so the model/provider can be swapped via env vars or configureLLM() on the fly.
 */
export async function callLLM({
  messages,
  tools,
  toolChoice,
  model,
  temperature = 0,
  maxTokens = 600,
  responseFormat,
} = {}) {
  if (!isLLMConfigured()) {
    const err = new Error(
      'LLM provider not configured: set OPENAI_API_KEY in .env (or run in deterministic local mode).'
    );
    err.code = 'LLM_NOT_CONFIGURED';
    throw err;
  }

  const client = getClient();
  const payload = {
    model: model || runtimeConfig.model,
    messages,
    temperature,
    max_tokens: maxTokens,
  };

  if (Array.isArray(tools) && tools.length > 0) {
    payload.tools = tools;
    if (toolChoice) {
      payload.tool_choice = toolChoice;
    }
  }

  if (responseFormat) {
    payload.response_format = responseFormat;
  }

  try {
    const response = await client.chat.completions.create(payload);
    return response;
  } catch (cause) {
    const status = cause?.status || cause?.code || 'NETWORK_ERROR';
    const err = new Error(
      `LLM provider unreachable or returned an error (${status}) for model "${payload.model}" at ${runtimeConfig.baseURL}: ${cause?.message || String(cause)}`
    );
    err.code = 'LLM_UNREACHABLE';
    err.cause = cause;
    throw err;
  }
}

/**
 * Extracts normalized tool calls from an OpenAI chat completion response.
 * Returns: Array<{ id: string, name: string, arguments: object, rawArguments: string }>
 */
export function getToolCalls(response) {
  const rawCalls = response?.choices?.[0]?.message?.tool_calls;
  if (!Array.isArray(rawCalls) || rawCalls.length === 0) {
    return [];
  }

  return rawCalls
    .filter((tc) => tc.type === 'function' && tc.function)
    .map((tc) => {
      const rawArgs = tc.function.arguments || '{}';
      let parsedArgs = {};
      try {
        parsedArgs = JSON.parse(rawArgs);
      } catch {
        parsedArgs = { _parseError: true, raw: rawArgs };
      }
      return {
        id: tc.id,
        name: tc.function.name,
        arguments: parsedArgs,
        rawArguments: rawArgs,
      };
    });
}

/**
 * Extracts plain text content from an OpenAI chat completion response.
 */
export function getTextContent(response) {
  return (response?.choices?.[0]?.message?.content || '').trim();
}

/**
 * Extracts token usage metadata from an OpenAI chat completion response.
 */
export function getUsage(response) {
  const u = response?.usage;
  if (!u) return null;
  return {
    promptTokens: u.prompt_tokens ?? 0,
    completionTokens: u.completion_tokens ?? 0,
    totalTokens: u.total_tokens ?? 0,
  };
}

/**
 * General-purpose helper to execute a single tool-calling roundtrip:
 * calls the LLM with tool definitions, invokes matching local executors, and returns both.
 */
export async function invokeWithTools({
  messages,
  tools,
  toolExecutors = {},
  toolChoice = 'auto',
  model,
  temperature = 0,
}) {
  const response = await callLLM({
    messages,
    tools,
    toolChoice,
    model,
    temperature,
  });

  const toolCalls = getToolCalls(response);
  const toolResults = [];

  for (const call of toolCalls) {
    const executor = toolExecutors[call.name];
    if (typeof executor === 'function') {
      const output = await executor(call.arguments);
      toolResults.push({
        id: call.id,
        name: call.name,
        arguments: call.arguments,
        output,
      });
    }
  }

  return {
    response,
    toolCalls,
    toolResults,
    text: getTextContent(response),
    usage: getUsage(response),
  };
}
