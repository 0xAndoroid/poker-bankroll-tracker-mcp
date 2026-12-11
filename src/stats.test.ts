import { describe, it, expect } from "vitest";
import { computeProfit, formatStakes, computeStats } from "./stats.js";
import type { Session } from "./types.js";

function makeCashGame(overrides: Partial<Session> = {}): Session {
  return {
    id: 1,
    type: "cashgame",
    start: "2026-03-15T19:00:00",
    end: "2026-03-16T03:00:00",
    location: "Bellagio",
    location_type: "Casino",
    currency: "USD",
    buyin: 500,
    cashout: 1200,
    rebuys: 0,
    rebuy_cost: 0,
    expenses: 0,
    expenses_in_chips: 0,
    exchange_rate: 1,
    staking: false,
    private: false,
    limit: "No Limit",
    game: "NLH",
    table_size: "Full-Ring",
    small_blind: 1,
    big_blind: 2,
    third_blind: 0,
    ante: 0,
    hands_per_hour: 25,
    ...overrides,
  };
}

function makeTournament(overrides: Partial<Session> = {}): Session {
  return {
    id: 2,
    type: "tournament",
    start: "2026-03-16T12:00:00",
    end: "2026-03-16T20:00:00",
    location: "Aria",
    location_type: "Casino",
    currency: "USD",
    buyin: 200,
    cashout: 0,
    rebuys: 1,
    rebuy_cost: 200,
    expenses: 0,
    expenses_in_chips: 0,
    exchange_rate: 1,
    staking: false,
    private: false,
    ...overrides,
  };
}

function makeSimpleSession(
  type: "payout" | "costs" | "casinogame" | "jackpot",
  overrides: Partial<Session> = {},
): Session {
  return {
    id: 3,
    type,
    start: "2026-04-09T12:50:00",
    location: "",
    location_type: "Online",
    currency: "USD",
    amount: 0,
    private: false,
    ...overrides,
  };
}

describe("computeProfit", () => {
  it("accounts for all cost components together", () => {
    const session = makeCashGame({
      buyin: 500,
      cashout: 1500,
      rebuy_cost: 200,
      expenses: 100,
    });
    expect(computeProfit(session)).toBe(700);
  });

  it("computes profit for a losing tournament with rebuy", () => {
    const session = makeTournament();
    expect(computeProfit(session)).toBe(-400);
  });

  it("returns zero for a break-even session", () => {
    const session = makeCashGame({ buyin: 500, cashout: 500 });
    expect(computeProfit(session)).toBe(0);
  });
});

describe("formatStakes", () => {
  it("formats stakes without game type", () => {
    const session = makeCashGame({ game: undefined, small_blind: 5, big_blind: 10 });
    expect(formatStakes(session)).toBe("5/10");
  });

  it("returns N/A when blind info is missing", () => {
    const session = makeCashGame({ small_blind: undefined, big_blind: undefined });
    expect(formatStakes(session)).toBe("N/A");
  });
});

describe("computeStats", () => {
  it("returns zeroed stats for empty sessions", () => {
    const stats = computeStats([]);
    expect(stats.totalSessions).toBe(0);
    expect(stats.totalProfit).toBe(0);
    expect(stats.winRate).toBe(0);
    expect(stats.avgSessionProfit).toBe(0);
    expect(stats.currencies).toEqual([]);
    expect(stats.byLocation).toEqual({});
    expect(stats.byStakes).toEqual({});
    expect(stats.byMonth).toEqual({});
  });

  it("computes correct aggregate stats", () => {
    const sessions = [
      makeCashGame({ id: 1, buyin: 500, cashout: 1200, location: "Bellagio" }),
      makeCashGame({
        id: 2,
        buyin: 500,
        cashout: 200,
        location: "Bellagio",
        start: "2026-03-20 20:00:00",
      }),
      makeCashGame({
        id: 3,
        buyin: 300,
        cashout: 900,
        location: "Aria",
        start: "2026-04-01 19:00:00",
      }),
    ];
    const stats = computeStats(sessions);

    expect(stats.totalSessions).toBe(3);
    expect(stats.totalProfit).toBe(1000);
    expect(stats.winRate).toBeCloseTo(66.67, 1);
    expect(stats.avgSessionProfit).toBeCloseTo(333.33, 1);
    expect(stats.currencies).toEqual(["USD"]);
  });

  it("breaks down by location", () => {
    const sessions = [
      makeCashGame({ id: 1, buyin: 500, cashout: 1200, location: "Bellagio" }),
      makeCashGame({ id: 2, buyin: 500, cashout: 200, location: "Bellagio" }),
      makeCashGame({ id: 3, buyin: 300, cashout: 900, location: "Aria" }),
    ];
    const stats = computeStats(sessions);

    expect(stats.byLocation["Bellagio"]).toEqual({ sessions: 2, profit: 400 });
    expect(stats.byLocation["Aria"]).toEqual({ sessions: 1, profit: 600 });
  });

  it("breaks down by stakes for cash games only", () => {
    const sessions = [
      makeCashGame({ id: 1, small_blind: 1, big_blind: 2, buyin: 200, cashout: 400 }),
      makeCashGame({ id: 2, small_blind: 2, big_blind: 5, buyin: 500, cashout: 300 }),
      makeTournament({ id: 3, buyin: 100, cashout: 500 }),
    ];
    const stats = computeStats(sessions);

    expect(stats.byStakes["NLH 1/2"]).toEqual({ sessions: 1, profit: 200 });
    expect(stats.byStakes["NLH 2/5"]).toEqual({ sessions: 1, profit: -200 });
    expect(Object.keys(stats.byStakes)).toHaveLength(2);
  });

  it("breaks down by month", () => {
    const sessions = [
      makeCashGame({ id: 1, start: "2026-03-15 19:00:00", buyin: 500, cashout: 800 }),
      makeCashGame({ id: 2, start: "2026-03-20 19:00:00", buyin: 500, cashout: 400 }),
      makeCashGame({ id: 3, start: "2026-04-01 19:00:00", buyin: 300, cashout: 700 }),
    ];
    const stats = computeStats(sessions);

    expect(stats.byMonth["2026-03"]).toEqual({ sessions: 2, profit: 200 });
    expect(stats.byMonth["2026-04"]).toEqual({ sessions: 1, profit: 400 });
  });

  it("tracks multiple currencies", () => {
    const sessions = [
      makeCashGame({ id: 1, currency: "USD" }),
      makeCashGame({ id: 2, currency: "EUR" }),
      makeCashGame({ id: 3, currency: "USD" }),
    ];
    const stats = computeStats(sessions);
    expect(stats.currencies).toEqual(["EUR", "USD"]);
  });

  it("withholds profit only for totals and groups that mix currencies", () => {
    const stats = computeStats([
      makeCashGame({ id: 1, buyin: 100, cashout: 200 }),
      makeCashGame({ id: 2, buyin: 100, cashout: 0, currency: "EUR", exchange_rate: 1.25 }),
      makeCashGame({ id: 3, location: "Aria", buyin: 100, cashout: 100 }),
    ]);
    expect(stats.totalProfit).toBeNull();
    expect(stats.avgSessionProfit).toBeNull();
    expect(stats.winRate).toBe(33.33);
    expect(stats.byLocation["Bellagio"]).toEqual({ sessions: 2, profit: null });
    expect(stats.byLocation["Aria"]).toEqual({ sessions: 1, profit: 0 });
    expect(stats.byStakes["NLH 1/2"]).toEqual({ sessions: 3, profit: null });
    expect(stats.byMonth["2026-03"]).toEqual({ sessions: 3, profit: null });
  });

  it("does not count a decimal break-even session as a win", () => {
    const session = makeCashGame({ buyin: 100, cashout: 110.2, expenses: 10.2 });
    expect(computeProfit(session)).toBe(0);
    expect(computeStats([session]).winRate).toBe(0);
  });

  it("rounds each breakdown only after summing fractional profits", () => {
    const sessions = [
      makeCashGame({ id: 1, currency: "KWD", buyin: 10, cashout: 11.004 }),
      makeCashGame({ id: 2, currency: "KWD", buyin: 10, cashout: 9.004 }),
    ];
    const stats = computeStats(sessions);
    expect(stats.totalProfit).toBe(0.01);
    expect(stats.byLocation["Bellagio"].profit).toBe(0.01);
    expect(stats.byStakes["NLH 1/2"].profit).toBe(0.01);
    expect(stats.byMonth["2026-03"].profit).toBe(0.01);
  });

  it("rounds a half-cent average consistently across session orders", () => {
    const a = makeSimpleSession("jackpot", { id: 1, amount: 1000 });
    const b = makeSimpleSession("costs", { id: 2, amount: -1000 });
    const c = makeSimpleSession("jackpot", { id: 3, amount: 10.06 });
    const d = makeSimpleSession("costs", { id: 4, amount: -10 });
    expect(computeStats([a, b, c, d]).avgSessionProfit).toBe(0.02);
    expect(computeStats([a, c, b, d]).avgSessionProfit).toBe(0.02);
  });

  it("handles session with empty location", () => {
    const sessions = [makeCashGame({ location: "" })];
    const stats = computeStats(sessions);
    expect(stats.byLocation["Unknown"]).toBeDefined();
  });

  it("includes simple session types in aggregates", () => {
    const sessions = [
      makeCashGame({ id: 1, buyin: 500, cashout: 1200, location: "Bellagio" }),
      makeSimpleSession("jackpot", {
        id: 2,
        amount: 100,
        location: "Bellagio",
        start: "2026-03-15 20:00:00",
      }),
      makeSimpleSession("costs", {
        id: 3,
        amount: -50,
        location: "Online",
        start: "2026-04-01 10:00:00",
      }),
    ];
    const stats = computeStats(sessions);

    expect(stats.totalSessions).toBe(3);
    expect(stats.totalProfit).toBe(750);
    expect(stats.winRate).toBeCloseTo(66.67, 1);
    expect(stats.byLocation["Bellagio"]).toEqual({ sessions: 2, profit: 800 });
    expect(stats.byMonth["2026-04"]).toEqual({ sessions: 1, profit: -50 });
    expect(Object.keys(stats.byStakes)).toHaveLength(1);
  });
});
