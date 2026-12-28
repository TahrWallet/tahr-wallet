# Security model

What Tahr Wallet protects, against whom, and what it does **not** protect. This is the maintainers' own analysis.

> [!WARNING]
> A mainnet transaction cannot be undone. Use test networks or small amounts first.

<p align="center"><img src="images/diagram-keys.png" alt="Key lifecycle: encrypted at rest, plain only in session memory while unlocked" width="100%"></p>

<p align="center"><img src="images/diagram-send-outcome.png" alt="Every send is tied to its hash: sent, not sent, unknown" width="100%"></p>

## Assets

1. The recovery phrase and the private keys derived from it (EVM, Bitcoin, Solana, Tron, Stellar).
2. The owner's funds on every network.
3. The rails: an agent must not spend or trade outside them.
4. Privacy: which addresses belong to the owner, what agents do.

## Key storage

| State | Where the secret is | Notes |
|---|---|---|
| At rest | `chrome.storage.local`: vault ciphertext only | BIP-39 phrase sealed with PBKDF2-SHA256 (600 000 iterations, 16-byte salt) → AES-GCM-256 (12-byte IV). Password minimum 8 characters, never stored. |
| Unlocked | `chrome.storage.session` + service-worker memory | Access level `TRUSTED_CONTEXTS`: extension pages only, not content scripts or sites. Wiped on *Lock*, auto-lock (5 / 15 / 30 / 60 min, default 15; agent requests do not extend it) and browser close. A restarted service worker restores the session from there; nothing is written to disk. |
| Trading session ("Run without me") | `chrome.storage.session` + memory: a **lease** with private keys of covered accounts only | Started only with the password; **no phrase, no password** in the lease; hard cap 72 h; ends on time, *End*, *Stop all agents*, when nothing covered runs, or on browser close. Only already approved plans and orders are executed, through all rails. Details: [TRADING.md](TRADING.md#trading-session-run-without-me). |
| Non-EVM keys | derived on demand from the unlocked seed | Only addresses are stored. Before signing, the engine derives the key again and checks its address equals the stored account address (`BAD_VAULT` otherwise). |
| Chat history | `chrome.storage.local`, encrypted | Key = HKDF-SHA256 from the unlocked phrase; unreadable while locked. |

Showing the phrase and removing the wallet require the password; *Erase* requires typing `ERASE`. Wrong passwords: 5 free tries, then a pause from 30 s doubling up to 15 min, persisted across restarts; checks are serialized.

## Signing

- **EVM.** Before every signature the engine checks `eth_chainId` of the RPC (`RPC_CHAIN` on mismatch, nothing sent); EIP-155 chain id is in every signed transaction. One money action at a time (`BUSY`); quotes are single-use and short-lived. Swaps are simulated right before signing; token approvals are for the exact amount only.
- **Bitcoin.** BIP143 sighash for P2WPKH, own UTXOs only (confirmed), RBF on, dust to fee. Recipient checked (bech32/bech32m/base58check).
- **Solana.** Transaction built locally; recipient checked (32-byte base58; a token account instead of a wallet is refused; off-curve addresses warned).
- **Tron.** `raw_data` is built locally, then **decoded back from protobuf and checked** (owner, recipient, amount, contract, fee limit, expiry) before signing; a mismatch is `REJECTED`, nothing signed.
- **Stellar.** XDR envelope built locally and checked (source, single operation, destination, amount, type) before signing; network id in the signature payload; timebounds 5 minutes.
- Every recipient is checked by its network's rules; an address of another family gets a plain refusal.

## Site connection model

- **No static content scripts.** `window.tahr` exists only on origins the owner connected with *Connect this site*, under an optional host permission for exactly that origin (Chrome's prompt). Disconnecting, killing the agent or rejecting the connection unregisters the bridge and removes the permission.
- The page talks only to a fixed list of 14 `tahr_*` methods through `content.js`; keys and signing stay in the service worker.
- The **origin comes from Chrome** (`sender.origin`), not from the page. One origin = one agent; a site sees only its own agent, requests, plans, orders and report.
- 30 requests per minute per site; agent requests never extend auto-lock; `LOCKED` when locked.
- **Web3 sites** (`window.ethereum`, EIP-6963) are a separate permission with its own scripts, on origins the owner connected from the site bar. No signature or transaction happens without the owner's click on a review of that exact request. See [WEB3-SITES.md](WEB3-SITES.md).
- The service worker accepts panel commands only from the extension's own pages and only for an explicit method allow-list.

## Chat data flow

The store build has no chat server: every answer is made on the device. A build made with `CHAT_PROXY` answers the quick buttons, the guide and refusal explanations on the device; for other questions the panel sends a **summary** to the chat server, which holds the model API key (the extension never does). Before the first message the chat shows what is sent, with **Continue**; nothing is sent until the owner presses it. Addresses, transaction hashes and sites are not sent; EVM addresses and `0x` 64-hex strings in typed text are replaced; text that looks like a recovery phrase is neither sent nor stored. The model can return only text, *views* (drawn from local data and re-validated) and *proposal cards*; every action needs the owner's click and runs through the same engine methods and guards as the UI. *Offline only* sends nothing. Privacy policy: https://tahr.ink/privacy.

## Adversaries and defences

| Adversary | Goal | Defence |
|---|---|---|
| **Any web page** | read keys, sign, trigger payments | No provider on sites the owner did not connect. On an agent site only the 14-method bridge; on a web3 site reads, and requests that wait for the owner. Origin from Chrome. |
| **A connected web3 site that turned bad** | get an approval or a transfer signed | Each request is decoded and named; unlimited approvals, permits, collection-wide access, unreadable messages and sign-ins for another domain are called out; the network's own simulation must pass. The owner can still confirm a harmful request. |
| **A connected agent site** | spend or trade more, elsewhere, or as another agent | All rails checked in the engine before signing; refusals are whole; lines rechecked on approval; plan budgets are hard caps; drawdown stop; one origin = one agent; rate limit. |
| **A malicious or broken RPC node** | make the wallet sign for another chain, lie about state | `eth_chainId` check before signing; chain id in signature; fallback node; Tron / Stellar transactions verified locally before signing; node errors map to explicit codes, never to a silent retry with different data. A lying node can still show wrong balances or history. |
| **Price / swap manipulation** | sandwich, drain via a skewed pool | Verified Uniswap v3 contracts only; `minOut` enforced on-chain; simulation before signing; exact-amount approvals; pool price checked against DefiLlama (`PRICE_DEVIATION`); sanity bands on derived prices. |
| **Tampered route between networks** | the route service returns another recipient, contract or amount | Contract pinned per network; recipient, destination network, coins, amount, minimum and value are read from the answer and its calldata and compared with the request before signing; exact-amount approval; simulation; a loss above 20% by the wallet's own prices is blocked. Not covered: the bridge itself failing or being hacked, and the last swap on the destination network, where another coin may arrive |
| **Someone at the unlocked computer** | send funds, read the phrase | Auto-lock; password for the phrase, removal and trading sessions; *Stop all agents*. An unlocked wallet is, by design, usable by whoever is at the keyboard. |
| **Password guessing on a copied profile** | decrypt the vault offline | PBKDF2 600 000 + AES-GCM. A weak password remains weak. |
| **Chat model or chat server** | trigger actions, learn addresses | Proposal cards only; owner click required; no addresses, hashes or sites in the summary. |
| **Supply chain** | malicious dependency | Few runtime deps (viem, @noble/curves, @noble/hashes, @scure/base, @scure/bip32, @scure/bip39, qrcode-generator), exact versions in `package-lock.json`; no remote code; build rejects `eval` / `new Function` / remote scripts and any host outside the list. |

## Out of scope / not protected

- **Phishing that convinces the owner** to connect a hostile site, raise rails, approve a payment or plan, or type the recovery phrase somewhere. The wallet shows the real origin and the amounts; the decision is the owner's.
- **A compromised browser, OS or Chrome profile** (malware, keyloggers, extensions with broad permissions), including malware that reads browser memory during an unlocked wallet or a trading session.
- **Memory hygiene.** Keys are JavaScript strings; "wiping" drops references, it does not overwrite bytes.
- **Correctness of the agent's intent.** Rails limit how much, where and how fast; they cannot tell whether a trade is wise. No returns are promised.
- **Public node privacy.** Each network's node sees your address, requests and IP. Bitcoin change goes back to the same address, which links payments.
- **Background execution guarantees.** Plans, orders and trading sessions need Chrome running and the computer awake.
- **Mainnet risk.**

## Invariants the tests check

- The phrase is never on disk in plain text; locking wipes session memory; the trading lease never contains the phrase.
- Every signed transaction has the expected signer, chain id, recipient, amount and calldata (decoded in unit tests); published BIP84, SLIP-0010, SEP-0005, BIP143 vectors pass.
- A quote is used once; two concurrent money actions → one `BUSY`.
- A request above the threshold sends nothing until approved; an expired request never sends.
- `tahr_check` and chat dry runs leave storage byte-for-byte unchanged.
- A site cannot see or act on another site's agent, requests, plans or orders.
- Amounts are exact decimals (no floating-point dust in base units).
