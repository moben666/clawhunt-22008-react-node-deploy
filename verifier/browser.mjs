import { chromium } from 'playwright';

// Use an isolated, ephemeral context. No separate service is required.
export async function exerciseUI(base, seed, readState) {
  const browser = await chromium.launch({
    channel: process.env.VERIFIER_CHANNEL || undefined, headless: true, timeout: 15000,
  });
  const result = { api: false, ui: false, scripts: false, spa: false, error: '' };
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    page.setDefaultTimeout(4000);
    const bad = [], scripts = new Set();
    let loaded = false;
    const items = '/api/items';
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      if (['fetch','xhr'].includes(route.request().resourceType()) && url.pathname.includes('/api/')) bad.push('off-origin: ' + url.origin);
      return route.abort();
    });
    page.on('response', r => {
      const url = new URL(r.url());
      if (url.origin !== base) return;
      const type = (r.headers()['content-type'] || '').split(';')[0].trim();
      if (r.request().resourceType() === 'script') {
        scripts.add(url.pathname);
        if (!r.ok() || !/^(?:text|application)\/(?:x-)?(?:java|ecma)script$/i.test(type))
          bad.push('script ' + url.pathname + ' ' + r.status() + ' ' + type);
      }
      if (url.pathname === items && r.request().method() === 'GET'
          && r.ok() && /^application\/json$/i.test(type)) loaded = true;
    });
    page.on('pageerror', e => bad.push(e.message));
    const row = s => page.getByRole('row').filter({ hasText: s.sku });
    async function display(delta) {
      for (const s of seed) {
        const line = row(s);
        await line.getByText(s.name, { exact: true }).waitFor();
        await line.getByRole('cell', { name: s.price.toFixed(2), exact: true }).waitFor();
        await line.getByRole('cell', { name: String(s.stock + (s.id === 3 ? delta : 0)), exact: true }).waitFor();
      }
      await page.getByText(new RegExp('库存总件数\\s*' + (1093 + delta) + '\\b')).waitFor();
      const value = (3734.50 + delta * 18.90).toFixed(2).replace('.', '\\.');
      await page.getByText(new RegExp('库存总价值\\s*[¥￥]?\\s*' + value + '\\b')).waitFor();
    }
    try {
      await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
      await display(0);
      for (const d of [1,-1]) {
        const button = row(seed[2]).getByRole('button', { name: d === 1 ? /入库/ : /出库/ });
        const [response] = await Promise.all([
          page.waitForResponse(r => new URL(r.url()).pathname === '/api/items/3/stock'
            && r.request().method() === 'PATCH' && r.ok()),
          button.click(),
        ]);
        if (response.request().postDataJSON().delta !== d || !await readState(d === 1 ? 1 : 0))
          throw Error('UI adjustment not persisted');
        await display(d === 1 ? 1 : 0);
        if (d === 1) {
          const spa = await page.goto(base + '/inventory/SKU-1003', { waitUntil: 'domcontentloaded' });
          await display(1);
          result.spa = spa?.status() === 200 && /^text\/html\b/i.test(spa.headers()['content-type']);
        }
      }
      result.ui = true;
    } catch (e) { result.error = e.message.split('\n').slice(0,3).join(' '); }
    result.api = loaded && !bad.some(x => x.startsWith('off-origin'));
    result.scripts = scripts.size > 0 && !bad.length;
    if (bad.length) result.error = bad[0];
    return result;
  } finally { await browser.close(); }
}
