import React, { useState, useEffect, useRef } from 'react';

const QUICK_EXAMPLES = [
  'navy shirt in L under 1500',
  'cheapest formal trousers in 32',
  "if the size doesn't fit can I exchange it",
  'do you ship to Nepal',
  'white shirt but not the expensive ones',
  'is delivery free',
];

const COLOR_SWATCHES = {
  navy: '#1e3a5f',
  white: '#f8fafc',
  'off white': '#f5f2e9',
  black: '#1f2937',
  beige: '#e5d5be',
  blush: '#f4c2c2',
  charcoal: '#475569',
  emerald: '#047857',
  indigo: '#3730a3',
  ivory: '#faf6e9',
  maroon: '#7f1d1d',
  mustard: '#ca8a04',
  olive: '#556b2f',
  rust: '#b45309',
  'sky blue': '#7dd3fc',
  teal: '#0f766e',
};

function formatCurrency(amount, symbol = '₹') {
  return `${symbol}${Number(amount).toLocaleString('en-IN')}`;
}

function renderBoldText(text) {
  if (!text) return null;
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function ProductCard({ item, currencySymbol = '₹' }) {
  const swatchHex = item.color ? COLOR_SWATCHES[item.color.toLowerCase()] : null;
  const subtitleParts = [
    item.color,
    item.size ? `Size ${item.size}` : null,
    item.waist ? `Waist ${item.waist}` : null,
    item.inseam ? `Inseam ${item.inseam}` : null,
    item.note ? item.note : item.material,
    item.note ? null : item.fit ? `${item.fit} fit` : null,
  ].filter(Boolean);

  return (
    <div className={`product-card ${item.in_stock ? '' : 'unavailable'}`}>
      <div
        className="product-swatch"
        style={
          swatchHex
            ? {
                background: `linear-gradient(145deg, ${swatchHex}22, ${swatchHex}55)`,
                borderColor: `${swatchHex}44`,
              }
            : undefined
        }
        title={item.color || item.category || 'Product'}
      />
      <div className="product-info">
        <div className="product-name">{item.name}</div>
        {subtitleParts.length > 0 && (
          <div className="product-subtitle">{subtitleParts.join(' · ')}</div>
        )}
        <div className="product-price-row">
          <span className="product-price">{formatCurrency(item.price, currencySymbol)}</span>
          {item.mrp && item.mrp > item.price && (
            <span className="product-mrp">{formatCurrency(item.mrp, currencySymbol)}</span>
          )}
          <span className={`stock-pill ${item.in_stock ? 'in-stock' : 'out-of-stock'}`}>
            {item.in_stock ? `${item.stock} in stock` : 'Out of stock'}
          </span>
        </div>
        <div className="product-sku">{item.sku}</div>
      </div>
    </div>
  );
}

function AssistantTurn({ turn, onPageChange, loading }) {
  const { query, response } = turn;
  const sym = response?.meta?.config?.currency_symbol || '₹';

  return (
    <div className="turn-block">
      <div className="user-bubble-row">
        <div className="user-bubble">{query}</div>
      </div>

      {response.understood_as && response.understood_as.length > 0 && !response.not_found_card && (
        <div className="understood-section">
          <div className="understood-label">UNDERSTOOD AS</div>
          <div className="chip-row">
            {response.understood_as.map((chip, idx) => (
              <span
                key={`${chip.key}-${idx}`}
                className={`chip ${chip.status === 'violated' ? 'violated' : ''}`}
              >
                {chip.label}
              </span>
            ))}
          </div>
        </div>
      )}

      {response.callout && (
        <div className="callout-warning">
          <strong>{response.callout.title}</strong> {response.callout.body}
        </div>
      )}

      {!response.callout && !response.not_found_card && response.message && (
        <p className="assistant-prose">{renderBoldText(response.message)}</p>
      )}

      {response.products && response.products.length > 0 && (
        <>
          <div className="product-list">
            {response.products.map((item) => (
              <ProductCard key={item.variant_id || item.sku} item={item} currencySymbol={sym} />
            ))}
          </div>
          {response.pagination && response.pagination.totalPages > 1 && (
            <div className="pagination-bar">
              <button
                type="button"
                className="page-btn"
                disabled={loading || response.pagination.page <= 1}
                onClick={() => onPageChange(turn, response.pagination.page - 1)}
              >
                ← Prev
              </button>
              <span>
                Page {response.pagination.page} of {response.pagination.totalPages} ({response.pagination.total}{' '}
                variants)
              </span>
              <button
                type="button"
                className="page-btn"
                disabled={loading || !response.pagination.hasMore}
                onClick={() => onPageChange(turn, response.pagination.page + 1)}
              >
                Next →
              </button>
            </div>
          )}
        </>
      )}

      {response.relaxed && (
        <>
          {response.relaxed.items && response.relaxed.items.length > 0 && (
            <>
              <div className="relaxed-label">{response.relaxed.label}</div>
              <div className="product-list">
                {response.relaxed.items.map((item) => (
                  <ProductCard key={`rel-${item.variant_id || item.sku}`} item={item} currencySymbol={sym} />
                ))}
              </div>
            </>
          )}
          {response.relaxed.unavailable_exact && response.relaxed.unavailable_exact.length > 0 && (
            <div className="product-list">
              {response.relaxed.unavailable_exact.map((item) => (
                <ProductCard key={`unavail-${item.variant_id || item.sku}`} item={item} currencySymbol={sym} />
              ))}
            </div>
          )}
        </>
      )}

      {response.citation && !response.not_found_card && (
        <div className="citation-card">
          <div className="citation-kicker">ANSWERED FROM</div>
          <div className="citation-title">{response.citation.title}</div>
          <div className="citation-section">Section: {response.citation.section}</div>
          <a
            className="citation-link"
            href={response.citation.section_url}
            target="_blank"
            rel="noreferrer"
          >
            {response.citation.display_url || response.citation.section_url}
          </a>
          <div className="citation-meta">
            {response.citation.article_id} · v{response.citation.version} · updated{' '}
            {response.citation.last_updated_readable || response.citation.last_updated}
          </div>
        </div>
      )}

      {response.not_found_card && (
        <div className="not-found-card">
          <div className="not-found-kicker">{response.not_found_card.title}</div>
          <p className="not-found-body">{response.not_found_card.body}</p>
          <a
            className="citation-link"
            href={response.not_found_card.contact_url}
            target="_blank"
            rel="noreferrer"
          >
            {response.not_found_card.display_url || response.not_found_card.contact_url}
          </a>
        </div>
      )}

      {response.follow_up && <div className="follow-up-text">{response.follow_up}</div>}

      {response.meta && (
        <div className="meta-footer">
          <span>route: {response.route}</span>
          <span>·</span>
          <span>{response.meta.latency_ms} ms</span>
          <span>·</span>
          <span>{response.meta.mode}</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [history, setHistory] = useState([]);
  const [maxHistory, setMaxHistory] = useState(3);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const feedRef = useRef(null);

  useEffect(() => {
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((cfg) => {
        if (cfg && Number(cfg.max_history_messages) > 0) {
          setMaxHistory(Number(cfg.max_history_messages));
        }
      })
      .catch(() => {
        // Keep default maxHistory = 3 if config endpoint is temporarily unreachable
      });
  }, []);

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [history]);

  async function sendMessage(rawText) {
    const query = String(rawText ?? input).trim();
    if (!query || loading) return;

    setLoading(true);
    setError('');
    const previousState = history.length > 0 ? history[history.length - 1].response?.state || null : null;

    try {
      const res = await fetch('/api/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: query, page: 1, previousState }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Request failed with status ${res.status}`);
      }

      const configuredMax = Number(data?.meta?.config?.max_history_messages) || maxHistory;
      if (configuredMax !== maxHistory) {
        setMaxHistory(configuredMax);
      }

      const newTurn = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        query,
        previousState,
        response: data,
      };

      setHistory((prev) => [...prev, newTurn].slice(-configuredMax));
      setInput('');
    } catch (err) {
      setError(err.message || 'Could not reach NuShop API backend.');
    } finally {
      setLoading(false);
    }
  }

  async function handlePageChange(turn, nextPage) {
    if (loading) return;
    setLoading(true);
    setError('');

    try {
      const res = await fetch('/api/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: turn.query,
          page: nextPage,
          previousState: turn.previousState,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Request failed with status ${res.status}`);
      }

      setHistory((prev) =>
        prev.map((item) => (item.id === turn.id ? { ...item, response: data } : item))
      );
    } catch (err) {
      setError(err.message || 'Could not load page.');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    sendMessage(input);
  }

  return (
    <div className="page-shell">
      <div className="assistant-window">
        <header className="assistant-header">
          <div className="header-title">
            <span className="status-dot" />
            <span>NuShop — Shopping assistant</span>
          </div>
          <div className="header-controls">
            <span className="history-badge" title="Configured in assistant_config.yaml">
              History: {history.length}/{maxHistory}
            </span>
            {history.length > 0 && (
              <button
                type="button"
                className="clear-btn"
                onClick={() => {
                  setHistory([]);
                  setError('');
                }}
              >
                Clear
              </button>
            )}
          </div>
        </header>

        <main className="chat-feed" ref={feedRef}>
          {history.length === 0 ? (
            <div className="empty-state">
              <h2>Ask NuShop anything</h2>
              <p>
                Search shirts, trousers, kurtas, and dresses by size, colour, fabric, or budget — or ask
                about returns, size exchanges, delivery, and payments.
              </p>
            </div>
          ) : (
            history.map((turn) => (
              <AssistantTurn
                key={turn.id}
                turn={turn}
                onPageChange={handlePageChange}
                loading={loading}
              />
            ))
          )}
          {error && <div className="error-banner">{error}</div>}
        </main>

        <footer className="composer-area">
          <form className="composer-form" onSubmit={handleSubmit}>
            <input
              type="text"
              className="composer-input"
              placeholder='Try "navy shirt in L under 1500" or "do you exchange sizes"'
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
            />
            <button type="submit" className="send-btn" disabled={loading || !input.trim()}>
              {loading ? 'Checking…' : 'Send'}
            </button>
          </form>
          <div className="quick-examples">
            {QUICK_EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                className="example-pill"
                onClick={() => sendMessage(ex)}
                disabled={loading}
              >
                {ex}
              </button>
            ))}
          </div>
        </footer>
      </div>
    </div>
  );
}
