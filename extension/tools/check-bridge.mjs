// Live, read only: the pinned LI.FI contracts match li.quest and have code, and real quotes pass the wallet's own check and a node simulation.
// Nothing is signed or sent. Uses about 8 of the 75 keyless quotes per 2 hours.   node tools/check-bridge.mjs
import { createPublicClient, http, parseEther, parseUnits, encodeAbiParameters, keccak256, toHex } from 'viem';
import { chainById, findToken } from '../src/core/chains.js';
import { BRIDGE, LIFI_ORIGIN, quoteUrl, checkQuote } from '../src/core/bridge.js';
const ME = '0x28C6c06298d514Db089934071355E5743bf21d60', to = { signal: AbortSignal.timeout(50000) }, bad = [];
const live = (await (await fetch(LIFI_ORIGIN + '/v1/chains', to)).json()).chains;
const pc = c => createPublicClient({ transport: http(c.rpcFallback[0], { timeout: 15000 }) });
const slot = (a, s) => keccak256(encodeAbiParameters([{ type: 'address' }, { type: 'bytes32' }], [a, s]));
await Promise.all(Object.entries(BRIDGE).map(async ([id, pin]) => {
  const c = chainById(id), l = live.find(x => x.id === c.chainId); let code; for (const u of [c.rpc, ...c.rpcFallback]) { try { code = await createPublicClient({ transport: http(u) }).getCode({ address: pin }); if (code) break; } catch (e) { /* next node */ } }
  const ok = l && l.diamondAddress.toLowerCase() === pin.toLowerCase() && code && code.length > 100; if (!ok) bad.push(id); console.log(ok ? 'ok ' : 'BAD', id, pin);
}));
const ROUTES = [['base', 'ETH', 'arbitrum', 'USDC', '0.02'], ['base', 'USDC', 'arbitrum', 'USDC', '30', [9, 10]], ['arbitrum', 'ETH', 'base', 'ETH', '0.02'], ['ethereum', 'ETH', 'arbitrum', 'ARB', '0.05'], ['base', 'USDC', 'bnb', 'BNB', '30', [9, 10]],
  ['bnb', 'BNB', 'polygon', 'POL', '0.05'], ['linea', 'ETH', 'optimism', 'USDC', '0.02'], ['avalanche', 'AVAX', 'base', 'ETH', '2']];
await Promise.all(ROUTES.map(async ([a, f, b, t, n, slots]) => {
  const from = chainById(a), dst = chainById(b), F = findToken(a, f), T = findToken(b, t), raw = parseUnits(n, F.decimals), ask = { from, to: dst, F, T, raw, address: ME, slippageBps: 50, pin: BRIDGE[a] }, name = f + ' ' + a + ' -> ' + t + ' ' + b;
  try {
    const r = await fetch(quoteUrl(ask), to), j = await r.json(); if (!r.ok) throw new Error(r.status + ' ' + j.message);
    const x = checkQuote(j, ask), stateOverride = [{ address: ME, balance: parseEther('1000') }];
    if (slots) { const h = n => toHex(n, { size: 32 }); stateOverride.push({ address: F.address, stateDiff: [{ slot: slot(ME, h(slots[0])), value: h(raw * 10n) }, { slot: slot(BRIDGE[a], slot(ME, h(slots[1]))), value: h(raw) }] }); }
    let sim; try { await pc(from).call({ account: ME, to: x.to, data: x.data, value: x.value, stateOverride }); sim = 'simulated ok'; } catch (e) { sim = 'SIMULATION: ' + String(e.details || e.shortMessage).slice(0, 110); bad.push(name); }
    console.log(name, '|', x.tool, '|', n, '->', Number(x.out) / 10 ** T.decimals, '|', x.seconds + 's | fee', x.feePct.toFixed(2) + '% | extra', String(x.extra), '|', sim);
  } catch (e) { bad.push(name); console.log(name, '| FAILED', e.message); }
}));
console.log(bad.length ? 'problems: ' + bad.join(', ') : 'all ok'); process.exit(bad.length ? 1 : 0);
