// Well-known contracts that ask for access to tokens. Used for two things only: where to look for access the owner gave, and a readable name.
// A name here is not a recommendation. Checked on every listed network by tools/check-spenders.mjs (code is there, the contract answers as itself).
const MAIN = ['ethereum', 'base', 'arbitrum', 'optimism', 'polygon', 'bnb', 'avalanche'];
export const SPENDERS = [
  { name: 'Permit2 (Uniswap and others)', address: '0x000000000022D473030F116dDEE9F6B43aC78BA3', call: 'DOMAIN_SEPARATOR()', chains: [...MAIN, 'linea', 'monad', 'arc', 'robinhood', 'hyperevm', 'megaeth', 'sei'] },
  { name: 'Permit2 (Uniswap and others)', address: '0x0000000000225e31D15943971F47aD3022F714Fa', call: 'DOMAIN_SEPARATOR()', chains: ['zksync'] },
  { name: 'Uniswap v3', address: '0xE592427A0AEce92De3Edee1F18E0157C05861564', call: 'factory()', chains: ['ethereum', 'arbitrum', 'optimism', 'polygon'] },
  { name: 'Uniswap v2', address: '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D', call: 'factory()', chains: ['ethereum'] },
  { name: '1inch v6', address: '0x111111125421cA6dc452d289314280a0f8842A65', call: 'eip712Domain()', chains: [...MAIN, 'linea', 'monad', 'robinhood'] },
  { name: '1inch v5', address: '0x1111111254EEB25477B68fb85Ed929f73A960582', call: 'owner()', chains: MAIN },
  { name: 'CoW Swap', address: '0xC92E8bdf79f0507f65a392b0ab4667716BFE0110', call: null, chains: ['ethereum', 'base', 'arbitrum', 'polygon', 'bnb', 'avalanche', 'linea'] },
  { name: '0x', address: '0xDef1C0ded9bec7F1a1670819833240f027b25EfF', call: 'owner()', chains: ['ethereum', 'base', 'arbitrum', 'polygon', 'bnb', 'avalanche'] },
  { name: 'OpenSea', address: '0x1E0049783F008A0085193E00003D00cd54003c71', call: null, chains: MAIN },
  { name: 'PancakeSwap', address: '0x13f4EA83D0bd40E75C8222255bc855a974568Dd4', call: 'factoryV2()', chains: ['ethereum', 'bnb'] },
  { name: 'PancakeSwap v2', address: '0x10ED43C718714eb63d5aA57B78B54704E256024E', call: 'factory()', chains: ['bnb'] },
  { name: 'Aave v3', address: '0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2', call: 'ADDRESSES_PROVIDER()', chains: ['ethereum'] },
  { name: 'Aave v3', address: '0x794a61358D6845594F94dc1DB02A252b5b4814aD', call: 'ADDRESSES_PROVIDER()', chains: ['arbitrum', 'optimism', 'polygon', 'avalanche'] },
  { name: 'Aave v3', address: '0xA238Dd80C259a72e81d7e4664a9801593F98d1c5', call: 'ADDRESSES_PROVIDER()', chains: ['base'] },
  { name: 'Aave v3', address: '0x6807dc923806fE8Fd134338EABCA509979a7e0cB', call: 'ADDRESSES_PROVIDER()', chains: ['bnb'] }
];
export const spendersOn = id => SPENDERS.filter(s => s.chains.includes(id)).map(s => ({ name: s.name, address: s.address }));
