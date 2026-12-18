import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { intentClassifierMiddleware } from './middleware/intentClassifierMiddleware.js';
import { handleMessage } from './services/messageService.js';
import { loadAssistantConfig } from './config/configLoader.js';
import { loadProductCatalog } from './tools/productCatalogTool.js';
import { loadHelpCenter } from './tools/helpCenterTool.js';
import { getActiveModelInfo } from './llm/llmClient.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

dotenv.config({ path: path.join(REPO_ROOT, '.env') });

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Warm caches on startup so first request is instant
const catalogMeta = loadProductCatalog().meta;
const helpMeta = loadHelpCenter().meta;

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    catalog: catalogMeta,
    help_centre: helpMeta,
    llm: getActiveModelInfo(),
    config: loadAssistantConfig(),
  });
});

app.get('/api/config', (_req, res) => {
  res.json(loadAssistantConfig());
});

async function messageRouteHandler(req, res) {
  try {
    const message = req.body?.message ?? req.body?.query ?? '';
    const page = Number(req.body?.page) || 1;
    const pageSize = req.body?.pageSize ? Number(req.body.pageSize) : undefined;
    const previousState = req.body?.previousState || null;

    const result = await handleMessage({
      message,
      page,
      pageSize,
      previousState,
      intentClassification: req.intentClassification,
    });

    res.json(result);
  } catch (err) {
    const statusCode = err?.code === 'LLM_UNREACHABLE' ? 503 : 500;
    res.status(statusCode).json({
      error: err?.message || 'Unexpected error processing message.',
      code: err?.code || 'INTERNAL_ERROR',
    });
  }
}

// Both /api/message and /message go through intentClassifierMiddleware
app.post('/api/message', intentClassifierMiddleware, messageRouteHandler);
app.post('/message', intentClassifierMiddleware, messageRouteHandler);

app.listen(PORT, () => {
  console.log(`NuShop Shopping Assistant API listening on http://localhost:${PORT}`);
  console.log(
    `Loaded ${catalogMeta.total_variants} variants (${catalogMeta.in_stock_variants} in stock) and ${helpMeta.total_sections} current help sections.`
  );
});
