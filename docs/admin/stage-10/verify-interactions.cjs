const fs = require('node:fs');
const path = require('node:path');
const { chromium, ready, measure, login, origin, period } = require('./verify-browser.cjs');
const out = { date: new Date().toISOString(), checks: [], contrast: [], numeric: [], performance: [] };
const record = (name, passed, details = {}) => out.checks.push({ name, passed, ...details });
const save = () => fs.writeFileSync(path.join(__dirname, 'interactions-final.json'), JSON.stringify(out, null, 2) + '\n');
async function goto(p, route) { await p.goto(origin + route, {waitUntil: 'domcontentloaded'}); await ready(p); }
async function contrast(p) {
  return p.evaluate(() => {
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true }); canvas.width = canvas.height = 1;
    const parse = color => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data]; };
    const lum = c => c.slice(0, 3).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
    const low = []; let checked = 0;
    for (const e of document.querySelectorAll('main label,main button,main p,main th,main td,main h1,main h2,main .staff-muted,main .foundation-setting-description')) {
      if (!e.getClientRects().length || !e.textContent.trim() || e.closest('[inert], [hidden], .sr-only') || e.matches(':disabled')) continue;
      const style = getComputedStyle(e); if (style.visibility === 'hidden') continue;
      let bg = [255, 255, 255], opacity = 1; const chain = [];
      for (let parent = e; parent; parent = parent.parentElement) chain.unshift(parent);
      for (const parent of chain) { const s = getComputedStyle(parent); const c = parse(s.backgroundColor), alpha = c[3] / 255; bg = c.slice(0, 3).map((v, i) => v * alpha + bg[i] * (1 - alpha)); opacity *= Number(s.opacity); }
      if (opacity < .99) continue; // Disabled/subdued groups need manual classification.
      const c = parse(style.color), alpha = c[3] / 255, fg = c.slice(0, 3).map((v, i) => v * alpha + bg[i] * (1 - alpha));
      const [a, b] = [lum(fg), lum(bg)].sort((a, b) => a - b); const ratio = (b + .05) / (a + .05);
      const large = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700); checked++;
      if (ratio + .01 < (large ? 3 : 4.5)) low.push({ id: e.id, tag: e.tagName, text: e.textContent.trim().slice(0, 90), ratio: +ratio.toFixed(2), color: style.color, background: bg });
    }
    return { theme: document.documentElement.dataset.theme, checked, low };
  });
}
async function main() {
  const context = await chromium.launchPersistentContext('', { channel: 'chromium', headless: true, viewport: { width: 1440, height: 1000 } });
  const p = await context.newPage();
  try {
    await login(p);
    for (const theme of ['light', 'dark']) {
      await p.evaluate(t => localStorage.setItem('phx:theme', t), theme);
      for (const route of ['/staff/foundation-gallery?view=settings', '/staff/franchise/printing/kitchen', '/staff/b/demo-center/products', '/staff/network/money' + period]) {
        await goto(p, route); out.contrast.push({ route, ...(await contrast(p)) });
      }
      await goto(p, '/staff/foundation-gallery?view=settings');
      const first = p.locator('#gallery-demo-tabs-a-tab-first'), second = p.locator('#gallery-demo-tabs-a-tab-second');
      await first.focus(); const orientation = await first.locator('..').getAttribute('aria-orientation');
      await p.keyboard.press(orientation === 'vertical' ? 'ArrowDown' : 'ArrowRight');
      record(theme + ':tabs-arrow', await second.getAttribute('aria-selected') === 'true');
      await p.keyboard.press('End'); record(theme + ':tabs-end', await p.locator('#gallery-demo-tabs-a-tab-third').getAttribute('aria-selected') === 'true');
      await p.keyboard.press('Home'); record(theme + ':tabs-home', await first.getAttribute('aria-selected') === 'true');
      await p.locator('#gallery-tabs-required').fill('Stage 10 fixture draft');
      await second.click(); await p.locator('#gallery-tabs-invalid').fill('second draft');
      await p.locator('#gallery-demo-tabs-b-tab-two').click();
      record(theme + ':independent-tabs', await second.getAttribute('aria-selected') === 'true');
      await first.click(); record(theme + ':draft-survives-tabs', await p.locator('#gallery-tabs-required').inputValue() === 'Stage 10 fixture draft');
      const saves = await p.locator('#gallery-tabs-saves').innerText(); await p.locator('#gallery-tabs-submit').click();
      await p.waitForFunction(old => document.querySelector('#gallery-tabs-saves').textContent !== old, saves);
      record(theme + ':one-submit', Number(await p.locator('#gallery-tabs-saves').innerText()) === Number(saves) + 1);
      await p.locator('#gallery-tabs-mode-4').click(); await p.locator('#gallery-tabs-submit').click();
      await p.locator('#gallery-tabs-error').waitFor(); record(theme + ':error-visible', await p.locator('#gallery-tabs-error').isVisible());
      await p.locator('#branch-name').fill('Stage 10 unsaved fixture'); await p.locator('#simulate-conflict').click();
      record(theme + ':conflict-keeps-draft', await p.locator('#branch-name').inputValue() === 'Stage 10 unsaved fixture');
      await p.locator('#conflict-retry').click(); record(theme + ':retry-keeps-draft', await p.locator('#branch-name').inputValue() === 'Stage 10 unsaved fixture');
      await p.locator('#simulate-server-error').click(); record(theme + ':server-error-keeps-draft', await p.locator('#branch-name').inputValue() === 'Stage 10 unsaved fixture');
      await p.locator('#simulate-read-only').click(); await p.waitForFunction(() => document.querySelector('#branch-name').disabled, undefined, {timeout:5000}).catch(()=>{}); record(theme + ':readonly-disabled', await p.locator('#branch-name').isDisabled()); save();
      await goto(p, '/staff/foundation-gallery?view=settings');
      await p.locator('#gallery-tabs-required').fill(''); await p.locator('#gallery-demo-tabs-a-tab-second').click();
      await p.locator('#gallery-tabs-submit').click(); record(theme + ':hidden-required-revealed', await first.getAttribute('aria-selected') === 'true' && await p.locator('#gallery-tabs-required').evaluate(e => document.activeElement === e));
      await p.locator('#gallery-setting-field-label').evaluate(e => e.textContent = e.textContent + ' Очень длинное русское название параметра настройки '.repeat(2));
      await p.setViewportSize({ width: 390, height: 900 }); await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))); const longLabel = await measure(p); record(theme + ':long-label-mobile', !longLabel.localOverflow.length && !longLabel.documentOverflow, {measurement:longLabel});
      await p.setViewportSize({ width: 1440, height: 1000 });
      await goto(p, '/staff/b/demo-center/products/stops');
      const before = await p.locator('h1').innerText(); await p.locator('#header-sidebar-toggle').click(); const collapsed = await p.locator('h1').innerText(); await p.locator('#header-sidebar-toggle').click();
      record(theme + ':sidebar-title', before === 'Стоп-лист' && collapsed === 'Меню' && await p.locator('h1').innerText() === before);
    }
    for (const report of ['sales', 'comparison', 'money', 'payments', 'delivery', 'loyalty']) {
      await goto(p, '/staff/network/' + report + period);
      await p.locator('main').waitFor(); await p.waitForTimeout(500);
      out.numeric.push({ report, period, text: await p.locator('main').innerText() });
    }
    await goto(p, '/staff/network/money' + period); const before = p.url();
    await p.evaluate(() => window.liveSocket.disconnect()); await p.waitForFunction(() => !window.liveSocket.isConnected()); await p.evaluate(() => window.liveSocket.connect()); await p.waitForFunction(() => window.liveSocket.isConnected()); await ready(p);
    const dates = await p.locator('input[name="period[from]"]').inputValue(); record('network-real-reconnect-period', new URL(p.url()).searchParams.get('from') === '2026-11-30' && dates === '2026-11-30', {before,after:p.url(),from:dates});
    save(); console.log(JSON.stringify({ checks: out.checks.length, failed: out.checks.filter(r => !r.passed), contrast: out.contrast.map(c => ({ route: c.route, theme: c.theme, checked: c.checked, low: c.low })) }));
  } finally { await context.close(); save(); }
}
main().catch(e => { out.error = e.stack; save(); console.error(e.stack); process.exitCode = 1; });
