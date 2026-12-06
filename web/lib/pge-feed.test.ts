import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { mock, test } from "node:test";
import { Agent } from "undici";
import { FetchFailure } from "./live-cron.ts";
import {
  fetchOutages,
  ours,
  outagesFile,
  outagesUrl,
  PGE_URL,
  type PgeOutage,
  parseOutages,
  parseOutagesFile,
  RETRY_DELAYS_MS,
  upstream,
} from "./pge-feed.ts";
import {
  derivedOurs,
  FAILURE_2026_11_11,
  FAILURE_ID,
  NO_RANGES_ID,
  REAL_2026_11_11,
  REVOKED_ID,
} from "./pge-fixture.ts";
import { mockFetch, mockFiles } from "./pge-mock.ts";
import { ZUK_PLACES } from "./zuk-places.generated.ts";

const TOKEN = "t0ken-not-real";
const URL_49 = outagesUrl(PGE_URL);

function logger() {
  const lines: Array<Record<string, unknown>> = [];
  return { lines, log: (line: Record<string, unknown>) => lines.push(line) };
}

/** One outage as PGE's list has it (Warsaw wall times), in Basznia Górna. */
const raw = (over: Record<string, unknown> = {}) => ({
  uuid: "u1",
  type: 2,
  startAt: "2026-11-20 08:00:00",
  stopAt: "2026-11-20 20:00:00",
  dateRanges: [
    { startAt: "2026-11-20 08:00:00", stopAt: "2026-11-20 09:00:00" },
  ],
  revoked: false,
  revokedDescription: null,
  addresses: [
    {
      numbers: "1, 2",
      teryt: {
        citySym: "0605950",
        streetSymUl: null,
        cityName: "Basznia Górna",
      },
    },
  ],
  updatedAt: null,
  createdAt: "2026-11-09 13:15:04",
  ...over,
});

const parse = (items: unknown[]) => parseOutages(items, logger().log);

test("the real region-49 list: every item parsed; ours are gmina Lubaczów's only", () => {
  const { lines, log } = logger();
  const items = parseOutages(JSON.parse(REAL_2026_11_11), log);
  assert.equal(items.length, 7);
  assert.deepEqual(lines, []);
  const kept = ours(items, ZUK_PLACES, log);
  // Jędrzejówka (gmina Oleszyce) and Cieszanów's street: not ours.
  assert.deepEqual(
    kept.map((item) => item.uuid.slice(0, 8)),
    ["f76971d9", "77d6b8f2", "bbc4d11d", "4497d8b9", "6fbd5cfd"],
  );
  const two = kept.find((item) => item.uuid.startsWith("4497d8b9"));
  // Two ranges in one day, from dateRanges (not the 08-20 envelope).
  assert.deepEqual(two?.ranges, [
    { start: "2026-11-20T08:00:00+01:00", end: "2026-11-20T09:00:00+01:00" },
    { start: "2026-11-20T19:00:00+01:00", end: "2026-11-20T20:00:00+01:00" },
  ]);
  // Malce (a part of Basznia Górna) is its own SIMC; numbers verbatim.
  assert.deepEqual(
    two?.addresses.map((a) => [a.simc, a.ulic, a.numbers?.slice(0, 12)]),
    [
      ["0605950", null, "100, 100119,"],
      ["0606369", null, "1, 10, 12, 1"],
      ["0605973", null, "1"],
      ["0606100", null, "., 0, 1, 2, "],
    ],
  );
  assert.equal(two?.kind, "planned");
  assert.equal(two?.updatedAt, "2026-11-09T13:15:04+01:00");
  // No numbers at all: null.
  const whole = kept.find((item) => item.uuid.startsWith("6fbd5cfd"));
  assert.equal(whole?.addresses[0].numbers, null);
});

test("a failure (type 1); updatedAt, else createdAt", () => {
  const [item] = parse([JSON.parse(FAILURE_2026_11_11)]);
  assert.equal(item.kind, "failure");
  assert.deepEqual(item.ranges, [
    { start: "2026-11-11T16:03:06+01:00", end: "2026-11-11T18:15:00+01:00" },
  ]);
  assert.equal(item.updatedAt, "2026-11-11T16:03:15+01:00");
  const [updated] = parse([raw({ updatedAt: "2026-11-10 08:57:20" })]);
  assert.equal(updated.updatedAt, "2026-11-10T08:57:20+01:00");
});

test("times: Warsaw wall time; the doubled hour: a start earlier, an end later", () => {
  const [summer] = parse([
    raw({
      dateRanges: [
        { startAt: "2026-07-01 08:00:00", stopAt: "2026-07-01 09:00:00" },
      ],
    }),
  ]);
  assert.equal(summer.ranges[0].start, "2026-07-01T08:00:00+02:00");
  const [doubled] = parse([
    raw({
      dateRanges: [
        { startAt: "2026-10-25 02:30:00", stopAt: "2026-10-25 02:45:00" },
      ],
    }),
  ]);
  assert.deepEqual(doubled.ranges[0], {
    start: "2026-10-25T02:30:00+02:00",
    end: "2026-10-25T02:45:00+01:00",
  });
  // Skipped in March: moved forward an hour.
  const [spring] = parse([
    raw({
      dateRanges: [
        { startAt: "2027-03-28 02:30:00", stopAt: "2027-03-28 04:00:00" },
      ],
    }),
  ]);
  assert.equal(spring.ranges[0].start, "2027-03-28T03:30:00+02:00");
});

test("no dateRanges: the startAt-stopAt envelope, logged", () => {
  const { lines, log } = logger();
  const items = parseOutages(
    [raw({ dateRanges: undefined }), raw({ uuid: "u2", dateRanges: [] })],
    log,
  );
  for (const item of items)
    assert.deepEqual(item.ranges, [
      { start: "2026-11-20T08:00:00+01:00", end: "2026-11-20T20:00:00+01:00" },
    ]);
  assert.deepEqual(lines, [
    { pge: "no-date-ranges", uuid: "u1" },
    { pge: "no-date-ranges", uuid: "u2" },
  ]);
});

test("a malformed item is skipped and logged, never the list", () => {
  const { lines, log } = logger();
  const items = parseOutages(
    [
      raw({ uuid: "" }),
      raw({ uuid: "t", type: 3 }),
      raw({ uuid: "bad", dateRanges: [{ startAt: "x", stopAt: "y" }] }),
      raw({
        uuid: "back",
        dateRanges: [
          { startAt: "2026-11-20 09:00:00", stopAt: "2026-11-20 08:00:00" },
        ],
      }),
      raw({ uuid: "nowhere", addresses: [] }),
      raw({ uuid: "sym", addresses: [{ teryt: { citySym: "123" } }] }),
      "text",
      raw(),
    ],
    log,
  );
  assert.deepEqual(
    items.map((item) => item.uuid),
    ["u1"],
  );
  assert.deepEqual(
    lines.map((line) => line.reason),
    [
      "no uuid",
      "t: type 3",
      "bad: time",
      "back: time",
      "nowhere: addresses",
      "sym: addresses",
      "not an object",
    ],
  );
  // An empty list: no outages, valid.
  assert.deepEqual(parse([]), []);
  // Not a list: the feed fails.
  assert.throws(
    () => parse({ message: "x" } as unknown as unknown[]),
    /not a list/,
  );
});

test("the area: our localities and their streets; an unknown street dropped and logged", () => {
  const { lines, log } = logger();
  const items = parse([
    raw({
      uuid: "mixed",
      addresses: [
        // Rynek, Lubaczów: ours.
        { numbers: "1", teryt: { citySym: "0972447", streetSymUl: "19253" } },
        // A ULIC our snapshot lacks for Lubaczów.
        { numbers: "2", teryt: { citySym: "0972447", streetSymUl: "99999" } },
        // Jędrzejówka: another gmina.
        { numbers: "3", teryt: { citySym: "0606837", streetSymUl: null } },
      ],
    }),
    raw({
      uuid: "away",
      addresses: [
        { numbers: null, teryt: { citySym: "0606837", streetSymUl: null } },
      ],
    }),
  ]);
  const kept = ours(items, ZUK_PLACES, log);
  assert.deepEqual(
    kept.map((item) => [item.uuid, item.addresses.map((a) => a.numbers)]),
    [["mixed", ["1"]]],
  );
  assert.deepEqual(lines, [
    { pge: "street-unknown", uuid: "mixed", simc: "0972447", ulic: "99999" },
  ]);
});

/** A fetch that records its call and answers `response`. */
function answering(response: () => Response | Promise<Response>) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const get = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return response();
  }) as typeof fetch;
  return { calls, get };
}

test("fetch: one GET of region 49, the token in X-Auth-Token only", async () => {
  const { calls, get } = answering(() => Response.json([raw()]));
  const feed = await fetchOutages(URL_49, {
    fetch: get,
    token: TOKEN,
    log: () => {},
    now: () => Date.parse("2026-11-11T16:52:00Z"),
  });
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].url,
    "https://power-outage.gkpge.pl/api/power-outage?regionIdentifier=49",
  );
  assert.equal(new Headers(calls[0].init?.headers).get("X-Auth-Token"), TOKEN);
  assert.equal(feed.fetchedAt, "2026-11-11T17:52:00+01:00");
  assert.equal(feed.items.length, 1);
});

test("fetch: no token, nothing sent; each failure by its class, the token never in it", async () => {
  const { calls, get } = answering(() => Response.json([]));
  await assert.rejects(
    fetchOutages(URL_49, { fetch: get, token: undefined, log: () => {} }),
    (error) => error instanceof FetchFailure && error.kind === "auth-error",
  );
  assert.equal(calls.length, 0);
  const cases: Array<[() => Response, string]> = [
    [() => new Response("", { status: 401 }), "auth-error"],
    [() => new Response("", { status: 403 }), "auth-error"],
    [() => new Response("", { status: 429 }), "rate-limited"],
    [() => new Response("", { status: 500 }), "fetch-error"],
    [() => new Response("<!DOCTYPE html><title>x</title>"), "fetch-error"],
    [() => Response.json({ message: "invalid" }), "fetch-error"],
  ];
  for (const [response, kind] of cases) {
    const { get: failing } = answering(response);
    await assert.rejects(
      fetchOutages(URL_49, {
        fetch: failing,
        token: TOKEN,
        log: () => {},
        sleep: async () => {},
      }),
      (error: Error) => {
        assert.equal(
          error instanceof FetchFailure ? error.kind : "fetch-error",
          kind,
        );
        assert.ok(!error.message.includes(TOKEN));
        return true;
      },
    );
  }
  // No answer: the timeout.
  const hanging = (async (_url: string, init?: RequestInit) =>
    new Promise<Response>((_, reject) =>
      init?.signal?.addEventListener("abort", () =>
        reject(init.signal?.reason),
      ),
    )) as unknown as typeof fetch;
  await assert.rejects(
    fetchOutages(URL_49, {
      fetch: hanging,
      token: TOKEN,
      log: () => {},
      timeoutMs: 10,
      sleep: async () => {},
    }),
    /timed out|abort/i,
  );
});

/** A fetch answering each call from `answers` in turn; the last repeats. */
function inTurn(answers: Array<() => Response>) {
  let calls = 0;
  const get = (async () =>
    answers[
      Math.min(calls++, answers.length - 1)
    ]()) as unknown as typeof fetch;
  return { get, calls: () => calls };
}

/** PGE's bad node: Go's stock 404, plain text, no X-Nginx-Cache. */
const stock404 = () =>
  new Response("404 page not found\n", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });

const MAX_TRIES = RETRY_DELAYS_MS.length + 1;

test("fetch: a 404, a 5xx or a network error is tried again; the list on a later try", async () => {
  const offline = (): Response => {
    throw new TypeError("fetch failed");
  };
  for (const first of [
    stock404,
    () => new Response("", { status: 502 }),
    offline,
  ]) {
    const { get, calls } = inTurn([first, () => Response.json([raw()])]);
    const { lines, log } = logger();
    const slept: number[] = [];
    const feed = await fetchOutages(URL_49, {
      fetch: get,
      token: TOKEN,
      log,
      sleep: async (ms) => {
        slept.push(ms);
      },
    });
    assert.equal(calls(), 2);
    assert.equal(feed.attempts, 2);
    assert.equal(feed.items.length, 1);
    assert.deepEqual(slept, RETRY_DELAYS_MS.slice(0, 1));
    assert.equal(lines.length, 1);
    assert.equal(lines[0].pge, "retry");
    assert.equal(lines[0].attempt, 1);
  }
});

test("fetch: every try a 404, the run's error after the cap, with what PGE answered", async () => {
  const { get, calls } = inTurn([stock404]);
  const { lines, log } = logger();
  const slept: number[] = [];
  await assert.rejects(
    fetchOutages(URL_49, {
      fetch: get,
      token: TOKEN,
      log,
      sleep: async (ms) => {
        slept.push(ms);
      },
    }),
    (error: Error) => !(error instanceof FetchFailure),
  );
  assert.equal(calls(), MAX_TRIES);
  assert.deepEqual(slept, RETRY_DELAYS_MS);
  assert.deepEqual(lines.at(-1), {
    pge: "http-error",
    attempts: MAX_TRIES,
    status: 404,
    contentType: "text/plain; charset=utf-8",
    nginxCache: false,
    body: "404 page not found\n",
  });
});

test("fetch: the final answer's body logged short, the token never in it", async () => {
  const echo = `${TOKEN} ${"x".repeat(500)}`;
  const { get } = inTurn([
    () =>
      new Response(echo, { status: 500, headers: { "X-Nginx-Cache": "MISS" } }),
  ]);
  const { lines, log } = logger();
  await assert.rejects(
    fetchOutages(URL_49, {
      fetch: get,
      token: TOKEN,
      log,
      sleep: async () => {},
    }),
  );
  const last = lines.at(-1) ?? {};
  assert.equal(last.nginxCache, true);
  assert.ok(String(last.body).length <= 120);
  assert.ok(!JSON.stringify(lines).includes(TOKEN));
});

test("fetch: 401, 403 and 429 are never tried again", async () => {
  for (const status of [401, 403, 429]) {
    const { get, calls } = inTurn([
      () => new Response("", { status }),
      () => Response.json([]),
    ]);
    const { lines, log } = logger();
    await assert.rejects(
      fetchOutages(URL_49, {
        fetch: get,
        token: TOKEN,
        log,
        sleep: async () => assert.fail("no wait"),
      }),
      (error) => error instanceof FetchFailure,
    );
    assert.equal(calls(), 1);
    assert.equal(lines.at(-1)?.attempts, 1);
  }
});

test("fetch: a timeout is tried again, each try with its own timeout", async () => {
  let calls = 0;
  const signals: Array<AbortSignal | null | undefined> = [];
  const get = (async (_url: string, init?: RequestInit) => {
    calls++;
    signals.push(init?.signal);
    if (calls === MAX_TRIES) return Response.json([raw()]);
    return new Promise<Response>((_, reject) =>
      init?.signal?.addEventListener("abort", () =>
        reject(init.signal?.reason),
      ),
    );
  }) as unknown as typeof fetch;
  const { lines, log } = logger();
  const feed = await fetchOutages(URL_49, {
    fetch: get,
    token: TOKEN,
    log,
    timeoutMs: 10,
    sleep: async () => {},
  });
  assert.equal(feed.attempts, MAX_TRIES);
  assert.equal(new Set(signals).size, MAX_TRIES);
  assert.deepEqual(
    lines.map((line) => line.attempt),
    [1, 2],
  );
});

/**
 * PGE behind its load balancer: a node per connection, so a bad
 * connection is Go's stock 404 on every request it carries. The first
 * `bad` connections are bad, any later one answers the list. Kept alive
 * (Node's default), so a reused connection would stay bad.
 */
async function perConnection(bad: number) {
  const sockets = new Map<Socket, number>();
  const open = new Set<Socket>();
  const server: Server = createServer((request, response) => {
    const index = sockets.get(request.socket) ?? 0;
    if (index < bad) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("404 page not found\n");
    } else {
      response.writeHead(200, {
        "Content-Type": "application/json",
        "X-Nginx-Cache": "MISS",
      });
      response.end(JSON.stringify([raw()]));
    }
  });
  const requests: number[] = [];
  server.on("connection", (socket) => {
    sockets.set(socket, sockets.size);
    open.add(socket);
    socket.on("close", () => open.delete(socket));
  });
  server.on("request", (request) =>
    requests.push(sockets.get(request.socket) ?? -1),
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: outagesUrl(`http://127.0.0.1:${port}`),
    /** The connection of each request, in order. */
    requests,
    /** Resolves once every connection is closed. */
    drained: async () => {
      while (open.size > 0) await new Promise((r) => setTimeout(r, 5));
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

/**
 * The real fetch, recording each try's dispatcher (what fetch is given) and
 * each agent destroyed (Agent's destroy, spied on until `restore`).
 */
function recordingFetch() {
  const dispatchers: unknown[] = [];
  const get = ((input: string | URL, init?: RequestInit) => {
    dispatchers.push((init as { dispatcher: unknown }).dispatcher);
    return fetch(input, init);
  }) as typeof fetch;
  const destroy = mock.method(Agent.prototype, "destroy");
  const destroyed = () => destroy.mock.calls.map((call) => call.this as Agent);
  return { get, dispatchers, destroyed, restore: () => destroy.mock.restore() };
}

test("fetch: each try over its own connection, so a bad one is left behind", async () => {
  for (const bad of [1, 2]) {
    const pge = await perConnection(bad);
    const { get, dispatchers, destroyed, restore } = recordingFetch();
    try {
      const feed = await fetchOutages(pge.url, {
        fetch: get,
        token: TOKEN,
        log: () => {},
        sleep: async () => {},
      });
      assert.equal(feed.attempts, bad + 1);
      assert.equal(feed.items.length, 1);
      // One request per connection: try n on connection n.
      assert.deepEqual(
        pge.requests,
        Array.from({ length: bad + 1 }, (_, i) => i),
      );
      assert.equal(new Set(dispatchers).size, bad + 1);
      assert.equal(new Set(destroyed()).size, bad + 1);
      assert.ok(destroyed().every((agent) => agent.destroyed));
      await pge.drained();
    } finally {
      restore();
      await pge.close();
    }
  }
});

test("fetch: every connection bad, the cap; each try's agent destroyed, none left open", async () => {
  const pge = await perConnection(Number.POSITIVE_INFINITY);
  const { get, dispatchers, destroyed, restore } = recordingFetch();
  const { lines, log } = logger();
  try {
    await assert.rejects(
      fetchOutages(pge.url, {
        fetch: get,
        token: TOKEN,
        log,
        sleep: async () => {},
      }),
    );
    assert.deepEqual(
      pge.requests,
      Array.from({ length: MAX_TRIES }, (_, i) => i),
    );
    assert.equal(lines.at(-1)?.pge, "http-error");
    assert.equal(lines.at(-1)?.attempts, MAX_TRIES);
    assert.equal(new Set(dispatchers).size, MAX_TRIES);
    assert.equal(new Set(destroyed()).size, MAX_TRIES);
    assert.ok(destroyed().every((agent) => agent.destroyed));
    await pge.drained();
  } finally {
    restore();
    await pge.close();
  }
});

test("upstream: the official URL and the token by default; the mock is refused in production", async () => {
  const plain = await upstream({ PGE_API_TOKEN: TOKEN });
  assert.equal(plain.url, URL_49);
  assert.equal(plain.token, TOKEN);
  assert.equal(plain.fetch, fetch);
  const other = await upstream({ PGE_API_URL: "http://127.0.0.1:9/" });
  assert.equal(
    other.url,
    "http://127.0.0.1:9/api/power-outage?regionIdentifier=49",
  );
  assert.equal(other.token, undefined);
  const mocked = await upstream({ PGE_API_URL: "mock:none" });
  assert.equal(mocked.url, "mock:none");
  assert.equal(mocked.fetch, mockFetch);
  const production = await upstream({
    PGE_API_URL: "mock:ours",
    VERCEL_ENV: "production",
  });
  assert.equal(production.url, URL_49);
  assert.equal(production.fetch, fetch);
});

test("the mock: none, real, ours (derived, moved to now), failures; never in production", async () => {
  const get = (url: string, token = "x") =>
    mockFetch(url, { headers: { "X-Auth-Token": token } });
  assert.equal(await (await get("mock:none")).text(), "[]");
  assert.equal(await (await get("mock:real")).text(), REAL_2026_11_11);
  assert.equal((await mockFetch("mock:none")).status, 401);
  for (const [fail, status] of [
    ["500", 500],
    ["401", 401],
    ["429", 429],
  ] as const)
    assert.equal((await get(`mock:ours?fail=${fail}`)).status, status);
  assert.match(await (await get("mock:ours?fail=html")).text(), /DOCTYPE/);
  const now = Date.now();
  const items = parse(JSON.parse(await (await get("mock:ours")).text()));
  const failure = items.find((item) => item.uuid === FAILURE_ID) as PgeOutage;
  // The failure: on now.
  assert.ok(Date.parse(failure.ranges[0].start) <= now);
  assert.ok(Date.parse(failure.ranges[0].end) > now);
  // The planned ones: from tomorrow, clock times kept.
  const planned = items.filter((item) => item.uuid !== FAILURE_ID);
  assert.ok(planned.every((item) => Date.parse(item.ranges[0].start) > now));
  assert.ok(
    planned.some((item) => item.ranges[0].start.slice(11, 16) === "08:00"),
  );
  const before = process.env.VERCEL_ENV;
  process.env.VERCEL_ENV = "production";
  try {
    await assert.rejects(get("mock:none"), /off in production/);
  } finally {
    process.env.VERCEL_ENV = before;
  }
});

test("the mock's files: ours only, the derived states, failing failingAgo back", async () => {
  const now = Date.parse("2026-11-11T16:52:00Z");
  const files = await mockFiles("mock:ours?failingAgo=70", now);
  const feed = parseOutagesFile(files.feed);
  const ids = feed?.items.map((item) => item.uuid) ?? [];
  assert.ok(ids.includes(REVOKED_ID));
  assert.ok(ids.includes(NO_RANGES_ID));
  assert.ok(ids.includes(FAILURE_ID));
  assert.ok(!ids.some((id) => id.startsWith("a11e1eea")));
  assert.equal(
    feed?.items.find((item) => item.uuid === REVOKED_ID)?.revoked,
    true,
  );
  assert.equal(feed?.fetchedAt, "2026-11-11T16:42:00+01:00");
  assert.deepEqual(JSON.parse(files.checks).sources.pge, {
    ok: false,
    since: "2026-11-11T16:42:00+01:00",
  });
  await assert.rejects(mockFiles("mock:ours?fail=500", now));
  assert.equal(derivedOurs().length, 8);
});

test("the file: written with its version, read back; another version throws", () => {
  const feed = {
    fetchedAt: "2026-11-11T17:52:00+01:00",
    items: parse([raw()]),
  };
  assert.deepEqual(parseOutagesFile(outagesFile(feed)), feed);
  assert.equal(parseOutagesFile(null), null);
  assert.throws(() => parseOutagesFile('{"version":0}'), /not version/);
});
