// Web3 sites (window.ethereum): only connected sites, every signature waits for the owner, plain reading of what is asked.  node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTransaction, recoverMessageAddress, recoverTypedDataAddress, encodeFunctionData, erc20Abi, parseEther, parseAbi, stringToHex } from 'viem';
import { createEngine } from '../src/core/engine.js';
import { TOKENS } from '../src/core/chains.js';
import { readMessage, cleanMessage, cleanTx } from '../src/core/dapp.js';

const PHRASE = 'test test test test test test test test test test test junk', ADDR = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', PW = 'correct horse 1';
const SITE = 'https://app.example', EVIL = 'https://evil.example', PEER = '0x' + 'ab'.repeat(20), MAX = 2n ** 256n - 1n;
const mem = () => { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; };
async function setup() {
  const net = { sent: [], bal: parseEther('1'), revert: false, chainId: {}, reads: [] }; let t = 1_764_000_000_000;
  const rpc = c => ({
    getChainId: async () => net.chainId[c.id] ?? c.chainId, getBalance: async () => net.bal, getCode: async () => '0x', multicall: async ({ contracts }) => contracts.map(() => ({ status: 'success', result: 0n })),
    readContract: async ({ functionName }) => { if (functionName === 'symbol') return 'FAKE'; if (functionName === 'decimals') return 6; return 0n; },
    estimateFeesPerGas: async () => ({ maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n }), getGasPrice: async () => 2_000_000_000n,
    estimateGas: async ({ data }) => { if (net.revert) throw new Error('execution reverted: no'); return data ? 60000n : 21000n; },
    getTransactionCount: async () => net.sent.length, getTransaction: async () => { throw Object.assign(new Error('could not be found'), { name: 'TransactionNotFoundError' }); },
    sendRawTransaction: async ({ serializedTransaction }) => { net.sent.push({ chain: c.id, tx: parseTransaction(serializedTransaction) }); return '0x' + String(net.sent.length).padStart(64, '0'); },
    waitForTransactionReceipt: async () => ({ status: 'success' }), getTransactionReceipt: async () => ({ status: 'success' }),
    request: async r => { net.reads.push([c.id, r.method]); return '0x10'; } });
  const store = mem(), session = mem(), mk = () => createEngine({ store, session, rpc, now: () => t, kdfIterations: 1000 }), E = mk();
  assert.ok((await E.importVault(PHRASE, PW)).ok);
  const ev = []; E.on('dapp', d => ev.push(d));
  return { E, net, ev, mk, store, add: ms => { t += ms; } };
}
const soon = () => new Promise(r => setTimeout(r, 5));
const first = async E => { await soon(); return (await E.listDappRequests())[0]; };

test('a site that is not connected gets nothing; a connected one sees one address', async () => {
  const { E } = await setup();
  assert.equal((await E.dappRequest(SITE, 'eth_requestAccounts', [])).error.code, 4100);
  assert.equal((await E.allowDapp('http://app.example')).code, 'BAD_ORIGIN');
  assert.ok((await E.allowDapp(SITE)).ok);
  assert.deepEqual((await E.dappRequest(SITE, 'eth_accounts', [])).result, [ADDR]);
  assert.equal((await E.dappRequest(SITE, 'eth_chainId', [])).result, '0x1');
  assert.equal((await E.dappRequest(EVIL, 'eth_accounts', [])).error.code, 4100);
  assert.equal((await E.listSites()).length, 0, 'an agent site is a separate permission');
  assert.equal((await E.dappRequest(SITE, 'eth_sign', [ADDR, '0x00'])).error.code, 4200);
  await E.lock(); assert.equal((await E.allowDapp(EVIL)).code, 'LOCKED');
});

test('networks: only live ones, the page is told, reads go to the chosen one', async () => {
  const { E, net, ev } = await setup(); await E.allowDapp(SITE);
  assert.equal((await E.dappRequest(SITE, 'wallet_switchEthereumChain', [{ chainId: '0x2105' }])).result, null);
  assert.equal(ev.at(-1).chainId, '0x2105');
  assert.equal((await E.dappRequest(SITE, 'wallet_switchEthereumChain', [{ chainId: '0x999999' }])).error.code, 4902);
  assert.equal((await E.dappRequest(SITE, 'eth_blockNumber', [])).result, '0x10'); assert.deepEqual(net.reads, [['base', 'eth_blockNumber']]);
});

test('personal_sign waits for the owner; reject = 4001; the signature is real', async () => {
  const { E } = await setup(); await E.allowDapp(SITE);
  let p = E.dappRequest(SITE, 'personal_sign', [stringToHex('hello'), ADDR]), q = await first(E);
  assert.equal(await E.pendingCount(), 1);
  assert.equal((await E.approveDapp(q.id, 'x')).code, 'QUOTE_EXPIRED', 'no signature without a review');
  await E.rejectDapp(q.id); assert.equal((await p).error.code, 4001);
  p = E.dappRequest(SITE, 'personal_sign', [stringToHex('hello'), ADDR]); q = await first(E);
  const r = await E.reviewDapp(q.id); assert.equal(r.text, 'hello');
  await E.lock(); assert.equal((await E.approveDapp(q.id, r.reviewId)).code, 'LOCKED'); await E.unlock(PW);
  assert.ok((await E.approveDapp(q.id, r.reviewId)).ok);
  assert.equal(await recoverMessageAddress({ message: 'hello', signature: (await p).result }), ADDR);
  assert.equal((await E.dappRequest(SITE, 'personal_sign', ['0x00', PEER])).error.code, 4100);
});

test('sign-in for another domain, hidden characters and unreadable bytes are called out', () => {
  const siwe = 'app.example wants you to sign in with your Ethereum account:\n' + ADDR + '\n\nhi';
  const rd = (s, o) => readMessage(cleanMessage([stringToHex(s), ADDR], ADDR), o, ADDR);
  assert.equal(rd(siwe, SITE).warnings.length, 0); assert.ok(rd(siwe, EVIL).danger);
  assert.ok(rd('a\u202eb', SITE).text.includes('\ufffd'));
  assert.match(readMessage(cleanMessage(['0x' + 'ff'.repeat(32), ADDR], ADDR), SITE, ADDR).warnings[0], /not readable/);
});

test('typed data: wrong network refused, permit = access to tokens, only signed fields shown', async () => {
  const { E } = await setup(); await E.allowDapp(SITE);
  const USDC = TOKENS.ethereum.find(x => x.symbol === 'USDC').address;
  const d = { types: { EIP712Domain: [{ name: 'name', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' }], Permit: ['owner', 'spender'].map(name => ({ name, type: 'address' })).concat(['value', 'nonce', 'deadline'].map(name => ({ name, type: 'uint256' }))) },
    primaryType: 'Permit', domain: { name: 'USD Coin', chainId: 1, verifyingContract: USDC }, message: { owner: ADDR, spender: PEER, value: String(MAX), nonce: 0, deadline: 1, note: 'free gift' } };
  assert.equal((await E.dappRequest(SITE, 'eth_signTypedData_v4', [ADDR, JSON.stringify({ ...d, domain: { ...d.domain, chainId: 10 } })])).error.code, -32602);
  const p = E.dappRequest(SITE, 'eth_signTypedData_v4', [ADDR, JSON.stringify(d)]), r = await E.reviewDapp((await first(E)).id);
  assert.ok(r.danger); assert.deepEqual([r.permits[0].symbol, r.permits[0].amount], ['USDC', 'unlimited']); assert.ok(!r.text.includes('free gift'));
  assert.ok((await E.approveDapp(r.id, r.reviewId)).ok);
  assert.equal(await recoverTypedDataAddress({ ...d, signature: (await p).result }), ADDR);
});

test('transaction: exactly what was reviewed, once, on the right network', async () => {
  const { E, net, add } = await setup(); await E.allowDapp(SITE);
  const p = E.dappRequest(SITE, 'eth_sendTransaction', [{ from: ADDR, to: PEER, value: '0x2386f26fc10000', gas: '0xffffff', gasPrice: '0xffffffffffff' }]);
  const q = await first(E); let r = await E.reviewDapp(q.id);
  assert.deepEqual([r.kind, r.value, r.errors.length], ['send', '0.01', 0]);
  add(61000); assert.equal((await E.approveDapp(q.id, r.reviewId)).code, 'QUOTE_EXPIRED');
  r = await E.reviewDapp(q.id);
  const two = await Promise.all([E.approveDapp(q.id, r.reviewId), E.approveDapp(q.id, r.reviewId)]);
  assert.equal(two.filter(x => x.ok).length, 1); assert.equal(net.sent.length, 1);
  const tx = net.sent[0].tx; assert.equal(tx.chainId, 1); assert.equal(tx.value, 10n ** 16n); assert.equal(tx.gas, 21000n, 'gas is the wallet\'s own'); assert.equal((await p).result, two.find(x => x.ok).hash);
  assert.equal((await E.getActivity()).find(a => a.kind === 'dapp' && a.hash).detail.includes('Ethereum'), true);
});

test('approvals are named; a failing or unpaid transaction is not signed', async () => {
  const { E, net } = await setup(); await E.allowDapp(SITE);
  const USDC = TOKENS.ethereum.find(x => x.symbol === 'USDC').address;
  const ask = async tx => { const p = E.dappRequest(SITE, 'eth_sendTransaction', [{ from: ADDR, ...tx }]); const q = await first(E); const r = await E.reviewDapp(q.id); return { p, q, r, no: async () => { await E.rejectDapp(q.id); await p; } }; };
  let x = await ask({ to: USDC, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [PEER, MAX] }) });
  assert.deepEqual([x.r.kind, x.r.amount, x.r.token.symbol, x.r.danger], ['approve', 'unlimited', 'USDC', true]); await x.no();
  x = await ask({ to: PEER, data: encodeFunctionData({ abi: parseAbi(['function setApprovalForAll(address,bool)']), args: [PEER, true] }) }); assert.ok(x.r.danger && x.r.kind === 'approveAll'); await x.no();
  x = await ask({ to: PEER, data: '0xdeadbeef' }); assert.equal(x.r.kind, 'call'); assert.match(x.r.warnings[0], /cannot read/); await x.no();
  net.revert = true; x = await ask({ to: PEER, data: '0xdeadbeef' }); assert.match(x.r.errors[0], /would fail/); assert.equal((await E.approveDapp(x.q.id, x.r.reviewId)).ok, false); await x.no(); net.revert = false;
  x = await ask({ to: PEER, value: '0xde0b6b3a7640000' }); assert.match(x.r.errors[0], /Not enough/); await x.no();
  net.chainId.ethereum = 5; x = await ask({ to: PEER, value: '0x1' }); assert.equal(x.r.ok, false); await x.no();
  assert.equal(net.sent.length, 0);
  for (const bad of [{ to: null, data: '0x60' }, { to: 'x' }, { to: PEER, value: '-1' }, { to: PEER, from: PEER }, { to: PEER, chainId: '0x5' }, { to: PEER, data: '0x1' }, { to: PEER, authorizationList: [] }]) assert.ok(cleanTx(bad, ADDR, 1).error, JSON.stringify(bad));
});

test('closed page, disconnect, timeout and wipe drop the requests; the limit holds', async () => {
  const { E, ev, add, mk, store } = await setup(); await E.allowDapp(SITE);
  const ask = tag => E.dappRequest(SITE, 'personal_sign', ['hi', ADDR], tag);
  let p = ask('p1'); await soon(); E.dappGone('p1'); assert.equal((await p).error.code, 4001);
  const many = [1, 2, 3, 4, 5].map(ask); await soon(); assert.equal((await ask(6)).error.code, -32002);
  await E.removeDapp(SITE); for (const m of many) assert.equal((await m).error.code, 4100); assert.deepEqual(ev.at(-1).accounts, []);
  await E.allowDapp(SITE); p = ask('t'); await soon(); add(11 * 60000); assert.equal((await E.listDappRequests()).length, 0); assert.equal((await p).error.code, 4001);
  const E2 = mk(); await E2.ready; assert.equal((await E2.listDapps())[0].origin, SITE, 'connection survives a restart');
  await E.unlock(PW); p = ask('w'); await soon(); await E.eraseWallet('ERASE'); assert.ok((await p).error); assert.equal((await E.listDapps()).length, 0); assert.ok(!store.m.has('tm.dapps'));
});
