// window.tahr: provider for AI agent pages. Runs in the page world (MAIN world); no keys and no engine here:
// a request goes via window.postMessage to the extension content script, and from there to the service worker.
//   await window.tahr.request({ method: 'tahr_connect', params: { name, reason } })
// Methods: tahr_connect, tahr_info, tahr_propose, tahr_swap, tahr_check, tahr_status, tahr_disconnect,
// tahr_plan, tahr_plans, tahr_plan_cancel, tahr_order, tahr_orders, tahr_order_cancel, tahr_report, tahr_x402 (see docs/AGENT-API.md).
(function () {
  'use strict';
  if (window.tahr) return;
  var CH = 'tahr-v1', n = 0, pending = new Map();
  window.addEventListener('message', function (e) {
    if (e.source !== window || !e.data || e.data.ch !== CH || e.data.dir !== 'in') return;
    var p = pending.get(e.data.id); if (p) { pending.delete(e.data.id); p(e.data.r); }
  });
  function request(args) {
    args = args || {};
    return new Promise(function (resolve) {
      var id = ++n; pending.set(id, resolve);
      window.postMessage({ ch: CH, dir: 'out', id: id, method: String(args.method || ''), params: args.params || {} }, location.origin);
    });
  }
  var provider = Object.freeze({ isTahr: true, version: '1', request: request });
  Object.defineProperty(window, 'tahr', { value: provider, writable: false, configurable: false, enumerable: true });
  window.dispatchEvent(new Event('tahr#initialized'));
})();
