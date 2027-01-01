// Providers for web3 sites: Ethereum (EIP-1193, announced by EIP-6963) and Solana (Wallet Standard). Runs in the page world, only on sites the owner connected.
// No keys and no decisions here: every request goes to the service worker, and each signature waits for the owner in the wallet.
/* global __ICON__ */
(function () {
  'use strict';
  if (window.__tahrProvider) return;
  Object.defineProperty(window, '__tahrProvider', { value: true });
  var CH = 'tahr-eth-v1', n = 0, pending = new Map(), subs = {}, st = { accounts: null, chainId: null };
  function rpcError(e) { var x = new Error((e && e.message) || 'Request failed.'); x.code = e && typeof e.code === 'number' ? e.code : -32603; if (e && e.data !== undefined) x.data = e.data; return x; }
  function emit(ev, d) { (subs[ev] || []).slice().forEach(function (f) { try { f.call(provider, d); } catch (e) { setTimeout(function () { throw e; }); } }); }
  function setAccounts(a) { var old = st.accounts; st.accounts = a; if (old && old.join() !== a.join()) emit('accountsChanged', a.slice()); }
  function setChain(id) { var old = st.chainId; st.chainId = id; if (old && old !== id) { emit('chainChanged', id); emit('networkChanged', String(parseInt(id, 16))); } else if (!old) emit('connect', { chainId: id }); }
  window.addEventListener('message', function (e) {
    if (e.source !== window || !e.data || e.data.ch !== CH || e.data.dir !== 'in') return;
    var d = e.data;
    if (d.ev) { if (d.ev.chainId) setChain(d.ev.chainId); if (Array.isArray(d.ev.accounts)) setAccounts(d.ev.accounts); if (d.ev.sol !== undefined) solSet(d.ev.sol, true); return; }
    var p = pending.get(d.id); if (!p) return; pending.delete(d.id);
    var r = d.r || {}; if (r.error) { p.no(rpcError(r.error)); return; }
    if (p.m === 'eth_requestAccounts' || p.m === 'eth_accounts') setAccounts(r.result); else if (p.m === 'eth_chainId') setChain(r.result);
    p.ok(r.result === undefined ? null : r.result);
  });
  function ask(method, params) {
    return new Promise(function (ok, no) { var id = ++n; pending.set(id, { ok: ok, no: no, m: method }); window.postMessage({ ch: CH, dir: 'out', id: id, method: method, params: params == null ? [] : params }, location.origin); });
  }
  function request(a) {
    if (!a || typeof a !== 'object' || typeof a.method !== 'string' || !a.method) return Promise.reject(rpcError({ code: -32602, message: 'request needs { method, params }.' }));
    return ask(a.method, a.params).catch(function (e) { if (a.method === 'eth_accounts' && e.code === 4100) { setAccounts([]); return []; } throw e; });
  }
  function legacy(payload, cb) {
    var p = request(payload).then(function (r) { return { id: payload.id, jsonrpc: '2.0', result: r }; });
    if (typeof cb !== 'function') return p;
    p.then(function (r) { cb(null, r); }, function (e) { cb(e, { id: payload.id, jsonrpc: '2.0', error: { code: e.code, message: e.message } }); });
  }
  function on(ev, f) { if (typeof f === 'function') (subs[ev] = subs[ev] || []).push(f); return provider; }
  function off(ev, f) { subs[ev] = (subs[ev] || []).filter(function (x) { return x !== f && x.f !== f; }); return provider; }
  var provider = {
    isTahr: true, request: request, on: on, addListener: on, removeListener: off, off: off,
    once: function (ev, f) { function g(d) { off(ev, g); f.call(provider, d); } g.f = f; return on(ev, g); },
    removeAllListeners: function (ev) { if (ev) delete subs[ev]; else subs = {}; return provider; },
    isConnected: function () { return true; }, enable: function () { return request({ method: 'eth_requestAccounts' }); }, sendAsync: legacy,
    send: function (a, b) { return typeof a === 'string' ? request({ method: a, params: b }) : legacy(a, b); }
  };
  Object.defineProperties(provider, { chainId: { get: function () { return st.chainId; }, enumerable: true }, selectedAddress: { get: function () { return (st.accounts && st.accounts[0]) || null; }, enumerable: true },
    networkVersion: { get: function () { return st.chainId ? String(parseInt(st.chainId, 16)) : null; }, enumerable: true } });
  Object.freeze(provider);
  var uuid = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, function (c) { return (+c ^ (Math.random() * 16 >> (+c / 4))).toString(16); });
  var detail = Object.freeze({ info: Object.freeze({ uuid: uuid, name: 'Tahr Wallet', icon: __ICON__, rdns: 'ink.tahr' }), provider: provider });
  function announce() { window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: detail })); }
  window.addEventListener('eip6963:requestProvider', announce);
  // window.ethereum only when no other wallet took it; a wallet that loads later may still take it, both stay in the site's wallet list
  if (!window.ethereum) { try { window.ethereum = provider; window.dispatchEvent(new Event('ethereum#initialized')); } catch (e) { /* taken */ } }
  // ---------- Solana: Wallet Standard. The site gets the address only from connect(), after the owner allowed it in the wallet. ----------
  var SOL = ['solana:mainnet'], SF = ['solana:signAndSendTransaction', 'solana:signTransaction', 'solana:signMessage'], solOn = [], solAccs = [];
  function b64(u) { var s = ''; u = u instanceof Uint8Array ? u : new Uint8Array(u); for (var i = 0; i < u.length; i += 4096) s += String.fromCharCode.apply(null, u.subarray(i, i + 4096)); return btoa(s); }
  function un64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  function solSet(a, onlyIfOn) {
    if (onlyIfOn && !solAccs.length) return; if ((a ? a.address : '') === (solAccs[0] ? solAccs[0].address : '')) return;
    solAccs = Object.freeze(a ? [Object.freeze({ address: a.address, publicKey: un64(a.key), chains: SOL, features: SF })] : []);
    solOn.slice().forEach(function (f) { try { f({ accounts: solAccs }); } catch (e) { setTimeout(function () { throw e; }); } });
  }
  // inputs are asked one after another: each one gets its own review in the wallet
  function each(inputs, f) { return Array.prototype.reduce.call(inputs, function (p, x) { return p.then(function (out) { return f(x).then(function (r) { out.push(r); return out; }); }); }, Promise.resolve([])); }
  function solTx(method, x) { return ask(method, { address: x.account && x.account.address, tx: b64(x.transaction), chain: x.chain }); }
  var solFeatures = {
    'standard:connect': { version: '1.0.0', connect: function (o) { return ask('sol_connect', { silent: !!(o && o.silent) }).then(function (a) { solSet(a); return { accounts: solAccs }; }); } },
    'standard:disconnect': { version: '1.0.0', disconnect: function () { return ask('sol_disconnect').catch(function () { /* already off */ }).then(function () { solSet(null); }); } },
    'standard:events': { version: '1.0.0', on: function (ev, f) { if (ev !== 'change' || typeof f !== 'function') return function () {}; solOn.push(f); return function () { solOn = solOn.filter(function (x) { return x !== f; }); }; } },
    'solana:signAndSendTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signAndSendTransaction: function () { return each(arguments, function (x) { return solTx('sol_sendTransaction', x).then(function (r) { return { signature: un64(r.signature) }; }); }); } },
    'solana:signTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signTransaction: function () { return each(arguments, function (x) { return solTx('sol_signTransaction', x).then(function (r) { return { signedTransaction: un64(r.tx) }; }); }); } },
    'solana:signMessage': { version: '1.0.0', signMessage: function () { return each(arguments, function (x) { var m = new Uint8Array(x.message); return ask('sol_signMessage', { address: x.account && x.account.address, message: b64(m) }).then(function (r) { return { signedMessage: m, signature: un64(r.signature) }; }); }); } }
  };
  Object.keys(solFeatures).forEach(function (k) { Object.freeze(solFeatures[k]); });
  var solWallet = Object.freeze({ version: '1.0.0', name: 'Tahr Wallet', icon: __ICON__, chains: Object.freeze(SOL), features: Object.freeze(solFeatures), get accounts() { return solAccs; } });
  function solRegister(api) { api.register(solWallet); }
  window.addEventListener('wallet-standard:app-ready', function (e) { try { solRegister(e.detail); } catch (x) { /* not a Wallet Standard app */ } });
  try { window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: solRegister })); } catch (e) { /* */ }
  function sync() { ask('eth_chainId').then(function () { return ask('eth_accounts'); }).catch(function (e) { if (e.code === 4100) setAccounts([]); }); }
  announce(); sync();
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') sync(); });
})();
