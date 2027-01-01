// Tahr Wallet service worker (MV3). The engine lives here: vault, signing, RPC, rails, approvals inbox.
// Accepts commands only from the extension's own pages (side panel), not from sites and not from content scripts.
// Also here: the badge with the pending count, lighthouse system notifications (panel closed) and the window.tahr bridge,
// which is registered only on sites the owner allowed (chrome.scripting); there are no static content_scripts.
import { createEngine } from './core/engine.js';
import { PANEL_METHODS } from './core/methods.js';
import { createChat } from './chat/service.js';

const area = a => ({ get: ks => chrome.storage[a].get(ks), set: o => chrome.storage[a].set(o), remove: ks => chrome.storage[a].remove(ks) });
// session storage is available only to trusted extension contexts (not content scripts)
try { chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }); } catch (e) { /* old Chrome: already the default */ }
// onWipe: full wipe (Forgot password -> Erase / another phrase, Settings -> Remove): besides the engine keys it erases the chat,
// everything else in storage.local and session, system notifications; the icon mode returns to the side panel.
// The site bridge is removed by the 'sites' [] event (syncSites); the badge clears in the port handler.
// mainnet prices: DefiLlama (coins.llama.fi, in CSP connect-src and host_permissions); request without the wallet address, batched by registry (engine.llamaCoins)
const E = createEngine({ store: area('local'), session: area('session'), onWipe: wipeAll, timelockSec: 60, priceFetch: (...a) => fetch(...a), bridgeFetch: (...a) => fetch(...a) });
async function wipeAll() {
  try { await C.wipe(); } catch (e) { /* */ }
  try { await chrome.storage.local.clear(); } catch (e) { /* */ }
  try { await chrome.storage.session.clear(); } catch (e) { /* */ }
  try { const all = Object.keys(await chrome.notifications.getAll()); await Promise.all(all.map(id => chrome.notifications.clear(id))); } catch (e) { /* */ }
  await applyUiMode();
}
// chat: our proxy URL is a build constant (build.mjs, CHAT_PROXY); empty = offline mode. The model key lives only on the server.
const CHAT_PROXY = typeof __CHAT_PROXY__ === 'string' ? __CHAT_PROXY__ : '';
// v6: chat history is encrypted with a key derived from the unlocked session phrase (E.chatKey); locked = no history
const C = createChat({ store: area('local'), proxyUrl: CHAT_PROXY, key: () => E.chatKey(),
  // v9: no offline mode in the extension. Dev builds only: e2e suites of the on-device parser set tm.devChatLocal (stripped from release builds)
  // a build without a server has no model to wait for: the device answers (local-first)
  modelFirst: !CHAT_PROXY ? false : __DEV__ ? async () => (await chrome.storage.local.get('tm.devChatLocal'))['tm.devChatLocal'] !== true : true });
// ---------- phone alerts (Telegram, our server: telegram.mjs) ----------
// The wallet sends a short alert when an agent asks above the line; the phone can only Decline it or Stop all agents.
// Approving never comes from the phone. Device: a random id and key made here; the server keeps only the key's hash.
const TG_KEY = 'tm.tg';
const tgGet = async () => { try { const o = await chrome.storage.local.get(TG_KEY); return o[TG_KEY] && typeof o[TG_KEY] === 'object' ? o[TG_KEY] : {}; } catch (e) { return {}; } };
const tgSet = async v => { try { await chrome.storage.local.set({ [TG_KEY]: v }); } catch (e) { /* storage full */ } };
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
async function tgDevice() { const g = await tgGet(); if (g.device && g.key) return g; const d = { ...g, device: hex(crypto.getRandomValues(new Uint8Array(16))), key: hex(crypto.getRandomValues(new Uint8Array(32))) }; await tgSet(d); return d; }
async function tgFetch(route, o) {
  const g = await tgGet(); if (!g.device || !g.key) return { status: 401, j: {} };
  const r = await fetch(CHAT_PROXY + route, { method: o && o.body ? 'POST' : 'GET', headers: { 'x-tahr-device': g.device + '.' + g.key, ...(o && o.body ? { 'content-type': 'application/json' } : {}) }, ...(o && o.body ? { body: JSON.stringify(o.body) } : {}), credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000) });
  let j = null; try { j = await r.json(); } catch (e) { /* */ } return { status: r.status, j: j || {} };
}
let tgLoop = null;
async function tgPoll() {
  const g = await tgGet(); if (!CHAT_PROXY || !g.linked) return 0;
  let acts = []; try { const r = await tgFetch('/tg/poll'); if (r.status === 200 && Array.isArray(r.j.actions)) acts = r.j.actions; else if (r.status === 401) { await tgSet({ ...g, linked: false }); return 0; } } catch (e) { return 0; }
  for (const a of acts.slice(0, 20)) {
    if (a && a.type === 'stop_all') { try { await E.stopAllAgents(); note('tg-stop', { title: 'Stopped from your phone', message: 'Every agent is paused and waiting requests are cancelled.' }); } catch (e) { /* */ } }
    else if (a && a.type === 'decline' && typeof a.approvalId === 'string') { try { const r = await E.cancel(a.approvalId); if (r && r.ok) note('tg-dec-' + a.approvalId, { title: 'Declined from your phone', message: 'The request was cancelled. Nothing was sent.' }); } catch (e) { /* */ } }
  }
  return acts.length;
}
// while a request waits, check the phone every 5 s (at most 6 min); the minute alarm catches anything later
function tgWatch(id) { if (tgLoop) clearTimeout(tgLoop); const end = Date.now() + 6 * 60000; let after = 0; const step = async () => { await tgPoll(); const x = await E.peekRequest('approval', id).catch(() => null); if (!(x && x.status === 'pending') && !after) after = Date.now() + 30000; if (Date.now() < end && (!after || Date.now() < after)) tgLoop = setTimeout(step, 5000); else tgLoop = null; }; tgLoop = setTimeout(step, 5000); }
async function tgNotify(id) {
  const g = await tgGet(); if (!CHAT_PROXY || !g.linked) return;
  const x = await E.peekRequest('approval', id); if (!x || x.status !== 'pending') return;
  const a = x.action || {};
  try { await tgFetch('/tg/notify', { body: { approvalId: id, agent: x.agent, kind: a.type === 'swap' ? 'swap' : 'pay', amount: String(a.amount), asset: a.type === 'swap' ? a.from : a.asset || 'USDC', chain: CHAIN_NAME[a.chain] || a.chain || '', expiresAt: x.expiresAt } }); } catch (e) { /* phone alerts are best effort */ }
  tgWatch(id);
}
E.on('approval', d => { if (d && d.status === 'pending') tgNotify(d.id); });
const PHONE = {
  async 'tg.state'() {
    if (!CHAT_PROXY) return { ok: true, server: false, linked: false };
    const g = await tgGet(); if (!g.device) return { ok: true, server: true, configured: null, linked: false };
    try { const r = await tgFetch('/tg/status'); if (r.status === 503) return { ok: true, server: true, configured: false, linked: false };
      const linked = r.status === 200 && r.j.linked === true; if (linked !== !!g.linked) await tgSet({ ...g, linked }); return { ok: true, server: true, configured: true, linked, bot: r.j.bot || null }; }
    catch (e) { return { ok: true, server: true, offline: true, linked: !!g.linked }; }
  },
  async 'tg.link'() {
    if (!CHAT_PROXY) return { ok: false, code: 'OFFLINE', message: 'This build has no assistant server.' };
    const d = await tgDevice(), kh = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(d.key))));
    try { const r = await fetch(CHAT_PROXY + '/tg/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device: d.device, keyHash: kh }), credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15000) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 503) return { ok: false, code: 'NOT_CONFIGURED', message: 'Phone alerts are not set up on the server yet.' };
      if (r.status !== 200 || typeof j.link !== 'string' || !/^https:\/\/t\.me\/[A-Za-z0-9_]+\?start=[A-Za-z0-9]{12}$/.test(j.link)) return { ok: false, code: 'ERR', message: 'Could not start the link. Try again.' };
      return { ok: true, link: j.link, expiresAt: j.expiresAt }; }
    catch (e) { return { ok: false, code: 'OFFLINE', message: 'The server is not reachable. Try again later.' }; }
  },
  async 'tg.unlink'() { try { await tgFetch('/tg/unlink', { body: {} }); } catch (e) { /* */ } const g = await tgGet(); await tgSet({ ...g, linked: false }); return { ok: true }; },
};
// chat.send: the answer text goes to the panel in chunks (chat.delta event on the same port), the result as a normal reply
const CHAT = { 'chat.send': (a, port) => C.send(a[0], { onDelta: t => { try { port.postMessage({ ev: 'chat.delta', d: { text: t } }); } catch (e) { /* panel closed */ } }, onStage: st => { try { port.postMessage({ ev: 'chat.stage', d: { stage: st } }); } catch (e) { /* panel closed */ } } }), 'chat.history': () => C.history(), 'chat.clear': () => C.clear(), 'chat.dismiss': a => C.dismiss(a[0]),
  'chat.settings': () => C.settings(), 'chat.ackNotice': () => C.ackNotice(), 'chat.setOfflineOnly': a => C.setOfflineOnly(a[0] === true), 'chat.rate': a => C.rate(a[0], a[1] === undefined ? null : a[1]), 'chat.exportRatings': () => C.exportRatings(),
  'chat.digest': a => C.digest(a[0]), 'chat.digestState': a => C.digestState(a[0]) };

// the toolbar icon opens the side panel (default) or a popup; the owner chooses in the wallet menu (tm.uiMode)
async function applyUiMode() {
  try {
    const pop = (await chrome.storage.local.get('tm.uiMode'))['tm.uiMode'] === 'popup';
    await chrome.action.setPopup({ popup: pop ? 'sidepanel.html?mode=popup' : '' });
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: !pop });
  } catch (e) { /* */ }
}
chrome.runtime.onInstalled.addListener(() => {
  applyUiMode();
  chrome.alarms.create('tm-tick', { periodInMinutes: 1 });
  syncSites();
});
chrome.runtime.onStartup.addListener(() => { applyUiMode(); syncSites(); });
// tm-tick once a minute: lighthouse timers, auto-lock and agent trading (plan steps, order price checks: E._tradeTick).
// Works only while the browser is open; a locked wallet executes nothing (no keys), steps wait and catch up once.
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'tm-tick') { E.status(); E._tick().then(() => { badge(); sweepNotes(); return E._tradeTick(); }).catch(() => {}); tgPoll().catch(() => {}); } });
try { chrome.alarms.get('tm-tick').then(a => { if (!a) chrome.alarms.create('tm-tick', { periodInMinutes: 1 }); }, () => {}); } catch (e) { /* */ }
E.ready.then(() => E.status()).then(() => E._tick()).then(() => { badge(); syncSites(); }).catch(() => {});   // E.status(): also the trading session lease from session storage   // service worker start: stuck 'sending' -> 'unknown' on timeout; auto-lock and time-lock without the panel

// the extension's own page (side panel, or the same page in a tab). A content script's sender.url is the site address, so it does not pass.
const own = s => s && s.id === chrome.runtime.id && typeof s.url === 'string' && s.url.startsWith(chrome.runtime.getURL('')) && (!s.origin || s.origin === new URL(chrome.runtime.getURL('')).origin);

const ports = new Set();
const TRADE_KICK = new Set(['approvePlan', 'resumePlan', 'approveOrder', 'resumeOrder']);
const toPanels = (ev, d) => ports.forEach(p => { try { p.postMessage({ ev, d }); } catch (e) { /* panel closed */ } });
['state', 'activity', 'agent', 'approval', 'connect', 'rpc', 'sites', 'txstep', 'plan', 'order', 'session', 'balances', 'dapp', 'dappreq'].forEach(ev => E.on(ev, d => toPanels(ev, d)));

// ---------- badge: how many requests wait for the owner (site connections + approvals above the threshold); red, 9+ ----------
// Trading session ("Run without me") with no pending requests: "▶" on teal and the tooltip "Agents trading until 18:40". Pending requests win: red number.
const hhmm = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
// 0.3.0: one recount at a time, and a call during a recount runs one more after it. Before, two overlapping recounts could finish
// out of order: an older one (0 waiting) overwrote the newer "1" and the badge stayed empty while a request waited.
let badgeRun = null, badgeAgain = false;
function badge() {
  if (badgeRun) { badgeAgain = true; return badgeRun; }
  badgeRun = (async () => { try { do { badgeAgain = false; await badgeOnce(); } while (badgeAgain); } finally { badgeRun = null; } })();
  return badgeRun;
}
async function badgeOnce() {
  try {
    const n = await E.pendingCount(), ts = (E.getState() || {}).tradeSession || {};
    const run = !n && ts.active;
    await chrome.action.setBadgeText({ text: n ? (n > 9 ? '9+' : String(n)) : run ? '▶' : '' });
    await chrome.action.setBadgeBackgroundColor({ color: run ? '#1f9e8f' : '#e5484d' });
    await chrome.action.setBadgeTextColor?.({ color: '#ffffff' });
    await chrome.action.setTitle({ title: ts.active ? 'Tahr Wallet · agents trading until ' + hhmm(ts.until) : 'Tahr Wallet' });
  } catch (e) { /* */ }
}
['approval', 'connect', 'agent', 'plan', 'order', 'session', 'state', 'dappreq'].forEach(ev => E.on(ev, () => badge()));

// ---------- lighthouse notifications: panel closed and an agent waits for a decision ----------
// Buttons go to the same E.approve / E.cancel (rails and lines are rechecked under guard); the notification body opens the panel on the inbox.
const NOTE = { ap: 'tm-ap-', cn: 'tm-cn-', msg: 'tm-msg-', pl: 'tm-pl-', od: 'tm-od-', dd: 'tm-dd-', ss: 'tm-ss-', dq: 'tm-dq-' };
const short = a => { a = String(a || ''); return a.length > 14 ? a.slice(0, 6) + '…' + a.slice(-4) : a; };
const CHAIN_NAME = { 'base-sepolia': 'Base Sepolia', sepolia: 'Sepolia' };
const r2 = x => Math.round(Number(x) * 100) / 100;
const secText = s => (s >= 60 ? Math.round(s / 60) + ' min' : s + ' s');
async function note(id, o) {
  try { await chrome.notifications.create(id, { type: 'basic', iconUrl: chrome.runtime.getURL('icons/128.png'), priority: 2, ...o }); } catch (e) { /* notifications disabled in the OS */ }
}
async function clearNote(id) { try { await chrome.notifications.clear(id); } catch (e) { /* */ } }
async function noteApproval(id) {
  const x = await E.peekRequest('approval', id); if (!x || x.status !== 'pending') return;
  const a = x.action || {}, net = CHAIN_NAME[a.chain] || a.chain || '';
  const what = a.type === 'swap' ? 'swap ' + a.amount + ' ' + a.from + ' → ' + a.to + ' (about $' + r2(a.usd) + ') on ' + net : 'pay ' + a.amount + ' ' + (a.asset || 'USDC') + ' to ' + short(a.to) + ' on ' + net;
  await note(NOTE.ap + id, { title: x.agent + ' asks for your approval', message: what + (a.what ? ' · ' + a.what : ''),
    contextMessage: (x.origin ? 'from ' + x.origin + ' · ' : '') + secText(x.timelockSec) + ' to answer, no answer = not sent',
    buttons: [{ title: 'Approve' }, { title: 'Cancel' }], requireInteraction: true });
  const left = x.expiresAt - Date.now(); if (left > 0 && left < 600000) setTimeout(() => sweepNotes(), left + 300);
}
async function noteConnect(id) {
  const x = await E.peekRequest('connect', id); if (!x) return;
  await note(NOTE.cn + id, { title: 'An agent site wants to connect', message: x.name + ' · ' + x.origin + (x.reason ? ' · “' + x.reason + '”' : ''),
    contextMessage: 'Approve = Careful rails (10 $ a day, ask above 5 $), access for 1 day, no addresses yet', buttons: [{ title: 'Approve · Careful' }, { title: 'Reject' }], requireInteraction: true });
}
E.on('approval', d => { if (!d) return; if (d.status === 'pending') { if (!ports.size) noteApproval(d.id); } else clearNote(NOTE.ap + d.id); });
E.on('connect', d => { if (!d) return; if (d.status === 'pending') { if (!ports.size) noteConnect(d.id); } else clearNote(NOTE.cn + d.id); });
// a plan or order waits for approval: only an "open the wallet" notification, no buttons; the plan breakdown is read in the panel
async function noteTrade(kind, id) {
  const x = await E.peekRequest(kind, id); if (!x || x.status !== 'pending') return;
  await note((kind === 'plan' ? NOTE.pl : NOTE.od) + id, { title: x.agent + (kind === 'plan' ? ' asks to approve a plan' : ' asks to approve an order'), message: x.text + (kind === 'plan' ? ' · budget ' + x.budget + ' USD' : ''),
    contextMessage: (x.origin ? 'from ' + x.origin + ' · ' : '') + 'open Tahr Wallet to read and decide · no answer = nothing runs', requireInteraction: true });
}
E.on('plan', d => { if (!d) return; if (d.status === 'pending' && d.kind === 'plan') { if (!ports.size) noteTrade('plan', d.id); } else clearNote(NOTE.pl + d.id); });
E.on('order', d => { if (!d) return; if (d.status === 'pending' && d.kind === 'order') { if (!ports.size) noteTrade('order', d.id); } else clearNote(NOTE.od + d.id); });
E.on('agent', d => { if (d && d.event === 'drawdown') note(NOTE.dd + d.id, { title: 'Drawdown stop', message: 'An agent paused itself: the coins it trades fell ' + d.dropPct + ' % in 24 h.', contextMessage: 'Plans and orders wait until you turn the agent on in its card.' }); });
// a web3 site waits for a signature: only an "open the wallet" notification, no buttons; what is signed is read in the panel
E.on('dappreq', async d => {
  if (!d) return; if (d.status !== 'pending') { clearNote(NOTE.dq + d.id); return; }
  if (ports.size) return; const x = await E.peekRequest('dapp', d.id); if (!x) return;
  note(NOTE.dq + d.id, { title: new URL(x.origin).host + (x.type === 'connect' ? ' asks for your Solana address' : x.type === 'tx' ? ' asks to confirm a transaction' : ' asks for a signature'), message: x.account + ' on ' + x.chainName, contextMessage: 'Open Tahr Wallet to read and decide · no answer = nothing is signed', requireInteraction: true });
});
// trading session: every executed step and every new refusal of a covered plan / order, start and end, is a system notification.
// While the panel and the wallet are open, panel toasts are enough; wallet locked or no panel = notification.
const SS_END = { until: 'Time is up.', owner: 'You ended it.', stop_all: 'Stop all agents ended it.', done: 'No covered plan or order is running any more.', drawdown: 'A drawdown stop paused the agent.', refusals: 'A plan paused itself after 3 refusals in a row.', replaced: 'A new session replaced it.' };
let ssSeq = 0;
E.on('session', d => {
  if (!d || !d.event) return;
  const ctx = 'Trading session' + (d.until ? ' · until ' + hhmm(d.until) : '') + ' · each step goes through the rails';
  if (d.event === 'step' || d.event === 'refused') { if (d.locked || !ports.size) note(NOTE.ss + (++ssSeq), { title: d.title, message: d.message, contextMessage: ctx, priority: d.event === 'refused' ? 2 : 1 }); }
  else if (d.event === 'ended' && d.reason !== 'replaced') note(NOTE.ss + 'end', { title: 'Trading session ended', message: (SS_END[d.reason] || 'It ended.') + ' Keys are wiped; plans and orders wait until you unlock.', contextMessage: d.steps + ' step(s) ran · ' + d.refusals + ' refused', priority: 1 });
  else if (d.event === 'started') clearNote(NOTE.ss + 'end');
});
async function sweepNotes() {                                              // answered in the panel, timer expired, panic: the notification clears
  try {
    const all = Object.keys(await chrome.notifications.getAll());
    for (const nid of all) {
      if (nid.startsWith(NOTE.ap)) { const x = await E.peekRequest('approval', nid.slice(NOTE.ap.length)); if (!x || x.status !== 'pending' || Date.now() >= x.expiresAt) clearNote(nid); }
      else if (nid.startsWith(NOTE.cn)) { const x = await E.peekRequest('connect', nid.slice(NOTE.cn.length)); if (!x || Date.now() >= x.expiresAt) clearNote(nid); }
    }
  } catch (e) { /* */ }
}
E.on('agent', d => { if (d && (d.event === 'panic' || d.event === 'killed' || d.event === 'expired')) sweepNotes(); });
async function openPanel(view) {
  try { await chrome.storage.session.set({ 'tm.openView': { view, at: Date.now() } }); } catch (e) { /* */ }
  if (ports.size) { toPanels('open', { view }); return; }
  try { const w = await chrome.windows.getLastFocused(); await chrome.sidePanel.open({ windowId: w.id }); return; } catch (e) { /* needs a gesture or popup mode */ }
  try { await chrome.tabs.create({ url: chrome.runtime.getURL('sidepanel.html?mode=tab') }); } catch (e) { /* */ }
}
async function onNoteButton(nid, i) {
  let r = null;
  if (nid.startsWith(NOTE.ap)) {
    const id = nid.slice(NOTE.ap.length);
    r = i === 0 ? await E.approve(id) : await E.cancel(id);
    await clearNote(nid);
    if (r && r.ok) { if (i === 0) await note(NOTE.msg + id, { title: 'Approved', message: 'Sent within the rails. Receipt in the agent card.' }); }
    else await note(NOTE.msg + id, { title: r && r.code === 'LOCKED' ? 'Unlock Tahr Wallet to answer' : 'Not sent', message: (r && r.message) || 'Something went wrong. Nothing was sent.' });
    if (r && r.code === 'LOCKED') openPanel('inbox');
  } else if (nid.startsWith(NOTE.cn)) {
    const id = nid.slice(NOTE.cn.length), x = await E.peekRequest('connect', id);
    r = i === 0 ? await E.approveConnect(id, { create: { name: x ? x.name : undefined, template: 'careful', accessFor: '1d' } }) : await E.rejectConnect(id);
    await clearNote(nid);
    if (!r || !r.ok) await note(NOTE.msg + id, { title: r && r.code === 'LOCKED' ? 'Unlock Tahr Wallet to answer' : 'Not connected', message: (r && r.message) || 'Something went wrong.' });
    if (r && r.code === 'LOCKED') openPanel('inbox');
  }
  badge();
  return r;
}
async function onNoteClick(nid) { await clearNote(nid); await openPanel(nid.startsWith(NOTE.cn) || nid.startsWith(NOTE.dq) || nid.startsWith(NOTE.ss) ? 'home' : nid.startsWith(NOTE.dd) ? 'agents' : 'inbox'); }
try {
  chrome.notifications.onButtonClicked.addListener((nid, i) => { onNoteButton(nid, i); });
  chrome.notifications.onClicked.addListener(nid => { onNoteClick(nid); });
} catch (e) { /* no notifications API */ }
// e2e: a system notification cannot be clicked; the test calls the same handlers that sit on onButtonClicked / onClicked (extension contexts only)
self.tmNotes = { button: onNoteButton, click: onNoteClick };
// e2e: do not wait for the tm-tick alarm (once a minute); same E._tradeTick that chrome.alarms calls; service worker context only
self.tmTrade = { tick: () => E._tradeTick() };

// ---------- window.tahr bridge: only on sites the owner allowed ("Connect this site") ----------
const SCRIPT_IDS = ['tm-inpage', 'tm-content'], DAPP_IDS = ['tm-provider', 'tm-dapp'];
const REQUIRED_HP = new Set((chrome.runtime.getManifest().host_permissions || []));
let syncing = Promise.resolve();
function syncSites() { syncing = syncing.then(doSync, doSync); return syncing; }
// two separate script pairs: window.tahr for agent sites, window.ethereum for web3 sites. A site gets only what the owner gave it.
async function syncPair(ids, files, matches) {
  const have = await chrome.scripting.getRegisteredContentScripts({ ids });
  if (!matches.length) { if (have.length) await chrome.scripting.unregisterContentScripts({ ids: have.map(x => x.id) }); return; }
  const defs = [{ id: ids[0], js: [files[0]], matches, runAt: 'document_start', world: 'MAIN', allFrames: false, persistAcrossSessions: true },
    { id: ids[1], js: [files[1]], matches, runAt: 'document_start', allFrames: false, persistAcrossSessions: true }];
  if (have.length === ids.length) await chrome.scripting.updateContentScripts(defs);
  else { if (have.length) await chrome.scripting.unregisterContentScripts({ ids: have.map(x => x.id) }); await chrome.scripting.registerContentScripts(defs); }
}
async function doSync() {
  try {
    const of = l => l.map(s => s.origin + '/*'), agents = of(await E.listSites()), dapps = of(await E.listDapps()), all = new Set([...agents, ...dapps]);
    await syncPair(SCRIPT_IDS, ['inpage.js', 'content.js'], agents);
    await syncPair(DAPP_IDS, ['provider.js', 'dapp-content.js'], dapps);
    // Chrome permissions for sites no longer in the lists are revoked (required ones from the manifest, dev localhost, are kept)
    const granted = ((await chrome.permissions.getAll()).origins || []).filter(p => !REQUIRED_HP.has(p) && !all.has(p));
    if (granted.length) await chrome.permissions.remove({ origins: granted }).catch(() => {});
  } catch (e) { /* scripting unavailable: sites will see the wallet after a restart */ }
}
E.on('sites', () => syncSites());
// panel: "Connect this site". The panel already requested the Chrome permission (owner gesture); here we check it, register the bridge
// and inject it into open tabs of this site right away (otherwise window.tahr appears only after a page reload).
async function grantSite(origin, allow, files) {
  let o; try { o = new URL(String(origin)).origin; } catch (e) { return { ok: false, code: 'BAD_ORIGIN', message: 'That is not a site address.' }; }
  let has = false; try { has = await chrome.permissions.contains({ origins: [o + '/*'] }); } catch (e) { /* */ }
  if (!has) return { ok: false, code: 'NO_PERMISSION', message: 'Chrome did not give Tahr Wallet access to ' + o + '. Nothing changed.' };
  const r = await allow(o); if (!r.ok) return r;
  await syncSites();
  let injected = 0;
  try {
    const tabs = await chrome.tabs.query({ url: o + '/*' });
    for (const t of tabs) {
      try {
        // bridge first (content.js listens), then the provider: a page that calls window.tahr right on tahr#initialized does not lose the request
        await chrome.scripting.executeScript({ target: { tabId: t.id }, files: [files[0]], injectImmediately: true });
        await chrome.scripting.executeScript({ target: { tabId: t.id }, files: [files[1]], world: 'MAIN', injectImmediately: true });
        injected++;
      } catch (e) { /* tab still loading or closed */ }
    }
  } catch (e) { /* */ }
  return { ok: true, origin: r.origin, injected };
}
const connectSite = o => grantSite(o, x => E.allowSite(x), ['content.js', 'inpage.js']);
const connectDapp = (o, opt) => grantSite(o, x => E.allowDapp(x, opt && typeof opt === 'object' ? { walletId: opt.walletId, chain: opt.chain } : {}), ['dapp-content.js', 'provider.js']);
const BG = { connectSite: a => connectSite(a[0]), connectDapp: a => connectDapp(a[0], a[1]) };

// ---------- web3 sites: window.ethereum (provider.js) -> dapp-content.js -> here ----------
// account / network changes go to the open tabs of that site; on disconnect the message goes out first, then the access is removed
E.on('dapp', d => { syncing = syncing.then(async () => {
  try { for (const t of await chrome.tabs.query({ url: d.origin + '/*' })) chrome.tabs.sendMessage(t.id, { tahrDapp: { accounts: d.accounts, chainId: d.chainId, sol: d.sol || null } }, { frameId: 0 }).catch(() => {}); } catch (e) { /* no open tab */ }
  if (!d.accounts.length) await doSync();
}, doSync); });
// Chrome stops an idle worker after 30 s; while a page waits for the owner's answer it is kept awake (the engine drops a request after 10 min)
let awake = null;
E.on('dappreq', async () => { const n = (await E.listDappRequests()).length; if (n && !awake) awake = setInterval(async () => { try { await chrome.runtime.getPlatformInfo(); } catch (e) { /* */ } if (!(await E.listDappRequests()).length) { clearInterval(awake); awake = null; } }, 20000); });
let tagSeq = 0;
function onDappPage(port) {
  const origin = siteOrigin(port.sender), tag = 'p' + (++tagSeq); if (!origin) { port.disconnect(); return; }
  port.onDisconnect.addListener(() => E.dappGone(tag));
  port.onMessage.addListener(async m => {
    if (!m || typeof m.id !== 'number' || typeof m.method !== 'string') return; let r;
    try { r = await E.dappRequest(origin, m.method, m.params, tag); } catch (e) { r = { error: { code: -32603, message: 'Something went wrong. Try again.' } }; }
    try { port.postMessage({ id: m.id, r }); } catch (e) { /* tab closed */ }
  });
}

// ---------- agent pages: window.tahr -> content.js -> here ----------
// origin comes from Chrome (sender.origin / sender.url), not from the page's message.
const SITE = { tahr_connect: 'siteConnect', tahr_info: 'siteInfo', tahr_propose: 'sitePropose', tahr_status: 'siteStatus', tahr_disconnect: 'siteDisconnect', tahr_swap: 'siteSwap', tahr_check: 'siteCheck',
  tahr_plan: 'sitePlan', tahr_plans: 'sitePlans', tahr_plan_cancel: 'sitePlanCancel', tahr_order: 'siteOrder', tahr_orders: 'siteOrders', tahr_order_cancel: 'siteOrderCancel', tahr_report: 'siteReport', tahr_x402: 'siteX402' };
function siteOrigin(s) {
  if (!s || s.id !== chrome.runtime.id || !s.tab || s.frameId !== 0) return null;          // top frame of the tab only
  try { return s.origin || new URL(s.url).origin; } catch (e) { return null; }
}
function onPage(port) {
  const origin = siteOrigin(port.sender);
  if (!origin) { port.disconnect(); return; }
  port.onMessage.addListener(async m => {
    if (!m || typeof m.id !== 'number') return;
    const fn = SITE[m.method]; let r;
    if (!fn) r = { ok: false, code: 'BAD_METHOD', message: 'Unknown method.' };
    else { try { r = await E[fn](origin, m.params && typeof m.params === 'object' ? m.params : {}); } catch (e) { r = { ok: false, code: 'ERR', message: 'Something went wrong. Try again.' }; } }
    try { port.postMessage({ id: m.id, r }); } catch (e) { /* tab closed */ }
  });
}

chrome.runtime.onConnect.addListener(port => {
  if (port.name === 'tm-page') { onPage(port); return; }
  if (port.name === 'tm-dapp') { onDappPage(port); return; }
  if (port.name !== 'tm-panel' || !own(port.sender)) { port.disconnect(); return; }
  ports.add(port);
  port.onDisconnect.addListener(() => ports.delete(port));
  port.onMessage.addListener(async m => {
    const kind = !m || typeof m.id !== 'number' ? null : Object.hasOwn(CHAT, m.method) ? 'chat' : Object.hasOwn(PHONE, m.method) ? 'phone' : Object.hasOwn(BG, m.method) ? 'bg' : PANEL_METHODS.has(m.method) ? 'engine' : null;
    if (!kind) { port.postMessage({ id: m && m.id, r: { ok: false, code: 'BAD_ARG', message: 'Unknown method.' } }); return; }
    let r; const args = Array.isArray(m.args) ? m.args : [];
    try { r = kind === 'chat' ? await CHAT[m.method](args, port) : kind === 'phone' ? await PHONE[m.method](args) : kind === 'bg' ? await BG[m.method](args) : await E[m.method].apply(null, args); } catch (e) { r = { ok: false, code: 'ERR', message: 'Something went wrong. Try again.' }; }
    if (r && r.ok && (m.method === 'resetWallet' || m.method === 'eraseWallet' || (m.method === 'recoverVault' && r.replaced))) { await syncSites(); await badge(); }   // wallet erased: bridge removed, badge cleared
    if (m.method === 'stopAllAgents' && r && r.ok) { sweepNotes(); badge(); }
    if (r && r.ok && TRADE_KICK.has(m.method)) E._tradeTick().catch(() => {});   // plan / order approved: first step and price check right away, not in a minute
    try { port.postMessage({ id: m.id, r }); } catch (e) { /* panel closed */ }
  });
});
