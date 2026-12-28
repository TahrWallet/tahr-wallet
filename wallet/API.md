# Tahr Wallet: mock API (`window.TahrWalletAPI`), DEMO only

No network, no keys, no money. Sample prices. Every screen must say DEMO. Not financial advice.
`node test-wallet.js` -> 67 checks (swap math, conservation, double-action guard, bridge, transfer, agents and rails).
`TahrWalletAPI.create({latency:0, now, seed, timelockSec, bridgeSpeed})` makes an isolated instance (tests).
Shapes follow the EngineDex server (`BridgeQuote`, `BridgeOption`, transfer options) so a real adapter can replace this file.

## Session
| Method | Returns |
|---|---|
| `getState()` | `{locked, mode:'calm'\|'volatile', activeWalletId, demo:true, agentsRunning}` |
| `unlock(pin)` / `lock()` | demo: any PIN of 4+ chars; nothing is stored |
| `setMode(m)` `setActiveWallet(id)` `reset()` | demo controls |
| events `on(ev, fn)` | `state`, `activity`, `bridge`, `agent`, `approval` |

## Accounts and balances
`listWallets()` `createWallet(name)` `listChains()` `listTokens(chain, query)` `getBalances(walletId)` `getPortfolio()` `getActivity(limit)`

ui5: `listTokens` and `getBalances` rows carry `change24h` (sample % for 24 h). The UI prefers `getPrices()` when the backend has it (extension); a token with `priceUsd: 0` shows «—», never $0.00.

Token page: `getPriceChart({ chain, symbol, range })`, range `1D | 1W | 1M | 3M | 1Y | All` → `{ ok, points: [[tsMs, usd], ...], from, to, source, stale? }` or `{ ok:false, code, message }` (`TESTNET`, `NO_CHART`, `RPC`). The mock returns a deterministic sample curve (`source: 'demo'`); the extension asks DefiLlama `/chart` with the coin id only. A backend without the method: the page hides the chart.

## Swap / bridge / transfer
| Method | Returns |
|---|---|
| `swapQuote({walletId?, chain, from, to, amount, slippageBps?})` | `{id, rate, receive, receiveMin, receiveUsd, priceImpactPct, fee:{protocolUsd,gasUsd,totalUsd}, route[], ttlSec, needsApproval, warnings[], errors[]}` |
| `swapQuote` errors | `NO_ROUTE` with `reason: 'no_pool'` (demo: ETH ↔ USDT on Ethereum and Arbitrum) or `'liquidity'` (ARB/OP/POL above $50k); the UI shows a red «Quote unavailable» |
| `swapExecute(quoteId)` | `{ok, hash, sent, received}` or `SLIPPAGE`, `QUOTE_EXPIRED`, `FUNDS`, `BUSY` |
| `bridgeCompare({fromChain,toChain,asset,toAsset?,amount})` | `[ {key,name,quote:BridgeQuote,error,best?,fastest?} ]` x3 |
| `bridgeExecute(quoteId)` / `bridgeStatus(id)` / `listBridges()` | `pending` -> `done` (credits the destination once) |
| `transferQuote({walletId?,chain,asset,to,amount})` / `transferExecute(quoteId)` | address check, keeps native for fees |

## Agents and rails (Tahr Wallet's own layer)
| Method | Meaning |
|---|---|
| `listAgents()` `createAgent({name, dailyLine, approveAbove?, chains[], allowlist[{chain,address,label}]})` `updateAgent(id, p)` `addAllowed(id, item)` | agent with a daily line in USD |
| `pauseAgent(id)` `resumeAgent(id)` `killAgent(id)` `resetDay()` | `<switch>` |
| `agentPropose({agentId,type:'pay',chain,asset,amount,to,source,what})` | `{ok, verdict:'allowed'\|'refused'\|'needs_approval', rail, code, message, receipt?, approvalId?, expiresAt?}` |
| `listApprovals()` `approve(id)` `cancel(id)` | time-lock 10 s; no answer = expired = not sent |
| `listReceipts(agentId?)` | demo-signed receipts |
| `startAgents(everyMs)` `stopAgents()` | scripted agent traffic for the demo screen |

Rail order and codes: `<switch>` KILLED/PAUSED -> `<chart>` NOT_ALLOWED / UNKNOWN_ADDRESS -> `<sounding>` NO_SOURCE -> `<buoy>` LINE_REACHED (whole payment refused, never cut) -> `<lighthouse>` NEEDS_APPROVAL (above `approveAbove`).

Errors: `{ok:false, code, message}`: `LOCKED`, `BAD_ARG`, `FUNDS`, `BUSY`, `SLIPPAGE`, `QUOTE_EXPIRED`, `NOT_PENDING`, `LINE_REACHED`, `PAUSED`.
Names and labels are plain text: the UI must escape them.
