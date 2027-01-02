import { chromium } from 'playwright';

// Use an isolated, ephemeral context. No separate service is required.
export async function exerciseUI(base, seed, readState, built, served, deplete) {
  const browser = await chromium.launch({
    channel: process.env.VERIFIER_CHANNEL || undefined, headless: true, timeout: 15000,
  });
  const result = { api: false, ui: false, scripts: false, spa: false, error: '' };
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    page.setDefaultTimeout(4000);
    // Compare entry scripts, allowing server-added markup such as a nonce.
    result.home = await page.evaluate(([built,served,base]) => {
      const entries = html => [...new DOMParser().parseFromString(html,'text/html').scripts]
         .map(s => s.hasAttribute('src') ? new URL(s.getAttribute('src'),base).pathname : s.textContent.trim()).sort();
      return JSON.stringify(entries(built)) === JSON.stringify(entries(served));
    }, [built,served,base]);
    if (!result.home) { result.error = 'built scripts missing or replaced'; return result; }
    const scripts = new Set();
    let homePhase = true;
    page.on('request', r => {
      const url = new URL(r.url());
      if (r.method() === 'PATCH' && (url.origin !== base || !/^\/api\/items\/\d+\/stock$/.test(url.pathname)))
        result.apiError = 'unexpected PATCH path '+url.pathname;
    });
    let loaded = false;
    const items = '/api/items';
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      if (['fetch','xhr'].includes(route.request().resourceType()) && url.pathname.includes('/api/')) result.apiError = 'off-origin: ' + url.origin;
      return route.abort();
    });
    page.on('response', r => {
      const url = new URL(r.url());
      if (url.origin !== base) return;
      const type = (r.headers()['content-type'] || '').split(';')[0].trim();
      if (homePhase && r.request().resourceType() === 'script' && (r.status()<300 || r.status()>=400)) {
        scripts.add(url.pathname);
        if (!r.ok() || !/^(?:text|application)\/(?:x-)?(?:java|ecma)script$/i.test(type))
          result.scriptError = 'script ' + url.pathname + ' ' + r.status() + ' ' + type;
      }
      if (url.pathname === items && r.request().method() === 'GET'
          && r.ok() && /^application\/json$/i.test(type)) loaded = true;
    });
    page.on('pageerror', e => console.log('pageerror',e.message));
    const expected = seed.map(s => ({...s}));
    const changes = () => Object.fromEntries(expected.map((s,i) => [s.id,s.stock-seed[i].stock]));
    async function display() {
      const total = expected.reduce((n,s) => n+s.stock,0);
      const cents = expected.reduce((n,s) => n+Math.round(s.price*100)*s.stock,0);
      await page.waitForFunction(({expected,total,value}) => {
        const visible = el => {
          if (!el.getClientRects().length || getComputedStyle(el).visibility !== 'visible') return false;
          for (let p=el;p;p=p.parentElement) if (+getComputedStyle(p).opacity === 0) return false;
          return true;
        };
        // innerText includes fully transparent descendants.
        const cellText = cell => {
          const walker = document.createTreeWalker(cell,NodeFilter.SHOW_TEXT);
          let text = '';
          while (walker.nextNode()) {
            const t = walker.currentNode;
            if (visible(t.parentElement)) text += t.data;
          }
          return text.trim();
        };
        const header = [...document.querySelectorAll('table tr')].find(r => visible(r) && /SKU/i.test(r.innerText) && /单价/.test(r.innerText));
        if (!header) return false;
        const labels = [...header.cells].filter(visible).map(c => cellText(c).replace(/\s/g,''));
        const cols = [/^SKU$/i,/^(商品)?名称$/,/^单价/,/^库存(量|件数)?$/].map(re => labels.findIndex(t => re.test(t)));
        if (cols.includes(-1)) return false;
        const rows = [...document.querySelectorAll('table tr')].filter(r => visible(r) && r !== header && r.querySelector('td'));
        if (rows.length !== expected.length) return false;
        const walker = document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
        const parts = [];
        while (walker.nextNode()) {
          const t = walker.currentNode;
          if (t.data.trim() && visible(t.parentElement)) parts.push(t.data);
        }
        const summary = parts.join('').replace(/\s+/g,' ');
        // CSS pseudo-elements are absent from innerText. Read each metric independently.
        const kinds = summary.match(/商品种类\s*(\d+)(?![\d.])/);
        const units = summary.match(/库存总件数\s*(\d+)(?![\d.])/);
        const amount = summary.match(/库存总价值\s*[¥￥]?\s*(\d+\.\d{2})(?![\d.])/);
        if (kinds?.[1] !== String(expected.length) || units?.[1] !== String(total) ||
            amount?.[1] !== value) return false;
        return expected.every(s => rows.some(r => {
          const cells = [...r.cells].filter(visible).map(cellText);
          return [s.sku,s.name,s.price.toFixed(2),String(s.stock)].every((v,i) => cells[cols[i]] === v);
        }));
      }, {expected,total,value:(cents/100).toFixed(2)});
      for (const s of expected) {
        for (const d of [1,-1]) {
          const b = button(s,d);
          if (await b.count() !== 1 || !await b.isVisible() || ((d > 0 || s.stock > 0) && !await b.isEnabled()) ||
              !await b.evaluate(el => {
                for (let p=el;p;p=p.parentElement) if (+getComputedStyle(p).opacity === 0) return false;
                return true;
              }))
            throw Error(s.sku+' unavailable button '+d);
        }
      }
    }
    function button(s,d) {
      return page.locator('table tr:visible').filter({has:page.getByText(s.sku,{exact:true})})
        .locator('button:visible').filter({hasText:d>0?/入库/:/出库/});
    }
    async function click(s,d) {
      const [response] = await Promise.all([
        page.waitForResponse(r => {
          const url = new URL(r.url());
          return url.origin === base && url.pathname === '/api/items/'+s.id+'/stock'
            && r.request().method() === 'PATCH';
        }),
        button(s,d).click(),
      ]);
      s.stock += d;
      const persisted = await readState(changes());
      console.log('UI PATCH',s.sku,d,response.status(),'fullState',persisted);
      if (!response.ok() || response.request().postDataJSON()?.delta !== d || !persisted)
        throw Error(s.sku+' adjustment failed '+d);
      await display();
    }
    let stage = 'rows, prices and totals';
    try {
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      await display();
      // Keep one previous change live as we advance through adjacent rows.
      for (let i=0;i<=expected.length;i++) {
        if (i<expected.length) {
          stage = expected[i].sku+' delta 1';
          await click(expected[i],1);
        }
        if (i>0) {
          stage = expected[i-1].sku+' delta -1';
          await click(expected[i-1],-1);
        }
      }
      stage = 'repeated withdrawals and replenishment';
      for (const d of [-1,-1,1,1]) await click(expected[0],d);
      result.ui = true;
      const changed = expected.at(-1);
      homePhase = false;
      stage = 'SPA setup';
      await click(changed,1);
      for (const path of ['/inventory/SKU-1003','/inventory/'+changed.sku+'?tab=stock']) {
        const deep = base+path;
        for (const action of ['goto','reload']) {
          stage = 'SPA '+action+' '+path;
          const response = action === 'goto' ? await page.goto(deep) : await page.reload();
          if (page.url() !== deep || response?.status() !== 200 ||
              !/^text\/html\b/i.test(response.headers()['content-type']) || !await readState(changes()))
            throw Error('deep link or inventory mismatch');
          await display();
          console.log(stage,'updated inventory verified');
        }
      }
      result.spa = true;
      // Run only after SPA so a failed setup cannot contaminate that check.
      const first = expected[0];
      const delta = -first.stock;
      first.stock = 0;
      stage = 'zero-stock display and replenishment';
      if (await deplete(first.id,delta,changes())) {
        result.ui = false;
        await page.goto(base + '/');
        await display();
        await click(first,1);
        result.ui = true;
      } else console.log('BLOCKED: UI zero-stock setup failed');
    } catch (e) { result.error = stage+' '+e.message.split('\n').slice(0,3).join(' '); }
    result.api = loaded && !result.apiError;
    result.scripts = scripts.size > 0 && !result.scriptError;
    return result;
  } finally { await browser.close(); }
}
