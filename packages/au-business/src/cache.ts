import Keyv, { type KeyvStorageAdapter } from "keyv";

/**
 * What a client accepts as its cache: a Keyv instance (used as it is), any
 * Keyv storage adapter (such as `@keyv/redis`), or a Map-like store.
 */
export type CacheOption = Keyv | KeyvStorageAdapter | Map<string, unknown> | object;

/** Wrap the cache option in a Keyv instance. */
export function resolveCache(cache: CacheOption | undefined, namespace: string): Keyv {
  if (cache === undefined) return new Keyv({ namespace });
  if (isKeyv(cache)) return cache;
  return new Keyv({ store: cache, namespace });
}

function isKeyv(value: object): value is Keyv {
  if (value instanceof Keyv) return true;
  // A Keyv from another copy of the package: it has the raw accessors adapters lack.
  const candidate = value as Record<string, unknown>;
  return typeof candidate.getRaw === "function" && typeof candidate.setRaw === "function";
}

/**
 * What a client stores: a record, or a marker for "not on the register".
 * `version` is the shape of the record when it was stored; entries written
 * before 1.1 have none.
 */
export type CacheEntry<T> = { found: true; record: T; version?: number } | { found: false };

/**
 * Read from the cache, treating any cache failure as a miss. When `version`
 * is given, a record stored with any other version (or none) is a miss too,
 * so it is fetched again rather than returned without newer fields. A "not
 * found" entry has no record, so it holds whatever the version.
 */
export async function cacheGet<T>(
  cache: Keyv,
  key: string,
  version?: number,
): Promise<CacheEntry<T> | undefined> {
  try {
    const value = (await cache.get(key)) as CacheEntry<T> | undefined;
    if (value === null || typeof value !== "object" || !("found" in value)) return undefined;
    if (version !== undefined && value.found && value.version !== version) return undefined;
    return value;
  } catch {
    return undefined;
  }
}

/** Write to the cache, ignoring any cache failure. */
export async function cacheSet<T>(
  cache: Keyv,
  key: string,
  entry: CacheEntry<T>,
  ttlMs: number,
): Promise<void> {
  try {
    await cache.set(key, entry, ttlMs);
  } catch {
    // A broken cache shouldn't break lookups.
  }
}
