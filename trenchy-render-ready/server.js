'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const PORT = Number(process.env.PORT || 10000);
const HOST = '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(body));
}

function safeFilePath(urlPath) {
  const requested = urlPath === '/' ? '/index.html' : urlPath;
  const decoded = decodeURIComponent(requested.split('?')[0]);
  const normalized = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const full = path.join(PUBLIC_DIR, normalized);
  return full.startsWith(PUBLIC_DIR) ? full : null;
}

async function tokenSearch(query) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  try {
    const endpoint = `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(query)}`;
    const response = await fetch(endpoint, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Trenchy/1.0' }
    });
    if (!response.ok) throw new Error(`DexScreener returned ${response.status}`);
    const data = await response.json();
    return (data.pairs || []).slice(0, 12).map((pair) => ({
      chainId: pair.chainId,
      dexId: pair.dexId,
      pairAddress: pair.pairAddress,
      baseToken: pair.baseToken,
      quoteToken: pair.quoteToken,
      priceUsd: pair.priceUsd,
      priceChange: pair.priceChange,
      liquidity: pair.liquidity,
      volume: pair.volume,
      marketCap: pair.marketCap || pair.fdv,
      pairCreatedAt: pair.pairCreatedAt,
      url: pair.url,
      imageUrl: pair.info && pair.info.imageUrl,
      websites: pair.info && pair.info.websites,
      socials: pair.info && pair.info.socials
    }));
  } finally {
    clearTimeout(timeout);
  }
}

function streamMarket(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': '*'
  });

  const symbols = ['SOL', 'BONK', 'JUP', 'WIF', 'PYTH', 'RAY'];
  const base = { SOL: 187.42, BONK: 0.0000274, JUP: 1.06, WIF: 2.34, PYTH: 0.41, RAY: 2.82 };
  const send = () => {
    const rows = symbols.map((symbol) => {
      const drift = (Math.random() - 0.48) * 0.025;
      base[symbol] = Math.max(0.0000001, base[symbol] * (1 + drift));
      return {
        symbol,
        price: base[symbol],
        change: (Math.random() - 0.42) * 18,
        volume: Math.round(1000000 + Math.random() * 78000000),
        score: Math.round(58 + Math.random() * 40)
      };
    });
    res.write(`data: ${JSON.stringify({ at: Date.now(), rows })}\n\n`);
  };
  send();
  const timer = setInterval(send, 3200);
  req.on('close', () => clearInterval(timer));
}

const server = http.createServer(async (req, res) => {
  try {
    const requestUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

    if (requestUrl.pathname === '/health') {
      return sendJson(res, 200, { ok: true, service: 'trenchy', uptime: Math.round(process.uptime()) });
    }

    if (requestUrl.pathname === '/api/stream') {
      return streamMarket(req, res);
    }

    if (requestUrl.pathname === '/api/search') {
      const query = (requestUrl.searchParams.get('q') || '').trim();
      if (query.length < 2) return sendJson(res, 400, { error: 'Enter at least two characters.' });
      try {
        const results = await tokenSearch(query);
        return sendJson(res, 200, { query, results });
      } catch (error) {
        return sendJson(res, 502, { error: 'Live token search is temporarily unavailable.', detail: error.message });
      }
    }

    const filePath = safeFilePath(requestUrl.pathname);
    if (!filePath) return sendJson(res, 403, { error: 'Forbidden' });

    fs.stat(filePath, (statError, stat) => {
      if (statError || !stat.isFile()) {
        const fallback = path.join(PUBLIC_DIR, 'index.html');
        fs.readFile(fallback, (error, content) => {
          if (error) return sendJson(res, 404, { error: 'Not found' });
          res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
          res.end(content);
        });
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=86400'
      });
      fs.createReadStream(filePath).pipe(res);
    });
  } catch (error) {
    console.error('[trenchy] request error', error);
    sendJson(res, 500, { error: 'Internal server error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[trenchy] listening on http://${HOST}:${PORT}`);
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
