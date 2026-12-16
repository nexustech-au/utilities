import { describe, expect, test } from "bun:test";
import {
  createNzbnClient,
  isActiveNzbnStatus,
  NzbnError,
  normaliseNzbnRecord,
  normaliseNzbnSearchResults,
} from "../src/index";
import { deafFetch, fakeFetch, fixture, jsonResponse } from "./helpers";

// The NZBN fixtures in test/fixtures/nzbn are built by hand from the NZBN API
// v5 OpenAPI definition (the FullEntity, SearchEntityResponse and ErrorResponse
// schemas), downloaded from https://portal.api.business.govt.nz/api/nzbn on
// 12 December 2026. The official examples hold only placeholder values
// ("string"), so the values are made up: the businesses are fictional, and the
// NZBNs and IRD numbers just pass their check digits. No live NZBN response
// was available to check against.

const KEY = "test-subscription-key";

describe("normaliseNzbnRecord", () => {
  test("a registered company", async () => {
    const record = normaliseNzbnRecord(await fixture("nzbn/entity-registered.json"), {
      retrievedAt: new Date("2026-12-12T00:00:00Z"),
    });
    expect(record).toEqual({
      scheme: "nzbn",
      id: "9429000000017",
      nzbn: "9429000000017",
      name: "EXAMPLE TRADING LIMITED",
      status: "Registered",
      statusFrom: null,
      active: true,
      entityType: { code: "LTD", name: "NZ Limited Company" },
      gst: {
        registered: true,
        from: "2010-07-01",
        to: null,
        history: [{ number: "96088373", from: "2010-07-01", to: null }],
      },
      tradingNames: [
        { name: "Example Trading", from: "2010-06-01", to: null, current: true },
        { name: "Example Old Brand", from: "2011-01-10", to: "2015-08-31", current: false },
      ],
      businessNames: [],
      previousNames: [],
      statusHistory: [],
      location: { country: "NZ", region: null, postcode: "1010" },
      acn: null,
      abn: null,
      sourceRegister: "COMPANY",
      sourceRegisterId: "1234567",
      registrationDate: "2010-05-17",
      gstNumbers: ["96088373"],
      retrievedAt: "2026-12-12T00:00:00.000Z",
      lastUpdated: "2026-03-21",
    });
  });

  test("a removed overseas company with history merged in", async () => {
    const text = await fixture("nzbn/entity-removed-overseas.json");
    const record = normaliseNzbnRecord(JSON.parse(text), { includeRaw: true });
    expect(record).toMatchObject({
      nzbn: "9429000000024",
      status: "Removed",
      statusFrom: "2021-11-30",
      active: false,
      abn: "88000014675",
      acn: "000014675",
      location: null,
      gstNumbers: [],
      gst: { registered: false, from: null, to: null, history: [] },
      previousNames: [
        {
          name: "EXAMPLE ORIGINAL PTY LIMITED",
          from: "2004-09-08",
          to: "2012-01-01",
          current: false,
        },
      ],
    });
    expect(record.statusHistory).toHaveLength(2);
    expect(record.raw).toBeDefined();
    expect(Date.parse(record.retrievedAt)).not.toBeNaN();
  });

  test("sparse input", () => {
    const record = normaliseNzbnRecord(
      {
        nzbn: "9429000000017",
        entityStatusCode: "50",
        entityTypeCode: "LTD",
        addresses: [{ addressType: "OTHER", postCode: "9999" }, { addressType: "POSTAL" }],
        tradingNames: [{ name: "" }, { name: "Named" }],
        gstNumbers: [{ gstNumber: "" }, { gstNumber: "49091850" }],
        entityNames: [{ entityName: "Current" }],
        entityStatuses: [{}],
      },
      { retrievedAt: "2026-12-12T00:00:00Z" },
    );
    expect(record).toMatchObject({
      name: "",
      status: "50",
      entityType: { code: "LTD", name: "LTD" },
      location: { country: "NZ", region: null, postcode: null },
      tradingNames: [{ name: "Named", from: null, to: null, current: true }],
      gstNumbers: ["49091850"],
      gst: { registered: true, from: null },
      previousNames: [],
      statusHistory: [],
    });
    expect(normaliseNzbnRecord({ nzbn: "9429000000017", entityStatusCode: 50 }).status).toBe("50");
    expect(normaliseNzbnRecord({ nzbn: "9429000000017" }).active).toBe(false);
    expect(normaliseNzbnRecord({ nzbn: "9429000000017" }).entityType).toBeNull();
  });

  test("errors", async () => {
    expect(() => normaliseNzbnRecord("{oops")).toThrow(NzbnError);
    expect(() => normaliseNzbnRecord("[]")).toThrow("not an object");
    expect(() => normaliseNzbnRecord({ name: "x" })).toThrow("no NZBN");
    const error = await fixture("nzbn/error-401.json");
    expect(() => normaliseNzbnRecord(error)).toThrow("invalid subscription key");
  });
});

describe("isActiveNzbnStatus", () => {
  test.each([
    ["Registered", true],
    ["InLiquidation", true],
    ["VoluntaryAdministration", true],
    ["Removed", false],
    ["RemovedClosed", false],
    ["Inactive", false],
    ["Closed", false],
    ["", false],
  ])("%s", (status, active) => {
    expect(isActiveNzbnStatus(status)).toBe(active);
  });
});

describe("normaliseNzbnSearchResults", () => {
  test("the search response", async () => {
    const results = normaliseNzbnSearchResults(await fixture("nzbn/search.json"));
    expect(results.total).toBe(7);
    expect(results.page).toBe(0);
    expect(results.pageSize).toBe(2);
    expect(results.items).toEqual([
      {
        scheme: "nzbn",
        id: "9429000000017",
        name: "EXAMPLE TRADING LIMITED",
        nameType: "entity",
        status: "Registered",
        active: true,
        score: null,
        location: null,
      },
      {
        scheme: "nzbn",
        id: "9429000000024",
        name: "EXAMPLE HOLDINGS PTY LIMITED",
        nameType: "entity",
        status: "Removed",
        active: false,
        score: null,
        location: null,
      },
    ]);
  });

  test("sparse and bad input", () => {
    expect(
      normaliseNzbnSearchResults({ items: [{ nzbn: "1" }, { nzbn: "9429000000017" }] }),
    ).toEqual({
      total: 1,
      page: 0,
      pageSize: 1,
      items: [
        {
          scheme: "nzbn",
          id: "9429000000017",
          name: "",
          nameType: "entity",
          status: null,
          active: null,
          score: null,
          location: null,
        },
      ],
    });
    expect(() => normaliseNzbnSearchResults("{oops")).toThrow(NzbnError);
    expect(() => normaliseNzbnSearchResults("[]")).toThrow(NzbnError);
  });
});

describe("createNzbnClient", () => {
  test("needs a credential", () => {
    expect(() => createNzbnClient({})).toThrow(TypeError);
    expect(() => createNzbnClient({ subscriptionKey: "  " })).toThrow("subscription key");
  });

  test("looks up an NZBN with the subscription key and caches it", async () => {
    const fetch = fakeFetch(jsonResponse(await fixture("nzbn/entity-registered.json")));
    const client = createNzbnClient({ subscriptionKey: KEY, fetch });
    const record = await client.lookup("9429 0000 00017");
    expect(record?.name).toBe("EXAMPLE TRADING LIMITED");
    expect(fetch.calls[0]?.url.href).toBe(
      "https://api.business.govt.nz/gateway/nzbn/v5/entities/9429000000017",
    );
    expect(fetch.calls[0]?.headers.get("Ocp-Apim-Subscription-Key")).toBe(KEY);
    expect(fetch.calls[0]?.headers.get("Authorization")).toBeNull();
    await client.lookup("9429000000017");
    expect(fetch.calls).toHaveLength(1);
    await client.lookup("9429000000017", { fresh: true });
    expect(fetch.calls).toHaveLength(2);
    const cached = (await client.cache.get("nzbn:9429000000017")) as { record: { raw?: unknown } };
    expect(cached.record.raw).toBeUndefined();
  });

  test("sandbox, OAuth token and base URL override", async () => {
    const body = await fixture("nzbn/entity-registered.json");
    const sandbox = fakeFetch(jsonResponse(body));
    const client = createNzbnClient({
      getAccessToken: async () => "token-123",
      environment: "sandbox",
      fetch: sandbox,
    });
    await client.lookup("9429000000017");
    expect(sandbox.calls[0]?.url.href).toStartWith("https://api.business.govt.nz/sandbox/nzbn/v5/");
    expect(sandbox.calls[0]?.headers.get("Authorization")).toBe("Bearer token-123");
    expect(sandbox.calls[0]?.headers.get("Ocp-Apim-Subscription-Key")).toBeNull();

    const proxy = fakeFetch(jsonResponse(body));
    await createNzbnClient({
      subscriptionKey: KEY,
      baseUrl: "https://proxy.example/nzbn/",
      fetch: proxy,
    }).lookup("9429000000017");
    expect(proxy.calls[0]?.url.href).toBe("https://proxy.example/nzbn/entities/9429000000017");
  });

  test("never calls the API for an invalid NZBN", async () => {
    const fetch = fakeFetch([]);
    const client = createNzbnClient({ subscriptionKey: KEY, fetch });
    await expect(client.lookup("9429000000018")).rejects.toMatchObject({ code: "invalid" });
    await expect(client.lookup("4006381333931")).rejects.toMatchObject({ code: "invalid" });
    await expect(client.isRegisteredForGst("x")).rejects.toBeInstanceOf(NzbnError);
    expect(fetch.calls).toHaveLength(0);
  });

  test("caches 404 as not found; never caches errors", async () => {
    const fetch = fakeFetch([
      jsonResponse({ status: "404", errorDescription: "Not found" }, 404),
      jsonResponse(await fixture("nzbn/error-401.json"), 401),
      jsonResponse("not json", 500),
      new Response(JSON.stringify({ message: "Rate limit is exceeded" }), {
        status: 429,
        headers: { "Content-Type": "application/json", "Retry-After": "30" },
      }),
      jsonResponse({}, 400),
    ]);
    const client = createNzbnClient({ subscriptionKey: KEY, fetch });
    expect(await client.lookup("9429000000017")).toBeNull();
    expect(await client.lookup("9429000000017")).toBeNull();
    expect(await client.isRegisteredForGst("9429000000017")).toBe(false);
    expect(fetch.calls).toHaveLength(1);

    await expect(client.lookup("9429000000024")).rejects.toMatchObject({
      code: "auth",
      status: 401,
      detail: "Access denied due to invalid subscription key.",
    });
    await expect(client.lookup("9429000000024")).rejects.toMatchObject({ code: "unavailable" });
    await expect(client.lookup("9429000000024")).rejects.toMatchObject({
      code: "rate-limited",
      detail: "Rate limit is exceeded",
      retryAfterMs: 30_000,
    });
    await expect(client.lookup("9429000000024")).rejects.toMatchObject({ code: "invalid" });
    expect(fetch.calls).toHaveLength(5);
  });

  test("times out", async () => {
    const client = createNzbnClient({ subscriptionKey: KEY, fetch: deafFetch, timeoutMs: 20 });
    await expect(client.lookup("9429000000017")).rejects.toMatchObject({ code: "timeout" });
  });

  test("searches with filters", async () => {
    const fetch = fakeFetch([
      jsonResponse(await fixture("nzbn/search.json")),
      jsonResponse(await fixture("nzbn/search.json")),
      jsonResponse({}, 404),
    ]);
    const client = createNzbnClient({ subscriptionKey: KEY, fetch });
    const results = await client.search(" example ", {
      page: 1,
      pageSize: 2,
      entityStatus: ["Registered", "InLiquidation"],
      entityType: "NZCompany",
      industryCode: "M700010",
    });
    expect(results.items).toHaveLength(2);
    expect(Object.fromEntries(fetch.calls[0]?.url.searchParams ?? [])).toEqual({
      "search-term": "example",
      "entity-status": "Registered,InLiquidation",
      "entity-type": "NZCompany",
      "industry-code": "M700010",
      page: "1",
      "page-size": "2",
    });
    await client.search("example", { page: -3, pageSize: 0 });
    expect(fetch.calls[1]?.url.searchParams.get("page")).toBe("0");
    expect(fetch.calls[1]?.url.searchParams.get("page-size")).toBe("1");
    expect(await client.search("nothing")).toEqual({ total: 0, page: 0, pageSize: 0, items: [] });
    await expect(client.search(" ")).rejects.toMatchObject({ code: "invalid" });
  });

  test("isRegisteredForGst uses the GST number's start date in NZ time", async () => {
    const fetch = fakeFetch(jsonResponse(await fixture("nzbn/entity-registered.json")));
    const client = createNzbnClient({ subscriptionKey: KEY, fetch, includeRaw: true });
    expect(await client.isRegisteredForGst("9429000000017")).toBe(true);
    // 1 July 2010 starts at 12:00 UTC on 30 June in New Zealand.
    expect(
      await client.isRegisteredForGst("9429000000017", { asAt: new Date("2010-06-30T12:30:00Z") }),
    ).toBe(true);
    expect(
      await client.isRegisteredForGst("9429000000017", { asAt: new Date("2010-06-30T11:00:00Z") }),
    ).toBe(false);
    expect(fetch.calls).toHaveLength(1);
    expect((await client.lookup("9429000000017"))?.raw).toBeDefined();
  });
});
