import { describe, expect, test } from "bun:test";
import Keyv, { type KeyvBridgeStore } from "keyv";
import { createAbrClient } from "../src/index";
import { fakeFetch, fixture, xmlResponse } from "./helpers";

// This is the Cloudflare Workers KV adapter from the README, word for word.
// The test checks it type-checks against keyv's store type and works with Keyv.

// --- README: Workers KV adapter -------------------------------------------
/** The parts of a Workers KV namespace the adapter uses. */
interface KvNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: {
    prefix?: string;
    cursor?: string;
  }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }>;
}

/** A Keyv store backed by Workers KV. KV's shortest expiry is 60 seconds. */
function workersKvStore(kv: KvNamespaceLike, prefix = ""): KeyvBridgeStore {
  return {
    async get(key: string) {
      return (await kv.get(prefix + key)) ?? undefined;
    },
    async set(key: string, value: unknown, ttl?: number) {
      const options =
        ttl === undefined ? undefined : { expirationTtl: Math.max(60, Math.ceil(ttl / 1000)) };
      await kv.put(prefix + key, String(value), options);
      return true;
    },
    async delete(key: string) {
      await kv.delete(prefix + key);
      return true;
    },
    async clear() {
      // Collect first, then delete, so deleting doesn't disturb the listing.
      const names: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await kv.list({ prefix, cursor });
        names.push(...page.keys.map((entry) => entry.name));
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor !== undefined);
      await Promise.all(names.map((name) => kv.delete(name)));
    },
    // Keyv uses this to find one namespace's keys when it clears a namespace.
    async *iterator() {
      let cursor: string | undefined;
      do {
        const page = await kv.list({ prefix, cursor });
        for (const { name } of page.keys) {
          yield [name.slice(prefix.length), (await kv.get(name)) ?? undefined];
        }
        cursor = page.list_complete ? undefined : page.cursor;
      } while (cursor !== undefined);
    },
  };
}
// --- end README -----------------------------------------------------------

/** An in-memory stand-in for a KV namespace, with two-key pages to test paging. */
function fakeKv() {
  const data = new Map<string, { value: string; expirationTtl?: number }>();
  const kv: KvNamespaceLike = {
    async get(key) {
      return data.get(key)?.value ?? null;
    },
    async put(key, value, options) {
      data.set(key, { value, expirationTtl: options?.expirationTtl });
    },
    async delete(key) {
      data.delete(key);
    },
    async list(options) {
      const names = [...data.keys()].filter((name) => name.startsWith(options?.prefix ?? ""));
      const start = Number(options?.cursor ?? 0);
      const keys = names.slice(start, start + 2).map((name) => ({ name }));
      const done = start + 2 >= names.length;
      return { keys, list_complete: done, cursor: done ? undefined : String(start + 2) };
    },
  };
  return { kv, data };
}

describe("Workers KV adapter", () => {
  test("works as the ABR client's cache, with KV's 60 second minimum TTL", async () => {
    const { kv, data } = fakeKv();
    const fetch = fakeFetch(xmlResponse(await fixture("abr/xml-abn-v202001-ato.xml")));
    const client = createAbrClient({
      guid: "00000000-0000-0000-0000-000000000000",
      fetch,
      cache: workersKvStore(kv, "biz:"),
      notFoundTtlMs: 1_000,
    });
    await client.lookupAbn("51824753556");
    await client.lookupAbn("51824753556");
    expect(fetch.calls).toHaveLength(1);
    const entry = data.get("biz:abr::r2:abn:51824753556");
    expect(entry?.expirationTtl).toBe(90 * 24 * 60 * 60);
    expect(JSON.parse(entry?.value ?? "{}").value.found).toBe(true);
  });

  test("get, set without TTL, delete and paged clear", async () => {
    const { kv, data } = fakeKv();
    const keyv = new Keyv({ store: workersKvStore(kv), namespace: "t" });
    await keyv.set("a", 1, 500);
    expect(data.get("t::a")?.expirationTtl).toBe(60);
    await keyv.set("b", 2);
    expect(data.get("t::b")?.expirationTtl).toBeUndefined();
    await keyv.set("c", 3);
    expect(await keyv.get("b")).toBe(2);
    expect(await keyv.get("missing")).toBeUndefined();
    expect(await keyv.delete("b")).toBe(true);
    await keyv.set("d", 4);
    await keyv.set("e", 5);
    data.set("other::x", { value: "keep" });
    // Clearing a namespace deletes only that namespace's keys.
    await keyv.clear();
    expect([...data.keys()]).toEqual(["other::x"]);
    // Without a namespace, clear() deletes everything under the adapter's prefix.
    for (const name of ["p", "q", "r", "s", "t"]) data.set(name, { value: name });
    await workersKvStore(kv).clear();
    expect(data.size).toBe(0);
  });
});
