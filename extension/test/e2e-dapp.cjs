// Web3 sites in a real Chromium: the bar above the navigation, Connect, EIP-6963 / window.ethereum, signing in the panel, disconnect.
// node test/e2e-dapp.cjs   (needs playwright and a dev build: node build.mjs)
const { chromium } = require('playwright'), http = require('http'), path = require('path'), os = require('os'), fs = require('fs');
const DIST = path.resolve(__dirname, '../dist'), OUT = process.env.SHOTS || '', PHRASE = 'test test test test test test test test test test test junk', ADDR = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', PW = 'correct horse 1';
const ICON = fs.readFileSync(path.join(DIST, 'icons/32.png'));
const PAGE = '<!doctype html><title>Test dapp</title><link rel=icon href=/i.png><h1>Dapp</h1><script>window.found=[];window.ev=[];addEventListener("eip6963:announceProvider",e=>{if(!found.some(x=>x.info.uuid===e.detail.info.uuid)){found.push(e.detail);["accountsChanged","chainChanged"].forEach(n=>e.detail.provider.on(n,d=>ev.push([n,d])))}});dispatchEvent(new Event("eip6963:requestProvider"));window.ask=(method,params)=>found[0].provider.request({method,params}).then(r=>({r}),e=>({code:e.code,m:e.message}))</script>';
let bad = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : ' :: ' + JSON.stringify(x))); if (!c) bad++; };
async function start(dist) {
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'tahr-dapp-')), { headless: true, channel: 'chromium', args: ['--disable-extensions-except=' + dist, '--load-extension=' + dist] });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
  const panel = await ctx.newPage(), errs = []; panel.on('pageerror', e => errs.push(e.message)); await panel.setViewportSize({ width: 380, height: 760 });
  await panel.goto('chrome-extension://' + new URL(sw.url()).host + '/sidepanel.html'); await panel.click('button:text-is("I have a recovery phrase")'); await panel.fill('textarea', PHRASE);
  const p = panel.locator('input[type=password]'); await p.nth(0).fill(PW); await p.nth(1).fill(PW); await panel.click('button:text-is("Import")'); await panel.waitForSelector('.tw-acts', { timeout: 30000 });
  return { ctx, sw, panel, errs };
}
(async () => {
  const srv = http.createServer((q, r) => { if (q.url === '/i.png') { r.writeHead(200, { 'content-type': 'image/png' }); r.end(ICON); return; } r.writeHead(200, { 'content-type': 'text/html' }); r.end(PAGE); }); await new Promise(r => srv.listen(0, r));
  const port = srv.address().port, A = 'http://127.0.0.1:' + port, B = 'http://site.localhost:' + port;
  const shot = async (p, n) => { if (OUT) await p.waitForTimeout(350), await p.screenshot({ path: path.join(OUT, n + '.png') }); };
  let s = await start(DIST), { ctx, sw, panel } = s;
  const state = v => panel.waitForSelector('[data-tw=sitebar][data-state=' + v + ']', { timeout: 10000 }), bar = () => panel.textContent('[data-tw=sitebar]');
  try {
    const page = await ctx.newPage(); await page.goto(B); await state('ask');
    ok('without the tabs permission the bar offers to turn it on', /Turn on/.test(await bar()), await bar()); await shot(panel, 'ask');
    await panel.click('[data-tw=site-turnon]'); ok('the reason for the permission is explained first', /keeps no history/.test(await panel.textContent('.tw-sheet'))); await panel.keyboard.press('Escape');
    await page.goto(A); await state('off'); ok('the bar shows the domain of the open tab', (await bar()).includes('127.0.0.1:' + port) && /Connect$/.test(await bar()), await bar());
    const box = await panel.evaluate(() => { const b = document.querySelector('[data-tw=sitebar]').getBoundingClientRect(), n = document.querySelector('[data-tw=nav]').getBoundingClientRect(); return { h: b.height, gap: n.top - b.bottom, over: document.documentElement.scrollWidth - innerWidth }; });
    ok('it is a thin row right above the navigation', box.h <= 41 && Math.abs(box.gap) < 1 && box.over <= 0, box); await shot(panel, 'off');
    ok('before Connect the page has no provider', await page.evaluate(() => !window.ethereum && !found.length));
    await panel.click('[data-tw=site-link]'); await shot(panel, 'connect'); await panel.click('[data-tw=dapp-ok]'); await state('on'); await shot(panel, 'on');
    await page.waitForFunction(() => found.length === 1);
    ok('EIP-6963: the site lists Tahr Wallet without a reload', await page.evaluate(() => found[0].info.name === 'Tahr Wallet' && found[0].info.rdns === 'ink.tahr' && found[0].info.icon.startsWith('data:image/png') && window.ethereum === found[0].provider && !window.ethereum.isMetaMask));
    ok('the site gets the address', (await page.evaluate(() => ask('eth_requestAccounts'))).r[0] === ADDR);
    ok('window.tahr (agents) stays a separate permission', await page.evaluate(() => typeof window.tahr === 'undefined'));
    ok('switching the network', (await page.evaluate(() => ask('wallet_switchEthereumChain', [{ chainId: '0x2105' }]))).r === null && await page.waitForFunction(() => ev.some(e => e[0] === 'chainChanged' && e[1] === '0x2105')) && true);
    ok('a network Tahr does not have = 4902', (await page.evaluate(() => ask('wallet_switchEthereumChain', [{ chainId: '0x99999' }]))).code === 4902);
    let p = page.evaluate(a => ask('personal_sign', ['0x68656c6c6f', a]), ADDR); await panel.waitForSelector('[data-tw=dreq-text]');
    ok('Sign is locked for a moment', await panel.isDisabled('[data-tw=dreq-yes]'));
    ok('a signature request opens in the panel by itself', await panel.textContent('[data-tw=dreq-text]') === 'hello' && (await panel.textContent('[data-tw=dreq-origin]')).startsWith('127.0.0.1')); await shot(panel, 'sign'); await panel.click('[data-tw=dreq-yes]');
    ok('signed after the click', /^0x[0-9a-f]{130}$/.test((await p).r)); await panel.waitForSelector('[data-tw=dreq-sheet]', { state: 'detached' });
    p = page.evaluate(a => ask('eth_sendTransaction', [{ from: a, to: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', data: '0x095ea7b3' + '0'.repeat(24) + 'ab'.repeat(20) + 'f'.repeat(64) }]), ADDR);
    await panel.waitForSelector('[data-tw=dreq-head]', { timeout: 20000 }).catch(() => {}); await shot(panel, 'approve');
    const t = await panel.textContent('[data-tw=dreq]'); ok('an unlimited approval is named in plain words', /Give access to your USDC/.test(t) && /Unlimited/.test(t), t);
    await panel.keyboard.press('Escape'); await state('request'); ok('a closed sheet does not answer: the bar keeps Review', /Review/.test(await bar())); await shot(panel, 'request');
    ok('the icon badge counts it', await sw.evaluate(() => chrome.action.getBadgeText({})) === '1');
    await panel.click('[data-tw=site-review]'); await panel.click('[data-tw=dreq-no]'); ok('Reject = 4001 for the site', (await p).code === 4001);
    p = page.evaluate(a => { ask('personal_sign', ['0x68', a]); }, ADDR); await panel.waitForSelector('[data-tw=dreq-text]'); await page.goto(A); await panel.waitForSelector('[data-tw=dreq-sheet]', { state: 'detached', timeout: 8000 }); ok('leaving the page closes its request', true);
    await page.waitForFunction(() => found.length === 1 && found[0].provider.selectedAddress); ok('after a reload the site is still connected', (await page.evaluate(() => ask('eth_accounts'))).r[0] === ADDR);
    await sw.evaluate(() => { globalThis.x = 1; }); await state('on'); await panel.click('[data-tw=site-manage]'); await panel.waitForSelector('[data-tw=dapp-net]'); await panel.bringToFront(); await panel.waitForTimeout(400);
    ok('Manage: account, network, reload, disconnect stay open', await panel.evaluate(() => { const s = document.querySelector('.tw-sheet'), b = s && s.getBoundingClientRect(); return !!s && b.top >= 0 && b.bottom <= innerHeight + 1 && !!s.querySelector('[data-tw=dapp-reload]') && !!s.querySelector('[data-tw=dapp-off]'); })); await shot(panel, 'manage'); await page.bringToFront(); await panel.click('[data-tw=dapp-off]'); await state('off');
    await page.waitForFunction(() => ev.some(e => e[0] === 'accountsChanged' && !e[1].length)); ok('Disconnect: the page is told and gets no address', (await page.evaluate(() => ask('eth_accounts'))).r.length === 0 && (await page.evaluate(a => ask('personal_sign', ['0x68', a]), ADDR)).code === 4100);
    ok('the script is removed', (await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length)) === 0);
    await page.goto('about:blank'); await panel.waitForFunction(() => { const b = document.querySelector('[data-tw=sitebar]'); return b.hidden || b.dataset.state === 'ask'; });
    ok('no page errors', !s.errs.length, s.errs);
  } catch (e) { ok('run', false, e.message.slice(0, 400)); await shot(panel, 'fail'); }
  await ctx.close();
  // the same package with the optional permissions already given (Chrome's dialog cannot be clicked from a test)
  const D2 = fs.mkdtempSync(path.join(os.tmpdir(), 'tahr-dist-')); fs.cpSync(DIST, D2, { recursive: true }); const mp = path.join(D2, 'manifest.json'), m = JSON.parse(fs.readFileSync(mp)); m.permissions.push('tabs', 'favicon'); delete m.optional_permissions; fs.writeFileSync(mp, JSON.stringify(m));
  s = await start(D2); try {
    await s.ctx.route('https://dapp.example/**', r => r.fulfill({ contentType: 'text/html', body: PAGE }));
    const page = await s.ctx.newPage(); await page.goto('https://dapp.example/x?secret=1'); await s.panel.waitForSelector('[data-tw=sitebar][data-state=off]', { timeout: 8000 });
    ok('with the permission the bar follows any site, only its domain', (await s.panel.textContent('[data-tw=sitebar] b')) === 'dapp.example');
    await page.goto(A); await s.panel.waitForFunction(() => document.querySelector('[data-tw=sitebar]').textContent.includes('127.0.0.1'), null, { timeout: 8000 }); ok('it changes with the tab', true);
    await s.panel.waitForSelector('.tw-site-ic img', { timeout: 8000 }); ok('and shows the site icon', true); await shot(s.panel, 'icon');
  } catch (e) { ok('run 2', false, e.message.slice(0, 300)); await shot(s.panel, 'fail2'); }
  await s.ctx.close(); srv.close(); console.log(bad ? bad + ' FAILED' : 'all ok'); process.exit(bad ? 1 : 0);
})();
