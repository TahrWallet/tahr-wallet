// Presses every visible button on every screen of the demo wallet and looks for page errors, dead buttons, broken text and sideways overflow.
//   node demo/build-demo.mjs && NODE_PATH=<playwright> node test/crawl.cjs
const { chromium } = require('playwright'), path = require('path');
const URL0 = 'file:///' + path.resolve(__dirname, '../demo/tahr-panel-demo.html').replace(/\\/g, '/');
const T = s => '[data-tw=' + s + ']';
const VIEWS = { home: [T('nav-home')], agents: [T('nav-agents')], chat: [T('nav-chat')], activity: [T('nav-activity')], menu: [T('nav-home'), '[aria-label=Settings]'], swap: [T('nav-home'), T('act-swap')], send: [T('nav-home'), T('act-send')], receive: [T('nav-home'), T('act-receive')],
  token: [T('nav-home'), T('token')], inbox: [T('top-inbox')], agent: [T('nav-agents'), '[data-tw=agent-open],[data-tw=agent] button,.tw-agent button'], contacts: [T('nav-home'), '[aria-label=Settings]', T('menu-contacts')], sites: [T('nav-home'), '[aria-label=Settings]', T('menu-sites')], settings: [T('nav-home'), '[aria-label=Settings]', T('menu-settings')] };
const bad = [], seen = {}, dead = {};
(async () => {
  const b = await chromium.launch({ channel: 'chromium' });
  async function open(w) {
    const p = await b.newPage({ viewport: { width: w, height: 800 } }); p.now = 'start';
    p.on('pageerror', e => bad.push(p.now + ': ERROR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) bad.push(p.now + ': console ' + m.text().slice(0, 160)); });
    p.on('popup', q => q.close().catch(() => {})); p.on('dialog', d => d.dismiss().catch(() => {}));
    await p.goto(URL0); await p.click(T('onb-skip')); await p.click('button:text-is("Open the wallet")'); await p.waitForSelector(T('act-send')); await p.evaluate(() => globalThis.tmDemoSeed && tmDemoSeed()).catch(e => bad.push('seed ' + e.message)); await p.waitForTimeout(300); return p;
  }
  const look = (p) => p.evaluate(() => { const o = [], W = innerWidth; if (document.documentElement.scrollWidth > W) o.push('sideways ' + (document.documentElement.scrollWidth - W));
    const t = document.getElementById('app').innerText; const m = t.match(/.{0,20}(undefined|NaN|\[object|Infinity).{0,20}/); if (m) o.push('text "' + m[0] + '"');
    for (const e of document.querySelectorAll('#app button,#app h1,#app h2,#app input,#app p,#app b')) { const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) continue; let c = e.parentElement, clip = false; while (c && c.id !== 'app') { const s = getComputedStyle(c); if (/auto|scroll|hidden|clip/.test(s.overflowX)) { clip = true; break; } c = c.parentElement; } if (!clip && (r.right > W + 1 || r.left < -1)) { o.push('outside: ' + (e.getAttribute('data-tw') || e.textContent.slice(0, 30))); break; } }
    for (const e of document.querySelectorAll('#app button')) { const r = e.getBoundingClientRect(); if (r.width && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX === 'visible' && getComputedStyle(e).display !== 'inline') { o.push('button text spills: ' + (e.getAttribute('data-tw') || '') + ' "' + e.textContent.trim().slice(0, 30) + '" +' + (e.scrollWidth - e.clientWidth)); break; } } return o; });
  async function reset(p, path) {
    for (let i = 0; i < 3; i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(40); }
    for (const s of path) { const l = p.locator(s).first(); if (!(await l.count())) return false; await l.click({ timeout: 1500 }).catch(() => {}); await p.waitForTimeout(120); } return true;
  }
  const names = Object.keys(VIEWS), lanes = 5, t0 = Date.now();
  await Promise.all([...Array(lanes)].map(async (_, k) => {
    let p = await open(k % 2 ? 360 : 400);
    for (let v = k; v < names.length; v += lanes) { const n = names[v]; p.now = n; if (!(await reset(p, VIEWS[n]))) { bad.push(n + ': cannot open'); p = await open(400); continue; }
      for (const w of [320, 360, 400, 600]) { await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(60); for (const x of await look(p)) bad.push(n + ' @' + w + ': ' + x); } await p.setViewportSize({ width: k % 2 ? 360 : 400, height: 800 });
      const total = await p.locator('#app button:visible').count(); seen[n] = 0;
      for (let i = 0; i < Math.min(total, 45) && Date.now() - t0 < 100000; i++) {
        if (!(await reset(p, VIEWS[n]))) { await p.close(); p = await open(400); p.now = n; if (!(await reset(p, VIEWS[n]))) break; }
        const l = p.locator('#app button:visible').nth(i); if (!(await l.count()) || await l.isDisabled().catch(() => true)) continue;
        const id = await l.evaluate(e => (e.getAttribute('data-tw') || '') + '|' + (e.getAttribute('aria-label') || e.textContent).trim().replace(/\s+/g, ' ').slice(0, 40)); if (/lock|erase|remove wallet/i.test(id)) continue;
        p.now = n + ' > ' + id; await p.evaluate(() => { window.__m = 0; window.__o && __o.disconnect(); window.__o = new MutationObserver(l => { __m += l.length; }); __o.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true }); });
        const err = await l.click({ timeout: 1200 }).then(() => null, e => e.message.split('\n')[0]); await p.waitForTimeout(170); seen[n]++;
        if (err) { bad.push(p.now + ': click ' + err.slice(0, 90)); continue; }
        if (!(await p.evaluate(() => __m).catch(() => 1))) dead[p.now] = 1; for (const x of await look(p).catch(() => [])) bad.push(p.now + ': ' + x);
      } }
  }));
  await b.close(); console.log('pressed', JSON.stringify(seen), Math.round((Date.now() - t0) / 1000) + 's'); console.log('no reaction:', Object.keys(dead).join('\n  ') || 'none'); console.log('problems:', [...new Set(bad)].join('\n  ') || 'none'); process.exit(bad.length ? 1 : 0);
})();
