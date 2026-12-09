// Token Radar's scoring model, radar-2: a snapshot of the protocol universe goes in,
// a ranked board of pre-token protocols comes out.
//
// Coverage: every slug on the snapshot's watchlist is on the board (the floor), plus
// every other rankable pre-token protocol underneath it — 198 rows on this snapshot.
// A protocol counts as pre-token when its record carries no token at all: no market
// cap, no CoinGecko id, no symbol. Protocols that already trade are set aside and
// shown at the market's own value; they are never scored as if they had no token.
//
// Implied value comes only from the snapshot's own numbers, through four multipliers:
//
//   base        = tvl_usd * multiple(category)
//   multiple    = median market-cap / TVL of the live-token protocols in that category
//                 (needs at least 5 comparables, else the global median across every
//                 live-token protocol). On this snapshot the global median is 0.246
//                 over 119 comparables. The multiple is measured from the snapshot on
//                 every run — calibrate() does it — never written in as a constant,
//                 and the dashboard prints the table it produces.
//   growth      = change_7d clamped to [-60, 120] per cent
//   growthMult  = 1 + (growth / 100) * GROWTH_WEIGHT
//   maturity    = 0.6 + min(age_days, 1095) / 1095 * 0.4   (unknown age: 365 days)
//   chainMult   = 1 + 0.04 * min(chains - 1, 5)           (1.00 one chain, 1.20 five or more)
//   implied     = max(1, round(base * growthMult * maturity * chainMult))
//
// Why these four: the multiple is the price the market already pays per dollar of TVL
// for tokens that trade, so a launch is priced the way the market prices launches;
// growth rewards momentum; maturity rewards protocols old enough to be real; chain
// breadth rewards TVL that is not one bridge failure away from vanishing. No protocol
// name is ever special-cased: one function scores every row.

/** One protocol record from the snapshot: the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  chains: string[];
  category: string | null;
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document, as parseSnapshot() hands it to the model. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's tunable constants; the dashboard prints them and the sandbox may vary them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  chain_step: number;
  chain_cap: number;
  min_category_comps: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5, // growth adds half of the clamped weekly change
  growth_floor: -60, // weekly change is floored here, in per cent
  growth_cap: 120, // and capped here, in per cent
  maturity_floor: 0.6, // a brand-new protocol still keeps this much of its base
  maturity_range: 0.4, // age can add at most this much on top of the floor
  maturity_days: 1095, // three years of age earns the full maturity range
  unknown_age_days: 365, // a protocol with no listing date is treated as one year old
  chain_step: 0.04, // each extra chain adds four per cent
  chain_cap: 5, // at most five extra chains count
  min_category_comps: 5, // a category needs this many comparables to set its own multiple
};

/** The model's version label, named by the dashboard and quoted by the rules. */
export const MODEL_VERSION: string = 'radar-2';

/** How many live-token protocols the dashboard's Live token view shows, by market cap. */
export const LIVE_ROWS: number = 24;

/** One live-token comparable: the market's own price per dollar of TVL. */
export interface Comparable {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  multiple: number;
}

/** What calibrate() measured from the snapshot's live-token protocols. */
export interface Calibration {
  comps: number;
  global_median: number;
  p25: number;
  p75: number;
  by_category: { category: string; comps: number; median: number }[];
}

/** One step of a farm plan: what to do, what it costs, how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: a ranked pre-token protocol with its model breakdown. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    multiple: number;
    multiple_source: string;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    chain_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** A board row in the dashboard's compact form; the page builds the farm plan itself. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  multiple: number;
  multiple_source: string;
  growth_multiplier: number;
  maturity_multiplier: number;
  chain_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  multiple: number | null;
}

/** Everything the dashboard renders: the board, the live set, the calibration, the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  calibration: Calibration;
  watchlist: string[];
  watchlist_size: number;
  board_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Thrown when the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const MS_PER_DAY = 86_400_000;

/** A finite number, or `fallback` when the value is missing or not a number. */
function numOr(value: unknown, fallback: number): number {
  if (typeof value !== 'number') return fallback;
  return Number.isFinite(value) ? value : fallback;
}

/** Whole days from `from` to `to`, never below zero; null when a date is missing or unparsable. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const start = Date.parse(listedAt + 'T00:00:00Z');
  const end = Date.parse(asOf + 'T00:00:00Z');
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  const days = Math.floor((end - start) / MS_PER_DAY);
  return days < 0 ? 0 : days;
}

const roundTo4 = (n: number): number => Math.round(n * 10000) / 10000;

function medianOf(values: number[]): number {
  const ordered = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  if (ordered.length % 2 === 1) return ordered[middle]!;
  return (ordered[middle - 1]! + ordered[middle]!) / 2;
}

/** The live-token protocols with a market cap and a positive TVL: the calibration set. */
export function liveComparables(snapshot: Snapshot): Comparable[] {
  const out: Comparable[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0) continue;
    if (p.tvl_usd <= 0 || p.category === 'CEX') continue;
    out.push({
      slug: p.slug,
      name: p.name,
      category: p.category,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      multiple: p.mcap_usd / p.tvl_usd,
    });
  }
  return out;
}

/**
 * The calibration: the median mcap/TVL over all live-token comparables, and the median
 * per category where a category holds at least MODEL.min_category_comps of them.
 * Measured from the snapshot on every run; nothing in it is a hardcoded number.
 */
export function calibrate(snapshot: Snapshot, model: ModelConstants = MODEL): Calibration {
  const comps = liveComparables(snapshot);
  const multiples = comps.map((c) => c.multiple).sort((a, b) => a - b);
  const perCategory = new Map<string, number[]>();
  for (const c of comps) {
    const key = c.category === null ? 'Uncategorized' : c.category;
    const bucket = perCategory.get(key);
    if (bucket === undefined) perCategory.set(key, [c.multiple]);
    else bucket.push(c.multiple);
  }
  const byCategory = [...perCategory.entries()]
    .filter((entry) => entry[1].length >= model.min_category_comps)
    .map((entry) => ({ category: entry[0], comps: entry[1].length, median: roundTo4(medianOf(entry[1])) }))
    .sort((a, b) => b.comps - a.comps || (a.category < b.category ? -1 : 1));
  const n = multiples.length;
  return {
    comps: n,
    global_median: roundTo4(medianOf(multiples)),
    p25: roundTo4(multiples[Math.floor(n * 0.25)] ?? 0),
    p75: roundTo4(multiples[Math.floor(n * 0.75)] ?? 0),
    by_category: byCategory,
  };
}

/** The multiple one protocol is priced at: its category's median, else the global median. */
export function multipleFor(p: SnapshotProtocol, calibration: Calibration): { multiple: number; source: string } {
  const key = p.category === null ? 'Uncategorized' : p.category;
  const hit = calibration.by_category.find((c) => c.category === key);
  if (hit !== undefined) {
    return { multiple: hit.median, source: key + ' median (' + hit.comps + ' comps)' };
  }
  return { multiple: calibration.global_median, source: 'global median (' + calibration.comps + ' comps)' };
}

/** The four multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  calibration: Calibration,
  model: ModelConstants,
): { implied: number; multiple: number; source: string; growthPct: number; growthMult: number; maturityMult: number; chainMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const priced = multipleFor(protocol, calibration);
  const clampedGrowth = Math.max(model.growth_floor, Math.min(model.growth_cap, numOr(protocol.change_7d, 0)));
  const growthMult = 1 + (clampedGrowth / 100) * model.growth_weight;
  const ageForModel = age === null ? model.unknown_age_days : age;
  const aged = Math.min(Math.max(ageForModel, 0), model.maturity_days);
  const maturityMult = model.maturity_floor + (aged / model.maturity_days) * model.maturity_range;
  const extraChains = Math.min(Math.max(protocol.chains.length - 1, 0), model.chain_cap);
  const chainMult = 1 + model.chain_step * extraChains;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * priced.multiple * growthMult * maturityMult * chainMult));
  return {
    implied,
    multiple: priced.multiple,
    source: priced.source,
    growthPct: clampedGrowth,
    growthMult,
    maturityMult,
    chainMult,
    age,
  };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED_NAME = new RegExp('\\s(V\\d+(\\.\\d+)?|v\\d+(\\.\\d+)?|\\d+\\.\\d+)$');

/**
 * The watchlist's own wrapped / staked / bridged exclusions, applied to every board row,
 * not just the watchlist: a wrapped, staked or bridged product of a token that already
 * trades is not a token that does not exist yet (WBTC is Bitcoin on Ethereum; Binance
 * staked ETH is ETH in Binance's staking product). Categories DefiLlama files as a
 * bridge, a staking product or an exchange, names carrying a whole word wrapped /
 * staked / staking, and names beginning with an exchange's name are all out.
 */
const BLOCKED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const WRAPPED_NAME = new RegExp('\\b(wrapped|staked|staking)\\b', 'i');
const EXCHANGE_NAME = new RegExp('^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\\b');

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank: pre-token, not an exchange, bridge or
 * staking product, not a wrapped / staked product by name, not an exchange's product by
 * name, and not a versioned pool.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && BLOCKED_CATEGORIES.has(p.category)) return false;
  if (WRAPPED_NAME.test(p.name)) return false;
  if (EXCHANGE_NAME.test(p.name)) return false;
  return !VERSIONED_NAME.test(p.name);
}

/** The snapshot's protocols keyed by slug. */
function indexBySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  const index = new Map<string, SnapshotProtocol>();
  for (const p of protocols) index.set(p.slug, p);
  return index;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const calibration = calibrate(snapshot, model);
  const index = indexBySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it
  // cannot, but the board's coverage is the gate's row and is never gambled on a missing
  // record).
  for (const slug of snapshot.watchlist) {
    const found = index.get(slug);
    if (found !== undefined) chosen.set(slug, found);
  }
  // The early radar: every other rankable pre-token protocol, below the watchlist floor.
  // Never a replacement for a watchlist row: a chosen protocol stays chosen.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => ({ protocol: p, value: impliedValue(p, snapshot.as_of, calibration, model) }));
  scored.sort((a, b) => {
    if (b.value.implied !== a.value.implied) return b.value.implied - a.value.implied;
    return a.protocol.slug < b.protocol.slug ? -1 : 1;
  });
  return scored.map((entry, i) => ({
    rank: i + 1,
    slug: entry.protocol.slug,
    name: entry.protocol.name,
    category: entry.protocol.category,
    chains: entry.protocol.chains,
    tvl_usd: entry.protocol.tvl_usd,
    change_7d: entry.protocol.change_7d,
    mcap_usd: entry.protocol.mcap_usd,
    listed_at: entry.protocol.listed_at,
    gecko_id: entry.protocol.gecko_id,
    symbol: entry.protocol.symbol,
    token_status: 'pre-token',
    age_days: entry.value.age,
    implied_value_usd: entry.value.implied,
    model: {
      multiple: entry.value.multiple,
      multiple_source: entry.value.source,
      growth_pct: entry.value.growthPct,
      growth_multiplier: roundTo4(entry.value.growthMult),
      maturity_multiplier: roundTo4(entry.value.maturityMult),
      chain_multiplier: roundTo4(entry.value.chainMult),
      age_days: entry.value.age,
    },
    farm_steps: farmSteps(entry.protocol, entry.value.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let text = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
  if (text.length > 600) text = text.slice(0, 596) + '...';
  if (text.length < 20) text = text + ' Hold the position and check the protocol\'s own page.';
  return text;
}

/** The first chain a protocol names, or a neutral phrase. */
function firstChain(p: SnapshotProtocol): string {
  const head = p.chains[0];
  return head === undefined ? 'its main chain' : head;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function stakeFor(p: SnapshotProtocol): number {
  const tvl = p.tvl_usd;
  if (tvl >= 5_000_000_000) return 250;
  if (tvl >= 1_000_000_000) return 150;
  if (tvl >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdFor(age: number | null): number {
  if (age === null) return 30;
  return age < 180 ? 60 : age < 365 ? 45 : 30;
}

/** Gas for one transaction on the protocol's main chain: L1s cost dollars, L2s cost cents. */
function gasOn(chain: string): string {
  const cheapChains = [
    'Base', 'Arbitrum', 'Optimism', 'Polygon', 'zkSync Era', 'Linea',
    'Scroll', 'Blast', 'Soneium', 'Unichain', 'Mode', 'Mantle',
  ];
  return cheapChains.includes(chain) ? 'about $0.50 of gas' : 'about $4 of gas';
}

/** One category rule: the keywords it matches and the action line it writes. */
interface ActionRule {
  keys: string[];
  make: (name: string, capital: number, chain: string) => string;
}

/** The category's one action, in the words a farmer can follow. First matching rule wins. */
const ACTION_RULES: ActionRule[] = [
  { keys: ['lend', 'cdp', 'collateral'], make: (name, capital, chain) => 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.' },
  { keys: ['dex', 'yield', 'leveraged farm'], make: (name, capital, chain) => 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.' },
  { keys: ['bridge'], make: (name, capital, chain) => 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.' },
  { keys: ['staking', 'restak'], make: (name, capital, chain) => 'Stake $' + capital + " of the chain's staking asset through " + name + ' and keep the receipt.' },
  { keys: ['perpetual', 'derivative'], make: (name, capital, chain) => 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.' },
  { keys: ['prediction'], make: (name, capital, chain) => 'Fund $' + capital + ' and place one market position on ' + name + '.' },
  { keys: ['curator', 'allocator', 'risk'], make: (name, capital, chain) => 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.' },
  { keys: ['stable'], make: (name, capital, chain) => 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.' },
  { keys: ['rwa'], make: (name, capital, chain) => 'Mint $' + capital + " of the protocol's yield asset on " + chain + ' and hold it.' },
  { keys: ['insurance'], make: (name, capital, chain) => 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.' },
  { keys: ['basis'], make: (name, capital, chain) => 'Deposit $' + capital + " of USDC into " + name + "'s basis vault on " + chain + ' and hold the shares.' },
  { keys: ['chain'], make: (name, capital, chain) => 'Bridge $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and use it in one app there.' },
];

function actionText(p: SnapshotProtocol, capital: number, chain: string): string {
  const category = (p.category ?? '').toLowerCase();
  for (const rule of ACTION_RULES) {
    if (rule.keys.some((key) => category.includes(key))) return rule.make(p.name, capital, chain);
  }
  return 'Deposit $' + capital + ' of USDC into ' + p.name + ' on ' + chain + ' and keep the position open.';
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is
 * derived from the protocol's own record (category, chains, TVL, age), never from a
 * hand-written list of names. Total cash outlay is the capital plus roughly $10-$15 of
 * gas over the hold.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = firstChain(p);
  const capital = stakeFor(p);
  const hold = holdFor(age);
  const action = actionText(p, capital, chain);
  const gas = gasOn(chain);
  const mk = (text: string, cost: string, time: string): FarmStep => ({ text, cost, time });
  return [
    mk('Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', 'nothing but the wallet', '5 minutes'),
    mk(action, '$' + capital + ' of capital and ' + gas + ' for the first transaction', '15 minutes to set up'),
    mk('Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote on ' + chain + '.', gas + ' a week', '10 minutes a week'),
    mk('Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', 'the $' + capital + ' stays in the position', hold + ' days'),
    mk('Before you withdraw, open the protocol\'s own points or rewards page and claim only from the link it publishes.', 'no fee to check, and never pay to claim', '10 minutes'),
    mk('Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', 'nothing but the log', '5 minutes'),
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  const traded = snapshot.protocols.filter((p) => !isPreToken(p) && p.category !== 'CEX');
  traded.sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd);
  return traded.slice(0, LIVE_ROWS).map((proto) => ({
    slug: proto.slug,
    name: proto.name,
    category: proto.category,
    chains: proto.chains,
    tvl_usd: proto.tvl_usd,
    mcap_usd: proto.mcap_usd,
    change_7d: proto.change_7d,
    multiple: proto.mcap_usd !== null && proto.tvl_usd > 0 ? roundTo4(proto.mcap_usd / proto.tvl_usd) : null,
  }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(r: BoardRow): RadarRow {
  return {
    rank: r.rank,
    slug: r.slug,
    name: r.name,
    category: r.category,
    chains: r.chains,
    tvl_usd: r.tvl_usd,
    change_7d: r.change_7d,
    mcap_usd: r.mcap_usd,
    listed_at: r.listed_at,
    age_days: r.age_days,
    implied_value_usd: r.implied_value_usd,
    multiple: r.model.multiple,
    multiple_source: r.model.multiple_source,
    growth_multiplier: r.model.growth_multiplier,
    maturity_multiplier: r.model.maturity_multiplier,
    chain_multiplier: r.model.chain_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const calibration = calibrate(snapshot, model);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    calibration,
    watchlist: snapshot.watchlist,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot is not valid JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new SnapshotError('snapshot must be a JSON object');
  }
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) {
    throw new SnapshotError('snapshot has no as_of date (YYYY-MM-DD)');
  }
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot has no source string');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) {
    throw new SnapshotError('snapshot has no positive integer floor_usd');
  }
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapshotError('snapshot has no watchlist of slug strings');
  }
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) {
      throw new SnapshotError('protocol ' + i + ' in the snapshot is not an object');
    }
    const p = v as Record<string, unknown>;
    const shaped = typeof p.slug === 'string' && typeof p.name === 'string' && typeof p.tvl_usd === 'number' && Number.isFinite(p.tvl_usd);
    if (!shaped) throw new SnapshotError('protocol ' + i + ' in the snapshot lacks a slug, a name or a finite TVL');
    return {
      slug: p.slug,
      name: p.name,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      category: typeof p.category === 'string' ? p.category : null,
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    protocols,
    watchlist: o.watchlist as string[],
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const onBoard = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !onBoard.has(s));
  if (missing.length > 0) {
    const shown = missing.slice(0, 5).join(', ');
    const plural = missing.length === 1 ? '' : 's';
    return 'the board misses ' + missing.length + ' watchlist slug' + plural + ': ' + shown;
  }
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) {
    if (ranks[i] !== i + 1) return 'rank ' + (i + 1) + ' is ' + ranks[i];
  }
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) {
      return 'row ' + (i + 1) + ' outranks row ' + i + ' on implied value';
    }
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return 'all ' + board.length + ' rows share the same implied value $' + board[0]!.implied_value_usd + ': a board that ranks nothing by value is not a ranking';
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return r.slug + ' has ' + steps.length + ' farm steps';
    for (const s of steps) {
      if (s.length < 20 || s.length > 600) return r.slug + ' has a farm step of ' + s.length + ' characters';
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) {
      return r.slug + ' has implied value ' + r.implied_value_usd;
    }
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return 'window.RADAR=' + JSON.stringify(radar) + ';\n';
}
