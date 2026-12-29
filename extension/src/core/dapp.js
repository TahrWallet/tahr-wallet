// Ordinary web3 sites ("Connect wallet"): pure helpers. What a site asks is untrusted input: it is parsed, limited in size and
// put into plain words here, before the owner sees it. Nothing here signs, sends or calls the network.
import { decodeFunctionData, parseAbi, hashTypedData, hexToBytes, stringToBytes, getAddress, isAddress } from 'viem';

export const DAPP_MAX = 100, DAPP_PENDING_MAX = 5, DAPP_REQ_TTL = 10 * 60000, DAPP_REVIEW_TTL = 60000;
export const DAPP_READS = new Set(['eth_blockNumber', 'eth_call', 'eth_estimateGas', 'eth_gasPrice', 'eth_maxPriorityFeePerGas', 'eth_feeHistory', 'eth_getBalance', 'eth_getBlockByHash', 'eth_getBlockByNumber',
  'eth_getBlockTransactionCountByHash', 'eth_getBlockTransactionCountByNumber', 'eth_getCode', 'eth_getLogs', 'eth_getStorageAt', 'eth_getTransactionByHash', 'eth_getTransactionCount', 'eth_getTransactionReceipt', 'eth_syncing']);
export const dErr = (code, message, data) => ({ error: { code, message, ...(data !== undefined ? { data } : {}) } });
export const HEX_RE = /^0x([0-9a-f]{2})*$/i;
const MSG_MAX = 64 * 1024, DATA_MAX = 128 * 1024, LINES_MAX = 300;

// control characters and direction marks could make a text read differently from what is signed: they are shown as a visible mark
export const visible = s => String(s).replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '\ufffd');
const hostOf = o => { try { return new URL(o).host.toLowerCase(); } catch (e) { return ''; } };

function qty(v) {                                                          // hex or decimal quantity -> bigint >= 0; undefined when it is not a number
  if (v == null || v === '' || v === '0x') return 0n;
  if (typeof v !== 'string' && typeof v !== 'number') return undefined;
  if (!/^(0x[0-9a-f]+|\d+)$/i.test(String(v))) return undefined;
  const n = BigInt(v); return n < 2n ** 256n ? n : undefined;
}

// eth_sendTransaction params -> { tx } or { error }. Fees, nonce and gas suggested by the site are ignored: the wallet sets its own.
export function cleanTx(p, from, chainId) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return dErr(-32602, 'eth_sendTransaction needs one transaction object.');
  if (p.from != null && String(p.from).toLowerCase() !== from.toLowerCase()) return dErr(4100, 'This account is not connected to the site.');
  if (p.chainId != null && qty(p.chainId) !== BigInt(chainId)) return dErr(-32602, 'The transaction is for another network. Switch the network first.');
  if (p.to == null || p.to === '') return dErr(4200, 'Tahr Wallet does not deploy contracts from sites.');
  if (!isAddress(String(p.to), { strict: false })) return dErr(-32602, 'The recipient is not a valid address.');
  if (p.authorizationList || p.blobs || p.blobVersionedHashes || p.maxFeePerBlobGas) return dErr(4200, 'This transaction type is not supported.');
  const value = qty(p.value); if (value === undefined) return dErr(-32602, 'The amount is not a number.');
  if (p.data != null && p.input != null && String(p.data).toLowerCase() !== String(p.input).toLowerCase()) return dErr(-32602, 'data and input differ.');
  const data = p.data != null ? p.data : p.input != null ? p.input : '0x';
  if (typeof data !== 'string' || !HEX_RE.test(data) || data.length > DATA_MAX * 2) return dErr(-32602, 'The transaction data is not valid.');
  return { tx: { to: getAddress(String(p.to).toLowerCase()), value, data: data === '0x' ? undefined : data } };
}

const ABI = parseAbi(['function transfer(address to, uint256 amount)', 'function transferFrom(address from, address to, uint256 amount)', 'function approve(address spender, uint256 amount)',
  'function increaseAllowance(address spender, uint256 added)', 'function setApprovalForAll(address operator, bool approved)', 'function approve(address token, address spender, uint160 amount, uint48 expiration)']);
export const isUnlimited = x => x >= 2n ** 95n;                             // no real balance is this big: the site asks for "everything, forever"
// calldata -> what it does, in a fixed vocabulary. Unknown calls stay "call": the wallet does not guess.
export function readCall(tx) {
  if (!tx.data) return { kind: 'send', to: tx.to, value: tx.value };
  let d = null; try { d = decodeFunctionData({ abi: ABI, data: tx.data }); } catch (e) { /* not one of the known calls */ }
  if (d) {
    const a = d.args;
    if (d.functionName === 'transfer') return { kind: 'transfer', token: tx.to, to: a[0], amount: a[1] };
    if (d.functionName === 'transferFrom') return { kind: 'transferFrom', token: tx.to, from: a[0], to: a[1], amount: a[2] };
    if (d.functionName === 'approve' && a.length === 4) return { kind: 'approve', token: a[0], spender: a[1], amount: a[2], permit2: true };
    if (d.functionName === 'approve' || d.functionName === 'increaseAllowance') return { kind: 'approve', token: tx.to, spender: a[0], amount: a[1], add: d.functionName !== 'approve' };
    if (d.functionName === 'setApprovalForAll') return { kind: 'approveAll', token: tx.to, spender: a[0], on: a[1] };
  }
  return { kind: 'call', to: tx.to, value: tx.value, selector: tx.data.slice(0, 10) };
}

// eth_simulateV1 answer -> what leaves and what reaches the account, net per token. null = the node gave no usable answer.
// Logs are written by contracts, so a token is identified by its address only; the caller marks tokens Tahr does not know.
const T_MOVE = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', T_ONE = '0xc3d58168c5ae7397731d063d5bbf3d657854427343f4c083240f7aacaa2d0f62', T_MANY = '0x4a39dc06d4c0dbc64b70af90fd698a233a518aa5d07e595d983b8c0526c8f7fb';
const NATIVE = '0x' + 'e'.repeat(40);
export function readSim(res, me) {
  const call = Array.isArray(res) && res[0] && Array.isArray(res[0].calls) ? res[0].calls[0] : null;
  if (!call || call.status !== '0x1' || !Array.isArray(call.logs) || call.logs.length > 5000) return null;
  const sum = new Map(), items = new Map(), who = me.toLowerCase(), at = t => typeof t === 'string' && t.length === 66 ? '0x' + t.slice(26).toLowerCase() : '';
  const add = (m, k, v) => m.set(k, (m.get(k) || 0n) + v);
  for (const l of call.logs) {
    const t = l && Array.isArray(l.topics) ? l.topics : [], a = String(l && l.address).toLowerCase();
    if (!isAddress(a, { strict: false })) continue;
    const nft = t[0] === T_ONE || t[0] === T_MANY, from = at(t[nft ? 2 : 1]), to = at(t[nft ? 3 : 2]);
    if (!nft && t[0] !== T_MOVE) continue;
    if ((from !== who && to !== who) || from === to) continue;
    const sign = to === who ? 1n : -1n;
    if (nft || t.length === 4) add(items, a, sign);                          // NFTs: only the fact, not a price
    else if (t.length === 3 && /^0x[0-9a-f]{64}$/i.test(l.data)) add(sum, a, sign * BigInt(l.data));
  }
  const side = s => [...[...sum].filter(([, v]) => v * s > 0n).map(([a, v]) => ({ token: a === NATIVE ? null : a, amount: v * s })), ...[...items].filter(([, v]) => v * s > 0n).map(([a, v]) => ({ token: a, items: Number(v * s) }))];
  return { pay: side(-1n), get: side(1n) };
}

// personal_sign: [message, address] (some sites swap the two)
export function cleanMessage(params, from) {
  if (!Array.isArray(params) || params.length < 2) return dErr(-32602, 'personal_sign needs a message and an address.');
  let [msg, addr] = params;
  if (isAddress(String(msg), { strict: false }) && !isAddress(String(addr), { strict: false })) [msg, addr] = [addr, msg];
  if (String(addr).toLowerCase() !== from.toLowerCase()) return dErr(4100, 'This account is not connected to the site.');
  if (typeof msg !== 'string' || msg.length > MSG_MAX * 2) return dErr(-32602, 'The message is not text or is too long.');
  const bytes = HEX_RE.test(msg) ? hexToBytes(msg) : stringToBytes(msg);
  let text = null; try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { /* not text */ }
  return { bytes, text };
}
export function readMessage(m, origin, from) {
  const warnings = [], raw = m.text == null || /[\u0000-\u0008\u000e-\u001f]/.test(m.text);
  const out = { kind: 'message', text: raw ? '0x' + [...m.bytes].map(b => b.toString(16).padStart(2, '0')).join('') : visible(m.text), signIn: false, warnings };
  if (raw) warnings.push('This is not readable text. Sign it only if you know exactly what this site does with it.');
  else {
    const s = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(\S+) wants you to sign in with your Ethereum account:\n(0x[0-9a-f]{40})/i.exec(m.text);
    if (s) {
      out.signIn = true;
      if (s[1].toLowerCase() !== hostOf(origin)) { out.danger = true; warnings.push('This sign-in is for ' + visible(s[1]).slice(0, 80) + ', but the site you are on is ' + hostOf(origin) + '. This is how fake sites steal a sign-in. Reject it unless you are sure.'); }
      if (s[2].toLowerCase() !== from.toLowerCase()) warnings.push('The text names another account, not the one that signs.');
    }
  }
  return out;
}

// eth_signTypedData_v4: [address, json]
export function cleanTyped(params, from, chainId) {
  if (!Array.isArray(params) || params.length < 2) return dErr(-32602, 'eth_signTypedData_v4 needs an address and data.');
  let [addr, d] = params;
  if (String(addr).toLowerCase() !== from.toLowerCase()) return dErr(4100, 'This account is not connected to the site.');
  if (typeof d === 'string') { if (d.length > DATA_MAX) return dErr(-32602, 'The data is too long.'); try { d = JSON.parse(d); } catch (e) { return dErr(-32602, 'The data is not valid JSON.'); } }
  if (!d || typeof d !== 'object' || !d.types || !d.primaryType || !d.message || typeof d.message !== 'object') return dErr(-32602, 'The data is not EIP-712.');
  const domain = d.domain && typeof d.domain === 'object' ? d.domain : {};
  if (domain.chainId != null) { let id = null; try { id = BigInt(domain.chainId); } catch (e) { /* */ } if (id !== BigInt(chainId)) return dErr(-32602, 'The data is for another network. Switch the network first.'); }
  const typed = { domain, types: d.types, primaryType: String(d.primaryType), message: d.message };
  try { hashTypedData(typed); } catch (e) { return dErr(-32602, 'The data does not match its types.'); }
  return { typed };
}
// only the fields that are really signed (listed in types) are shown; anything else in the message is marked as not signed
export function typedLines(t) {
  const out = []; let cut = false;
  const put = (d, k, v) => { if (out.length >= LINES_MAX) { cut = true; return; } out.push('  '.repeat(d) + visible(k) + (v === undefined ? ':' : ': ' + visible(typeof v === 'object' ? JSON.stringify(v) : v))); };
  const walk = (type, v, d, name) => {
    const arr = /^(.*)\[\d*\]$/.exec(type);
    if (arr && Array.isArray(v)) { put(d, name + ' (' + v.length + ')'); v.forEach((x, i) => walk(arr[1], x, d + 1, String(i + 1))); return; }
    if (Object.hasOwn(t.types, type) && v && typeof v === 'object') { put(d, name); t.types[type].forEach(f => walk(f.type, v[f.name], d + 1, f.name)); return; }
    put(d, name, v === undefined ? '(empty)' : v);
  };
  (t.types[t.primaryType] || []).forEach(f => walk(f.type, t.message[f.name], 0, f.name));
  return { text: out.join('\n'), cut };
}
const big = v => { try { return BigInt(v); } catch (e) { return null; } };
export function readTyped(t) {
  const L = typedLines(t), m = t.message, warnings = [], pt = t.primaryType;
  const out = { kind: 'typed', primaryType: visible(pt).slice(0, 60), app: visible(t.domain.name || '').slice(0, 60), contract: isAddress(String(t.domain.verifyingContract || ''), { strict: false }) ? String(t.domain.verifyingContract) : null, text: L.text, warnings, permits: [] };
  const permit = (token, amount) => out.permits.push({ token: isAddress(String(token), { strict: false }) ? String(token) : null, amount: big(amount) });
  if (m.spender != null && /permit/i.test(pt)) {
    out.spender = isAddress(String(m.spender), { strict: false }) ? String(m.spender) : null;
    if (m.details) (Array.isArray(m.details) ? m.details : [m.details]).slice(0, 20).forEach(x => x && permit(x.token, x.amount));
    else if (m.permitted) (Array.isArray(m.permitted) ? m.permitted : [m.permitted]).slice(0, 20).forEach(x => x && permit(x.token, x.amount));
    else permit(out.contract, m.value != null ? m.value : m.allowed ? 2n ** 256n - 1n : m.allowed === false ? 0n : null);
    out.danger = true;
    warnings.push('This signature lets another address take tokens from your account, without one more question to you.');
  } else if (pt === 'OrderComponents' || pt === 'Order' || pt === 'BulkOrder') warnings.push('This looks like an order to sell or trade. Check what you give and what you get: anyone can fill it after you sign.');
  if (L.cut) { out.danger = true; warnings.push('The data is too long to show in full. Do not sign what you cannot read.'); }
  return out;
}
