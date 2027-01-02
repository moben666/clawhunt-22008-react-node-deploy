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

let passed = 0; let failed = 0; let blocked = 0;
function check(name, ok, detail = '') {
  if (ok) { passed += 1; console.log(`PASS  ${name}`); }
  else if (detail.startsWith('BLOCKED:')) { blocked++; console.log('BLOCKED  '+name+' -- '+detail); }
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
    else if (e.isFile() && !/\.map$/i.test(e.name)) out.push(p);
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
const state = () => inventory({});
async function inventory(changes) {
  const { status, json } = await get('/api/items');
  const list = json?.items;
  const stock = s => s.stock + (changes[s.id] ?? 0);
  const total = SEED.reduce((n,s) => n+stock(s),0);
  const value = SEED.reduce((n,s) => n+Math.round(s.price*100)*stock(s),0)/100;
  return status === 200 && Array.isArray(list) && list.length === SEED.length &&
    SEED.every(s => {
      const i = list.find(x => x?.id === s.id);
      return i && i.sku === s.sku && i.name === s.name && i.price === s.price
        && i.stock === stock(s);
    }) && json.totalStock === total && typeof json.totalValue === 'number'
       && Math.abs(json.totalValue - value) < 0.001;
}
// Each group starts on a new server. Stop the group if a failed write invalidates
// its expected state. Never undo a failed request using an assumed quantity.
async function inventoryGroup(group,prerequisites) {
  const changes = {};
  async function send(id,body,status) {
    const r = await patchStock(id,body);
    if (status === 200) changes[id] = (changes[id] ?? 0)+body.delta;
    const same = await inventory(changes);
    console.log('PATCH',id,JSON.stringify(body),'HTTP',r.status,'expected',status,
      'fullState',same,'expectedChanges',JSON.stringify(changes));
    return r.status === status && !!(status === 400 ? r.json?.error : r.json) && same;
  }
  const move = (id,delta) => send(id,{delta},200);
  if (group === 'incoming') {
    if (!await move(2,13)) return false;
    for (const {id} of SEED) if (!await move(id,id+2)) return false;
    return true;
  }
  if (group === 'outgoing') {
    // Keep a second product changed throughout the first withdrawal.
    if (!await move(2,13)) {
      prerequisites.incoming = false;
      console.log('BLOCKED: cross-item setup failed, checking direct withdrawals if pristine');
      if (!await state()) return null;
      delete changes[2];
    }
    for (const [id,n] of [[4,21],[3,5],[2,4]]) {
      if (!await move(id,-n)) return false;
    }
    // End at zero. Replenishment is an independent incoming operation.
    const remaining = SEED.at(-1).stock;
    return await move(1,-3) && move(5,-remaining);
  }
  if (group === 'oversell') {
    for (const {id,stock} of SEED) {
      for (const excess of [1,stock+3]) {
        if (!await send(id,{delta:-stock-excess},400)) return false;
      }
    }
    for (const {id,stock} of SEED) {
      if (!await move(id,-stock)) {
        prerequisites.outgoing = false;
        console.log('BLOCKED: zero-stock subtest requires depletion',id);
        if (!await inventory({...changes,[id]:0})) return null;
        delete changes[id];
        continue;
      }
      if (!await send(id,{delta:-1},400)) return false;
      // Only replenish after verifying that the rejected withdrawal left zero intact.
      if (!await move(id,stock)) {
        prerequisites.incoming = false;
        console.log('BLOCKED: cannot establish a clean state for the next zero-stock subtest',id);
        break;
      }
    }
    return true;
  }
  const invalid = [0,1.5,-0.5,'5','-2',null,true,false,[],[1],{}].map(delta=>({delta}));
  for (const {id} of SEED) {
    for (const body of [...invalid,{},null,[],'{not json']) {
      if (!await send(id,body,400)) return false;
    }
  }
  // Reject bad writes against a non-seed inventory as well.
  if (!await move(1,7)) {
    prerequisites.incoming = false;
    console.log('BLOCKED: mixed invalid subtest requires a successful deposit');
    return await state() ? true : null;
  }
  for (const {id} of SEED) {
    for (const body of [{delta:0},'{"delta":']) {
      if (!await send(id,body,400)) return false;
    }
  }
  return true;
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
    build.status === 0 && fs.statSync(path.join(distDir, 'index.html'),{throwIfNoEntry:false})?.isFile(),
    build.status !== 0 ? `build exited ${build.status}` : 'dist/index.html missing after build');

  const bundle = buildOk ? walkAssets(distDir).map(f => {
    const text = fs.readFileSync(f,'utf8');
    if (text.includes('\0')) return '';
    if (/\.json$/i.test(f)) {
      try { return JSON.stringify(JSON.parse(text)); } catch { /* scan raw text */ }
    }
    return text;
  }).join('\n') : '';
  check('no local API URL in production', !!bundle &&
    !/(?:https?:)?\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/(?:[^"'\s]*\/)?api\b/i.test(bundle));
  // Windows can allow overlapping wildcard and loopback binds. Test the actual endpoint too.
  await new Promise((resolve, reject) => {
    const socket = net.connect(PORT, '127.0.0.1');
    socket.setTimeout(2000, () => socket.destroy(Error('port check timed out')));
    socket.once('connect', () => { socket.destroy(); reject(Error('port already in use: ' + PORT)); });
    socket.once('error', e => e.code === 'ECONNREFUSED' ? resolve() : reject(e));
  });
  const names = [
    'browser loads /api/items on this origin', 'inventory visible and +/- buttons persist changes',
    'all five seeds and totals', 'stock-in and totals', 'stock-out and totals',
    'oversell leaves inventory intact', 'illegal deltas never change inventory',
    'built HTML at /', 'browser loads JS with valid MIME', 'SPA route renders dashboard', 'unknown API returns JSON 404'
  ];
  const groups = {incoming:3,outgoing:4,oversell:5,invalid:6};
  // A failed setup write belongs to its own operation, even when discovered
  // while preparing a different group. Record each top-level check only once.
  const prerequisites = {};
  const outcomes = {};
  for (const phase of ['browser',...Object.keys(groups)]) {
    console.log('phase',phase);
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
      const up = server.exitCode === null && !!health;
      const healthy = up && health.status === 200 && health.json?.status === 'ok';
      if (phase === 'browser') {
        check('npm start serves on the PORT environment variable (GET /api/health)', healthy,
          health ? 'HTTP '+health.status : 'no response on port '+PORT+' '+serverLog.trim().split('\n').slice(-2).join(' | '));
        if (!up) {
          for (const name of names) check(name,false,'BLOCKED: server unreachable');
          return;
        }
        const home = await get('/');
        const html = home.status === 200 && /^text\/html\b/i.test(home.type);


        const ui = html && buildOk ? await exerciseUI(BASE, SEED, inventory, fs.readFileSync(path.join(distDir,'index.html'),'utf8'), home.text,
            async (id,delta,changes) => {
              const r = await patchStock(id,{delta}).catch(() => null);
              const ok = r?.status === 200 && !!r.json && await inventory(changes).catch(() => false);
              console.log('UI depletion setup',id,delta,r?.status,'fullState',ok);
              if (!ok) prerequisites.outgoing = false;
              return ok;
            })
          .catch(e => ({error:'BLOCKED: '+e.message.split('\n')[0]})) : {error:'BLOCKED: no frontend'};
        const blocked = 'BLOCKED: '+(ui.error || 'missing frontend prerequisite');
        check(names[7], html && buildOk && ui.home, !buildOk || (html && ui.home == null) ? blocked : 'HTTP '+home.status+' or built entry mismatch');
        check(names[0],ui.api,ui.scripts ? ui.apiError || ui.error : blocked);
        check(names[1],ui.ui,ui.scripts ? ui.error : blocked);
        check(names[8],ui.scripts,ui.home ? ui.scriptError || ui.error : blocked);
        check(names[9],ui.spa,ui.ui && ui.scripts ? ui.error : blocked);
        continue;
      }
      const reset = up && await state().catch(() => false);
      console.log('fresh API seed verified:',reset);
      if (phase === 'incoming') {
        check(names[2],reset,up ? 'seed mismatch' : 'BLOCKED: restart failed');
        let unknown = up;
        if (up) {
          for (const p of ['/api/does-not-exist','/api/items/unknown?x=2','/api/missing/a/b','/api/missing/file.js?q=1']) {
            const r = await get(p);
            console.log('GET',p,r.status,r.type);
            if (r.status !== 404 || !r.json?.error) unknown = false;
          }
        }
        check(names[10],unknown,up ? 'expected JSON 404' : 'BLOCKED: restart failed');
      }
      if (!reset) {
        outcomes[phase] = [false,'BLOCKED: no verified seed'];
        continue;
      }
      try {
        const result = await inventoryGroup(phase,prerequisites);
        outcomes[phase] = [result,result === null ? 'BLOCKED: setup changed inventory' : 'see PATCH trace'];
      } catch (e) {
        outcomes[phase] = [false,e.message];
      }
    } finally { await killServer(); }
  }
  for (const [phase,index] of Object.entries(groups)) {
    if (prerequisites[phase] === false) check(names[index],false,'valid setup adjustment failed, see PATCH trace');
    else check(names[index],...outcomes[phase]);
  }
}
function finish() {
  console.log(`\nresult: ${passed} passed, ${failed} failed, ${blocked} blocked`);
  process.exit(failed + blocked === 0 ? 0 : 1);
}
runChecks().then(finish).catch((err) => {
  console.error(`verifier error: ${err.stack || err}`); process.exit(1);
});
