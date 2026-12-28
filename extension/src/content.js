// Bridge: page (window.tahr) <-> service worker. Isolated world of the content script.
// Passes only known methods and only plain data (JSON). The service worker takes the page origin from Chrome, not from here.
// Registered by bg.js only on sites the owner connected (chrome.scripting); may be injected into an already open tab; a second copy does not start.
(function () {
  'use strict';
  if (window.__tahrBridge) return; window.__tahrBridge = true;            // isolated world: the page cannot see this marker
  var CH = 'tahr-v1', METHODS = ['tahr_connect', 'tahr_info', 'tahr_propose', 'tahr_swap', 'tahr_check', 'tahr_status', 'tahr_disconnect',
    'tahr_plan', 'tahr_plans', 'tahr_plan_cancel', 'tahr_order', 'tahr_orders', 'tahr_order_cancel', 'tahr_report', 'tahr_x402'];
  var port = null, inflight = new Set();
  function reply(id, r) { window.postMessage({ ch: CH, dir: 'in', id: id, r: r }, location.origin); }
  function getPort() {
    if (port) return port;
    port = chrome.runtime.connect({ name: 'tm-page' });
    port.onMessage.addListener(function (m) { if (!m || typeof m.id !== 'number') return; inflight.delete(m.id); reply(m.id, m.r); });
    port.onDisconnect.addListener(function () {
      port = null;
      inflight.forEach(function (id) { reply(id, { ok: false, code: 'UNAVAILABLE', message: 'Tahr Wallet restarted. Try again.' }); }); inflight.clear();
    });
    return port;
  }
  window.addEventListener('message', function (e) {
    if (e.source !== window || !e.data || e.data.ch !== CH || e.data.dir !== 'out') return;
    var id = e.data.id, method = e.data.method;
    if (typeof id !== 'number') return;
    if (METHODS.indexOf(method) < 0) { reply(id, { ok: false, code: 'BAD_METHOD', message: 'Unknown method. Use one of: ' + METHODS.join(', ') }); return; }
    var params;
    try { params = JSON.parse(JSON.stringify(e.data.params || {})); if (typeof params !== 'object' || Array.isArray(params)) params = {}; } catch (x) { params = {}; }
    try { inflight.add(id); getPort().postMessage({ id: id, method: method, params: params }); }
    catch (x) { inflight.delete(id); reply(id, { ok: false, code: 'UNAVAILABLE', message: 'Tahr Wallet is not reachable. Reload the page.' }); }
  });
})();
