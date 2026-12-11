import type { Session } from "./types.js";

interface Decimal {
  units: bigint;
  places: number;
}

function decimal(value: number): Decimal {
  const [mantissa, exponent = "0"] = String(value).split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  return { units: BigInt(whole + fraction), places: fraction.length - Number(exponent) };
}

function add(a: Decimal, b: Decimal): Decimal {
  const places = Math.max(a.places, b.places);
  const units =
    a.units * 10n ** BigInt(places - a.places) + b.units * 10n ** BigInt(places - b.places);
  return { units, places };
}

function sessionProfit(session: Session): Decimal {
  if (session.amount !== undefined) return decimal(session.amount);
  return [
    session.cashout ?? 0,
    -(session.buyin ?? 0),
    -(session.rebuy_cost ?? 0),
    -(session.expenses ?? 0),
  ]
    .map(decimal)
    .reduce(add);
}

export function computeProfit(session: Session): number {
  const { units, places } = sessionProfit(session);
  return Number(`${units}e${-places}`);
}

export function formatStakes(session: Session): string {
  if (
    session.type !== "cashgame" ||
    session.small_blind === undefined ||
    session.big_blind === undefined
  ) {
    return "N/A";
  }
  const stakes = `${session.small_blind}/${session.big_blind}`;
  return session.game ? `${session.game} ${stakes}` : stakes;
}

function roundedProfit(profit: Decimal | null, count = 1): number | null {
  if (profit === null) return null;
  const cents = profit.units * 10n ** BigInt(Math.max(0, 2 - profit.places));
  const divisor = BigInt(count) * 10n ** BigInt(Math.max(0, profit.places - 2));
  const twiceRemainder = 2n * (cents % divisor);
  // Match Math.round: exact ties go toward positive infinity, including for losses.
  const adjustment = twiceRemainder >= divisor ? 1n : twiceRemainder < -divisor ? -1n : 0n;
  return Number(`${cents / divisor + adjustment}e-2`);
}

interface Bucket {
  sessions: number;
  profit: number | null;
}

export interface Stats {
  totalSessions: number;
  totalProfit: number | null;
  winRate: number;
  avgSessionProfit: number | null;
  currencies: string[];
  byLocation: Record<string, Bucket>;
  byStakes: Record<string, Bucket>;
  byMonth: Record<string, Bucket>;
}

interface RunningBucket {
  sessions: number;
  currency: string;
  profit: Decimal | null;
}

function addToBucket(
  buckets: Map<string, RunningBucket>,
  key: string,
  currency: string,
  profit: Decimal,
): void {
  const bucket = buckets.get(key);
  if (!bucket) {
    buckets.set(key, { sessions: 1, currency, profit });
    return;
  }
  bucket.sessions++;
  bucket.profit = bucket.currency === currency && bucket.profit ? add(bucket.profit, profit) : null;
}

function finishBuckets(buckets: Map<string, RunningBucket>): Record<string, Bucket> {
  return Object.fromEntries(
    Array.from(buckets, ([key, { sessions, profit }]) => [
      key,
      { sessions, profit: roundedProfit(profit) },
    ]),
  );
}

export function computeStats(sessions: Session[]): Stats {
  const totalSessions = sessions.length;
  let totalProfit: Decimal | null = decimal(0);
  let winningSessions = 0;
  const currencies = new Set<string>();
  const byLocation = new Map<string, RunningBucket>();
  const byStakes = new Map<string, RunningBucket>();
  const byMonth = new Map<string, RunningBucket>();

  for (const session of sessions) {
    const { currency } = session;
    const profit = sessionProfit(session);
    if (profit.units > 0n) winningSessions++;
    currencies.add(currency);
    totalProfit = currencies.size === 1 && totalProfit ? add(totalProfit, profit) : null;

    addToBucket(byLocation, session.location || "Unknown", currency, profit);
    if (session.type === "cashgame") addToBucket(byStakes, formatStakes(session), currency, profit);
    addToBucket(byMonth, session.start.slice(0, 7), currency, profit);
  }

  const winRate = totalSessions === 0 ? 0 : (winningSessions / totalSessions) * 100;
  return {
    totalSessions,
    totalProfit: roundedProfit(totalProfit),
    winRate: Math.round(winRate * 100) / 100,
    avgSessionProfit: totalSessions === 0 ? 0 : roundedProfit(totalProfit, totalSessions),
    currencies: [...currencies].sort(),
    byLocation: finishBuckets(byLocation),
    byStakes: finishBuckets(byStakes),
    byMonth: finishBuckets(byMonth),
  };
}
