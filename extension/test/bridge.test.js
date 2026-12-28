// Swaps between networks: the wallet signs only a route it has checked itself; the record follows the coins to the other network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTransaction, decodeFunctionData, erc20Abi, parseEther, parseUnits, encodeAbiParameters, keccak256 } from 'viem';
import { createEngine } from '../src/core/engine.js';
import { CHAINS, TOKENS, NONEVM } from '../src/core/chains.js';
import { BRIDGE, BRIDGE_DATA, readStatus } from '../src/core/bridge.js';
import { createFakeLifi, readBridgeData } from './fakes/fake-lifi.js';
const PHRASE = 'test test test test test test test test test test test junk', PW = 'correct horse 9', A0 = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266', EVIL = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
const mem = () => { const m = new Map(); return { m, get: async ks => Object.fromEntries(ks.filter(k => m.has(k)).map(k => [k, structuredClone(m.get(k))])), set: async o => { for (const k in o) m.set(k, structuredClone(o[k])); }, remove: async ks => ks.forEach(k => m.delete(k)) }; };
const wait = ms => new Promise(r => setTimeout(r, ms));
async function setup(o = {}) {
  const sent = [], allow = {}, bal = { eth: parseEther('1'), tok: 0n, ...o.bal }; let t = 1_764_000_000_000;
  const rpc = c => ({
    getChainId: async () => c.chainId, getBalance: async () => bal.eth, getCode: async () => undefined,
    readContract: async ({ functionName, args }) => functionName === 'balanceOf' ? bal.tok : functionName === 'allowance' ? (allow[args[1].toLowerCase()] || 0n) : 0n,
    estimateFeesPerGas: async () => ({ maxFeePerGas: 1_000_000_000n, maxPriorityFeePerGas: 1n }), getGasPrice: async () => 1_000_000_000n,
    estimateGas: async ({ to }) => { if (o.simFail && to.toLowerCase() === BRIDGE[c.id].toLowerCase()) throw Object.assign(new Error('execution reverted'), { code: 3 }); return 200000n; },
    getTransactionCount: async () => sent.length,
    sendRawTransaction: async ({ serializedTransaction }) => { const tx = parseTransaction(serializedTransaction), hash = keccak256(serializedTransaction); sent.push({ ...tx, chain: c.id, hash }); try { const d = decodeFunctionData({ abi: erc20Abi, data: tx.data }); if (d.functionName === 'approve') allow[d.args[0].toLowerCase()] = d.args[1]; } catch (e) { /* not approve */ } return hash; },
    waitForTransactionReceipt: async () => ({ status: o.revert ? 'reverted' : 'success' }), getTransactionReceipt: async () => ({ status: 'success' })
  });
  const L = createFakeLifi({ crossMs: 20, txData: (c, h) => (sent.find(s => s.hash === h) || {}).data });
  const E = createEngine({ store: mem(), session: mem(), rpc, now: () => t, kdfIterations: 1000, bridgeFetch: L.fetch, crossPollMs: 5, crossRetryMs: 1, refPrices: { ETH: { usd: 3100 }, LINK: { usd: 14 }, USDC: { usd: 1 } } });
  await E.importVault(PHRASE, PW);
  return { E, L, sent, allow, bal, clock: ms => { t += ms; } };
}
const ETH = { chain: 'base', toChain: 'arbitrum', from: 'ETH', to: 'USDC', amount: '0.1' };
const last = async E => (await E.getActivity(10)).find(a => a.kind === 'bridge');

test('ETH on Base -> USDC on Arbitrum: one checked transaction, pending until the coins arrive', async () => {
  const { E, L, sent } = await setup(); const q = await E.swapQuote(ETH);
  assert.equal(q.kind, 'cross'); assert.equal(q.toChain, 'arbitrum'); assert.deepEqual(q.errors, []); assert.ok(q.receive > 300 && q.receiveMin < q.receive); assert.equal(q.fee.routePct, 0.25); assert.ok(!JSON.stringify(q).includes('0xdeadbeef'), 'no calldata in the panel');
  const r = await E.swapExecute(q.id); assert.ok(r.ok && r.crossing, JSON.stringify(r)); assert.equal(sent.length, 1);
  assert.equal(sent[0].to.toLowerCase(), BRIDGE.base.toLowerCase()); assert.equal(sent[0].value, parseEther('0.1')); assert.equal(sent[0].chainId, 8453); assert.equal(readBridgeData(sent[0].data).receiver, A0);
  let a = await last(E); assert.equal(a.status, 'pending'); assert.equal(a.toChain, 'arbitrum');
  for (let i = 0; i < 100 && a.status === 'pending'; i++) { await wait(20); a = await last(E); }
  assert.equal(a.status, 'done'); assert.ok(a.toHash && a.receivedReal); assert.ok(L.calls.some(u => u.includes('/v1/status')));
  assert.equal((await E.swapExecute(q.id)).code, 'BAD_ARG', 'a quote is signed once');
});
test('a token is approved for exactly the amount, to the pinned contract only', async () => {
  const { E, sent } = await setup({ bal: { tok: parseUnits('50', 6) } });
  const q = await E.swapQuote({ chain: 'base', toChain: 'optimism', from: 'USDC', to: 'USDC', amount: '20' }); assert.ok(q.needsApproval, JSON.stringify(q));
  assert.ok((await E.swapExecute(q.id)).ok); assert.equal(sent.length, 2);
  const d = decodeFunctionData({ abi: erc20Abi, data: sent[0].data }); assert.equal(d.args[0].toLowerCase(), BRIDGE.base.toLowerCase()); assert.equal(d.args[1], 20000000n); assert.ok(!sent[1].value);
});
test('a tampered route is refused before anything is signed', async () => {
  const data = (j, patch) => { const b = { ...readBridgeData(j.transactionRequest.data), ...patch }; j.transactionRequest.data = '0xdeadbeef' + encodeAbiParameters(BRIDGE_DATA, [b]).slice(2); };
  const cases = { receiver: j => data(j, { receiver: EVIL }), destination: j => data(j, { destinationChainId: 10n }), contract: j => { j.transactionRequest.to = EVIL; }, amount: j => { j.action.fromAmount = '1'; }, value: j => { j.transactionRequest.value = '0x1'; },
    network: j => { j.transactionRequest.chainId = 1; }, coin: j => { j.action.toToken.address = EVIL; }, decimals: j => { j.action.toToken.decimals = 18; }, minimum: j => { j.estimate.toAmountMin = '0'; }, slippage: j => { j.estimate.toAmountMin = String(BigInt(j.estimate.toAmount) / 2n); }, data: j => { j.transactionRequest.data = '0xdeadbeef00'; }, numbers: j => { j.estimate.toAmount = 'x'; } };
  const { E, L, sent } = await setup();
  for (const [why, f] of Object.entries(cases)) { L.tamper = f; const q = await E.swapQuote(ETH); assert.equal(q.code, 'BAD_ROUTE', why); assert.match(q.message || q.error, new RegExp('\\(' + why + '\\)')); }
  const T = await setup({ bal: { tok: parseUnits('50', 6) } }); T.L.tamper = j => { j.estimate.approvalAddress = EVIL; };
  assert.equal((await T.E.swapQuote({ chain: 'base', toChain: 'optimism', from: 'USDC', to: 'ETH', amount: '20' })).code, 'BAD_ROUTE');
  assert.equal(sent.length + T.sent.length, 0);
});
test('a bad price or an extra charge is blocked by the wallet’s own prices', async () => {
  const { E, L, sent } = await setup();
  L.tamper = j => { j.estimate.toAmount = String(BigInt(j.estimate.toAmount) / 2n); j.estimate.toAmountMin = String(BigInt(j.estimate.toAmountMin) / 2n); };
  let q = await E.swapQuote(ETH); assert.match(q.errors[0], /lose about 5\d%/); assert.equal((await E.swapExecute(q.id)).code, 'BAD_ARG');
  L.tamper = j => { j.transactionRequest.value = '0x' + parseEther('0.2').toString(16); }; q = await E.swapQuote(ETH); assert.match(q.errors[0], /lose about/); assert.equal(sent.length, 0);
});
test('unsupported networks, no route, rate limit, service down: plain answers', async () => {
  const { E, L } = await setup();
  for (const id of ['sei', 'arc', 'base-sepolia', ...NONEVM.map(c => c.id)]) { const q = await E.swapQuote({ ...ETH, toChain: id, to: TOKENS[id][0].symbol }); assert.equal(q.code, 'NO_BRIDGE', id); assert.equal((await E.swapQuote({ ...ETH, chain: id, toChain: 'base' })).code, 'NO_BRIDGE', id); }
  assert.equal(L.calls.length, 0, 'nothing is asked for them');
  L.mode = 'none'; assert.equal((await E.swapQuote(ETH)).code, 'NO_ROUTE'); L.mode = 'rate'; assert.equal((await E.swapQuote(ETH)).code, 'RATE'); L.mode = 'down'; assert.equal((await E.swapQuote(ETH)).code, 'RPC');
  L.mode = null; assert.match((await E.swapQuote({ ...ETH, amount: '5' })).errors[0], /Not enough ETH on Base/);
});
test('expired quote, failed simulation: nothing is sent', async () => {
  const a = await setup(); const q = await a.E.swapQuote(ETH); a.clock(61000); assert.equal((await a.E.swapExecute(q.id)).code, 'QUOTE_EXPIRED');
  const b = await setup({ simFail: true }); const p = await b.E.swapQuote(ETH); assert.equal((await b.E.swapExecute(p.id)).code, 'SLIPPAGE'); assert.equal(a.sent.length + b.sent.length, 0);
});
test('refund and a reverted source transaction end as failed, with the reason', async () => {
  const { E, L } = await setup(); L.mode = null; const q = await E.swapQuote(ETH); L.mode = 'refund'; await E.swapExecute(q.id);
  let a = await last(E); for (let i = 0; i < 100 && a.status === 'pending'; i++) { await wait(20); a = await last(E); } assert.equal(a.status, 'failed'); assert.ok(a.refunded); assert.match(a.detail, /refunded: 1 ETH on Base/);
  const R = await setup({ revert: true }); const p = await R.E.swapQuote(ETH); await R.E.swapExecute(p.id); await wait(30); a = await last(R.E); assert.equal(a.status, 'failed'); assert.ok(!R.L.calls.some(u => u.includes('status')));
});
test('status answers: a refund in progress is still pending, a partial result is another coin', () => {
  assert.equal(readStatus({ status: 'PENDING', substatus: 'REFUND_IN_PROGRESS' }).st, 'pending'); assert.equal(readStatus({ status: 'NOT_FOUND' }).st, 'pending'); assert.equal(readStatus(null).st, 'pending');
  assert.equal(readStatus({ status: 'DONE', substatus: 'PARTIAL' }).st, 'other'); assert.equal(readStatus({ status: 'FAILED', substatus: 'EXPIRED' }).st, 'failed'); assert.equal(readStatus({ status: 'FAILED', substatus: 'NOT_PROCESSABLE_REFUND_NEEDED' }).st, 'pending');
});
test('without a route service there are no swaps between networks', async () => {
  const E = createEngine({ store: mem(), session: mem(), rpc: () => ({}), kdfIterations: 1000 }); await E.importVault(PHRASE, PW);
  assert.equal((await E.swapQuote(ETH)).code, 'NO_BRIDGE'); assert.ok(E.listChains().every(c => !c.bridge));
});
