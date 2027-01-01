<a href="https://tahr.ink"><img src="docs/images/hero.png" width="100%" alt="Tahr Wallet. Let your agents spend. Never past your line."></a>

<p align="center"><a href="https://tahr.ink"><b>Website</b></a> · <a href="https://chromewebstore.google.com/detail/tahr-wallet/gemhljakelcfjnphekekfmnoomjhodil"><b>Add to Chrome</b></a> · <a href="docs/AGENT-API.md"><b>Agent API</b></a> · <a href="SECURITY.md"><b>Security</b></a> · <a href="https://x.com/tahrwallet">X</a> · <a href="https://t.me/tahrink">Telegram</a> · <a href="https://www.youtube.com/@tahrink">YouTube</a> · <a href="mailto:support@tahr.ink">support@tahr.ink</a></p>

Tahr is a self-custody wallet that lives in your browser. An agent on a site you connected can ask for a payment, a swap or a plan. The wallet checks every request against your limits before it signs anything. The agent never holds a key.

## How the engine works

<p align="center"><img src="docs/images/engine.gif" width="100%" alt="Three agent payments: 12 dollars passes all five rails and is paid, 45 dollars is refused at the limits rail, 25 dollars waits for the owner and is paid after approval."></p>

<p align="center"><img src="docs/images/rails.png" width="100%" alt="The five rails in order: on/off, allowed list, price check, spending limits, asks you. Each has its refusal codes."></p>

<details>
<summary>The same as text</summary>

| | Rail | Question | Main answers |
|---|---|---|---|
| 1 | On/off (`switch`) | May the agent act right now? | `PAUSED` `OUTSIDE_HOURS` `EXPIRED` `COOLDOWN` |
| 2 | Allowed list (`chart`) | Is this network, address and coin allowed? | `UNKNOWN_ADDRESS` `NOT_ALLOWED` `TOKEN_NOT_ALLOWED` |
| 3 | Price check (`sounding`) | Is there a price source and a sane quote? | `NO_SOURCE` `NO_QUOTE` `PRICE_DEVIATION` |
| 4 | Spending limits (`buoy`) | Does it stay under every line you set? | `PER_TX_LIMIT` `LINE_REACHED` `WEEK_LINE_REACHED` |
| 5 | Asks you (`lighthouse`) | Is it above your mark? | `NEEDS_APPROVAL` |

</details>

Every rule, formula and code: [docs/RAILS.md](docs/RAILS.md).

## Inside the wallet

<p align="center"><img src="docs/images/screens.png" width="100%" alt="Four wallet screens: home with one balance, agents with their limits, requests waiting for approval, swap between networks."></p>

<sub>Balances and names on the screens are illustrative.</sub>

## Seven transactions on Ethereum

The engine ran on Ethereum mainnet on 8 and 9 December 2026, inside our earlier wallet. Each strip opens its transaction.

<a href="https://etherscan.io/tx/0x8bbabbe530d0e69cfb393038adf601f4780b4a912c7ae6f14f2cd2a6cc929d26"><img src="docs/images/tx-01.png" width="100%" alt="Swap 0.0025 ETH to 3.567529 USDC. Open the transaction on Etherscan."></a>
<a href="https://etherscan.io/tx/0x9da5235a0f2acfbfc32d301eeb7467858eb7ad7d89fe494c66bcb75408cbaeca"><img src="docs/images/tx-02.png" width="100%" alt="Pay 0.5 USDC. Open the transaction on Etherscan."></a>
<a href="https://etherscan.io/tx/0xc514233d06e4e9bdf1c239ab71c254ef62bd3c5cbed810bf6dc14c51725a3651"><img src="docs/images/tx-03.png" width="100%" alt="Pay 0.9 USDC, approved by the owner. Open the transaction on Etherscan."></a>
<a href="https://etherscan.io/tx/0x3b23c33046974feee0851b5cd26c23a8d6b25965fe278a68860f587353434e9b"><img src="docs/images/tx-04.png" width="100%" alt="Pay 0.05 USDC. Open the transaction on Etherscan."></a>
<a href="https://etherscan.io/tx/0x51e52e45bedb13f2e914458c21a681ffd926e2f3d6416b2b9d57a1f8ad8d89df"><img src="docs/images/tx-05.png" width="100%" alt="Pay 0.22 USDC, approved by the owner. Open the transaction on Etherscan."></a>
<a href="https://etherscan.io/tx/0x79678e3ad37026a68535199add5acc71b9a159b019eab20bd86b19e968fb0ef7"><img src="docs/images/tx-06.png" width="100%" alt="Agent swaps 0.05 USDC to 0.0000349 ETH. Open the transaction on Etherscan."></a>
<a href="https://etherscan.io/tx/0x0ade79f458f44c237bc806a5a2fa2d8c3712053454e0e73b7f4770a4bc0ce77c"><img src="docs/images/tx-07.png" width="100%" alt="A plan buys 0.0000209 ETH for 0.03 USDC. Open the transaction on Etherscan."></a>

## Networks

<p align="center"><img src="docs/images/networks.png" width="100%" alt="19 networks and what works on each: send, swap, swap to another network, agent payments."></p>

<details>
<summary>The same as text</summary>

| | Networks |
|---|---|
| Send and receive | all 19: Ethereum, Base, Arbitrum, OP, Polygon, Avalanche, BNB Chain, Linea, zkSync Era, Monad, HyperEVM, MegaETH, Robinhood Chain, Arc, Sei, Bitcoin, Solana, Tron, Stellar |
| Swap inside the network | Ethereum, Base, Arbitrum, OP, Polygon, Avalanche, BNB Chain |
| Swap to another network | the same seven and Linea, zkSync Era, Monad, HyperEVM, MegaETH, Robinhood Chain |
| Agent payments in USDC | Ethereum, Base, Arbitrum, OP, Polygon, Avalanche, Linea, zkSync Era, Monad, HyperEVM, Arc, Sei |

</details>

Nodes, tokens and fees: [docs/NETWORKS.md](docs/NETWORKS.md).

## The limits, checked

A test agent took version 0.6.1 through 25 steps in the browser. Payments over the limit per payment, day, week and month were refused. [Steps, answers and a recording](docs/agent-limits/README.md).

## Install

**[Add to Chrome](https://chromewebstore.google.com/detail/tahr-wallet/gemhljakelcfjnphekekfmnoomjhodil)** from the Chrome Web Store. It also installs in Edge and Brave, and updates itself.

### Install from the zip

Use this if you want a version from [Releases](https://github.com/TahrWallet/tahr-wallet/releases) before it reaches the store.

<p align="center"><img src="docs/images/install.png" width="100%" alt="Four steps: download the zip, open the extensions page, switch on developer mode, press Load unpacked."></p>

1. Download `tahr-wallet-<version>.zip` from [Releases](https://github.com/TahrWallet/tahr-wallet/releases) and unpack it into a folder that will stay where it is.
2. Open `chrome://extensions`, `edge://extensions` or `brave://extensions`.
3. Switch on **Developer mode**.
4. Press **Load unpacked** and choose the folder with `manifest.json` in it.

Version 0.7.0 opens in Chrome, Edge and Brave 159. It needs Chromium 116 or newer. Firefox and Safari are not supported.

> [!IMPORTANT]
> Write down the recovery phrase before you add funds. The browser ties the wallet to the folder: if you move or delete it, the wallet opens empty and only the phrase brings it back. To update, replace the files in the same folder and press the reload button on the extensions page.

> [!NOTE]
> A mainnet transaction cannot be undone, and there has been no external audit. Start small.

## Use it on web3 sites

1. Press **Turn on** in the row above the menu. Chrome asks once.
2. Open a site. The row shows its icon and domain. Press **Connect** and allow the site.
3. On the site, press its own Connect button and choose **Tahr Wallet**.

On a Solana site the wallet asks once more before it shows your Solana address.

Every signature and transaction then opens in the wallet, in plain words, and waits for you. Methods and limits: [docs/WEB3-SITES.md](docs/WEB3-SITES.md).

## Connect your agent

The wallet appears only on sites the owner connected.

```js
await window.tahr.request({ method: 'tahr_connect', params: { name: 'Shopping bot', reason: 'Buys GPU hours' } });

const answer = await window.tahr.request({
  method: 'tahr_propose',
  params: { chain: 'base', asset: 'USDC', amount: 12, to: seller, source: 'price feed', what: 'GPU hour' }
});

answer.verdict // 'allowed' | 'refused' | 'needs_approval'
```

An agent can read its limits. It has no method to change them. All methods: [docs/AGENT-API.md](docs/AGENT-API.md). A page to start from: [agent.html](extension/examples/agent.html).

## Where the key lives

<p align="center"><img src="docs/images/diagram-keys.png" width="100%" alt="The phrase is encrypted on disk, readable only in session memory while unlocked, and signs on the device."></p>

What is protected and what is not: [docs/SECURITY-MODEL.md](docs/SECURITY-MODEL.md).

## Build it yourself

Node 20.6 or newer.

```bash
cd extension
npm ci
npm run build            # extension/dist, ready for Load unpacked
npm test                 # unit tests
npm run check-release    # builds the release in a temp folder and inspects it
npm run pack             # release/tahr-wallet-<version>.zip
```

The development build has a button that skips the recovery phrase; the release does not. The zip is built with fixed dates, so the same source and dependencies give the same file. By default there is no server: the assistant answers on the device. To use your own [assistant server](server/chat-proxy), build with `CHAT_PROXY=https://your-server npm run pack`.

| Folder | Inside |
|---|---|
| [`extension/src/core`](extension/src/core) | keys, networks, signing, limits, plans |
| [`extension/src`](extension/src) | service worker, side panel, the `window.tahr` bridge |
| [`wallet`](wallet) | the interface |
| [`server/chat-proxy`](server/chat-proxy) | optional assistant server |
| [`docs`](docs) | [limits](docs/RAILS.md), [plans and orders](docs/TRADING.md), [networks](docs/NETWORKS.md), [web3 sites](docs/WEB3-SITES.md), [security model](docs/SECURITY-MODEL.md) |

What changed in each version: [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE) for the code. The Tahr name and the goat logo are not covered by it. Network and token logos belong to their owners; sources are in `extension/static/logos/SOURCES.md`.
