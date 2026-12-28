// Pictures for the Chrome Web Store listing -> store/: screenshot-01..05 (1280x800), promo-small-440x280, marquee-1400x560, icon-128.
// Panel frames come from the demo page (the same panel.js + wallet.js on a simulated network, sample balances, the public test phrase).
// Run: node demo/build-demo.mjs && NODE_PATH=<playwright> node tools/store-assets.cjs      (Geist comes from Google Fonts at render time)
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(ROOT, 'store'), DEMO = pathToFileURL(path.join(ROOT, 'demo/tahr-panel-demo.html')).href, BR = path.join(ROOT, '../brand');
const data = (f, m) => 'data:' + m + ';base64,' + fs.readFileSync(f).toString('base64');
const ORE = data(path.join(ROOT, '../wallet/assets/ore-pixel.woff2'), 'font/woff2'), GOAT = data(path.join(BR, 'mark.svg'), 'image/svg+xml'), ROCK = data(path.join(BR, 'rock-big.webp'), 'image/webp');
const PHRASE = 'test test test test test test test test test test test junk', PW = 'harbour light 42';
const HEAD = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500&display=block"><style>@font-face{font-family:Ore;src:url(${ORE})}*{box-sizing:border-box;margin:0}body{position:relative;overflow:hidden;font-family:Geist,Arial,sans-serif;-webkit-font-smoothing:antialiased}body>*{position:absolute}`;
function prints(w, h, clouds, color) {
  let d = ''; for (let y = 6; y < h; y += 13) for (let x = 6; x < w; x += 11) { let k = 0; for (const [a, b, r] of clouds) k = Math.max(k, 1 - Math.hypot(x - a, (y - b) * 1.25) / r); if (k > .06) { const l = (3 + 6 * k).toFixed(1); d += `<path d="M${x} ${y}v${l}M${x + 4} ${y}v${l}" opacity="${Math.min(.5, k * .8).toFixed(2)}"/>`; } }
  return `<svg style="left:0;top:0" width="${w}" height="${h}" stroke="${color}" stroke-width="2.4">${d}</svg>`;
}
const SHOTS = [
  ['01-home', 'Your money.<br>Your keys.', 'One balance across networks. Keys stay in your browser, encrypted with your password.', 0],
  ['02-agents', 'Give an agent<br>a limit.', 'Five checks before anything is signed: on or off, who, price, limits and your approval.', 1],
  ['03-approve', 'Big payments<br>wait for you.', 'Above your threshold a request waits for Approve or Cancel. No answer means it is not sent.', 0],
  ['04-activity', 'Every payment<br>on record.', 'Paid, refused and why: each request from an agent stays in the history.', 1],
  ['05-chat', 'It proposes.<br>You apply.', 'The assistant shows a change as was and now. Nothing changes until you press Apply.', 0]
];
const frame = (png, h1, sub, dark) => HEAD + `body{width:1280px;height:800px;background:${dark ? '#120502' : '#f6f0e3'};color:${dark ? '#f6f0e3' : '#120502'}}.b{left:72px;top:64px;display:flex;align-items:center;gap:14px;font:400 34px/1 Ore}.b img{width:44px${dark ? ';filter:brightness(1.6)' : ''}}
h1{left:72px;top:262px;font-weight:500;font-size:84px;line-height:.98;letter-spacing:-.05em;white-space:nowrap}p{left:72px;top:462px;width:520px;font-size:25px;line-height:1.42;opacity:.78}.bar{left:72px;top:226px;width:54px;height:6px;background:#ff5a26}
.ph{right:104px;top:40px;width:360px;height:720px;border-radius:10px;overflow:hidden;box-shadow:0 0 0 1px ${dark ? '#ffffff30' : '#120502'},0 40px 80px -24px ${dark ? '#ff5a2690' : '#25180f80'}}.ph img{width:100%;display:block}</style>`
  + prints(1280, 800, [[1180, 110, 230], [790, 720, 230], [90, 760, 220]], '#ff5a26') + `<div class="b"><img src="${GOAT}">TAHR WALLET</div><div class="bar"></div><h1>${h1}</h1><p>${sub}</p><div class="ph"><img src="data:image/png;base64,${png.toString('base64')}"></div>`;
const SMALL = HEAD + `body{width:440px;height:280px;background:#f6f0e3}.r{width:372px;left:34px;top:62px}.g{width:80px;left:176px;top:4px}h1{left:0;width:432px;text-align:center;top:148px;font:400 45px/1 Ore;color:#120502;white-space:nowrap;letter-spacing:-.02em}</style>`
  + prints(440, 280, [[20, 40, 110], [430, 40, 100], [20, 260, 100], [430, 250, 110]], '#ff5a26') + `<img class="r" src="${ROCK}"><img class="g" src="${GOAT}"><h1>TAHR WALLET</h1>`;
const MARQ = HEAD + `body{width:1400px;height:560px;background:#f6f0e3;color:#120502}.r{width:680px;left:664px;top:138px}.g{width:146px;left:920px;top:30px}.n{left:80px;top:72px;font:400 40px/1 Ore}h1{left:80px;top:176px;font-weight:500;font-size:84px;line-height:.98;letter-spacing:-.05em}p{left:80px;top:376px;width:520px;font-size:25px;line-height:1.4;opacity:.78}</style>`
  + prints(1400, 560, [[1370, 60, 200], [1380, 520, 180], [40, 540, 170], [640, 40, 190]], '#ff5a26') + `<img class="r" src="${ROCK}"><img class="g" src="${GOAT}"><div class="n">TAHR WALLET</div><h1>Agents spend.<br>You set the line.</h1><p>A self-custody wallet with limits for AI agents.</p>`;
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const br = await chromium.launch({ headless: true }), p = await br.newPage({ viewport: { width: 380, height: 760 }, deviceScaleFactor: 2 }), errs = [], raw = {};
  p.on('pageerror', e => errs.push(e.message));
  const quiet = () => p.waitForFunction(() => !document.querySelector('.tw-toast:not([hidden])'), null, { timeout: 15000 }).catch(() => {});
  const shot = async k => { await p.evaluate(() => { const a = document.activeElement; a && a.blur && a.blur(); scrollTo(0, 0); }); await quiet(); if (k !== '05-chat') await p.evaluate(() => document.querySelectorAll('.tw-body').forEach(e => { e.scrollTop = 0; })); await p.waitForTimeout(700); raw[k] = await p.screenshot(); console.log(k, 'words to look at:', JSON.stringify(await p.evaluate(() => document.getElementById('app').innerText.match(/\bdemo\b|testnet|sepolia|\(test\)|sample|\.example|Skip this step|undefined|NaN/gi) || []))); };
  await p.goto(DEMO + '?chain=base'); await p.waitForSelector('.tm-onb'); await p.addStyleTag({ content: '.tmd-notes,[data-tw=story-bar],[data-tw=backup-banner]{display:none!important}' });
  await p.click('button:text-is("I have a recovery phrase")'); await p.fill('textarea', PHRASE); const w = p.locator('input[type=password]'); await w.nth(0).fill(PW); await w.nth(1).fill(PW);
  await p.click('button:text-is("Import")'); await p.waitForSelector('.tw-acts', { timeout: 30000 }); await p.waitForTimeout(1500);
  await p.evaluate(() => { tmDemoFundMainnet('ethereum', { native: '0.42', USDC: '1250' }); tmDemoFundMainnet('arbitrum', { native: '0.15', USDC: '310' }); tmDemoEmptyTestnets(); });
  await p.click('[aria-label=Settings]'); await p.click('.tw-mrow[data-tw=lock]'); await p.waitForSelector('text=Welcome back'); await p.fill('input[type=password]', PW); await p.click('[data-tw=unlock]');
  const net = async id => { await p.waitForSelector('[data-tw=net-pick]', { timeout: 20000 }); await p.click('[data-tw=net-pick]'); await p.click('.tw-sheet [role=option][data-id=' + id + ']'); await p.waitForTimeout(1800); };
  await net('all'); await p.waitForTimeout(1500); await shot('01-home'); await net('base');
  const seed = await p.evaluate(() => tmDemoSeed()); if (!seed.ok) throw new Error('seed ' + JSON.stringify(seed));
  await p.waitForTimeout(800); await p.click('[data-tw=nav-agents]'); await p.click('[data-tw=agent-name]:text-is("Shopping bot")'); await p.waitForTimeout(900); await shot('02-agents');
  await p.click('[data-tw=nav-home]'); await p.click('[data-tw=top-inbox]'); await p.waitForSelector('[data-tw=req][data-status=pending]'); await p.waitForTimeout(800); await shot('03-approve');
  await p.click('[data-tw=nav-activity]'); await p.waitForTimeout(900); await shot('04-activity');
  await p.click('[data-tw=nav-chat]'); await p.waitForSelector('[data-tw=chat-input]'); await p.click('[data-tw=chat-input]'); await p.keyboard.type('set Shopping bot daily line to 150 USDC'); if (await p.isVisible('[data-tw=mention-list]')) await p.keyboard.press('Escape'); await p.keyboard.press('Enter');
  await p.waitForSelector('[data-tw=rail-card]', { timeout: 15000 }); await p.waitForTimeout(600); await shot('05-chat');
  if (errs.length) throw new Error('page errors: ' + errs.join(' | '));
  const c = await br.newPage(), draw = async (html, W, H, name, bare) => { await c.setViewportSize({ width: W, height: H }); await c.setContent(html, { waitUntil: 'networkidle' }); await c.evaluate(() => Promise.all([document.fonts.load('20px Ore'), document.fonts.load('500 40px Geist')])); if (!(await c.evaluate(() => document.fonts.check('20px Ore')))) throw new Error('font'); await c.screenshot({ path: path.join(OUT, name + '.png'), omitBackground: !!bare }); };
  for (const [k, h, s, d] of SHOTS) await draw(frame(raw[k], h, s, d), 1280, 800, 'screenshot-' + k);
  await draw(SMALL, 440, 280, 'promo-small-440x280'); await draw(MARQ, 1400, 560, 'marquee-1400x560');
  await draw(HEAD + `body{width:128px;height:128px}img{left:16px;top:16px;width:96px;height:96px;image-rendering:pixelated}</style><img src="${data(path.join(BR, 'icon.svg'), 'image/svg+xml')}">`, 128, 128, 'icon-128', true);
  await br.close(); console.log('store ok');
})().catch(e => { console.error(e); process.exit(1); });
