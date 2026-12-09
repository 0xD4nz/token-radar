# Token Radar — how the board is built (model radar-2)

Snapshot: DefiLlama `https://api.llama.fi/protocols`, fetched 2026-11-14
(`as_of` 2026-11-14). 758 protocols at or above $5M TVL. Nothing in this
dashboard comes from anywhere else: no live prices, no hand-picked names.

## What counts as pre-token

A protocol records no token when its snapshot entry has no market cap, no
CoinGecko id and no symbol. Of the 758 protocols, 342 are pre-token. The
board ranks the 198 that are rankable: not a centralised exchange, bridge or
staking product by category (128 out), not a wrapped / staked product by name
(5 more out), not an exchange's product by name, and not a versioned pool (a
name ending in V2, v2, 2.0 and the like — 11 more out). A version is a pool
of a protocol that already has a token, and a wrapped or staked product of a
token that already trades is not a token that does not exist yet: WBTC is
Bitcoin on Ethereum, Binance staked ETH is ETH in Binance's staking product.

The watchlist is the floor, never the ceiling: the 40 pre-token protocols at
or above the $50,000,000 floor, after the wrapped / staked / bridged
exclusions. The board covers all 40, then every other rankable pre-token
protocol below the floor. Live-token protocols (top 24 by market cap) are
shown on their own tab, priced by the market, never by the model.

## The value model

```
implied = round( tvl_usd x multiple(category)
               x (1 + clamp(change_7d, -60, 120) / 100 x 0.5)
               x (0.6 + min(age_days, 1095) / 1095 x 0.4)
               x (1 + 0.04 x min(chains - 1, 5)) )
```

`multiple(category)` is the median market-cap / TVL of the live-token
protocols in that category, measured from this snapshot at run time
(`calibrate()` in `lib/model.ts`). A category with fewer than 5 comparables
falls back to the global median. On this snapshot: 119 comparables, global
median 0.246, p25 0.048, p75 1.115. Category medians on this snapshot include
Lending 0.132 (15 comps), Dexs 0.342 (11), Yield 0.191 (10), RWA 0.275 (9),
Basis Trading 0.654 (7). The multiple is what the market already pays per
dollar of TVL for tokens that trade — a launch is priced the way the market
prices launches, not by a number chosen by hand.

The other three multipliers: growth rewards 7-day momentum (clamped so one
week cannot dominate); maturity rewards protocols that survived up to three
years with no token (0.6x at day zero, 1.0x at three years; an unlisted age
uses 365 days); chain breadth adds up to 20% for TVL spread over five or
more chains, because single-chain TVL is one bridge away from disappearing.

No protocol name is special-cased. The same function scores every row, and
the page recomputes each row it shows and checks it against `board.json`.

## Farm plans

Six steps per protocol, derived from its own record — category, main chain,
TVL tier and age — never from a hand-written list of names. Capital is
$50 / $100 / $150 / $250 by TVL tier; the hold is 30 / 45 / 60 days by age;
gas is about $0.50 a transaction on an L2 and about $4 on an L1. Every step
states its cost and its time. Total cash outlay is the capital plus roughly
$10–$15 of gas over the hold. The plan never asks anyone to pay to claim:
claim only from the link the protocol itself publishes.

## What this is not

Implied value is an estimate built from one snapshot, not a price and not a
promise that a token launches, that an airdrop happens, or that any position
pays. A protocol can run for years with no token, and a launch can be worth
far less than its TVL suggests. Farm only with money you can lose, and only
through the protocol's own published pages.
