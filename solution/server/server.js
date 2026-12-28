// Inventory dashboard server: JSON API + static hosting of the built frontend.
// Node built-ins only, no third-party runtime dependencies.
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT) || 3000;
const STATIC_DIR = path.join(__dirname, '..', 'client', 'dist');

// Fictional seed data (in-memory; resets on restart).
const items = [
  { id: 1, sku: 'SKU-1001', name: '瓦楞纸箱', price: 3.5, stock: 120 },
  { id: 2, sku: 'SKU-1002', name: '封箱胶带', price: 2.8, stock: 340 },
  { id: 3, sku: 'SKU-1003', name: '气泡膜卷', price: 18.9, stock: 45 },
  { id: 4, sku: 'SKU-1004', name: '标签纸', price: 0.6, stock: 560 },
  { id: 5, sku: 'SKU-1005', name: '托盘缠绕膜', price: 42.0, stock: 28 },
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(payload);
}

function summary() {
  const totalStock = items.reduce((sum, i) => sum + i.stock, 0);
  const totalValue = Math.round(items.reduce((sum, i) => sum + i.stock * i.price, 0) * 100) / 100;
  return { items, totalStock, totalValue };
}

function handleApi(req, res, pathname) {
  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { status: 'ok' });
  }
  if (req.method === 'GET' && pathname === '/api/items') {
    return sendJson(res, 200, summary());
  }
  const stockMatch = pathname.match(/^\/api\/items\/(\d+)\/stock$/);
  if (req.method === 'PATCH' && stockMatch) {
    const item = items.find((i) => i.id === Number(stockMatch[1]));
    if (!item) return sendJson(res, 404, { error: 'item not found' });
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      let delta;
      try { delta = JSON.parse(raw || '{}').delta; } catch { delta = undefined; }
      if (!Number.isInteger(delta) || delta === 0) {
        return sendJson(res, 400, { error: 'delta must be a non-zero integer' });
      }
      if (item.stock + delta < 0) {
        return sendJson(res, 400, { error: 'insufficient stock' });
      }
      item.stock += delta;
      return sendJson(res, 200, { item, ...summary() });
    });
    return undefined;
  }
  return sendJson(res, 404, { error: 'not found' });
}

function handleStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = path.join(STATIC_DIR, rel);
  if (!filePath.startsWith(STATIC_DIR)) {
    res.writeHead(403); return res.end('forbidden');
  }
  fs.readFile(filePath, (err, data) => {
    if (!err) {
      res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
      return res.end(data);
    }
    // SPA fallback: extensionless routes get index.html; missing assets 404.
    if (!path.extname(rel)) {
      return fs.readFile(path.join(STATIC_DIR, 'index.html'), (err2, html) => {
        if (err2) { res.writeHead(404); return res.end('not found'); }
        res.writeHead(200, { 'Content-Type': MIME['.html'] });
        return res.end(html);
      });
    }
    res.writeHead(404); return res.end('not found');
  });
  return undefined;
}

const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, 'http://internal');
  if (pathname.startsWith('/api/')) return handleApi(req, res, pathname);
  if (req.method === 'GET') return handleStatic(req, res, pathname);
  res.writeHead(405); return res.end('method not allowed');
});

server.listen(PORT, () => {
  console.log(`inventory dashboard listening on port ${PORT}`);
});
