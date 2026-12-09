# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/0xD4nz/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/0xD4nz/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it reads a sealed DefiLlama snapshot of every protocol,
works out which ones still record no token, and ranks them by what their
launch would be worth — then hands in a web dashboard that shows the board, a
detail view for each protocol and the steps to farm it.

Entry for the make.fun bounty
[token-radar-01](https://make.fun/bounty/token-radar-01)
("Build the best token launch radar"). If you enter make.fun yourself, my
referral code is `5c9d4ha9`.

## What it does

- Reads `snapshot.json` — the frozen DefiLlama protocol index (758 protocols,
  fetched 2026-11-14). No network, no live prices, no hand-picked names.
- Ranks all **198 rankable pre-token protocols**: the 40-protocol watchlist
  (TVL ≥ $50M, no token, not wrapped / staked / bridged) plus every other
  pre-token protocol below the floor. Live-token protocols are kept apart and
  shown at their market values.
- Prices each launch with model **radar-2** (`lib/model.ts`): TVL × a
  category multiple calibrated from the snapshot itself (median market-cap /
  TVL of live-token protocols in that category; global median 0.246 over 119
  comparables) × a growth multiplier (7-day TVL change, clamped) × a maturity
  multiplier (age with no token) × a chain-breadth multiplier (up to 1.20x).
- Gives every protocol a 6-step farm plan with a cost and a time for each
  step, derived from its category, main chain, TVL tier and age.
- Writes a static, no-network dashboard (`dashboard/`) that renders the
  board, filters it by search / category / chain / watchlist-only, sorts it,
  opens a detail view per protocol with the full model breakdown and its
  comparables, and shows the live-token tab the board is priced from.

## Run it

Requires Node.js 22.18 or later. No dependencies to install.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input snapshot.json
```

That writes `out/board.json` (the ranked board), `out/data.js` (the
dashboard's data), `out/dashboard/` and `out/screenshots/`, and
`out/dossier.json` (the summary the judge reads, built with the vendored
`vendor/makefun-board.ts`).

## Layout

- `main.ts` — entrypoint: snapshot in, board + dashboard + dossier out.
- `lib/model.ts` — the radar-2 model, the calibration, the farm plans.
- `dashboard/` — the static page: `index.html`, `app.js`, `app.css`,
  `METHOD.md` (the model in prose).
- `screenshots/` — the board, a protocol detail view, a filtered view.
- `vendor/makefun-board.ts` — make.fun's dossier library, as shipped in the kit.
- `snapshot.json` — the sealed input this entry was built against (read-only
  copy; the grader mounts its own at `/input/snapshot.json`).

## Caveats

Implied value is an estimate built from one snapshot, not a price and not a
promise that a token launches, that an airdrop happens, or that any position
pays. Farm only with money you can lose, and only through the protocol's own
published pages.

## License

MIT — see [LICENSE](LICENSE).
