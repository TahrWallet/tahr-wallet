// Bridge for web3 sites: page (provider.js) <-> service worker. Isolated world. Registered by bg.js only on sites the owner connected.
// Passes plain JSON only. The service worker takes the page origin from Chrome, not from here, and decides which methods exist.
(function () {
  'use strict';
  if (window.__tahrDapp) return; window.__tahrDapp = true;
  var CH = 'tahr-eth-v1', MAX = 512 * 1024, port = null, inflight = new Set();
  function post(o) { o.ch = CH; o.dir = 'in'; window.postMessage(o, location.origin); }
  function fail(id, code, message) { post({ id: id, r: { error: { code: code, message: message } } }); }
  function getPort() {
    if (port) return port;
    port = chrome.runtime.connect({ name: 'tm-dapp' });
    port.onMessage.addListener(function (m) { if (!m || typeof m.id !== 'number') return; inflight.delete(m.id); post({ id: m.id, r: m.r }); });
    port.onDisconnect.addListener(function () { port = null; inflight.forEach(function (id) { fail(id, 4900, 'Tahr Wallet restarted. Try again.'); }); inflight.clear(); });
    return port;
  }
  chrome.runtime.onMessage.addListener(function (m, s) { if (s && s.id === chrome.runtime.id && !s.tab && m && m.tahrDapp) post({ ev: m.tahrDapp }); });
  window.addEventListener('message', function (e) {
    if (e.source !== window || !e.data || e.data.ch !== CH || e.data.dir !== 'out' || typeof e.data.id !== 'number') return;
    var id = e.data.id, params;
    try { var j = JSON.stringify(e.data.params == null ? [] : e.data.params); if (j.length > MAX) { fail(id, -32602, 'The request is too long.'); return; } params = JSON.parse(j); } catch (x) { fail(id, -32602, 'The request is not plain data.'); return; }
    try { inflight.add(id); getPort().postMessage({ id: id, method: String(e.data.method), params: params }); }
    catch (x) { inflight.delete(id); port = null; fail(id, 4900, 'Tahr Wallet is not reachable. Reload the page.'); }
  });
})();
