// Solana web3 sites (Wallet Standard): pure helpers and the review. What a site asks is untrusted: it is parsed strictly, run on the
// network without sending (simulateTransaction) and put into plain words. Nothing here signs or sends.
import { ed25519 } from '@noble/curves/ed25519';
import { base58, base64 } from '@scure/base';
import { concat } from './nonevm/bytes.js';
import { SYSTEM, TOKEN, ATA_PROGRAM } from './nonevm/sol.js';
import { dErr, visible, isUnlimited } from './dapp.js';

export const SOL_MAINNET = 'solana:mainnet', TOKEN22 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', WSOL = 'So11111111111111111111111111111111111111112';
const TX_MAX = 1232, MSG_MAX = 64 * 1024, ALT = 'AddressLookupTab1e1111111111111111111111111', STAKE = 'Stake11111111111111111111111111111111111111', LOADERS = ['BPFLoaderUpgradeab1e11111111111111111111111'];
const PROGRAMS = { [SYSTEM]: 'System', [TOKEN]: 'Token', [TOKEN22]: 'Token-2022', [ATA_PROGRAM]: 'Token account', ComputeBudget111111111111111111111111111111: null,
  MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr: 'Memo', JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: 'Jupiter', [STAKE]: 'Staking' };

export function fromB64(s, max) { if (typeof s !== 'string' || s.length > max * 2) return null; try { return base64.decode(s); } catch (e) { return null; } }

function reader(b) {
  let o = 0;
  const rd = n => { if (o + n > b.length) throw new Error('short'); const x = b.slice(o, o + n); o += n; return x; };
  const sv = () => { let v = 0; for (let i = 0; i < 3; i++) { const x = rd(1)[0]; v |= (x & 0x7f) << (7 * i); if (!(x & 0x80)) { if (i && !x) throw new Error('bad length'); return v; } } throw new Error('bad length'); };
  return { rd, sv, at: () => o, end: () => o === b.length };
}
// message bytes, legacy or version 0. Throws when the bytes are anything else.
export function parseMsg(m) {
  const ver = m[0] & 0x80 ? m[0] & 0x7f : 'legacy'; if (ver !== 'legacy' && ver !== 0) throw Object.assign(new Error('version'), { version: ver });
  const r = reader(ver === 0 ? m.slice(1) : m), [nSig, roSig, roUn] = r.rd(3), n = r.sv(), keys = [];
  for (let i = 0; i < n; i++) keys.push(base58.encode(r.rd(32)));
  if (!nSig || roSig >= nSig || nSig + roUn > n || new Set(keys).size !== n) throw new Error('bad header');
  const blockhash = base58.encode(r.rd(32)), ins = [], tables = [];
  for (let k = r.sv(); k > 0; k--) { const p = r.rd(1)[0], a = Array.from(r.rd(r.sv())), data = r.rd(r.sv()); if (!p || p >= n) throw new Error('bad program'); ins.push({ program: keys[p], a, data }); }
  if (ver === 0) for (let k = r.sv(); k > 0; k--) tables.push({ key: base58.encode(r.rd(32)), w: Array.from(r.rd(r.sv())), r: Array.from(r.rd(r.sv())) });
  if (!r.end()) throw new Error('trailing bytes');
  const total = n + tables.reduce((s, t) => s + t.w.length + t.r.length, 0); if (ins.some(i => i.a.some(x => x >= total))) throw new Error('bad account');
  return { ver, nSig, keys, blockhash, ins, tables, writable: keys.filter((k, i) => (i < nSig ? i < nSig - roSig : i < n - roUn)) };
}
// base64 transaction from a site -> { raw, msg, sigs, me, parsed } or { error }
export function cleanSolTx(p, from, send) {
  const raw = fromB64(p && p.tx, TX_MAX); if (!raw || !raw.length || raw.length > TX_MAX) return dErr(-32602, 'The transaction is not valid or is too long.');
  if (p.chain != null && p.chain !== SOL_MAINNET) return dErr(-32602, 'Tahr Wallet works with Solana mainnet only.');
  let sigs = [], msg, parsed;
  try {
    if (raw[0] & 0x80) throw Object.assign(new Error('version'), { version: raw[0] & 0x7f });   // newer formats put the message first
    const r = reader(raw); for (let k = r.sv(); k > 0; k--) sigs.push(r.rd(64)); msg = raw.slice(r.at()); parsed = parseMsg(msg);
  } catch (e) { return dErr(-32602, e.version != null ? 'Tahr Wallet does not support this transaction version.' : 'The transaction cannot be read.'); }
  if (sigs.length !== parsed.nSig) return dErr(-32602, 'The transaction cannot be read.');
  const me = parsed.keys.indexOf(from); if (me < 0 || me >= parsed.nSig) return dErr(4100, 'This transaction does not need a signature of the connected account.');
  if (send && sigs.some((s, i) => i !== me && s.every(x => !x))) return dErr(-32602, 'Another signature is missing in this transaction.');
  return { msg, sigs, me, parsed, b64: p.tx };
}
export function signSolTx(t, priv) {
  const sigs = t.sigs.slice(); sigs[t.me] = ed25519.sign(t.msg, priv);
  if (!ed25519.verify(sigs[t.me], t.msg, base58.decode(t.parsed.keys[t.me]))) throw new Error('signature');
  return { base64: base64.encode(concat(new Uint8Array([sigs.length]), ...sigs, t.msg)), signature: base58.encode(sigs[0]), own: base64.encode(sigs[t.me]), first: base64.encode(sigs[0]) };
}
// a text to sign. Bytes that are a transaction are refused: such a "message" would be a hidden transfer.
export function cleanSolMsg(p) {
  const bytes = fromB64(p && p.message, MSG_MAX); if (!bytes || !bytes.length || bytes.length > MSG_MAX) return dErr(-32602, 'The message is empty or too long.');
  let tx = false; try { parseMsg(bytes); tx = true; } catch (e) { tx = e.version != null && bytes[0] !== 0xff && !isText(bytes); }
  if (tx) return dErr(-32602, 'This is a transaction, not a message. Tahr Wallet does not sign it as a message.');
  return { bytes, text: isText(bytes) };
}
function isText(b) { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return null; } }
export function readSolMsg(m, origin, from) {
  const raw = m.text == null || /[\u0000-\u0008\u000e-\u001f]/.test(m.text), warnings = [];
  const out = { kind: 'message', text: raw ? '0x' + Array.from(m.bytes, b => b.toString(16).padStart(2, '0')).join('') : visible(m.text), signIn: false, warnings };
  if (raw) { warnings.push('This is not readable text. Sign it only if you know exactly what this site does with it.'); return out; }
  const s = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(\S+) wants you to sign in with your Solana account:\n([1-9A-HJ-NP-Za-km-z]{32,44})/i.exec(m.text); if (!s) return out;
  let host = ''; try { host = new URL(origin).host.toLowerCase(); } catch (e) { /* */ }
  out.signIn = true;
  if (s[1].toLowerCase() !== host) { out.danger = true; warnings.push('This sign-in is for ' + visible(s[1]).slice(0, 80) + ', but the site you are on is ' + host + '. This is how fake sites steal a sign-in. Reject it unless you are sure.'); }
  if (s[2] !== from) warnings.push('The text names another account, not the one that signs.');
  return out;
}

const u64 = (b, o) => new DataView(b.buffer, b.byteOffset, b.byteLength).getBigUint64(o, true), u32 = (b, o) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(o, true);
// getMultipleAccounts / simulateTransaction row -> { lamports, owner, tok? }. tok: the token account layout shared by both token programs
export function readAcc(a) {
  if (!a) return null;
  const out = { lamports: BigInt(a.lamports || 0), owner: String(a.owner), tok: null };
  if (out.owner !== TOKEN && out.owner !== TOKEN22) return out;
  const b = fromB64(Array.isArray(a.data) ? a.data[0] : '', 1e5); if (!b || b.length < 165 || (b.length > 165 && b[165] !== 2) || !b[108]) return out;
  out.tok = { mint: base58.encode(b.slice(0, 32)), owner: base58.encode(b.slice(32, 64)), amount: u64(b, 64), delegate: u32(b, 72) ? base58.encode(b.slice(76, 108)) : null, allowed: u64(b, 121), close: u32(b, 129) ? base58.encode(b.slice(133, 165)) : null };
  return out;
}
// states before and after -> what leaves, what comes, and who gets control of what. fee is taken out of the SOL change.
export function diffAccounts(me, pre, post, fee) {
  const sum = new Map(), add = (k, v) => sum.set(k, (sum.get(k) || 0n) + v), grants = [], lost = []; let taken = false;
  for (const [k, a] of pre) {
    const b = post.has(k) ? post.get(k) : null;
    if (k === me) { add(null, (b ? b.lamports : 0n) - (a ? a.lamports : 0n) + fee); if (b && b.lamports > 0n && b.owner !== SYSTEM && (!a || a.owner === SYSTEM)) taken = true; continue; }
    const x = a && a.tok && a.tok.owner === me ? a.tok : null, y = b && b.tok && b.tok.owner === me ? b.tok : null;
    if (x) add(x.mint, -x.amount); if (y) add(y.mint, y.amount);
    if (x && b && b.tok && b.tok.owner !== me) lost.push(x.mint);
    if (y && y.delegate && y.delegate !== me && (!x || x.delegate !== y.delegate || y.allowed > x.allowed)) grants.push({ mint: y.mint, to: y.delegate, amount: y.allowed });
    if (y && y.close && y.close !== me && (!x || x.close !== y.close)) lost.push(y.mint);
  }
  const side = s => [...sum].filter(([, v]) => v * s > 0n).map(([mint, v]) => ({ mint, amount: v * s }));
  return { pay: side(-1n), get: side(1n), grants, lost, taken };
}

// rpc: JSON-RPC call; token(mint) -> { symbol, decimals } of a listed token or null
export async function reviewSolTx(t, me, send, rpc, token, units) {
  const m = t.parsed, out = { kind: 'solana', warnings: [], errors: [], danger: false, preview: null, fee: null, programs: [], data: t.b64 };
  const names = new Map(); for (const i of m.ins) { const n = PROGRAMS[i.program]; if (n !== null) names.set(i.program, n || null); }
  out.programs = [...names].map(([address, name]) => ({ address, name })).slice(0, 12);
  const bad = s => { out.danger = true; out.warnings.push(s); }, cm = { commitment: 'confirmed' };
  const many = async (l, slice) => {                                        // public nodes answer at most 10 accounts per call
    const parts = []; for (let i = 0; i < l.length; i += 10) parts.push(l.slice(i, i + 10));
    return (await Promise.all(parts.map(async part => { const x = await rpc('getMultipleAccounts', [part, { encoding: 'base64', ...cm, ...(slice ? { dataSlice: slice } : {}) }]); if (!x || !Array.isArray(x.value) || x.value.length !== part.length) throw new Error('bad answer'); return x.value; }))).flat();
  };
  const w = new Set(m.writable); w.add(me);
  if (m.tables.length) {
    const rows = await many(m.tables.map(x => x.key));
    for (let i = 0; i < rows.length; i++) {
      const b = rows[i] && rows[i].owner === ALT ? fromB64(rows[i].data[0], 1e5) : null;
      for (const k of m.tables[i].w) { if (!b || 56 + 32 * (k + 1) > b.length) { out.errors.push('The network does not know an address list this transaction uses. Start again on the site.'); return out; } w.add(base58.encode(b.slice(56 + 32 * k, 88 + 32 * k))); }
    }
  }
  const list = [...w], before = (await many(list, { offset: 0, length: 166 })).map(readAcc), pre = new Map();
  // accounts that matter: this account, its token accounts, and accounts that do not exist yet
  list.forEach((k, i) => { const a = before[i]; if (k === me || !a || (a.tok && a.tok.owner === me)) pre.set(k, a); });
  const ask = [...pre.keys()], [sim, fr] = await Promise.all([
    rpc('simulateTransaction', [t.b64, { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, ...cm, accounts: { encoding: 'base64', addresses: ask } }]),
    rpc('getFeeForMessage', [base64.encode(t.msg), { commitment: 'processed' }]).catch(() => null)]);
  const v = sim && sim.value; if (!v) throw new Error('bad answer');
  const fee = BigInt((fr && fr.value) || v.fee || 5000 * m.nSig), mine = m.keys[0] === me; out.fee = units(fee, 9); out.feeByOther = !mine;
  if (v.err) {
    if (/AccountNotFound|InsufficientFunds/.test(JSON.stringify(v.err)) && (!pre.get(me) || pre.get(me).lamports < fee)) { if (mine) { out.errors.push('Not enough SOL for the network fee.'); return out; } }
    if (send) out.errors.push('Solana expects this transaction to fail. Nothing was sent.'); else bad('Solana expects this transaction to fail right now, so Tahr cannot show what it does. Reject it unless you know why.');
    return out;
  }
  if (!Array.isArray(v.accounts) || v.accounts.length !== ask.length) throw new Error('bad answer');
  const d = diffAccounts(me, pre, new Map(ask.map((k, i) => [k, readAcc(v.accounts[i])])), mine ? fee : 0n);
  const mints = [...new Set([...d.pay, ...d.get, ...d.grants, ...d.lost.map(mint => ({ mint }))].map(x => x.mint).filter(x => x && x !== WSOL && !token(x)))], dec = new Map();
  if (mints.length) (await many(mints, { offset: 44, length: 1 })).forEach((a, i) => { const b = a && (a.owner === TOKEN || a.owner === TOKEN22) ? fromB64(a.data[0], 100) : null; if (b && b.length === 1) dec.set(mints[i], b[0]); });
  const row = x => {
    if (!x.mint) return { token: null, symbol: 'SOL', known: true, amount: units(x.amount, 9) };
    if (x.mint === WSOL) return { token: WSOL, symbol: 'wrapped SOL', known: true, amount: units(x.amount, 9) };
    const k = token(x.mint); return { token: x.mint, symbol: k ? k.symbol : null, known: !!k, amount: k ? units(x.amount, k.decimals) : dec.has(x.mint) ? units(x.amount, dec.get(x.mint)) : null };
  };
  out.preview = { pay: d.pay.slice(0, 6).map(row), get: d.get.slice(0, 6).map(row), more: Math.max(0, d.pay.length - 6) + Math.max(0, d.get.length - 6) };
  if (d.taken) bad('This hands control of your whole Solana account to a program. Fake sites do exactly this. Reject it.');
  if (d.lost.length) bad('This hands one of your token accounts to another owner. Fake sites do exactly this. Reject it.');
  for (const g of d.grants.slice(0, 5)) { const r = row(g); bad('This lets ' + g.to + ' take ' + (isUnlimited(g.amount) || g.amount >= 2n ** 63n ? 'all' : 'up to ' + (r.amount || 'some') + ' of') + ' your ' + (r.symbol || 'token ' + g.mint) + ' later, without asking you.'); }
  if (d.pay.length && !d.get.length) out.warnings.push('Nothing comes back to this account in this transaction.');
  if ([...out.preview.pay, ...out.preview.get].some(x => !x.known)) out.warnings.push('A token here is not on the list Tahr checks.');
  const first = m.ins[0]; if (first && first.program === SYSTEM && first.data.length >= 4 && u32(first.data, 0) === 4) bad('This signature does not expire: the transaction can be sent much later, when your balance is different.');
  if (names.has(STAKE)) bad('This changes staking. Tahr does not show who controls the staked SOL afterwards.');
  if (LOADERS.some(x => names.has(x))) bad('This changes a program. Tahr cannot show what that means for you.');
  out.warnings.push((send ? '' : 'The site gets the signed transaction and can send it itself. ') + 'This is what the network expects right now. The result can differ. Confirm it only on a site you trust.');
  return out;
}
