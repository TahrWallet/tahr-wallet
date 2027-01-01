# Web3 sites: Ethereum and Solana

Tahr works on ordinary web3 sites with a standard provider: [EIP-1193](https://eips.ethereum.org/EIPS/eip-1193), announced by [EIP-6963](https://eips.ethereum.org/EIPS/eip-6963) as `Tahr Wallet`, rdns `ink.tahr`. A site that lists wallets by EIP-6963 needs no extra code.

## Connecting

1. The owner opens the site. The wallet shows its icon and domain in a row above the navigation. For this row Chrome asks once for the optional `tabs` and `favicon` permissions.
2. The owner presses **Connect**, picks an account and allows the site in Chrome's prompt.
3. The provider appears on that origin without a reload. A site that looks for wallets only while loading needs one reload.
4. **Manage** changes the account or network, or disconnects the site. Disconnect removes the script and the Chrome permission.

Before step 2 the page has no provider, so Tahr is not in the site's wallet list yet. This is on purpose: sites cannot find out that you use Tahr. `window.ethereum` is set only when no other wallet took it.

## Methods

| Methods | Answer |
|---|---|
| `eth_requestAccounts`, `eth_accounts`, `eth_chainId`, `net_version`, `wallet_getPermissions`, `wallet_requestPermissions` | At once: the one account and network the owner chose |
| `wallet_switchEthereumChain`, `wallet_addEthereumChain` | At once for networks Tahr supports, `4902` for others |
| Read calls (`eth_call`, `eth_getBalance`, `eth_getLogs` and others) | From the wallet's public node, up to 600 a minute |
| `personal_sign`, `eth_signTypedData_v4`, `eth_sendTransaction` | Wait for the owner. Rejected or closed: `4001` |
| `eth_sign`, `eth_signTransaction`, contract creation, batches | `4200`, not supported |
| `wallet_revokePermissions` | Disconnects the site |

Events: `connect`, `accountsChanged`, `chainChanged`.

## What the owner sees

- The domain, taken from Chrome and not from the page, the account and the network.
- Known calls in words: a transfer, access to a token, access to a whole collection. For any other contract call the node plays the transaction without sending it (`eth_simulateV1`) and the wallet shows what you pay and what you get. It is an estimate: the result can differ, and a contract can behave differently later. Avalanche, Sei and zkSync Era have no preview, there the call is shown as unknown.
- Warnings for unlimited access, permits, a sign-in for another domain, hidden characters and unreadable messages.
- The fee computed by the wallet. Gas, fee and nonce values from the site are ignored.

A transaction that the network says would fail cannot be confirmed. A review is good for 60 seconds, and only what it showed is signed. A request ends when its page closes or after 10 minutes.

Agent limits do not apply here: these are the owner's own actions, confirmed one by one.

## Solana

On the same connected sites the wallet registers as `Tahr Wallet` through the [Wallet Standard](https://github.com/wallet-standard/wallet-standard). There is no `window.solana`: a site that looks only for that object will not list Tahr.

| Feature | Answer |
|---|---|
| `standard:connect` | Waits for the owner: the Solana address is a separate permission. With `silent: true` it returns no account until the owner has allowed it |
| `standard:disconnect` | Takes the Solana permission back. The Ethereum side stays connected |
| `standard:events` | `change` with the new accounts |
| `solana:signMessage` | Waits for the owner. Bytes that are a transaction are refused |
| `solana:signTransaction`, `solana:signAndSendTransaction` | Waits for the owner. Legacy and version 0 transactions, `solana:mainnet` only. Several inputs are asked one by one |

The wallet runs each transaction with `simulateTransaction` and compares your accounts before and after: SOL and tokens that leave and arrive, new delegates, a changed token account owner, a changed close authority, and an account handed to a program. Accounts from address lookup tables are included. It is an estimate: the result can differ when the transaction lands. Staking changes are named but not explained. A transaction the network expects to fail cannot be sent from the wallet. If a site asks only for a signature, the wallet warns and leaves the decision to the owner.

Accounts imported with a private key have no Solana address and cannot connect on Solana.
