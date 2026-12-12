import { describe, expect, test } from "bun:test";
import {
  type Address,
  checkAddressOnline,
  createAusPostLocalityLookup,
  createHttpLocalityLookup,
  type Locality,
  type LocalityLookup,
} from "../src/index";

interface Call {
  url: string;
  init?: RequestInit;
}

/** A fake fetch that answers from a function and records each call. */
function fakeFetch(answer: (url: string) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetch = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return answer(url);
  };
  return { fetch, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("createAusPostLocalityLookup", () => {
  test("suburbsForPostcode reads an array and sends the key", async () => {
    const { fetch, calls } = fakeFetch(() =>
      json({
        localities: {
          locality: [
            {
              category: "Delivery Area",
              id: 3766,
              latitude: -35.17,
              location: "HALL",
              longitude: 149.07,
              postcode: "2618",
              state: "ACT",
            },
            { category: "Delivery Area", location: "WALLAROO", postcode: "2618", state: "NSW" },
            { location: "ELSEWHERE", postcode: "2619", state: "NSW" },
            { location: "BAD STATE", postcode: "2618", state: "OT" },
            "not an object",
          ],
        },
      }),
    );
    const lookup = createAusPostLocalityLookup({ apiKey: "k", fetch });
    const localities = await lookup.suburbsForPostcode("2618");
    expect(localities).toEqual([
      {
        suburb: "Hall",
        state: "ACT",
        postcode: "2618",
        category: "Delivery Area",
        latitude: -35.17,
        longitude: 149.07,
      },
      { suburb: "Wallaroo", state: "NSW", postcode: "2618", category: "Delivery Area" },
    ]);
    expect(calls[0]?.url).toBe("https://digitalapi.auspost.com.au/postcode/search.json?q=2618");
    expect(calls[0]?.init?.headers).toMatchObject({ "AUTH-KEY": "k" });
  });

  test("a single result is an object, and bad coordinates are dropped", async () => {
    const { fetch, calls } = fakeFetch(() =>
      json({
        localities: {
          locality: {
            location: "TEXAS",
            postcode: 4385,
            state: "QLD",
            latitude: 0,
            longitude: 0,
          },
        },
      }),
    );
    const lookup = createAusPostLocalityLookup({
      apiKey: "k",
      fetch,
      baseUrl: "https://test.example/",
    });
    expect(await lookup.postcodesForSuburb("Texas", "QLD")).toEqual([
      { suburb: "Texas", state: "QLD", postcode: "4385" },
    ]);
    expect(calls[0]?.url).toBe("https://test.example/postcode/search.json?q=Texas&state=QLD");
  });

  test("postcodesForSuburb keeps exact names only", async () => {
    const { fetch } = fakeFetch(() =>
      json({
        localities: {
          locality: [
            { location: "ST KILDA", postcode: "3182", state: "VIC" },
            { location: "ST KILDA EAST", postcode: "3183", state: "VIC" },
            { location: "ST KILDA", postcode: "800", state: "SA" },
            { location: "ST KILDA", postcode: "5110x", state: "SA" },
          ],
        },
      }),
    );
    const lookup = createAusPostLocalityLookup({ apiKey: "k", fetch });
    const found = await lookup.postcodesForSuburb("St Kilda");
    expect(found.map((l) => `${l.postcode} ${l.state}`)).toEqual(["3182 VIC", "0800 SA"]);
  });

  test("no results", async () => {
    const { fetch } = fakeFetch(() => json({ localities: "" }));
    const lookup = createAusPostLocalityLookup({ apiKey: "k", fetch });
    expect(await lookup.suburbsForPostcode("0100")).toEqual([]);
  });

  test("HTTP errors throw", async () => {
    const { fetch } = fakeFetch(() => json({}, 401));
    const lookup = createAusPostLocalityLookup({ apiKey: "bad", fetch });
    expect(lookup.suburbsForPostcode("3000")).rejects.toThrow("HTTP 401");
  });

  test("slow answers time out", async () => {
    const fetch = (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      });
    const lookup = createAusPostLocalityLookup({ apiKey: "k", fetch, timeoutMs: 5 });
    expect(lookup.suburbsForPostcode("3000")).rejects.toThrow("aborted");
  });

  test("uses the global fetch by default", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () => json({ localities: "" })) as unknown as typeof fetch;
    try {
      const lookup = createAusPostLocalityLookup({ apiKey: "k" });
      expect(await lookup.suburbsForPostcode("3000")).toEqual([]);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("createHttpLocalityLookup", () => {
  test("requests and response shape", async () => {
    const { fetch, calls } = fakeFetch((url) =>
      url.includes("/postcodes/")
        ? json({ localities: [{ suburb: "St Kilda", state: "VIC", postcode: "3182" }] })
        : json({ localities: [{ suburb: "ST KILDA", state: "VIC", postcode: "3182" }] }),
    );
    const lookup = createHttpLocalityLookup({
      baseUrl: "https://localities.example/v1/",
      fetch,
      headers: { authorization: "Bearer t" },
    });
    expect(await lookup.suburbsForPostcode("3182")).toEqual([
      { suburb: "St Kilda", state: "VIC", postcode: "3182" },
    ]);
    expect(await lookup.postcodesForSuburb("St Kilda", "VIC")).toHaveLength(1);
    expect(await lookup.postcodesForSuburb("St Kilda")).toHaveLength(1);
    expect(calls.map((call) => call.url)).toEqual([
      "https://localities.example/v1/postcodes/3182",
      "https://localities.example/v1/localities?name=St+Kilda&state=VIC",
      "https://localities.example/v1/localities?name=St+Kilda",
    ]);
    expect(calls[0]?.init?.headers).toEqual({
      accept: "application/json",
      authorization: "Bearer t",
    });
  });

  test("404 and missing lists mean nothing found", async () => {
    const lookup = createHttpLocalityLookup({
      baseUrl: "https://x.example",
      fetch: fakeFetch((url) => (url.includes("postcodes") ? json({}, 404) : json({}))).fetch,
    });
    expect(await lookup.suburbsForPostcode("0100")).toEqual([]);
    expect(await lookup.postcodesForSuburb("Nowhere")).toEqual([]);
  });
});

function memoryLookup(data: Locality[], fail = false): LocalityLookup {
  return {
    async suburbsForPostcode(postcode) {
      if (fail) throw new Error("offline");
      return data.filter((l) => l.postcode === postcode);
    },
    async postcodesForSuburb(suburb) {
      if (fail) throw "offline";
      return data.filter((l) => l.suburb.toUpperCase() === suburb.toUpperCase());
    },
  };
}

const data: Locality[] = [
  { suburb: "St Kilda", state: "VIC", postcode: "3182" },
  { suburb: "St Kilda", state: "SA", postcode: "5110" },
  { suburb: "Balaclava", state: "VIC", postcode: "3183" },
  { suburb: "Elwood", state: "VIC", postcode: "3184" },
];

const stKilda: Address = {
  addressLine: ["15 Smith Street"],
  suburb: "ST KILDA",
  state: "VIC",
  postcode: "3182",
  country: "AU",
};

describe("checkAddressOnline", () => {
  test("a match", async () => {
    expect(await checkAddressOnline(stKilda, memoryLookup(data))).toEqual({
      checked: true,
      ok: true,
      issues: [],
      candidates: [],
    });
  });

  test("right suburb and postcode, wrong state", async () => {
    const result = await checkAddressOnline({ ...stKilda, state: "NSW" }, memoryLookup(data));
    expect(result.ok).toBe(false);
    expect(result.issues[0]?.code).toBe("state-postcode-mismatch");
    expect(result.candidates).toHaveLength(1);
  });

  test("territory codes fit where Australia Post files the territory under a state", async () => {
    const territories = memoryLookup([
      { suburb: "Christmas Island", state: "WA", postcode: "6798" },
      { suburb: "Norfolk Island", state: "NSW", postcode: "2899" },
      { suburb: "Jervis Bay", state: "ACT", postcode: "2540" },
    ]);
    const at = (suburb: string, postcode: string, state: Address["state"]) =>
      checkAddressOnline({ ...stKilda, suburb, postcode, state }, territories);
    expect((await at("Christmas Island", "6798", "OT")).ok).toBe(true);
    expect((await at("Norfolk Island", "2899", "")).ok).toBe(true);
    expect((await at("Jervis Bay", "2540", "JBT")).ok).toBe(true);
    expect((await at("Jervis Bay", "2540", "NSW")).ok).toBe(true);
    expect((await at("Christmas Island", "6798", "QLD")).ok).toBe(false);
    expect((await at("St Kilda", "3182", "")).ok).toBe(false);
  });

  test("suburb not in the postcode suggests its postcodes", async () => {
    const result = await checkAddressOnline({ ...stKilda, postcode: "3183" }, memoryLookup(data));
    expect(result.issues[0]?.code).toBe("suburb-postcode-mismatch");
    expect(result.candidates.map((l) => l.postcode)).toEqual(["3182", "5110"]);
  });

  test("an unknown suburb suggests the postcode's suburbs", async () => {
    const result = await checkAddressOnline(
      { ...stKilda, suburb: "Nowhere", postcode: "3184" },
      memoryLookup(data),
    );
    expect(result.candidates.map((l) => l.suburb)).toEqual(["Elwood"]);
  });

  test("an unknown postcode", async () => {
    const result = await checkAddressOnline({ ...stKilda, postcode: "3999" }, memoryLookup(data));
    expect(result.issues[0]?.code).toBe("invalid-postcode");
  });

  test("suggestions that fail are skipped", async () => {
    const lookup: LocalityLookup = {
      suburbsForPostcode: async () => [{ suburb: "Elwood", state: "VIC", postcode: "3184" }],
      postcodesForSuburb: async () => {
        throw new Error("offline");
      },
    };
    const result = await checkAddressOnline({ ...stKilda, postcode: "3184" }, lookup);
    expect(result.checked).toBe(true);
    expect(result.candidates.map((l) => l.suburb)).toEqual(["Elwood"]);
  });

  test("a failed lookup is not an answer", async () => {
    const result = await checkAddressOnline(stKilda, memoryLookup(data, true));
    expect(result).toEqual({
      checked: false,
      ok: false,
      issues: [
        { field: "postcode", code: "lookup-failed", message: "offline", severity: "warning" },
      ],
      candidates: [],
    });
    const thrown: LocalityLookup = {
      suburbsForPostcode: () => Promise.reject("down"),
      postcodesForSuburb: async () => [],
    };
    expect((await checkAddressOnline(stKilda, thrown)).issues[0]?.message).toBe("down");
  });
});
