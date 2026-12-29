/* Addressed local UI acceptance, not the full E2E suite. */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('../../../e2e/node_modules/@playwright/test');
const root = path.resolve(__dirname, '../../..');
const origin = 'http://localhost:4100';
const period = '?period=custom&from=2026-11-30&to=2026-12-29';
const reports = ['', 'comparison', 'sales', 'products', 'categories', 'orders', 'cancellations', 'money', 'payments', 'refunds', 'receipts', 'channels', 'sources', 'funnel', 'customers', 'advertising', 'delivery', 'promotions', 'loyalty'];
const result = { date: new Date().toISOString(), environment: 'synthetic loopback demo; temporary Chromium profile', slices: [], zoom: [], interactions: [], performance: [], consoleErrors: [] };
const save = () => fs.writeFileSync(path.join(__dirname, 'browser-final.json'), JSON.stringify(result, null, 2) + '\n');
async function ready(page) {
  try { await page.locator('.phx-connected').waitFor({ state: 'attached' }); }
  catch (error) { console.error(JSON.stringify({ failedURL: page.url(), body: (await page.locator('body').innerText()).slice(0, 1500) })); await page.screenshot({path: path.join(__dirname, 'failure.png')}); throw error; }
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 1500))]));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function measure(page) {
  return page.evaluate(() => {
    const visible = e => !!e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[inert]');
    const local = [];
    for (const e of document.querySelectorAll('main label,main button,main th,main td,main .foundation-setting-copy,main .foundation-setting-control')) {
      if (!visible(e) || e.classList.contains('sr-only') || e.closest('table,[role=tablist]')) continue;
      const s = getComputedStyle(e);
      if (s.textOverflow === 'ellipsis' || ['hidden', 'auto', 'scroll', 'clip'].includes(s.overflowX)) continue;
      if (e.clientWidth && e.scrollWidth > e.clientWidth + 2) local.push({ tag: e.tagName, id: e.id, text: e.textContent.trim().slice(0, 70), width: e.clientWidth, scroll: e.scrollWidth });
    }
    const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
    return { theme: document.documentElement.dataset.theme, fontsReady: document.fonts.status === 'loaded', innerWidth, outerWidth, dpr: devicePixelRatio, cssZoom: getComputedStyle(document.documentElement).zoom,
      h1: [...document.querySelectorAll('h1')].filter(visible).map(e => e.textContent.trim()), documentOverflow: document.documentElement.scrollWidth > innerWidth + 1, localOverflow: local,
      duplicateIDs: ids.filter((id, i) => ids.indexOf(id) !== i), breadcrumbs: document.querySelectorAll('[aria-label="Breadcrumb"], [aria-label="breadcrumbs"], .staff-breadcrumbs').length,
      branchFilter: !!document.querySelector('main select[name*=branch], main input[name*=branch]') };
  });
}
async function visit(page, route, meta = {}) {
  const response = await page.goto(origin + route, {waitUntil: 'domcontentloaded'});
  let measured;
  for(let attempt=0;attempt<3;attempt++){try{await ready(page);measured=await measure(page);break;}catch(error){if(!String(error).includes('Execution context was destroyed')||attempt===2)throw error;await page.waitForLoadState('domcontentloaded');}}
  const row = { ...meta, route, actualURL:page.url(), status: response.status(), ...measured }; result.slices.push(row);
  if (result.slices.length % 20 === 0) { save(); console.log(JSON.stringify({ progress: result.slices.length, route })); } return row;
}
async function login(page) {
  const seed = fs.readFileSync(path.join(root, 'server/priv/repo/local_f01_demo_seeds.exs'), 'utf8');
  const login = seed.match(/login:\s*"([^"]+)"/)[1];
  const password = seed.match(/Argon2.hash_pwd_salt\("([^"]+)"\)/)[1];
  await page.goto(origin + '/staff/auth/login'); await ready(page);
  await page.locator('[name="user[login]"]').fill(login); await page.locator('[name="user[password]"]').fill(password);
  await page.locator('#staff-login-submit').click(); await page.waitForURL(/\/staff\/b\//); await ready(page);
}
async function main() {
  const context = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage(); const settings = await context.newPage();
  page.on('dialog', dialog => dialog.accept());
  page.on('pageerror', e => result.consoleErrors.push(e.message));
  try {
    await login(page); await settings.goto('chrome://settings/appearance');
    for (const theme of ['light', 'dark']) {
      await page.evaluate(t => { localStorage.setItem('phx:theme', t); document.documentElement.dataset.theme = t; }, theme);
      for (const zoom of ['100%', '125%', '150%', '200%']) {
        await settings.locator('#zoomLevel').selectOption({ label: zoom });
        for (const route of ['/staff/b/demo-center/products/stops', '/staff/b/demo-center/products/new', '/staff/network/money' + period]) {
          for (const collapsed of [false, true]) {
            await page.evaluate(v => localStorage.setItem('sidebar_collapsed', String(v)), collapsed);
            const row = await visit(page, route, { case: 'real-browser-zoom', expectedTheme: theme, zoom, collapsed });
            result.zoom.push({ zoom, collapsed, route, theme, innerWidth: row.innerWidth, outerWidth: row.outerWidth, dpr: row.dpr, cssZoom: row.cssZoom });
          }
        }
      }
      await settings.locator('#zoomLevel').selectOption({ label: '100%' });
      await page.evaluate(() => localStorage.setItem('sidebar_collapsed', 'false'));
      for (const width of [360, 390, 570, 571, 640, 641, 760, 761, 768, 899, 900, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 1000 });
        for (const route of ['/staff/foundation-gallery?view=settings', '/staff/b/demo-center/integrations/frontpad', '/staff/franchise/printing/kitchen']) await visit(page, route, { case: 'width', expectedTheme: theme, width });
      }
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        for (const report of reports) await visit(page, '/staff/network' + (report ? '/' + report : '') + period, { case: 'network', expectedTheme: theme, width, report });
      }
      await page.setViewportSize({ width: 1440, height: 1000 }); await visit(page, '/staff/foundation-gallery?view=settings', { case: 'gallery', expectedTheme: theme });
      await page.screenshot({ path: path.join(__dirname, theme + '-gallery-final.png'), fullPage: false });
    }
    console.log(JSON.stringify({ matrixSlices: result.slices.length, zoomSlices: result.zoom.length, failures: result.slices.filter(r => r.status !== 200 || r.h1.length !== 1 || r.documentOverflow || r.duplicateIDs.length || r.localOverflow.length || r.theme !== r.expectedTheme) })); save();
  } finally { await settings.locator('#zoomLevel').selectOption({ label: '100%' }).catch(() => {}); await context.close(); save(); }
}
module.exports = { chromium, ready, measure, login, origin, period, reports };
if (require.main === module) main().catch(e => { result.error = e.stack; save(); console.error(e.stack); process.exitCode = 1; });
