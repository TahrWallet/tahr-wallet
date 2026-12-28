<p align="center"><img src="brand/mark.svg" width="96" alt=""></p>
<h1 align="center">Tahr Wallet</h1>
<p align="center"><b>A self-custody wallet that lets AI agents spend, and tells them no.</b><br><a href="https://tahr.ink">tahr.ink</a> · <a href="docs/AGENT-API.md">Agent API</a> · <a href="https://tahr.ink/privacy">Privacy</a> · <a href="SECURITY.md">Security</a></p>

Tahr is a Chrome extension (Manifest V3). You hold the keys. An agent on a website you connected can ask for a payment, a swap or a plan, and the wallet checks each request before it signs anything.

> A transaction on a mainnet cannot be undone. There has been no external audit. Start small.

## Five checks

| Check | What it asks | Code in the API |
|---|---|---|
| On/off | Is the agent active, within its hours and access time? | `switch` |
| Allowed list | Is this network and address allowed? | `chart` |
| Price check | Is there a price source? | `sounding` |
| Spending limits | Is it inside the per-payment, day, week and month limits? | `buoy` |
| Asks you | Is it above the threshold where the owner decides? | `lighthouse` |

A request that fails one is refused with a code, and nothing is sent. Details: [docs/RAILS.md](docs/RAILS.md).

## Build and run

Node 20.6 or newer.

```bash
cd extension
npm ci
npm run build
```

Open `chrome://extensions`, turn on Developer mode, press **Load unpacked** and choose `extension/dist`. The development build has a button that skips the recovery phrase; the release build does not.

```bash
npm test                 # unit tests
npm run check-release    # builds the release in a temp folder and inspects it
npm run pack             # release/tahr-wallet-<version>.zip
```

The zip is built with fixed dates, so the same source and dependencies give the same file.

By default the package has no server: the assistant answers on the device. To use your own assistant server ([server/chat-proxy](server/chat-proxy)), build with `CHAT_PROXY=https://your-server npm run pack`.

## Connect an agent

The wallet appears only on sites the owner connected.

```js
const r = await window.tahr.request({ method: 'tahr_connect', params: { name: 'Shopping bot', reason: 'buys data' } });
const p = await window.tahr.request({ method: 'tahr_propose', params: {
  chain: 'base-sepolia', asset: 'USDC', amount: 2, to: '0x…', source: 'price feed', what: 'dataset' } });
// p.verdict: 'allowed' | 'refused' | 'needs_approval'
```

All methods: [docs/AGENT-API.md](docs/AGENT-API.md). Example page: [extension/examples/agent.html](extension/examples/agent.html).

## What is where

| Folder | Content |
|---|---|
| `extension/src/core` | keys, networks, signing, limits, plans |
| `extension/src` | service worker, side panel, the `window.tahr` bridge |
| `wallet` | the interface |
| `server/chat-proxy` | optional assistant server |
| `docs` | [limits](docs/RAILS.md), [plans and orders](docs/TRADING.md), [networks](docs/NETWORKS.md), [security model](docs/SECURITY-MODEL.md) |

## License

[MIT](LICENSE) for the code. The Tahr name and the goat logo are not covered by it. Network and token logos belong to their owners; sources are in `extension/static/logos/SOURCES.md`.
