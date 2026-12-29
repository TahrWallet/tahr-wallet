// Pictures for the Chrome Web Store listing -> store/: screenshot-1..5 (1280x800), promo-small-440x280, marquee-1400x560, icon-128, strip.png (all five side by side).
// The five screenshots are cut from one 6400x800 strip: rock, coins and pixels run over the seams. The wallet frames are the real panel from site/preview.html.
// Run after node site/build.mjs:  NODE_PATH=<playwright> node tools/store-assets.cjs      (Geist comes from Google Fonts at render time)
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(ROOT, 'store'), SITE = path.join(ROOT, '../site'), BR = path.join(ROOT, '../brand');
const data = (f, m) => 'data:' + m + ';base64,' + fs.readFileSync(f).toString('base64');
const ORE = data(path.join(ROOT, '../wallet/assets/ore-pixel.woff2'), 'font/woff2'), GOAT = data(path.join(BR, 'mark.svg'), 'image/svg+xml'), ROCK = data(path.join(BR, 'rock-big.webp'), 'image/webp');
const coin = n => { const d = path.join(SITE, 'assets/chains'), f = fs.readdirSync(d).find(x => x.replace(/\.\w+$/, '') === n); if (!f) throw new Error('no icon ' + n); return data(path.join(d, f), f.endsWith('svg') ? 'image/svg+xml' : f.endsWith('webp') ? 'image/webp' : 'image/png'); };
const INK = '#120502', CREAM = '#f6f0e3', ORANGE = '#ff7a1c', BLUE = '#0f2fd6', W = 1280, H = 800;
const HEAD = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500&display=block"><style>@font-face{font-family:Ore;src:url(${ORE})}*{box-sizing:border-box;margin:0}body{position:relative;overflow:hidden;font-family:Geist,Arial,sans-serif;-webkit-font-smoothing:antialiased}body>*{position:absolute}h1{font-weight:500;font-size:88px;line-height:.98;letter-spacing:-.05em;white-space:nowrap}p{font-size:31px;line-height:1.35;letter-spacing:-.01em}.dev{width:384px;border:9px solid ${INK};border-radius:38px;overflow:hidden;background:${CREAM};box-shadow:0 40px 80px #0007}.dev img,.card img{display:block;width:100%}.card{border:7px solid ${INK};background:#fffaf0;box-shadow:0 30px 60px #5a150055}.cn{border-radius:50%;border:6px solid ${INK};background:#fff;overflow:hidden}.cn img{display:block;width:100%;height:100%}`;
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function prints(w, h, clouds) {
  let s = ''; for (const [cx, cy, r, color] of clouds) { let d = ''; for (let y = 6; y < h; y += 13) for (let x = 6 + 11 * Math.max(0, Math.floor((cx - r) / 11)); x < Math.min(w, cx + r); x += 11) { const k = 1 - Math.hypot(x - cx, (y - cy) * 1.25) / r; if (k > .06) { const l = (3 + 6 * k).toFixed(1); d += `<path d="M${x} ${y}v${l}M${x + 4} ${y}v${l}" opacity="${Math.min(.6, k * .8).toFixed(2)}"/>`; } } s += `<g stroke="${color}">${d}</g>`; }
  return `<svg style="left:0;top:0" width="${w}" height="${h}" stroke-width="2.4">${s}</svg>`;
}
// two colours meet in falling pixels instead of a straight line
function seam(x, a, b, h = H, q = 20, span = 7) {
  let A = '', B = ''; for (let y = 0; y < h; y += q) for (let i = 0; i < span; i++) { const p = Math.pow(1 - i / span, 1.7) * .8; if (rnd() < p) A += `M${x + i * q} ${y}h${q}v${q}h-${q}z`; if (rnd() < p) B += `M${x - (i + 1) * q} ${y}h${q}v${q}h-${q}z`; }
  return `<svg style="left:0;top:0" width="${x + span * q}" height="${h}" shape-rendering="crispEdges"><path fill="${a}" d="${A}"/><path fill="${b}" d="${B}"/></svg>`;
}
const img = b => 'data:image/png;base64,' + b.toString('base64');
const dev = (b, x, y, r, w = 384) => `<div class="dev" style="left:${x}px;top:${y}px;width:${w}px;transform:rotate(${r}deg)"><img src="${img(b)}"></div>`;
const txt = (x, y, c, h1, p, more = '') => `<h1 style="left:${x}px;top:${y}px;color:${c};${more}">${h1}</h1><p style="left:${x + 4}px;top:${y + 205}px;color:${c};width:560px;${more}">${p}</p>`;
const cn = (n, x, y, s) => `<div class="cn" style="left:${x}px;top:${y}px;width:${s}px;height:${s}px"><img src="${coin(n)}"></div>`;
const strip = s => { const BG = [CREAM, INK, ORANGE, BLUE, CREAM]; return HEAD + `body{width:${W * 5}px;height:${H}px}</style>`
  + BG.map((c, i) => `<div style="left:${i * W}px;top:0;width:${W}px;height:${H}px;background:${c}"></div>`).join('')
  + prints(W * 5, H, [[120, 740, 300, '#ff8a4a'], [1000, 60, 320, '#ff8a4a'], [2400, 60, 340, '#ff5a26'], [1900, 780, 320, '#ff5a26'], [2700, 420, 330, '#a32a00'], [3700, 420, 330, '#a32a00'], [3950, 740, 340, '#6f8cff'], [4900, 90, 380, '#6f8cff'], [6260, 720, 380, '#ff8a4a'], [5350, 80, 300, '#ff8a4a']])
  + seam(W, CREAM, INK) + seam(W * 2, INK, ORANGE) + seam(W * 3, ORANGE, BLUE) + seam(W * 4, BLUE, CREAM)
  // 1: text left, wallet right; the rock goes on into 2
  + `<img src="${ROCK}" style="left:900px;top:300px;width:900px">`
  + `<img src="${GOAT}" style="left:72px;top:64px;width:46px"><p class="o" style="left:136px;top:70px;font:400 34px/1 Ore;color:${INK}">TAHR WALLET</p>` + txt(72, 240, INK, 'One wallet for<br>you and your<br>AI agents.', '', '').replace(/<p[^>]*><\/p>$/, '') + `<p style="left:76px;top:530px;width:520px;color:${INK}">Self-custody. The keys stay<br>in your browser.</p>`
  + dev(s.home, 800, 50, 4)
  // 2: wallet left, text right
  + dev(s.agents, W + 90, 44, -5) + txt(W + 560, 262, CREAM, 'Give an agent<br>a limit.', 'Every payment passes five checks<br>before it is signed.')
  // 3: text on top, a request on each side, the goat between them
  + `<h1 style="left:${W * 2}px;width:${W}px;top:64px;text-align:center;color:${INK}">Big payments wait for you.</h1><p style="left:${W * 2}px;width:${W}px;top:172px;text-align:center;color:${INK}">No answer means it is not sent.</p>`
  + `<div class="card" style="left:${W * 2 + 86}px;top:318px;width:440px;transform:rotate(-5deg)"><img src="${img(s.req1)}"></div><div class="card" style="left:${W * 3 - 526}px;top:318px;width:440px;transform:rotate(5deg)"><img src="${img(s.req2)}"></div><img src="${GOAT}" style="left:${W * 2.5 - 92}px;top:${H - 194}px;width:184px">`
  // 4: text left, wallet right; coins fly in from 3 and out into 5
  + txt(W * 3 + 160, 250, CREAM, 'Swap across<br>networks.', '13 EVM networks,<br>routes by LI.FI.') + dev(s.swap, W * 3 + 760, 44, 5)
  + cn('ethereum', W * 3 - 62, 60, 124) + cn('polygon', W * 3 + 230, 620, 92) + cn('base', W * 3 + 480, 560, 130) + cn('optimism', W * 3 + 560, 66, 96) + cn('arbitrum', W * 4 - 70, 590, 140) + cn('avalanche', W * 4 - 110, 120, 84)
  // 5: wallet left, text right, the revoked row falls out
  + dev(s.access, W * 4 + 90, 44, -4) + txt(W * 4 + 550, 170, INK, 'See who can<br>take your tokens.', 'Then press Revoke.')
  + `<div style="left:${W * 4 + 565}px;top:530px;width:600px;height:116px;border:7px solid ${INK};background:#ff5a26;color:${INK};display:flex;align-items:center;padding-left:28px;transform:rotate(7deg)"><span><b style="display:block;font:400 42px/1 Ore">0x7a3f…e91c</b><i style="display:block;font:400 25px/1 Ore;margin-top:12px">All your USDC</i></span><u style="margin-left:auto;align-self:stretch;width:228px;display:grid;place-items:center;background:${INK};color:${CREAM};font:400 36px/1 Ore;text-decoration:none">REVOKED</u></div>`; };
const SMALL = HEAD + `body{width:440px;height:280px;background:${CREAM}}.r{width:372px;left:34px;top:62px}.g{width:80px;left:176px;top:4px}h1{left:0;width:432px;text-align:center;top:148px;font:400 45px/1 Ore;color:${INK};letter-spacing:-.02em}</style>`
  + prints(440, 280, [[20, 40, 110, '#ff5a26'], [430, 40, 100, '#ff5a26'], [20, 260, 100, '#ff5a26'], [430, 250, 110, '#ff5a26']]) + `<img class="r" src="${ROCK}"><img class="g" src="${GOAT}"><h1>TAHR WALLET</h1>`;
const MARQ = s => HEAD + `body{width:1400px;height:560px;background:${CREAM};color:${INK}}</style><div style="left:960px;top:0;width:440px;height:560px;background:${INK}"></div>` + prints(1400, 560, [[60, 540, 220, '#ff8a4a'], [640, 30, 240, '#ff8a4a'], [1380, 60, 260, '#ff5a26']]) + seam(960, CREAM, INK, 560)
  + `<img src="${ROCK}" style="left:600px;top:190px;width:640px"><img src="${GOAT}" style="left:745px;top:72px;width:150px"><p style="left:80px;top:72px;font:400 40px/1 Ore">TAHR WALLET</p><h1 style="left:78px;top:176px;font-size:84px">Agents spend.<br>You set<br>the line.</h1><p style="left:82px;top:450px;font-size:25px">A self-custody wallet with limits for AI agents.</p>` + dev(s.home, 1020, 36, 5, 300);
// rows of the Token access screen in the pictures are illustrative
const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', USDT = '0xdAC17F958D2ee523a2206206994597C13D831ec7';
const it = (id, chain, chainName, token, symbol, spenderName, amount) => ({ id, walletId: 'w1', chain, chainName, token, symbol, known: true, spender: '0x7a3f00000000000000000000000000000000e91c', spenderName, nft: false, amount, site: null });
const ACCESS = { ok: true, networks: 17, errors: [], extra: [], items: [it('a', 'ethereum', 'Ethereum', USDC, 'USDC', null, 'unlimited'), it('b', 'base', 'Base', USDC, 'USDC', '1inch v6', 'unlimited'), it('c', 'ethereum', 'Ethereum', USDT, 'USDT', 'Uniswap v3', '250'), it('d', 'arbitrum', 'Arbitrum', USDC, 'USDC', 'Aave v3', '40')] };
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const tmp = path.join(SITE, 'tmp-store.html'), br = await chromium.launch(), s = {}, errs = [];
  try {
    const src = fs.readFileSync(path.join(SITE, 'preview.html'), 'utf8'), re = /async listAllowances\(\w*\)\s*\{/g; if ((src.match(re) || []).length !== 1) throw new Error('listAllowances'); fs.writeFileSync(tmp, src.replace(re, m => m + 'return ' + JSON.stringify(ACCESS) + ';'));
    const p = await br.newPage({ viewport: { width: 380, height: 760 }, deviceScaleFactor: 3 }); p.setDefaultTimeout(9000); p.on('pageerror', e => errs.push(e.message)); await p.goto(pathToFileURL(tmp).href); await p.waitForSelector('html[data-ready]', { timeout: 25000 }); await p.waitForTimeout(1500);
    const quiet = async () => { await p.waitForFunction(() => !document.querySelector('.tw-toast:not([hidden])'), null, { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(500); };
    s.home = await (await quiet(), p.screenshot()); await p.click('[data-tw=nav-agents]'); await quiet(); s.agents = await p.screenshot();
    await p.click('[data-tw=nav-home]'); await p.click('[data-tw=act-swap]'); await p.waitForTimeout(500); for (const [k, id] of [['net-to', 'arbitrum'], ['net-network', 'base']]) { await p.click(`[data-tw=${k}]`); await p.waitForTimeout(250); await p.click(`[data-tw=net-sheet] [data-id=${id}]`); await p.waitForTimeout(350); } await p.fill('[data-tw=swap-amt]', '0.1'); await p.waitForTimeout(1800); await p.evaluate(() => document.activeElement.blur()); s.swap = await p.screenshot();
    await p.keyboard.press('Escape'); await p.click('[data-tw=nav-home]').catch(() => {}); await p.click('[data-tw=top-inbox]'); await quiet(); const rq = p.locator('[data-tw=req][data-status=pending]'); s.req1 = await rq.nth(0).screenshot(); s.req2 = await rq.nth(1).screenshot();
    await p.click('[data-tw=nav-home]'); await p.click('[data-tw=open-menu]'); await p.click('[data-tw=menu-access]'); await p.waitForSelector('[data-tw=access-row]'); await quiet(); s.access = await p.screenshot();
    if (errs.length) throw new Error('page errors: ' + errs.join(' | '));
    const c = await br.newPage(), draw = async (html, w, h) => { await c.setViewportSize({ width: w, height: h }); await c.setContent(html, { waitUntil: 'networkidle' }); await c.evaluate(() => Promise.all([document.fonts.load('20px Ore'), document.fonts.load('500 40px Geist'), ...[...document.images].map(i => i.decode())])); if (!(await c.evaluate(() => document.fonts.check('20px Ore')))) throw new Error('font'); };
    await draw(strip(s), W * 5, H); await c.screenshot({ path: path.join(OUT, 'strip.png') }); for (let i = 0; i < 5; i++) await c.screenshot({ path: path.join(OUT, `screenshot-${i + 1}.png`), clip: { x: i * W, y: 0, width: W, height: H } });
    await draw(SMALL, 440, 280); await c.screenshot({ path: path.join(OUT, 'promo-small-440x280.png') }); await draw(MARQ(s), 1400, 560); await c.screenshot({ path: path.join(OUT, 'marquee-1400x560.png') });
    await draw(HEAD + `body{width:128px;height:128px}img{left:16px;top:16px;width:96px;height:96px;image-rendering:pixelated}</style><img src="${data(path.join(BR, 'icon.svg'), 'image/svg+xml')}">`, 128, 128); await c.screenshot({ path: path.join(OUT, 'icon-128.png'), omitBackground: true });
    console.log('store ok');
  } finally { fs.rmSync(tmp, { force: true }); await br.close(); }
})().catch(e => { console.error(e); process.exit(1); });
