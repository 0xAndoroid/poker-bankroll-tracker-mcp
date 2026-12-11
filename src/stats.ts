import type { Session } from "./types.js";

export function computeProfit(session: Session): number {
  if (session.amount !== undefined) return session.amount;
  return (
    (session.cashout ?? 0) -
    (session.buyin ?? 0) -
    (session.rebuy_cost ?? 0) -
    (session.expenses ?? 0)
  );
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

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

interface Bucket {
  sessions: number;
  profit: number;
}

export interface Stats {
  totalSessions: number;
  totalProfit: number;
  winRate: number;
  avgSessionProfit: number;
  currencies: string[];
  byLocation: Record<string, Bucket>;
  byStakes: Record<string, Bucket>;
  byMonth: Record<string, Bucket>;
}

function addToBucket(buckets: Record<string, Bucket>, key: string, profit: number): void {
  const bucket = (buckets[key] ??= { sessions: 0, profit: 0 });
  bucket.sessions++;
  bucket.profit = round2(bucket.profit + profit);
}

export function computeStats(sessions: Session[]): Stats {
  const totalSessions = sessions.length;
  let totalProfit = 0;
  let winningSessions = 0;
  const currencies = new Set<string>();
  const byLocation: Record<string, Bucket> = {};
  const byStakes: Record<string, Bucket> = {};
  const byMonth: Record<string, Bucket> = {};

  for (const session of sessions) {
    const profit = computeProfit(session);
    totalProfit += profit;
    if (profit > 0) winningSessions++;
    currencies.add(session.currency);

    addToBucket(byLocation, session.location || "Unknown", profit);
    if (session.type === "cashgame") addToBucket(byStakes, formatStakes(session), profit);
    addToBucket(byMonth, session.start.slice(0, 7), profit);
  }

  return {
    totalSessions,
    totalProfit: round2(totalProfit),
    winRate: totalSessions === 0 ? 0 : round2((winningSessions / totalSessions) * 100),
    avgSessionProfit: totalSessions === 0 ? 0 : round2(totalProfit / totalSessions),
    currencies: [...currencies].sort(),
    byLocation,
    byStakes,
    byMonth,
  };
}
