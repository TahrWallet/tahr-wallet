// Web3 sites (window.ethereum): only connected sites, every signature waits for the owner, plain reading of what is asked.  node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTransaction, recoverMessageAddress, recoverTypedDataAddress, encodeFunctionData, erc20Abi, parseEther, parseAbi, stringToHex } from 'viem';
import { createEngine } from '../src/core/engine.js';
import { TOKENS } from '../src/core/chains.js';
import { readMessage, cleanMessage, cleanTx, readSim } from '../src/core/dapp.js';

const PHRASE = 'test test test test test test test test test test test junk', ADDR = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', PW = 'correct horse 1';
const SITE = 'https://app.example', EVIL = 'https://evil.example', PEER = '0x' + 'ab'.repeat(20), MAX = 2n ** 256n - 1n;
const mem = () => { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; };
async function setup() {
  const net = { allow: {}, sent: [], bal: parseEther('1'), revert: false, chainId: {}, reads: [] }; let t = 1_764_000_000_000;
  const rpc = c => ({
    getChainId: async () => net.chainId[c.id] ?? c.chainId, getBalance: async () => net.bal, getCode: async () => '0x', multicall: async ({ contracts }) => { if (net.down === c.id) throw new Error('down'); if (net.mute === c.id) return contracts.map(() => ({ status: 'failure' })); return contracts.map(x => ({ status: 'success', result: x.functionName === 'isApprovedForAll' ? !!net.nft : c.id === 'ethereum' && x.functionName === 'allowance' && x.address === net.token ? net.allow[x.args[1].toLowerCase()] || 0n : 0n })); },
    readContract: async ({ address, functionName, args }) => { if (functionName === 'allowance') return address !== net.token ? 0n : net.allow[(args[1] || '').toLowerCase()] || 0n; if (functionName === 'isApprovedForAll') return !!net.nft; if (functionName === 'symbol') return 'FAKE'; if (functionName === 'decimals') return 6; return 0n; },
    estimateFeesPerGas: async () => ({ maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n }), getGasPrice: async () => 2_000_000_000n,
    estimateGas: async ({ data }) => { if (net.revert) throw new Error('execution reverted: no'); return data ? 60000n : 21000n; },
    getTransactionCount: async () => net.sent.length, getTransaction: async () => { throw Object.assign(new Error('could not be found'), { name: 'TransactionNotFoundError' }); },
    sendRawTransaction: async ({ serializedTransaction }) => { net.sent.push({ chain: c.id, tx: parseTransaction(serializedTransaction) }); return '0x' + String(net.sent.length).padStart(64, '0'); },
    waitForTransactionReceipt: async () => ({ status: 'success' }), getTransactionReceipt: async () => ({ status: 'success' }),
    request: async r => { net.reads.push([c.id, r.method]); return r.method === 'eth_simulateV1' ? net.sim : '0x10'; } });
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

const MOVE = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', pad = a => '0x' + a.slice(2).toLowerCase().padStart(64, '0'), num = n => '0x' + n.toString(16).padStart(64, '0');
const mv = (address, from, to, n) => ({ address, topics: [MOVE, pad(from), pad(to)], data: num(n) }), simOf = (logs, status = '0x1') => [{ calls: [{ status, logs }] }], COIN = '0x' + 'e'.repeat(40);

test('preview: net movement per token, only of this account; broken answers give no preview', () => {
  const t1 = '0x' + '11'.repeat(20), t2 = '0x' + '22'.repeat(20);
  assert.deepEqual(readSim(simOf([mv(COIN, ADDR, PEER, 10n), mv(COIN, PEER, ADDR, 4n), mv(t1, PEER, ADDR, 7n), mv(t2, PEER, t1, 9n), mv(t2, ADDR, ADDR, 5n)]), ADDR), { pay: [{ token: null, amount: 6n }], get: [{ token: t1, amount: 7n }] });
  assert.deepEqual(readSim(simOf([{ address: t1, topics: [MOVE, pad(ADDR), pad(PEER), num(5n)], data: '0x' }]), ADDR), { pay: [{ token: t1, items: 1 }], get: [] });
  for (const bad of [null, '0x10', [], [{}], simOf([], '0x0'), [{ calls: [{ status: '0x1' }] }]]) assert.equal(readSim(bad, ADDR), null);
  assert.deepEqual(readSim(simOf([null, {}, { address: 'x', topics: [MOVE] }, { address: t1, topics: [MOVE, '0x1', pad(ADDR)], data: 'zz' }]), ADDR), { pay: [], get: [] });
});

test('preview in the review: known and unknown tokens, nothing back, and no preview without the node', async () => {
  const { E, net } = await setup(); await E.allowDapp(SITE); const USDC = TOKENS.ethereum.find(x => x.symbol === 'USDC').address, FAKE = '0x' + '33'.repeat(20);
  const look = async sim => { net.sim = sim; const p = E.dappRequest(SITE, 'eth_sendTransaction', [{ from: ADDR, to: PEER, value: '0x2386f26fc10000', data: '0xdeadbeef' }]), q = await first(E), r = await E.reviewDapp(q.id); await E.rejectDapp(q.id); await p; return r; };
  let r = await look(simOf([mv(COIN, ADDR, PEER, 10n ** 16n), mv(USDC, PEER, ADDR, 15560567n)]));
  assert.deepEqual([r.preview.pay[0].amount, r.preview.pay[0].symbol, r.preview.get[0].amount, r.preview.get[0].symbol, r.preview.get[0].known], ['0.01', 'ETH', '15.560567', 'USDC', true]); assert.match(r.warnings.join(), /can differ/);
  r = await look(simOf([mv(COIN, ADDR, PEER, 10n ** 16n), mv(FAKE, PEER, ADDR, 1000000n)])); assert.equal(r.preview.get[0].known, false); assert.match(r.warnings.join(), /not on the list/);
  r = await look(simOf([mv(COIN, ADDR, PEER, 10n ** 16n)])); assert.match(r.warnings.join(), /Nothing comes back/);
  r = await look(undefined); assert.equal(r.ok, true); assert.equal(r.preview, undefined); assert.match(r.warnings.join(), /cannot read/); assert.equal(net.sent.length, 0);
});

test('token access: what is checked, names, unlimited first, a silent network is named; revoke signs approve(0) once', async () => {
  const { E, net, mk, store } = await setup(); await E.allowDapp(SITE); const USDC = net.token = TOKENS.ethereum.find(x => x.symbol === 'USDC').address, P2 = '0x000000000022D473030F116dDEE9F6B43aC78BA3', ODD = '0x' + 'cd'.repeat(20);
  let r = await E.listAllowances(); assert.deepEqual([r.ok, r.items.length, r.errors.length], [true, 0, 0]);
  net.allow[P2.toLowerCase()] = 5000000n; net.allow[ODD] = MAX;
  r = await E.listAllowances(); assert.deepEqual(r.items.map(x => [x.chain, x.symbol, x.amount, /Permit2/.test(x.spenderName)]), [['ethereum', 'USDC', '5', true]], 'an unknown contract is not found by itself');
  assert.equal((await E.watchSpender('0x12')).code, 'BAD_ARG'); assert.equal((await E.watchSpender(ADDR)).code, 'BAD_ARG'); assert.ok((await E.watchSpender(ODD)).ok);
  r = await E.listAllowances(); assert.deepEqual(r.items.map(x => x.amount), ['unlimited', '5']); assert.equal(r.items[0].spenderName, null);
  net.down = 'polygon'; r = await E.listAllowances(); assert.deepEqual([r.errors, r.items.length], [['Polygon'], 2]); net.down = null;
  net.mute = 'base'; r = await E.listAllowances(); assert.deepEqual(r.errors, ['Base'], 'a node that answers nothing is not reported as checked'); net.mute = null;
  const q = await E.revokeQuote({ chain: 'ethereum', token: USDC, spender: ODD }); assert.deepEqual([q.ok, q.errors], [true, []]);
  const two = await Promise.all([E.revokeExecute(q.id), E.revokeExecute(q.id)]); assert.equal(two.filter(x => x.ok).length, 1); assert.equal(net.sent.length, 1);
  assert.equal(net.sent[0].tx.to.toLowerCase(), USDC.toLowerCase()); assert.equal(net.sent[0].tx.data, encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [ODD, 0n] })); assert.equal(net.sent[0].tx.value || 0n, 0n);
  net.allow[ODD] = 0n; assert.equal((await E.revokeQuote({ chain: 'ethereum', token: USDC, spender: ODD })).code, 'DONE');
  const E2 = mk(); await E2.ready; assert.equal((await E2.listAllowances()).extra.length, 1, 'added contracts survive a restart');
  await E.lock(); assert.equal((await E.revokeQuote({ chain: 'ethereum', token: USDC, spender: P2 })).code, 'LOCKED'); await E.unlock(PW); await E.eraseWallet('ERASE'); assert.ok(!store.m.has('tm.grants'));
});

test('token access: approvals confirmed in Tahr are remembered with their site, collections too', async () => {
  const { E, net } = await setup(); await E.allowDapp(SITE); const USDC = net.token = TOKENS.ethereum.find(x => x.symbol === 'USDC').address, NFT = '0x' + '77'.repeat(20);
  const doIt = async data => { const p = E.dappRequest(SITE, 'eth_sendTransaction', [{ from: ADDR, to: data[0], data: data[1] }]), q = await first(E), r = await E.reviewDapp(q.id); assert.ok((await E.approveDapp(q.id, r.reviewId)).ok); await p; await soon(); };
  await doIt([USDC, encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [PEER, 9000000n] })]); net.allow[PEER] = 9000000n;
  await doIt([NFT, encodeFunctionData({ abi: parseAbi(['function setApprovalForAll(address,bool)']), args: [PEER, true] })]); net.nft = true;
  const r = await E.listAllowances(); assert.deepEqual(r.items.map(x => [x.nft, x.amount, x.site]), [[true, null, 'app.example'], [false, '9', 'app.example']]);
  const q = await E.revokeQuote({ chain: 'ethereum', token: NFT, spender: PEER, nft: true }); assert.ok((await E.revokeExecute(q.id)).ok); assert.equal(net.sent.at(-1).tx.data, encodeFunctionData({ abi: parseAbi(['function setApprovalForAll(address,bool)']), args: [PEER, false] }));
});
