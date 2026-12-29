// Swap between networks in the panel (demo page, everything in memory): pick another network, quote, confirm, "on the way", arrival, details.
//   node demo/build-demo.mjs && NODE_PATH=<playwright> node test/e2e-bridge.cjs [folder for screenshots]
const { chromium } = require('playwright'), path = require('path'), DIR = process.argv[2];
const T = s => '[data-tw=' + s + ']', url = 'file:///' + path.resolve(__dirname, '../demo/tahr-panel-demo.html').replace(/\\/g, '/');
let pass = 0; const bad = [], ok = (n, c, x) => { if (c) pass++; else { bad.push(n + (x ? ' · ' + x : '')); } };
(async () => {
  const b = await chromium.launch({ channel: 'chromium' }), p = await b.newPage({ viewport: { width: 390, height: 800 } }); p.setDefaultTimeout(9000);
  p.on('pageerror', e => bad.push('page error ' + e.message)); const shot = async n => DIR ? (await p.waitForTimeout(500), await p.screenshot({ path: DIR + '/bridge-' + n + '.png' })) : null;
  const text = s => p.innerText(s), wide = async n => { for (const w of [320, 390]) { await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(80); const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(n + ' no sideways scroll at ' + w, o <= 0, String(o)); } };
  try {
    await p.goto(url); await p.click(T('onb-skip')); await p.click('button:text-is("Open the wallet")'); await p.waitForSelector(T('act-swap')); await p.waitForTimeout(700); await p.click(T('act-swap'));
    ok('an empty choice opens on a mainnet with coins or the first mainnet, not on a test network', !/Sepolia/.test(await text(T('net-network'))), await text(T('net-network')));
    await p.click(T('net-network')); await p.click(T('net-sheet') + ' [data-id=base-sepolia]'); await p.waitForTimeout(300);
    ok('both sides of the swap have a network', /From: Base Sepolia/.test(await text(T('net-network'))) && /To: Base Sepolia/.test(await text(T('net-to')))); await shot('1-same');
    await p.click(T('net-to')); await p.click(T('net-sheet') + ' [data-id=sepolia]'); await p.waitForTimeout(300);
    ok('To changes, From stays', /Base Sepolia/.test(await text(T('net-network'))) && /To: Sepolia/.test(await text(T('net-to'))));
    await p.fill(T('swap-amt'), '0.05'); await p.waitForFunction(() => /Review swap/.test(document.querySelector('[data-tw=swap-review]').textContent));
    ok('quote arrives', Number((await p.inputValue(T('swap-out'))).replace(/[^\d.]/g, '')) > 100, await p.inputValue(T('swap-out'))); await p.click(T('quote-toggle')); await p.waitForTimeout(300);
    ok('details name networks, time and the route fee', /Base Sepolia → Sepolia/.test(await text(T('quote-details'))) && /0\.25%/.test(await text(T('quote-details'))) && /~8 s/.test(await text(T('quote-details'))), await text(T('quote-details'))); await shot('2-quote'); await wide('swap');
    await p.click(T('swap-review')); await p.waitForSelector(T('swap-confirm')); await p.waitForTimeout(300); ok('confirm shows both networks', /Base Sepolia/.test(await text(T('confirm-net'))) && /Sepolia/.test(await text(T('confirm-net-to')))); await shot('3-confirm'); await wide('confirm');
    await p.locator(T('confirm-box')).evaluate(e => e.click()); await p.click(T('hold')); await p.waitForSelector(T('cross-wait')); await p.waitForTimeout(200); await shot('4-sent'); await p.click(T('result') + ' button:text-is("Done")');
    await p.waitForFunction(() => /Arrived/.test((document.querySelector('[data-tw=txbar-text]') || {}).textContent || ''), null, { timeout: 25000 }); ok('status bar follows it to the arrival', true); await shot('5-arrived');
    await p.click(T('nav-activity')); await p.waitForTimeout(400); await shot('6-activity'); ok('no second "Received" record for the same coins', !/Received/.test(await text('#app'))); await p.click('#app :text("ETH → USDC on Sepolia")'); await p.waitForSelector(T('tx-detail'));
    const d = await text(T('tx-detail')); ok('details: sent, received, both transactions', /You sent/i.test(d) && /You received/i.test(d) && /Arrival/i.test(d) && await p.locator(T('tx-explorer-to')).count() === 1, d); await shot('7-details'); await wide('details');
    await p.click(T('tx-again')); ok('swap again keeps both networks', /To: Sepolia/.test(await text(T('net-to'))));
    await p.click('[aria-label="Swap the two tokens"]'); await p.waitForTimeout(200); ok('flip turns the networks too', /From: Sepolia/.test(await text(T('net-network'))) && /To: Base Sepolia/.test(await text(T('net-to'))));
    await p.click(T('swap-amt-pick')); await p.waitForTimeout(200); await p.keyboard.press('Escape'); await p.click(T('net-to'));
    const off = await p.$$eval(T('opt-no'), x => x.map(e => e.dataset.id)); ok('To: networks without a bridge are marked and cannot be picked', ['solana', 'bitcoin', 'tron', 'stellar'].every(x => off.includes(x)) && !off.includes('arbitrum'), off.join());
    await p.click(T('net-sheet') + ' [data-id=arbitrum]'); await p.waitForTimeout(300); const fr = await text(T('net-network')), to = await text(T('net-to'));
    ok('real network chosen for "To" while paying with test coins: "From" moves to a real one', /To: Arbitrum/.test(to) && /From: /.test(fr) && !/Sepolia|Arbitrum/.test(fr), fr + ' / ' + to);
    await p.click(T('net-network')); await p.click(T('net-sheet') + ' [data-id=solana]'); await p.waitForTimeout(300); ok('From without a bridge: both sides stay on it', /Solana/.test(await text(T('net-to')))); await shot('8-solana');
  } catch (e) { bad.push('stopped: ' + e.message.split('\n')[0]); await shot('x'); }
  await b.close(); console.log(pass + ' ok' + (bad.length ? '\nFAILED\n' + bad.join('\n') : '')); process.exit(bad.length ? 1 : 0);
})();
