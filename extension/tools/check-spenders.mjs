// Live check of src/core/spenders.js: every contract has code on its networks and answers its own method.  node tools/check-spenders.mjs
import { keccak256, toHex } from 'viem';
import { CHAINS, chainById } from '../src/core/chains.js';
import { SPENDERS } from '../src/core/spenders.js';
const call = async (c, method, params) => { let last; for (const u of [c.rpc, ...c.rpcFallback, c.rpc]) try { const j = await (await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(9000) })).json(); if (j.error) throw new Error(j.error.message); return j.result; } catch (e) { last = e; } throw last; };
let bad = 0, n = 0;
await Promise.all(CHAINS.map(async c => { for (const s of SPENDERS.filter(x => x.chains.includes(c.id))) { n++; try {
  const code = await call(c, 'eth_getCode', [s.address, 'latest']); if (!code || code.length < 10) throw new Error('no code');
  if (s.call) { const r = await call(c, 'eth_call', [{ to: s.address, data: keccak256(toHex(s.call)).slice(0, 10) }, 'latest']); if (!r || r.length < 66 || /^0x0+$/.test(r)) throw new Error('no answer to ' + s.call); }
} catch (e) { bad++; console.log('FAIL', c.id, s.name, s.address, e.message.slice(0, 80)); } } }));
const lost = SPENDERS.flatMap(s => s.chains.filter(id => !chainById(id))); if (lost.length) { bad++; console.log('unknown networks', lost); }
console.log(`${n - bad} of ${n} ok`); process.exit(bad ? 1 : 0);
