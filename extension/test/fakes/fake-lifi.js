// TESTS AND DEMO ONLY: li.quest answers from memory, in the real shape (/v1/quote, /v1/status). Prices are SAMPLES. No network.
import { encodeAbiParameters, decodeAbiParameters, parseUnits, keccak256 } from 'viem';
import { CHAINS, TOKENS } from '../../src/core/chains.js';
import { BRIDGE, BRIDGE_DATA, lifiToken } from '../../src/core/bridge.js';
export const FAKE_PIN = BRIDGE.base, NATIVE = '0x0000000000000000000000000000000000000000';
const USD = { ETH: 3100, WETH: 3100, BNB: 600, POL: 0.2, MON: 0.05, AVAX: 20, HYPE: 30, LINK: 14, UNI: 7.5, AAVE: 160, WBTC: 95000 };
export function readBridgeData(data) { return decodeAbiParameters(BRIDGE_DATA, '0x' + String(data).slice(10))[0]; }
// o.txData(chainId, hash) -> calldata of a mined source transaction, or null; o.credit(chain, token, address, amount) when the coins arrive
export function createFakeLifi(o = {}) {
  const pins = { 'base-sepolia': FAKE_PIN, sepolia: FAKE_PIN }, routes = {}, st = { calls: [], quotes: 0, mode: null, crossMs: o.crossMs == null ? 6000 : o.crossMs, tamper: null };
  const all = { ...BRIDGE, ...pins }, seen = {};
  const reply = (status, j) => ({ ok: status < 400, status, text: async () => JSON.stringify(j) });
  const tok = (c, a) => TOKENS[c.id].find(t => lifiToken(t).toLowerCase() === String(a).toLowerCase());
  const usd = t => USD[t.symbol] || (t.usd || /^(USD|DAI)/.test(t.symbol) ? 1 : 0), show = (t, c) => ({ address: lifiToken(t), chainId: c.chainId, symbol: t.symbol, decimals: t.decimals });
  st.fetch = async url => {
    st.calls.push(String(url)); const u = new URL(String(url)), q = Object.fromEntries(u.searchParams);
    const from = CHAINS.find(c => c.chainId === Number(q.fromChain)), to = CHAINS.find(c => c.chainId === Number(q.toChain));
    if (st.mode === 'rate') return reply(429, { message: 'rate limit' });
    if (st.mode === 'down') throw new TypeError('fetch failed');
    if (u.pathname === '/v1/quote') {
      const F = tok(from, q.fromToken), T = tok(to, q.toToken); if (!F || !T || !usd(F) || !usd(T) || st.mode === 'none') return reply(404, { message: 'No available quotes for the requested transfer' });
      const n = Number(q.fromAmount) / 10 ** F.decimals, got = Math.max(0, n * usd(F) * 0.997 - 0.05) / usd(T);
      if (!(got > 0)) return reply(404, { message: 'No available quotes for the requested transfer' });
      const out = parseUnits(got.toFixed(Math.min(T.decimals, 9)), T.decimals), id = keccak256(new TextEncoder().encode('route' + (++st.quotes) + Math.random()));
      routes[id] = { from, to, T, F, out, got, address: q.toAddress };
      const j = { tool: 'across', toolDetails: { key: 'across', name: 'Across' }, action: { fromToken: show(F, from), toToken: show(T, to), fromAmount: q.fromAmount, fromChainId: from.chainId, toChainId: to.chainId, fromAddress: q.fromAddress, toAddress: q.toAddress },
        estimate: { approvalAddress: all[from.id], fromAmount: q.fromAmount, toAmount: out.toString(), toAmountMin: (out * 995n / 1000n).toString(), executionDuration: 8, feeCosts: [{ name: 'LIFI Fixed Fee', percentage: '0.0025', included: true }] },
        transactionRequest: { from: q.fromAddress, to: all[from.id], chainId: from.chainId, value: '0x' + (F.native ? BigInt(q.fromAmount) : 0n).toString(16), gasLimit: '0x493e0',
          data: '0xdeadbeef' + encodeAbiParameters(BRIDGE_DATA, [{ transactionId: id, bridge: 'across', integrator: 'demo', referrer: NATIVE, sendingAssetId: lifiToken(F), receiver: q.toAddress, minAmount: BigInt(q.fromAmount), destinationChainId: BigInt(to.chainId), hasSourceSwaps: false, hasDestinationCall: false }]).slice(2) } };
      return reply(200, st.tamper ? st.tamper(j) || j : j);
    }
    if (u.pathname === '/v1/status') {
      const d = o.txData ? await o.txData(from, q.txHash) : null, r = d && routes[readBridgeData(d).transactionId];
      if (!r) return reply(404, { status: 'NOT_FOUND' });
      const s = seen[q.txHash] || (seen[q.txHash] = { at: Date.now() });
      if (Date.now() - s.at < st.crossMs) return reply(200, { status: 'PENDING', substatus: 'WAIT_DESTINATION_TRANSACTION' });
      const back = st.mode === 'refund', c = back ? r.from : r.to, t = back ? r.F : r.T, got = back ? r.got * 0 + 1 : r.got;
      if (!s.paid) { s.paid = true; if (o.credit) o.credit(c.id, t.symbol, r.address, got.toFixed(Math.min(t.decimals, 9))); }
      return reply(200, { status: st.mode === 'fail' ? 'FAILED' : 'DONE', substatus: back ? 'REFUNDED' : 'COMPLETED', receiving: { chainId: c.chainId, txHash: keccak256(new TextEncoder().encode('in' + q.txHash)), amount: back ? parseUnits('1', t.decimals).toString() : r.out.toString(), token: show(t, c) } });
    }
    return reply(404, {});
  };
  st.pins = pins; return st;
}
