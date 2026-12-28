#!/usr/bin/env node
// Black-box verifier for the "React + Node deployment troubleshooting" task.
// Usage: node verifier/verify.mjs <targetDir> [--port <n>]
// Checks observable behaviour (build artefact content, HTTP responses).
// Exit code 0 = all checks passed, 1 = at least one check failed.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { exerciseUI } from './browser.mjs';

const isWin = process.platform === 'win32';
const NPM = isWin ? 'npm.cmd' : 'npm';
const target = path.resolve(process.argv[2] || '.');
const portFlag = process.argv.indexOf('--port');
const requested = portFlag < 0 ? 0 : Number(process.argv[portFlag + 1]);
if (portFlag >= 0 && (!Number.isInteger(requested) || requested < 1 || requested > 65535))
  throw Error('invalid --port');
const PORT = await new Promise((resolve,reject) => {
  const probe = net.createServer();
  probe.once('error', reject);
  probe.listen(requested, () => {
    const port = probe.address().port;
    probe.close(() => resolve(port));
  });
});
const BASE = `http://127.0.0.1:${PORT}`;

let passed = 0; let failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed += 1; console.log(`PASS  ${name}`); }
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` -- ${detail}` : ''}`); }
  return ok;
}
// All npm arguments are fixed constants. No candidate paths in the command string.
function npm(args, cwd, asyncStart = false) {
  const cmd = isWin ? process.env.ComSpec : NPM;
  const argv = isWin ? ['/d', '/s', '/c', [NPM, ...args].join(' ')] : args;
  if (asyncStart) return spawn(cmd, argv, {
    cwd, env: { ...process.env, PORT: String(PORT) }, windowsHide: true,
    detached: !isWin, stdio: ['ignore','pipe','pipe'],
  });
  const r = spawnSync(cmd, argv, { cwd, encoding:'utf8', windowsHide:true, timeout:300000 });
  return { status:r.status, out:[r.stdout,r.stderr,r.error?.message].filter(Boolean).join(' ') };
}
async function get(p, opts) {
  const res = await fetch(BASE + p, { ...opts, signal:AbortSignal.timeout(4000), redirect:'manual' });
  const type = res.headers.get('content-type') || '';
  const text = await res.text();
  let json = null;
  if (/^application\/json(?:;|$)/i.test(type)) {
    try { json = JSON.parse(text); } catch {}
  }
  return { status:res.status, type, text, json };
}
function walkAssets(dir) {
  let out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out = out.concat(walkAssets(p));
    else if (/\.(?:m?js|html)$/i.test(e.name)) out.push(p);
  }
  return out;
}
const SEED = [
  { id: 1, sku: 'SKU-1001', name: '瓦楞纸箱', price: 3.5, stock: 120 },
  { id: 2, sku: 'SKU-1002', name: '封箱胶带', price: 2.8, stock: 340 },
  { id: 3, sku: 'SKU-1003', name: '气泡膜卷', price: 18.9, stock: 45 },
  { id: 4, sku: 'SKU-1004', name: '标签纸', price: 0.6, stock: 560 },
  { id: 5, sku: 'SKU-1005', name: '托盘缠绕膜', price: 42.0, stock: 28 },
];
const patchStock = (id, body) => get(`/api/items/${id}/stock`, {
  method: 'PATCH', headers: { 'Content-Type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
async function state(delta = 0, id = 3) {
  const { status, json } = await get('/api/items');
  const list = json?.items;
  const value = 3734.50 + delta * SEED[id-1].price;
  return status === 200 && Array.isArray(list) && list.length === SEED.length &&
    SEED.every(s => {
      const i = list.find(x => x?.id === s.id);
      return i && i.sku === s.sku && i.name === s.name && i.price === s.price
        && i.stock === s.stock + (s.id === id ? delta : 0);
    }) && json.totalStock === 1093 + delta && typeof json.totalValue === 'number'
       && Math.abs(json.totalValue - value) < 0.001;
}
async function runChecks() {
  console.log(`target: ${target}`);
  console.log(`port:   ${PORT}`);
  if (!fs.existsSync(path.join(target, 'package.json'))) {
    check('target has package.json', false, 'not found'); return;
  }
  const client = path.join(target,'client');
  if (!fs.existsSync(path.join(client,'node_modules'))) {
    const mode = fs.existsSync(path.join(client,'package-lock.json')) ? 'ci' : 'install';
    const r = npm([mode,'--no-audit','--no-fund'],client);
    if (r.status !== 0) { check('client dependency install',false,r.out.slice(-500)); return; }
  }
  // 1. Clean build
  fs.rmSync(path.join(target, 'client', 'dist'), { recursive: true, force: true });
  const build = npm(['run', 'build'], target);
  const distDir = path.join(target, 'client', 'dist');
  const buildOk = check('npm run build produces client/dist/index.html',
    build.status === 0 && fs.existsSync(path.join(distDir, 'index.html')),
    build.status !== 0 ? `build exited ${build.status}` : 'dist/index.html missing after build');

  const bundle = buildOk ? walkAssets(distDir).map(f => fs.readFileSync(f,'utf8')).join('\n') : '';
  check('no local API URL in production', !!bundle &&
    !/(?:https?:)?\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/(?:[^"'\s]*\/)?api\b/i.test(bundle));
  // Windows can allow overlapping wildcard and loopback binds. Test the actual endpoint too.
  await new Promise((resolve, reject) => {
    const socket = net.connect(PORT, '127.0.0.1');
    socket.setTimeout(2000, () => socket.destroy(Error('port check timed out')));
    socket.once('connect', () => { socket.destroy(); reject(Error('port already in use: ' + PORT)); });
    socket.once('error', e => e.code === 'ECONNREFUSED' ? resolve() : reject(e));
  });
  const server = npm(['start'],target,true);
  let serverLog = '';
  server.stdout.on('data', (d) => { serverLog += d; });
  server.stderr.on('data', (d) => { serverLog += d; });
  const killServer = async () => {
    let stop;
    try {
      if (isWin) {
        stop = spawnSync('taskkill.exe', ['/pid', String(server.pid), '/T', '/F'], {windowsHide:true});
      }
      else process.kill(-server.pid, 'SIGTERM');
    } catch (e) { if (e.code !== 'ESRCH') throw e; }
    await new Promise((r) => setTimeout(r, 800));
    if (isWin && stop.status !== 0 && server.exitCode === null && !server.signalCode) throw Error('taskkill failed: ' + stop.status);
    try { if (!isWin) process.kill(-server.pid, 'SIGKILL'); } catch { /* gone */ }
  };
  try {
    let health = null;
    const deadline = Date.now() + 15000;
    while (server.exitCode === null && Date.now() < deadline) {
      try { health = await get('/api/health'); break; }
      catch { await new Promise((r) => setTimeout(r, 300)); }
    }
    const up = check('npm start serves on the PORT environment variable (GET /api/health)',
      server.exitCode === null && !!health && health.status === 200 && health.json?.status === 'ok',
      health ? `HTTP ${health.status}` : `no response on port ${PORT} within 15s; server log: ${serverLog.trim().split('\n').slice(-2).join(' | ')}`);
    const names = [
      'browser loads /api/items on this origin', 'inventory visible and +/- buttons persist changes',
      'all five seeds and totals', 'stock-in and totals', 'stock-out and totals',
      'oversell leaves inventory intact', 'illegal deltas never change inventory',
      'built HTML at /', 'browser loads JS with valid MIME', 'SPA route renders dashboard', 'unknown API returns JSON 404'
    ];
    if (!up) { for (const n of names) check(n,false,'server unreachable'); return; }
    const home = await get('/');
    const html = home.status === 200 && /^text\/html\b/i.test(home.type);
    check(names[7], html && buildOk, 'HTTP ' + home.status);
    check(names[2], await state());
    const ui = html && buildOk ? await exerciseUI(BASE, SEED, state) : {error:'no frontend'};
    check(names[0],ui.api,ui.error);
    check(names[1],ui.ui,ui.error);
    check(names[8],ui.scripts,ui.error);
    check(names[9],ui.spa,ui.error);
    let incoming = true, outgoing = true;
    for (const { id } of SEED) {
      const n = 2 + id;
      const pin = await patchStock(id,{delta:n});
      if (pin.status !== 200 || !pin.json || !await state(n,id)) incoming = false;
      const pout = await patchStock(id,{delta:-n});
      if (pout.status !== 200 || !pout.json || !await state()) outgoing = false;
    }
    check(names[3],incoming);
    check(names[4],outgoing);
    const over = await patchStock(3,{delta:-46});
    check(names[5],over.status === 400 && !!over.json?.error && await state());
    let legal = true;
    for (const b of [{delta:0},{delta:1.5},{delta:'5'}, {}, '{not json']) {
      const r = await patchStock(3,b);
      if (r.status !== 400 || !r.json?.error || !await state()) legal = false;
    }
    check(names[6],legal);
    const unknown = await get('/api/does-not-exist');
    check(names[10],unknown.status === 404 && !!unknown.json?.error);

  } finally { await killServer(); }
}
function finish() {
  console.log(`\nresult: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}
runChecks().then(finish).catch((err) => {
  console.error(`verifier error: ${err.stack || err}`); process.exit(1);
});
