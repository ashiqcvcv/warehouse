import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const HELP_DIR = path.join(REPO_ROOT, 'data', 'help_centre');
const OUTPUT_DIR = path.join(REPO_ROOT, 'backend', 'data');
const OUTPUT_PATH = path.join(OUTPUT_DIR, 'help_center.json');

function slugifyAnchor(heading) {
  return String(heading || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function parseFrontmatterAndBody(rawMarkdown) {
  const match = rawMarkdown.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  if (!match) {
    return { frontmatter: {}, body: rawMarkdown.trim() };
  }
  const frontmatter = yaml.load(match[1]) || {};
  const body = match[2].trim();
  return { frontmatter, body };
}

function splitSections(body, fallbackTitle) {
  const lines = body.split(/\r?\n/);
  const sections = [];
  let currentHeading = null;
  let buffer = [];

  for (const line of lines) {
    const h2 = line.match(/^##\s+(.+)$/);
    if (h2) {
      if (currentHeading !== null || buffer.join('\n').trim().length > 0) {
        sections.push({
          heading: currentHeading || fallbackTitle,
          content: buffer.join('\n').trim(),
        });
      }
      currentHeading = h2[1].trim();
      buffer = [];
    } else {
      buffer.push(line);
    }
  }

  if (currentHeading !== null || buffer.join('\n').trim().length > 0) {
    sections.push({
      heading: currentHeading || fallbackTitle,
      content: buffer.join('\n').trim(),
    });
  }

  return sections.filter((s) => s.content.length > 0);
}

function extractKeywords(text) {
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'you', 'your', 'can', 'will',
    'have', 'not', 'but', 'all', 'any', 'our', 'has', 'was', 'once', 'within', 'before', 'after',
    'when', 'what', 'how', 'per', 'may', 'must', 'into', 'also', 'more', 'most', 'only',
  ]);
  const tokens = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));
  return Array.from(new Set(tokens));
}

function formatDate(rawDate) {
  if (!rawDate) return '';
  const d = rawDate instanceof Date ? rawDate : new Date(rawDate);
  if (Number.isNaN(d.getTime())) return String(rawDate);
  return d.toISOString().slice(0, 10);
}

export function buildHelpCenter() {
  const files = fs
    .readdirSync(HELP_DIR)
    .filter((f) => f.endsWith('.md'))
    .sort();

  const parsedArticles = [];
  const excludedSuperseded = [];

  for (const file of files) {
    const raw = fs.readFileSync(path.join(HELP_DIR, file), 'utf8');
    const { frontmatter, body } = parseFrontmatterAndBody(raw);

    const record = {
      file,
      article_id: String(frontmatter.article_id || '').trim(),
      title: String(frontmatter.title || '').trim(),
      url: String(frontmatter.url || '').trim(),
      last_updated: formatDate(frontmatter.last_updated),
      version: Number(frontmatter.version || 1),
      status: String(frontmatter.status || 'current').trim().toLowerCase(),
      superseded_by: frontmatter.superseded_by ? String(frontmatter.superseded_by).trim() : null,
      body,
    };

    // Enforce status precedence: never index superseded/deprecated articles
    if (record.status !== 'current') {
      excludedSuperseded.push({
        article_id: record.article_id,
        title: record.title,
        status: record.status,
        superseded_by: record.superseded_by,
        version: record.version,
        last_updated: record.last_updated,
        file: record.file,
      });
      continue;
    }

    parsedArticles.push(record);
  }

  // Enforce version precedence if multiple current files ever share the same URL or title slug
  const latestByUrl = new Map();
  for (const article of parsedArticles) {
    const key = article.url || article.article_id;
    const existing = latestByUrl.get(key);
    if (!existing) {
      latestByUrl.set(key, article);
    } else {
      const isNewer =
        article.version > existing.version ||
        (article.version === existing.version && article.last_updated > existing.last_updated);
      if (isNewer) {
        excludedSuperseded.push({
          article_id: existing.article_id,
          title: existing.title,
          status: 'older_version_replaced',
          superseded_by: article.article_id,
          version: existing.version,
          last_updated: existing.last_updated,
          file: existing.file,
        });
        latestByUrl.set(key, article);
      }
    }
  }

  const activeArticles = Array.from(latestByUrl.values()).sort((a, b) =>
    a.article_id.localeCompare(b.article_id)
  );

  // Build section-level entries with exact clickable URL anchors
  const entries = [];
  for (const article of activeArticles) {
    const sections = splitSections(article.body, article.title);
    for (const sec of sections) {
      const anchor = slugifyAnchor(sec.heading);
      const hasDistinctSection = sec.heading.toLowerCase() !== article.title.toLowerCase();
      const sectionUrl = hasDistinctSection ? `${article.url}#${anchor}` : article.url;

      entries.push({
        id: `${article.article_id}#${anchor}`,
        article_id: article.article_id,
        title: article.title,
        section: sec.heading,
        anchor: hasDistinctSection ? anchor : null,
        url: article.url,
        section_url: sectionUrl,
        version: article.version,
        last_updated: article.last_updated,
        status: article.status,
        content: sec.content,
        keywords: extractKeywords(`${article.title} ${sec.heading} ${sec.content}`),
      });
    }
  }

  const contactArticle = activeArticles.find((a) => a.article_id === 'HC-011');
  const contactUrl = contactArticle?.url || 'https://nushop.in/help/contact';

  // Dedicated unknown help guardrail entry so unanswerable questions are never hallucinated
  const unknownHelpFallback = {
    id: 'HC-UNKNOWN',
    article_id: 'HC-UNKNOWN',
    title: 'Nothing found in Help Centre',
    status: 'guardrail',
    url: contactUrl,
    contact_article_id: contactArticle?.article_id || 'HC-011',
    contact_url: contactUrl,
    contact_details:
      contactArticle?.body ||
      'Write to help@nushop.in or use the chat in My Orders. Phone support runs 10am-7pm, Monday to Saturday.',
    message_template:
      "I don't have information on that in our help pages, so I don't want to guess. Support can confirm:",
  };

  const output = {
    meta: {
      generated_at: new Date().toISOString(),
      source: 'data/help_centre/',
      total_source_files: files.length,
      active_articles: activeArticles.length,
      total_sections: entries.length,
      excluded_superseded: excludedSuperseded,
    },
    entries,
    unknown_help_fallback: unknownHelpFallback,
  };

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2), 'utf8');
  return output;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const result = buildHelpCenter();
  console.log(`Processed help centre -> ${OUTPUT_PATH}`);
  console.log(JSON.stringify(result.meta, null, 2));
}
