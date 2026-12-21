import { describe, it, expect, vi, beforeEach } from "vitest";
import { MAX_CACHE_ENTRIES, PbtApiClient } from "./api.js";
import { AuthError, RateLimitError, NetworkError, PbtApiError } from "./errors.js";
import type { Session } from "./types.js";

const MOCK_SESSION: Session = {
  id: 1,
  type: "cashgame",
  start: "2026-03-15 19:00:00",
  end: "2026-03-16 03:00:00",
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
};

function mockFetchOk(data: Session[]) {
  return vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: () => Promise.resolve({ data }),
  });
}

function mockFetchStatus(status: number) {
  return vi.fn().mockResolvedValue({
    ok: false,
    status,
    statusText: "Error",
    json: () => Promise.resolve({}),
  });
}

describe("PbtApiClient", () => {
  let client: PbtApiClient;

  beforeEach(() => {
    client = new PbtApiClient("test-api-key");
    vi.restoreAllMocks();
  });

  it("fetches sessions with auth header", async () => {
    const fetchSpy = mockFetchOk([MOCK_SESSION]);
    vi.stubGlobal("fetch", fetchSpy);

    const sessions = await client.fetchSessions();

    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url.toString()).toBe("https://api.pokerbankrolltracker.net/v1/sessions");
    expect(init.headers.Authorization).toBe("Bearer test-api-key");
    expect(sessions).toEqual([MOCK_SESSION]);
  });

  it("passes query params from filters", async () => {
    vi.stubGlobal("fetch", mockFetchOk([]));

    await client.fetchSessions({
      id: 42,
      start: "2026-01-01",
      end: "2026-03-31",
      type: "cashgame,tournament",
      currency: "USD",
      staking: false,
    });

    const [url] = vi.mocked(fetch).mock.calls[0];
    const params = new URL(url.toString()).searchParams;
    expect(params.get("id")).toBe("42");
    expect(params.get("start")).toBe("2026-01-01");
    expect(params.get("end")).toBe("2026-03-31");
    expect(params.get("type")).toBe("cashgame,tournament");
    expect(params.get("currency")).toBe("USD");
    expect(params.get("staking")).toBe("false");
  });

  it("omits undefined filters from query", async () => {
    vi.stubGlobal("fetch", mockFetchOk([]));

    await client.fetchSessions({ start: "2026-01-01" });

    const [url] = vi.mocked(fetch).mock.calls[0];
    const params = new URL(url.toString()).searchParams;
    expect(params.get("start")).toBe("2026-01-01");
    expect(params.has("end")).toBe(false);
    expect(params.has("type")).toBe(false);
    expect(params.has("currency")).toBe(false);
    expect(params.has("staking")).toBe(false);
  });

  it("throws AuthError on 401", async () => {
    vi.stubGlobal("fetch", mockFetchStatus(401));
    await expect(client.fetchSessions()).rejects.toThrow(AuthError);
  });

  it("throws AuthError on 403", async () => {
    vi.stubGlobal("fetch", mockFetchStatus(403));
    await expect(client.fetchSessions()).rejects.toThrow(AuthError);
  });

  it("throws RateLimitError on 429", async () => {
    vi.stubGlobal("fetch", mockFetchStatus(429));
    await expect(client.fetchSessions()).rejects.toThrow(RateLimitError);
  });

  it("throws PbtApiError on other HTTP errors", async () => {
    vi.stubGlobal("fetch", mockFetchStatus(500));
    await expect(client.fetchSessions()).rejects.toThrow(PbtApiError);
  });

  it("throws NetworkError on fetch failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    await expect(client.fetchSessions()).rejects.toThrow(NetworkError);
  });

  it("passes an abort signal and surfaces request timeouts as NetworkError", async () => {
    const fetchSpy = vi
      .fn()
      .mockRejectedValue(
        new DOMException("The operation was aborted due to timeout", "TimeoutError"),
      );
    vi.stubGlobal("fetch", fetchSpy);

    await expect(client.fetchSessions()).rejects.toThrow(NetworkError);
    await expect(client.fetchSessions()).rejects.toThrow(/timed out/i);
    const [, init] = fetchSpy.mock.calls[0];
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("surfaces body-read AbortError as timeout NetworkError when the timeout signal aborts", async () => {
    const controller = new AbortController();
    using _timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => {
          controller.abort(
            new DOMException("The operation was aborted due to timeout", "TimeoutError"),
          );
          return Promise.reject(new DOMException("The operation was aborted", "AbortError"));
        },
      }),
    );

    await expect(client.fetchSessions()).rejects.toThrow(
      new NetworkError(
        new DOMException("The operation was aborted due to timeout", "TimeoutError"),
      ),
    );
  });

  it("reports malformed JSON without including API body text", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("not JSON")));
    await expect(client.fetchReplays()).rejects.toThrow(/^API returned invalid JSON\.$/);
  });

  it("rejects a response without a data array", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: null })));
    await expect(client.fetchReplays()).rejects.toThrow(/^API response is missing a data array\.$/);
  });

  it("returns cached results within TTL", async () => {
    const fetchSpy = mockFetchOk([MOCK_SESSION]);
    vi.stubGlobal("fetch", fetchSpy);

    const first = await client.fetchSessions({ start: "2026-01-01" });
    const second = await client.fetchSessions({ start: "2026-01-01" });

    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(first).toEqual(second);
  });

  it("expires cached sessions after 10 seconds even if the wall clock moves backward", async () => {
    using wall = vi.spyOn(Date, "now").mockReturnValue(120_000);
    using elapsed = vi.spyOn(performance, "now").mockReturnValue(0);
    const fetchSpy = mockFetchOk([MOCK_SESSION]).mockResolvedValueOnce(Response.json({ data: [] }));
    vi.stubGlobal("fetch", fetchSpy);

    expect(await client.fetchSessions()).toEqual([]);

    wall.mockReturnValue(69_999);
    elapsed.mockReturnValue(9_999);
    expect(await client.fetchSessions()).toEqual([]);

    wall.mockReturnValue(70_000);
    elapsed.mockReturnValue(10_000);
    expect(await client.fetchSessions()).toEqual([MOCK_SESSION]);
  });

  it("does not mix cache across different filters", async () => {
    const fetchSpy = mockFetchOk([MOCK_SESSION]);
    vi.stubGlobal("fetch", fetchSpy);

    await client.fetchSessions({ start: "2026-01-01" });
    await client.fetchSessions({ start: "2026-02-01" });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("does not serve cached sessions as replays for the same filters", async () => {
    const fetchSpy = mockFetchOk([]).mockResolvedValueOnce(Response.json({ data: [MOCK_SESSION] }));
    vi.stubGlobal("fetch", fetchSpy);

    await client.fetchSessions({ id: 1 });
    expect(await client.fetchReplays({ id: 1 })).toEqual([]);
  });

  it("evicts the oldest cached entry when the cache reaches MAX_CACHE_ENTRIES", async () => {
    using _elapsed = vi.spyOn(performance, "now").mockReturnValue(0);
    const fetchSpy = mockFetchOk([MOCK_SESSION]);
    vi.stubGlobal("fetch", fetchSpy);

    for (let id = 1; id <= MAX_CACHE_ENTRIES + 1; id++) {
      await client.fetchSessions({ id });
    }
    expect(fetchSpy).toHaveBeenCalledTimes(MAX_CACHE_ENTRIES + 1);

    await client.fetchSessions({ id: 2 });
    expect(fetchSpy).toHaveBeenCalledTimes(MAX_CACHE_ENTRIES + 1);

    await client.fetchSessions({ id: 1 });
    expect(fetchSpy).toHaveBeenCalledTimes(MAX_CACHE_ENTRIES + 2);
  });

  it("prunes expired entries on write before evicting live entries", async () => {
    using elapsed = vi.spyOn(performance, "now").mockReturnValue(0);
    const fetchSpy = mockFetchOk([MOCK_SESSION]);
    vi.stubGlobal("fetch", fetchSpy);

    await client.fetchSessions({ id: 1 });

    elapsed.mockReturnValue(5_000);
    for (let id = 2; id <= MAX_CACHE_ENTRIES; id++) {
      await client.fetchSessions({ id });
    }

    elapsed.mockReturnValue(10_000);
    await client.fetchSessions({ id: MAX_CACHE_ENTRIES + 1 });
    expect(fetchSpy).toHaveBeenCalledTimes(MAX_CACHE_ENTRIES + 1);

    await client.fetchSessions({ id: 2 });
    expect(fetchSpy).toHaveBeenCalledTimes(MAX_CACHE_ENTRIES + 1);
  });
});
