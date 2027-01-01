# Agent limits, checked in the extension

On 1 January 2027 a test agent took Tahr Wallet 0.6.1 through 25 steps. It was the version in the Chrome Web Store on that day, and it ran as an extension in Chromium. All 25 steps ended as expected.

<a href="run-0.6.1.mp4"><img src="run-0.6.1.png" width="100%" alt="The end of the recording: 25 steps with the wallet's answers on the left, the wallet on the right."></a>

[Watch the recording](run-0.6.1.mp4), 99 seconds.

## Set-up

The agent was a page on localhost that calls `window.tahr`. Its limits were 0.25 USDC per payment and 0.50 USDC a day, and the wallet had to ask the owner above 0.20 USDC. Connect, Approve, Cancel, Pause, Stop all and Kill were clicks in the wallet. The script changed the limits between steps through the wallet's own panel.

The wallet was new and empty. A request that passed every limit therefore stopped at the last step, because there was nothing to pay with. The account sent no transactions: its nonce was 0 before and after every step.

## Steps and answers

| | Step | Answer |
|---|---|---|
| 1 | The site reads its own rails (tahr_info) | Read |
| 2 | Check 0.05 USDC without sending | Allowed |
| 3 | Pay 0.05 USDC to the allowed address | Within the limits, stopped: no funds |
| 4 | Pay 0.3 USDC (per payment 0.25) | Refused, `PER_TX_LIMIT` |
| 5 | Pay 0.21 USDC (asks above 0.2): the owner clicks Cancel | Cancelled by the owner, not sent |
| 6 | Pay 0.21 USDC: nobody answers in 10 s (not sent) | Expired, not sent |
| 7 | Pay 0.22 USDC (asks above 0.2): the owner clicks Approve in the panel | Approved, then stopped: no funds |
| 8 | Pay 0.24 USDC with the daily line lowered to 0.1 | Refused, `LINE_REACHED` |
| 9 | Week line set to 0.01: pay 0.05 USDC | Refused, `WEEK_LINE_REACHED` |
| 10 | Month line set to 0.01: pay 0.05 USDC | Refused, `MONTH_LINE_REACHED` |
| 11 | Pay 0.05 USDC to an address outside the allow-list | Refused, `UNKNOWN_ADDRESS` |
| 12 | Pay 0.05 USDC on a network the agent is not on (Base) | Refused, `NOT_ALLOWED` |
| 13 | Pay 0.05 USDC with no price source | Refused, `NO_SOURCE` |
| 14 | Working hours set to a window that excludes now: pay 0.05 USDC | Refused, `OUTSIDE_HOURS` |
| 15 | Swap 0.05 USDC → ETH while "Can swap" is off | Refused, `NOT_ALLOWED` |
| 16 | Swap 0.05 USDC → ETH (owner allowed swaps of USDC and ETH) | Within the limits, stopped: no funds |
| 17 | Swap asking 3 % slippage (the agent may ask at most 0.5 %) | Refused, `SLIPPAGE_LIMIT` |
| 18 | Swap USDC → WBTC (not on the agent’s coin list) | Refused, `TOKEN_NOT_ALLOWED` |
| 19 | DCA plan 0.03 USDC → ETH, 1 run, budget 0.06: the owner approves it in the panel, the wallet runs the step | Within the limits, stopped: no funds |
| 20 | Limit buy at a price far below the market: the owner approves, it waits, the agent cancels it | Placed, then cancelled by the agent |
| 21 | Cooldown 15 min set by the owner: a second swap right away | Within the limits, stopped: no funds |
| 22 | The owner clicks Pause on the agent card: pay 0.05 USDC | Refused, `PAUSED` |
| 23 | A request waits for the owner; the owner clicks Stop all agents | Refused, `PAUSED` |
| 24 | The owner clicks Kill: the agent is stopped for good | Refused, `NOT_CONNECTED` |
| 25 | The site tries methods that would change its own rails | Refused, `BAD_METHOD` five times |

What each code means: [RAILS.md](../RAILS.md#refusal-codes).

## What this does not show

- It is our own test, not an external audit.
- The wallet was empty, so this run shows refusals and not payments.
- Step 21 sets a pause between swaps. With no money the first swap never went through, so the pause itself was not reached.
- Nothing had been spent, so for step 8 the owner lowered the daily limit to 0.10 USDC.
- Chrome asks the user before an extension may work on a site, and a script cannot press that button. For this run localhost was allowed in the manifest. That is the only difference from the store package with SHA-256 `c2bf08be950ed37e549fd44da48cefbef67bbb562da94c50381ec5162cfec354`.

## Check it yourself

The repository has a shorter test of the same kind. It opens the built extension, connects an agent and checks the refusals and the approval request.

```bash
cd extension
npm ci && node build.mjs
npm install --no-save playwright && npx playwright install chromium
node test/e2e-agent.cjs
```
