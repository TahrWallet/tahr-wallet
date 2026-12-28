// Swaps between networks through LI.FI (li.quest, no key, no account): the service finds a route (a bridge, with swaps on either side when needed)
// and returns ONE transaction for the source network. The wallet treats that answer as untrusted and signs only what it has checked itself:
//   - the transaction and the approval go to the LI.FI contract pinned below, nowhere else;
//   - the calldata starts with LI.FI's BridgeData struct: the receiver there must be this very account and the destination network the chosen one;
//   - the coins and the amount in the answer are the ones the user asked for; the approval is for exactly that amount;
//   - what arrives is compared with the wallet's own prices (engine.js), not with the service's.
// What cannot be checked before signing: that the bridge behind the route delivers. LI.FI and that bridge are trusted for this.
import { decodeAbiParameters, getAddress } from 'viem';

export const LIFI_ORIGIN = 'https://li.quest';
export const BRIDGE_TTL = 60;                                             // seconds a quote may be signed; keyless limit is 75 quotes per 2 hours, so no auto-refresh
const NATIVE = '0x0000000000000000000000000000000000000000';
const D = '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE';
// LI.FI contract per network (li.quest/v1/chains, checked on chain by tools/check-bridge.mjs, 2026-12-25).
// Not here on purpose: Sei (needs a linked Sei address), Arc (native USDC with two decimal forms), test networks (LI.FI has none), and
// Bitcoin / Solana / Tron / Stellar: there the receiver is not readable in the transaction, so the wallet could not check it.
export const BRIDGE = {
  ethereum: D, base: D, arbitrum: D, optimism: D, polygon: D, bnb: D, avalanche: D,
  linea: '0xDE1E598b81620773454588B85D6b5D4eEC32573e', zksync: '0x341e94069f53234fE6DabeF707aD424830525715',
  monad: '0x026F252016A7C47CDEf1F05a3Fc9E20C92a49C37', megaeth: '0x026F252016A7C47CDEf1F05a3Fc9E20C92a49C37',
  robinhood: '0xB477751B76CF82d00a686A1232f5fCD772414Af3', hyperevm: '0x0a0758d937d1059c356D4714e57F5df0239bce1A'
};
export const BRIDGE_DATA = [{ type: 'tuple', components: [['bytes32', 'transactionId'], ['string', 'bridge'], ['string', 'integrator'], ['address', 'referrer'], ['address', 'sendingAssetId'],
  ['address', 'receiver'], ['uint256', 'minAmount'], ['uint256', 'destinationChainId'], ['bool', 'hasSourceSwaps'], ['bool', 'hasDestinationCall']].map(([type, name]) => ({ type, name })) }];

const low = x => String(x == null ? '' : x).toLowerCase();
export const lifiToken = t => (t.native ? NATIVE : t.address);
const uint = x => { const s = String(x == null ? '' : x); if (!/^(0x[0-9a-f]{1,64}|\d{1,78})$/i.test(s)) throw new Error('bad number'); return BigInt(s); };
const plain = (x, n) => String(x == null ? '' : x).replace(/[^\w .+-]/g, '').slice(0, n);

export function quoteUrl({ from, to, F, T, raw, address, slippageBps }) {
  const q = { fromChain: from.chainId, toChain: to.chainId, fromToken: lifiToken(F), toToken: lifiToken(T), fromAmount: raw.toString(), fromAddress: address, toAddress: address,
    slippage: String(slippageBps / 10000), order: 'FASTEST' };
  return LIFI_ORIGIN + '/v1/quote?' + new URLSearchParams(q);
}
export const statusUrl = (from, to, hash) => LIFI_ORIGIN + '/v1/status?' + new URLSearchParams({ txHash: hash, fromChain: from.chainId, toChain: to.chainId });

// the service's answer -> what the wallet may sign, or an error. Throws on the first mismatch: nothing is signed then.
export function checkQuote(j, { from, to, F, T, raw, address, slippageBps, pin }) {
  const no = why => { throw Object.assign(new Error('The route did not pass the wallet’s check (' + why + '). Nothing was signed.'), { code: 'BAD_ROUTE' }); };
  const a = (j && j.action) || {}, e = (j && j.estimate) || {}, x = (j && j.transactionRequest) || {};
  if (!pin) no('network');
  let send, out, min, value, gas;
  try { send = uint(a.fromAmount); out = uint(e.toAmount); min = uint(e.toAmountMin); value = uint(x.value == null ? 0 : x.value); gas = uint(x.gasLimit == null ? 0 : x.gasLimit); } catch (z) { no('numbers'); }
  if (Number(a.fromChainId) !== from.chainId || Number(a.toChainId) !== to.chainId || Number(x.chainId) !== from.chainId) no('network');
  if (low(a.fromToken && a.fromToken.address) !== low(lifiToken(F)) || low(a.toToken && a.toToken.address) !== low(lifiToken(T))) no('coin');
  if (Number(a.toToken.decimals) !== T.decimals || Number(a.fromToken.decimals) !== F.decimals) no('decimals');
  if (send !== raw) no('amount');
  if (low(x.to) !== low(pin) || (!F.native && low(e.approvalAddress) !== low(pin))) no('contract');
  const extra = value - (F.native ? raw : 0n); if (extra < 0n) no('value');       // some bridges take their fee in the network coin on top of the amount
  if (!(min > 0n) || min > out) no('minimum');
  if (min * 10000n < out * BigInt(10000 - slippageBps - 100)) no('slippage');
  if (typeof x.data !== 'string' || !/^0x[0-9a-f]{8}(?:[0-9a-f]{2})+$/i.test(x.data) || x.data.length > 200000) no('data');
  let b; try { [b] = decodeAbiParameters(BRIDGE_DATA, '0x' + x.data.slice(10)); } catch (z) { no('data'); }
  if (getAddress(b.receiver) !== getAddress(address)) no('receiver');
  if (b.destinationChainId !== BigInt(to.chainId)) no('destination');
  const sec = Number(e.executionDuration);
  return { to: getAddress(pin), data: x.data, value, extra, gas: gas > 0n && gas < 20000000n ? gas : 700000n, out, min,
    tool: plain((j.toolDetails && j.toolDetails.name) || j.tool || b.bridge, 32) || 'bridge', seconds: Number.isFinite(sec) && sec > 0 ? Math.min(sec, 86400) : null,
    feePct: (Array.isArray(e.feeCosts) ? e.feeCosts : []).filter(f => f && f.included !== false).reduce((s, f) => s + (Number(f.percentage) || 0), 0) * 100 };
}

// /v1/status -> { st: 'pending' | 'done' | 'other' | 'refunded' | 'failed', hash, amount: bigint|null, token: address|null, chainId }
export function readStatus(j) {
  const s = String((j && j.status) || ''), sub = String((j && j.substatus) || ''), r = (j && j.receiving) || {};
  const hash = /^0x[0-9a-f]{64}$/i.test(String(r.txHash)) ? r.txHash : null;
  let amount = null; try { amount = uint(r.amount); } catch (e) { /* not known yet */ }
  const o = { st: 'pending', hash, amount, token: r.token && r.token.address ? String(r.token.address) : null, decimals: r.token && Number.isInteger(r.token.decimals) ? r.token.decimals : null, symbol: r.token ? plain(r.token.symbol, 12) : null, chainId: Number(r.chainId) || null };
  if (s === 'DONE') o.st = sub === 'REFUNDED' ? 'refunded' : sub === 'PARTIAL' ? 'other' : 'done';
  else if (s === 'FAILED' && !/REFUND/.test(sub)) o.st = 'failed';        // a refund still to come stays pending
  return o;
}
