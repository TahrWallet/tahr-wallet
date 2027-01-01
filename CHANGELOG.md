# Changelog

Versions follow [semantic versioning](https://semver.org). The zip of each version is on the [Releases](https://github.com/TahrWallet/tahr-wallet/releases) page.

## 0.7.0 (2027-01-01)

### Added
- Solana web3 sites through the [Wallet Standard](https://github.com/wallet-standard/wallet-standard): connect, sign a message, sign a transaction, sign and send. A connected site gets your Solana address only after you allow it in a separate request.
- Before you confirm a Solana transaction the network runs it without sending, and the wallet shows what leaves your account and what comes. It warns when a transaction gives another address access to your tokens or takes over an account.
- Bytes of a transaction sent for signing as a "message" are refused.
- Send to `.eth` names on EVM networks. The full address is always shown next to the name. A name that points to a contract on Ethereum is refused on other networks, because that address may belong to nobody there.

## 0.6.1 (2026-12-29)

### Fixed
- A new wallet no longer offers test coins. The empty home screen says the wallet is empty and shows Receive. Get test ETH appears only after you pick Base Sepolia or Sepolia.
- Send and Swap open on a mainnet by default. They used to open on a test network while the wallet was empty.

## 0.6.0 (2026-12-29)

### Added
- Menu, Token access: which contracts may take your tokens, how much, and a Revoke button with the network fee shown first.
- The list covers 17 networks: the tokens Tahr lists against well-known contracts, everything approved in Tahr, and any contract address you add. Access given in another wallet to a little-known contract is not found until you add its address, and the screen says so.
- A network that did not answer in full is named on the screen, so a missing answer is never shown as "no access".
- Support email in Menu, Support.
- `extension/tools/check-spenders.mjs` checks the built-in contract list on chain.

### Changed
- The local fork test can run in two halves side by side.

## 0.5.1 (2026-12-29)

### Added
- Preview of a contract call from a site: what you pay and what you get, as the network expects it right now. Tokens Tahr does not know are marked. Not available on Avalanche, Sei and zkSync Era, where public nodes do not support it.
- A note when nothing comes back to the account in a transaction.
- A test that sends real contract calls on a local fork of Base: `extension/test/e2e-dapp-fork.cjs`.

### Changed
- viem 2.58.16.

### Fixed
- The install picture no longer names an old version of the zip.

## 0.5.0 (2026-12-28)

### Added
- A row above the menu with the icon and domain of the open site and a Connect button.
- An Ethereum provider for web3 sites (EIP-1193, announced by EIP-6963). It exists only on sites the owner connected.
- Review of every signature and transaction a site asks for: known calls in words, the fee, the account and the network.
- Warnings for unlimited token access, permits, sign-in messages for another domain, hidden characters and unreadable messages.
- Manage: change the account or network for a site, or disconnect it.
- Optional permissions `tabs` and `favicon`, asked for only when the owner turns the row on.
- [docs/WEB3-SITES.md](docs/WEB3-SITES.md).

## 0.4.1 (2026-12-28)

First public version.

- Self-custody wallet for 19 networks from one recovery phrase.
- Five checks before every agent payment: on/off, allowed list, price check, spending limits, owner approval.
- Swaps inside 7 networks and between 13.
- Plans, orders and a journal for every agent.
- `window.tahr`: the API for connecting your own agent.
