// Solana web3 sites and .eth names: separate permission, strict parsing, what a transaction does, dangerous cases.   node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { ed25519 } from '@noble/curves/ed25519';
import { base58, base64 } from '@scure/base';
import { createEngine } from '../src/core/engine.js';
import { makeAdapters } from '../src/core/nonevm/adapters.js';
import { NONEVM, TOKENS } from '../src/core/chains.js';
import * as sol from '../src/core/nonevm/sol.js';
import { concat, u64le, u32le } from '../src/core/nonevm/bytes.js';
import { parseMsg, cleanSolTx, cleanSolMsg, readSolMsg, WSOL } from '../src/core/solsite.js';

const PHRASE = 'test test test test test test test test test test test junk', PW = 'correct horse 1', SITE = 'https://jup.example', K = n => base58.encode(ed25519.getPublicKey(new Uint8Array(32).fill(n)));
const PEER = K(1), PROG = K(2), BH = base58.encode(new Uint8Array(32).fill(7)), USDC = TOKENS.solana.find(t => t.symbol === 'USDC').address, soon = () => new Promise(r => setTimeout(r, 5));
const mem = () => { const m = new Map(); return { get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; };
const tokData = (mint, owner, amount, o = {}) => { const b = new Uint8Array(165); b.set(base58.decode(mint)); b.set(base58.decode(owner), 32); b.set(u64le(amount), 64); if (o.delegate) { b.set(u32le(1), 72); b.set(base58.decode(o.delegate), 76); b.set(u64le(o.allowed), 121); } b[108] = 1; if (o.close) { b.set(u32le(1), 129); b.set(base58.decode(o.close), 133); } return b; };
const acc = (lamports, owner = sol.SYSTEM, data = new Uint8Array(0)) => ({ lamports, owner, data }), tok = (...a) => acc(2039280, sol.TOKEN, tokData(...a));
const unsigned = (msg, n = 1) => base64.encode(concat(new Uint8Array([n]), new Uint8Array(64 * n), msg));
function v0(payer, w, tables, data = [9]) {                                 // version 0: one call of PROG, accounts w static, tables [{key,w,r}]
  const keys = [payer, ...w, PROG];
  return concat(new Uint8Array([0x80, 1, 0, 1, keys.length]), ...keys.map(k => base58.decode(k)), base58.decode(BH), new Uint8Array([1, keys.length - 1, 1, 0, data.length, ...data, tables.length]), ...tables.map(t => concat(base58.decode(t.key), new Uint8Array([t.w.length, ...t.w, t.r.length, ...t.r]))));
}
async function setup() {
  const net = { pre: {}, post: {}, err: null, sent: [], sendErr: null, ens: {}, code: {}, asks: [] };
  const row = (a, s) => a ? { lamports: a.lamports, owner: a.owner, executable: false, data: [base64.encode(s ? a.data.slice(s.offset, s.offset + s.length) : a.data), 'base64'] } : null;
  const rpc = (m, p) => {
    if (m === 'getMultipleAccounts' && p[0].length > 10) throw { code: -32602, message: 'A maximum of 10 accounts is allowed.' };
    if (m === 'getMultipleAccounts') return { value: p[0].map(k => row(net.pre[k], p[1].dataSlice)) };
    if (m === 'getFeeForMessage') return { value: 5000 };
    if (m === 'simulateTransaction') return { value: net.err ? { err: net.err, accounts: null } : { err: null, accounts: p[1].accounts.addresses.map(k => row(k in net.post ? net.post[k] : k === net.me ? acc(net.pre[k].lamports - 5000) : net.pre[k])) } };
    if (m === 'sendTransaction') { if (net.sendErr) throw { code: -32002, message: net.sendErr }; const b = base64.decode(p[0]); net.sent.push(b); return base58.encode(b.slice(1, 65)); }
    if (m === 'getSignatureStatuses') return { value: [null] }; throw { code: -32601, message: 'no ' + m };
  };
  const fetch = async (u, o) => { const q = JSON.parse(o.body); let b; try { b = { jsonrpc: '2.0', id: q.id, result: rpc(q.method, q.params) }; } catch (e) { b = { jsonrpc: '2.0', id: q.id, error: { code: e.code, message: e.message } }; } return { ok: true, status: 200, text: async () => JSON.stringify(b) }; };
  const evm = () => ({ getEnsAddress: async a => { net.asks.push(a); if (net.ens[a.name] instanceof Error) throw net.ens[a.name]; return net.ens[a.name + (a.coinType ? ':' + a.coinType : '')] || null; }, getCode: async ({ address }) => net.code[address] || '0x', getBalance: async () => 0n, multicall: async () => [], readContract: async () => 0n });
  const E = createEngine({ store: mem(), session: mem(), rpc: evm, nonevm: makeAdapters(NONEVM, id => TOKENS[id], { fetch }), kdfIterations: 1000 }), ev = [];
  assert.ok((await E.importVault(PHRASE, PW)).ok); E.on('dapp', d => ev.push(d));
  const me = (await E.listWallets())[0].addresses.solana; net.me = me; net.pre[me] = acc(1e9); await E.allowDapp(SITE);
  const ask = (m, p) => E.dappRequest(SITE, m, p || {}), q = async () => { await soon(); return (await E.listDappRequests())[0]; };
  const allow = async () => { const p = ask('sol_connect'), r = await E.reviewDapp((await q()).id); assert.equal(r.kind, 'solconnect'); assert.ok((await E.approveDapp(r.id, r.reviewId)).ok); return p; };
  const review = async (tx, send) => { const p = ask(send ? 'sol_sendTransaction' : 'sol_signTransaction', { tx, address: me, chain: 'solana:mainnet' }), x = await q(); assert.ok(x, JSON.stringify(await Promise.race([p, soon()]))); return { p, r: await E.reviewDapp(x.id) }; };
  return { E, net, me, ev, ask, q, allow, review };
}
const pay = (me, lam = 1000n) => sol.compileMessage(me, [sol.ix.transfer(me, PEER, lam)], BH).bytes;

test('a connected site does not get the Solana address until the owner allows it', async () => {
  const { E, me, ev, ask, q, allow } = await setup();
  assert.equal((await E.dappRequest('https://evil.example', 'sol_connect', {})).error.code, 4100);
  assert.equal((await ask('sol_connect', { silent: true })).result, null); assert.equal(await q(), undefined, 'silent never opens a request');
  assert.equal((await ask('sol_signMessage', { message: base64.encode(new Uint8Array([65])) })).error.code, 4100);
  await E.allowDapp(SITE); assert.equal(ev.at(-1).sol, null); assert.ok(!JSON.stringify(ev).includes(me));
  let p = ask('sol_connect'); await E.rejectDapp((await q()).id); assert.equal((await p).error.code, 4001);
  assert.equal((await allow()).result.address, me); assert.equal(ev.at(-1).sol.address, me); assert.equal((await E.listDapps())[0].sol, me);
  assert.equal((await ask('sol_connect', { silent: true })).result.address, me);
  await ask('sol_disconnect'); assert.equal((await ask('sol_connect', { silent: true })).result, null); assert.equal((await E.listDapps()).length, 1, 'the Ethereum side stays');
});

test('an account without a Solana address cannot be connected on Solana', async () => {
  const { E, ask } = await setup(); const r = await E.importAccount({ kind: 'key', key: '0x' + '11'.repeat(32), password: PW }); assert.ok(r.ok, JSON.stringify(r));
  await E.allowDapp(SITE, { walletId: r.id }); assert.match((await ask('sol_connect')).error.message, /no Solana address/);
});

test('message: signed after a review; a transaction in disguise and a foreign sign-in are caught', async () => {
  const { E, me, ask, q, allow } = await setup(); await allow();
  const bytes = new TextEncoder().encode('hello'), p = ask('sol_signMessage', { message: base64.encode(bytes), address: me }), r = await E.reviewDapp((await q()).id);
  assert.equal(r.text, 'hello'); assert.equal(r.address, me); assert.ok((await E.approveDapp(r.id, r.reviewId)).ok);
  assert.ok(ed25519.verify(base64.decode((await p).result.signature), bytes, base58.decode(me)));
  for (const b of [pay(me), v0(me, [PEER], []), new Uint8Array([0x81, 1, 0, 3, 0xff, 0xff])]) assert.match(cleanSolMsg({ message: base64.encode(b) }).error.message, /not a message/);
  assert.equal(cleanSolMsg({ message: base64.encode(new TextEncoder().encode('Привет')) }).text, 'Привет');
  const siws = h => readSolMsg({ bytes, text: h + ' wants you to sign in with your Solana account:\n' + me + '\n' }, SITE, me);
  assert.equal(siws('jup.example').warnings.length, 0); assert.ok(siws('evil.example').danger);
  assert.equal((await ask('sol_signMessage', { message: base64.encode(bytes), address: PEER })).error.code, 4100);
});

test('strict parsing: trailing bytes, a foreign signer, other versions, a missing signature, another network', async () => {
  const { me } = await setup(), ok = unsigned(pay(me)), e = (tx, o) => cleanSolTx({ tx, ...o }, me, true).error.message;
  assert.ok(!cleanSolTx({ tx: ok }, me, true).error); assert.match(e(ok, { chain: 'solana:devnet' }), /mainnet only/);
  assert.match(e(base64.encode(concat(base64.decode(ok), new Uint8Array([0])))), /cannot be read/); assert.match(e(unsigned(pay(PEER))), /does not need a signature/);
  assert.match(e(base64.encode(new Uint8Array([0x81, 1, 0, 3]))), /version/); assert.match(e('***'), /not valid/); assert.match(e(unsigned(pay(me), 2)), /cannot be read/);
  const two = sol.compileMessage(PEER, [{ program: PROG, keys: [{ pubkey: me, signer: true, writable: true }], data: new Uint8Array([1]) }], BH).bytes;
  assert.match(e(unsigned(two, 2)), /signature is missing/); assert.ok(!cleanSolTx({ tx: unsigned(two, 2) }, me, false).error);
  for (let i = 1; i < pay(me).length; i++) assert.throws(() => parseMsg(pay(me).slice(0, i)));
});

test('swap: what leaves and what comes, the fee apart, sent after Confirm with the exact bytes', async () => {
  const { E, net, me, allow, review } = await setup(); await allow();
  const ata = sol.ataOf(me, USDC), msg = v0(me, [ata, ...Array.from({ length: 14 }, (_, i) => K(20 + i))], []); net.post = { [me]: acc(1e9 - 5000 - 2e8), [ata]: tok(USDC, me, 31_500_000n) };
  const { p, r } = await review(unsigned(msg), true);
  assert.deepEqual(r.preview, { pay: [{ token: null, symbol: 'SOL', known: true, amount: '0.2' }], get: [{ token: USDC, symbol: 'USDC', known: true, amount: '31.5' }], more: 0 });
  assert.equal(r.fee, '0.000005'); assert.equal(r.danger, false); assert.equal(r.errors.length, 0); assert.equal(net.sent.length, 0);
  assert.ok((await E.approveDapp(r.id, r.reviewId)).ok); const sig = base64.decode((await p).result.signature);
  assert.deepEqual(net.sent[0].slice(65), msg); assert.ok(ed25519.verify(sig, msg, base58.decode(me))); assert.deepEqual(net.sent[0].slice(1, 65), sig);
  const a = (await E.getActivity())[0]; assert.equal(a.chain, 'solana'); assert.equal(a.hash, base58.encode(sig));
});

test('sign only: the site gets the signed bytes, nothing is sent, other signatures stay', async () => {
  const { E, net, me, allow, review } = await setup(); await allow(); const priv = new Uint8Array(32).fill(1);
  const msg = sol.compileMessage(PEER, [{ program: PROG, keys: [{ pubkey: me, signer: true, writable: true }], data: new Uint8Array([1]) }], BH).bytes, theirs = ed25519.sign(msg, priv);
  net.pre[PEER] = acc(1e9); net.post = { [me]: net.pre[me] }; const { p, r } = await review(base64.encode(concat(new Uint8Array([2]), theirs, new Uint8Array(64), msg)), false);
  assert.equal(r.feeByOther, true); assert.deepEqual(r.preview.pay, []); assert.match(r.warnings.at(-1), /can send it itself/); assert.ok((await E.approveDapp(r.id, r.reviewId)).ok);
  const out = base64.decode((await p).result.tx); assert.deepEqual(out.slice(1, 65), theirs); assert.ok(ed25519.verify(out.slice(65, 129), msg, base58.decode(me))); assert.equal(net.sent.length, 0);
});

test('drains are named: owner change, delegate, close right, account takeover, also through an address list', async () => {
  const { E, net, me, allow, review } = await setup(); await allow(); const ata = sol.ataOf(me, USDC), T = K(5);
  const run = async (post, tx) => { net.post = post; const { p, r } = await review(tx || unsigned(v0(me, [ata], [])), true); await E.rejectDapp(r.id); await p; return r; };
  net.pre[ata] = tok(USDC, me, 100_000_000n);
  let r = await run({ [ata]: tok(USDC, PEER, 100_000_000n) }); assert.ok(r.danger); assert.match(r.warnings.join(), /another owner/); assert.equal(r.preview.pay[0].amount, '100');
  r = await run({ [ata]: tok(USDC, me, 100_000_000n, { delegate: PEER, allowed: 2n ** 64n - 1n }) }); assert.ok(r.danger); assert.match(r.warnings.join(), new RegExp(PEER + ' take all your USDC'));
  r = await run({ [ata]: tok(USDC, me, 100_000_000n, { delegate: PEER, allowed: 5_000_000n }) }); assert.match(r.warnings.join(), /up to 5 of your USDC/);
  r = await run({ [ata]: tok(USDC, me, 100_000_000n, { close: PEER }) }); assert.ok(r.danger);
  r = await run({ [me]: acc(1e9 - 5000, PROG) }); assert.match(r.warnings.join(), /whole Solana account/);
  net.pre[T] = acc(1, 'AddressLookupTab1e1111111111111111111111111', concat(new Uint8Array(56), base58.decode(PEER), base58.decode(ata)));
  r = await run({ [ata]: tok(USDC, me, 0n) }, unsigned(v0(me, [], [{ key: T, w: [1], r: [0] }]))); assert.equal(r.preview.pay[0].amount, '100'); assert.match(r.warnings.join(), /Nothing comes back/);
  r = await run({}, unsigned(v0(me, [], [{ key: K(6), w: [1], r: [] }]))); assert.match(r.errors[0], /address list/); assert.equal(net.sent.length, 0);
});

test('unknown token, wrapped SOL, a signature that never expires, staking', async () => {
  const { E, net, me, allow, review } = await setup(); await allow(); const X = K(9), a = sol.ataOf(me, X), w = sol.ataOf(me, WSOL);
  net.pre[X] = acc(1, sol.TOKEN, (() => { const b = new Uint8Array(82); b[44] = 3; return b; })()); net.pre[w] = tok(WSOL, me, 500_000_000n); net.post = { [a]: tok(X, me, 1500n), [w]: null };
  let { r } = await review(unsigned(v0(me, [a, w], [])), true); assert.deepEqual(r.preview.get, [{ token: X, symbol: null, known: false, amount: '1.5' }]); assert.equal(r.preview.pay[0].symbol, 'wrapped SOL'); assert.equal(r.preview.pay[0].amount, '0.5'); await E.rejectDapp(r.id);
  net.post = {}; const nonce = { program: sol.SYSTEM, keys: [{ pubkey: K(7), writable: true }, { pubkey: me, signer: true }], data: u32le(4) }, stake = { program: 'Stake11111111111111111111111111111111111111', keys: [{ pubkey: me, signer: true }], data: u32le(1) };
  ({ r } = await review(unsigned(sol.compileMessage(me, [nonce, stake], BH).bytes), true)); assert.match(r.warnings.join(), /does not expire/); assert.match(r.warnings.join(), /staking/); assert.ok(r.danger);
});

test('a failing transaction cannot be sent; a silent node signs nothing; an old one says so', async () => {
  const { E, net, me, allow, review } = await setup(); await allow(); net.err = { InstructionError: [0, { Custom: 1 }] };
  let { r } = await review(unsigned(pay(me)), true); assert.match(r.errors[0], /expects this transaction to fail/); assert.ok(!(await E.approveDapp(r.id, r.reviewId)).ok); await E.rejectDapp(r.id);
  ({ r } = await review(unsigned(pay(me)), false)); assert.ok(r.danger); assert.equal(r.errors.length, 0); await E.rejectDapp(r.id);
  net.err = null; net.sendErr = 'Transaction simulation failed: Blockhash not found'; const x = await review(unsigned(pay(me)), true); const a = await E.approveDapp(x.r.id, x.r.reviewId); assert.match(a.message, /too old/); assert.equal((await E.listDappRequests()).length, 1);
});

test('.eth names: the address comes from Ethereum, fakes and traps are refused', async () => {
  const { E, net } = await setup(), A = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045', B = '0x2211d1D0020DAEA8039E46Cf1367962070d77DA9';
  net.ens = { 'vitalik.eth': A, 'safe.eth': B, 'two.eth': A, 'two.eth:2147492101': B, 'off.eth': new Error('OffchainLookup'), 'down.eth': new Error('timeout') };
  let r = await E.checkAddress('ethereum', 'Vitalik.eth'); assert.deepEqual([r.ok, r.address, r.name], [true, A, 'vitalik.eth']); assert.equal((await E.checkAddress('base', 'vitalik.eth')).address, A);
  net.code[B] = '0x6080'; assert.match((await E.checkAddress('base', 'safe.eth')).error, /contract on Ethereum/); assert.ok((await E.checkAddress('ethereum', 'safe.eth')).ok);
  assert.equal((await E.checkAddress('base', 'two.eth')).address, B, 'an address set for Base wins');
  assert.match((await E.checkAddress('ethereum', 'nobody.eth')).error, /No address/); assert.match((await E.checkAddress('ethereum', 'off.eth')).error, /outside Ethereum/); assert.match((await E.checkAddress('ethereum', 'down.eth')).error, /did not answer/);
  assert.match((await E.checkAddress('ethereum', 'vita\u200blik!.eth')).error, /not allowed/); assert.match((await E.checkAddress('solana', 'vitalik.eth')).error, /EVM networks/);
});
