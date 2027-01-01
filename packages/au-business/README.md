# @nexustech/au-business

Australian and New Zealand business identifiers, and clients for the registers that issue them.

- **Check digits**: ABN, GST branch numbers, ACN, ARBN, ARSN, NZBN, NZ IRD (and GST) numbers, GTIN-8/12/13/14 and GLN. Normalise, validate and format.
- **ABN from ACN**: work out a company's ABN from its ACN, and the ACN an ABN might hold.
- **`identify()`**: say which identifiers a string could be.
- **ABR client**: look up ABNs and ACNs on the Australian Business Register, search by name, and check GST registration.
- **NZBN client**: look up and search the New Zealand Business Number register, and check GST numbers.
- **One record shape**: every ABR response version, and the NZBN API, come back as the same tidy record.
- **Answers for a given day**: whether a record in hand was GST-registered or active on an invoice date, with no network.
- **Business names for matching**: `normaliseBusinessName` strips legal forms and splits "t/a" and "ATF" names, and `businessNameSimilarity` scores how alike two names are.
- **Caching with Keyv**: records are cached for 90 days by default, in memory or in Redis, Postgres, SQLite or Workers KV.
- **Runs anywhere**: Node 20+, Bun, browsers and Cloudflare Workers. It uses only standard web APIs.

## Install

```sh
bun add @nexustech/au-business
# or
npm install @nexustech/au-business
```

It's ESM only. Its one dependency is [Keyv](https://keyv.org).

## Check digits

Every check is a pure function. Inputs may have spaces, hyphens and a label such as "ABN".

```ts
import { formatAbn, isValidAbn, isValidAcn, normaliseAbn } from "@nexustech/au-business";

isValidAbn("ABN 51 824 753 556"); // true
normaliseAbn("51-824-753-556"); // "51824753556"
formatAbn("51824753556"); // "51 824 753 556"
isValidAcn("004 085 616"); // true
```

| Identifier          | Validate                 | Normalise                  | Format                                       | Rule                                                                                               |
| ------------------- | ------------------------ | -------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| ABN                 | `isValidAbn`             | `normaliseAbn`             | `formatAbn` "51 824 753 556"                 | Take 1 from the first digit, weight 10, 1, 3, 5, ... 19, sum divides by 89. No leading 0.          |
| GST branch          | `isValidGstBranchNumber` | `normaliseGstBranchNumber` | `formatGstBranchNumber` "51 824 753 556 004" | A valid ABN followed by a 3-digit branch number, 001 to 999.                                       |
| ACN                 | `isValidAcn`             | `normaliseAcn`             | `formatAcn` "000 014 675"                    | Weight the first 8 digits 8 down to 1; check digit is (10 - sum mod 10) mod 10.                    |
| ARBN                | `isValidArbn`            | `normaliseArbn`            | `formatArbn`                                 | Same as the ACN. ASIC says so.                                                                     |
| ARSN                | `isValidArsn`            | `normaliseArsn`            | `formatArsn`                                 | Same as the ACN. ASIC says so.                                                                     |
| NZBN                | `isValidNzbn`            | `normaliseNzbn`            | `formatNzbn`                                 | A GTIN-13 (GLN) under GS1 New Zealand's prefix 94.                                                 |
| IRD number (NZ GST) | `isValidIrdNumber`       | `normaliseIrdNumber`       | `formatIrdNumber` "049-091-850"              | Inland Revenue's mod 11 check with primary and secondary weights; range 10,000,000 to 200,000,000. |
| GTIN-8, 12, 13, 14  | `isValidGtin`            | `normaliseGtin`            |                                              | GS1 mod 10, weights 3 and 1 from the right.                                                        |
| GLN                 | `isValidGln`             |                            |                                              | A 13-digit GS1 key, same check as GTIN-13.                                                         |

Normalise functions return the digits, or `null` when the input has the wrong length or other characters. They don't test the check digits. Format functions return `null` for an invalid number.

More helpers:

```ts
import {
  acnCheckDigit,
  completeGtin,
  formatNzbn,
  gs1CheckDigit,
  irdCheckDigit,
  isValidNzGstNumber,
} from "@nexustech/au-business";

acnCheckDigit("00408561"); // 6
completeGtin("400638133393"); // "4006381333931"
gs1CheckDigit("400638133393"); // 1
irdCheckDigit("4909185"); // 0, or null when no check digit exists
isValidNzGstNumber("49-091-850"); // true: the NZ GST number is the IRD number
formatNzbn("9429000000017", { grouped: true }); // "9429 000 000 017"
```

ARBNs and ARSNs were added because ASIC issues them with the ACN formula and they turn up in the same places as ACNs. GLNs were added because NZBNs and NZBN organisation parts are GLNs. Tax file numbers are in `@nexustech/au-tax`.

### GST branch numbers

A GST branch has its own registration number: the parent's ABN followed by a 3-digit branch number, as in "51 824 753 556 004". Its tax invoices show that number.

```ts
import { parseGstBranchNumber } from "@nexustech/au-business";

parseGstBranchNumber("51 824 753 556 004"); // { abn: "51824753556", branch: "004" }
parseGstBranchNumber("51 824 753 556 000"); // null: 000 is not a branch
```

`identify` reports them as `"gst-branch"`. A 14-digit number can also be a valid GTIN-14, so check the context.

### ABN from ACN

A company's ABN is its ACN with two check digits in front.

```ts
import { abnFromAcn, possibleAcnFromAbn } from "@nexustech/au-business";

abnFromAcn("000 014 675"); // "88000014675"
possibleAcnFromAbn("88 000 014 675"); // "000014675"
possibleAcnFromAbn("51 824 753 556"); // null
```

When the ACN's weighted sum divides by 89, both "10" and "99" make a valid ABN. `abnFromAcn` returns "99" then, so the prefix is always 11 to 99. Look the ABN up to be sure.

`possibleAcnFromAbn` (also exported as `acnFromAbn`) only says the ABN _could_ be a company ABN. About 1 in 10 other ABNs (sole traders, trusts, partnerships) also end in 9 digits that pass the ACN check. For the real answer, use the `acn` field of an ABR record.

### Restoring dropped leading zeros

Spreadsheets, CSV exports and old databases often store identifiers as numbers, so leading zeros are lost: ACN 004 085 616 becomes 4085616, and GLN 0614141000012 becomes 614141000012. The check functions don't guess: `isValidAcn("4085616")` is false.

`restoreAcn` and `restoreGln` put the zeros back, but only when the padded value passes its check digit. They always say whether they did.

```ts
import { restoreAcn, restoreGln } from "@nexustech/au-business";

restoreAcn("4085616"); // { value: "004085616", restored: true }
restoreAcn("004 085 616"); // { value: "004085616", restored: false }
restoreAcn("4085617"); // null: fails the check digit

restoreGln("614141000012"); // { value: "0614141000012", restored: true }
restoreGln("0614141000012"); // { value: "0614141000012", restored: false }
```

- `restoreAcn` pads 7 or 8 digits to 9. `restoreGln` pads 12 digits to 13.
- A value already at full length comes back with `restored: false`, so you can use one function for every row.
- The short value must look like a stored number: digits only, no leading 0, and an optional "ACN" or "GLN" label. Spaces inside, hyphens and spreadsheet forms such as "4085616.0" or "5.18248E+10" give `null`.
- When `restored` is true, tell the user or record it.

Use `restoreAcn` only for values you already know are ACNs, such as an ACN column. About 1 in 10 random 7 or 8 digit numbers pass the ACN check.

A 12-digit number could also be a GTIN body without its check digit. `completeGtin` appends a check digit to a body; `restoreGln` puts back the 0 of a whole GLN. Pick the one that matches your data. A restored GLN starts with 0, so it is never an NZBN.

`identify` never restores zeros, and nor do the `isValid` and `normalise` functions. IRD numbers need no restoring: `isValidIrdNumber` already accepts 8 digits.

### identify

`identify()` lists every identifier a string could be. Each match passes its length and check-digit tests.

```ts
import { identify } from "@nexustech/au-business";

identify("ABN 51 824 753 556");
// [{ type: "abn", value: "51824753556", formatted: "51 824 753 556" }]

identify("004 085 616").map((match) => match.type);
// ["acn", "arbn", "arsn"]

identify("9429000000017").map((match) => match.type);
// ["nzbn", "gtin13"]
```

## The ABR client

```ts
import { createAbrClient } from "@nexustech/au-business";

const abr = createAbrClient({ guid: env.ABR_GUID });

const record = await abr.lookupAbn("51 824 753 556");
record?.name; // "AUSTRALIAN TAXATION OFFICE"
record?.gst.registered; // true

await abr.lookupAcn("000 014 675"); // Woolworths Group Limited's record
await abr.isRegisteredForGst("51824753556"); // true
await abr.isRegisteredForGst("51824753556", { asAt: new Date("2000-06-30") }); // false
const results = await abr.searchByName("telstra", { states: ["VIC"], maxResults: 20 });
```

| Method                                       | Does                                                                                                                                                                                                  |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lookupAbn(abn, { fresh?, history? })`       | Fetches the record (SearchByABNv202001). Returns `null` when the ABN isn't on the register.                                                                                                           |
| `lookupAcn(acn, { fresh?, history? })`       | Fetches the record by ASIC number (SearchByASICv201408). ARBNs work too.                                                                                                                              |
| `searchByName(name, options)`                | Name search (ABRSearchByNameAdvancedSimpleProtocol2017). Options: `maxResults` (default 10, up to 200), `states`, `postcode`, `activeOnly` (default true), `searchWidth`, `minimumScore`. Not cached. |
| `isRegisteredForGst(abn, { asAt?, fresh? })` | True when a GST period covers `asAt` (default today, Sydney time). False when the ABN isn't on the register.                                                                                          |
| `cache`                                      | The Keyv instance the client uses.                                                                                                                                                                    |

`fresh: true` skips the cache read and stores the new record. `history: true` asks for historical details (earlier names, addresses, statuses and GST periods), and is cached under its own key. `isRegisteredForGst` uses history when you pass `asAt`, so past dates are answered from every GST period.

`lookupAbn` and `isRegisteredForGst` also take a GST branch number, and answer for the parent ABN. The ABR has no record of its own for a branch, and it doesn't publish branch registrations.

The client checks the ABN or ACN locally first. It never calls the ABR for an invalid one: it throws an `AbrError` with code `"invalid"`.

Options for `createAbrClient`:

| Option          | Default                                                      |
| --------------- | ------------------------------------------------------------ |
| `guid`          | Required. Your ABR web services authentication GUID.         |
| `cache`         | An in-memory Keyv. See [Caching](#caching).                  |
| `cacheTtlMs`    | 90 days                                                      |
| `notFoundTtlMs` | 1 day                                                        |
| `fetch`         | The global `fetch`                                           |
| `timeoutMs`     | 10 seconds                                                   |
| `baseUrl`       | `https://abr.business.gov.au/abrxmlsearch/AbrXmlSearch.asmx` |
| `methods`       | `{ abn, asic, name }` to pin other method versions           |
| `includeRaw`    | `false`. When true, records keep the response XML as `raw`.  |

The client calls the XML services with plain HTTP GET. The GUID goes in the query string, as the ABR requires, so the client never puts the URL in an error message. Don't log request URLs yourself.

The WSDL also lists `ABRSearchByNameAdvancedSimpleProtocol2023`, which drops the trading name filter. It is not on the service's help page, so the client defaults to 2017. Pass `methods: { name: "ABRSearchByNameAdvancedSimpleProtocol2023" }` to try it.

### Errors

Failures throw an `AbrError` (a `RegisterError`) with a `code`:

| Code             | When                                                                                |
| ---------------- | ----------------------------------------------------------------------------------- |
| `"invalid"`      | The ABN, ACN or search is invalid, locally or by the ABR's reckoning.               |
| `"not-found"`    | Only from `normaliseAbrRecord`. The client returns `null` instead.                  |
| `"auth"`         | The GUID isn't recognised, or isn't registered for the service.                     |
| `"rate-limited"` | HTTP 429. `retryAfterMs` says how long to wait, when the register sent Retry-After. |
| `"unavailable"`  | HTTP errors, network errors, unreadable responses, any other ABR exception.         |
| `"timeout"`      | No answer within `timeoutMs`.                                                       |

`status` holds the HTTP status and `detail` the ABR's own text, when there is one. `retryAfterMs` reads Retry-After as seconds or an HTTP date; it is `undefined` without one. The ABR publishes no rate limit, so this is a precaution. Errors are never cached. "Not found" is cached for `notFoundTtlMs`.

```ts
import { AbrError } from "@nexustech/au-business";

try {
  await abr.lookupAbn(input);
} catch (error) {
  if (error instanceof AbrError && error.code === "invalid") {
    return "Please check the ABN";
  }
  throw error;
}
```

### ABR registration

The ABR web services are free, but you need a GUID. Register on the [ABR web services page](https://abr.business.gov.au/Tools/WebServices). Registration isn't always open, and approval can take a while, so ask early.

The XML services (`AbrXmlSearch.asmx`, used here) and the JSON service (`json/AbnDetails.aspx`) are registered separately. A GUID registered for one gets "The party identified by this GUID has not been registered for the requested service" from the other. This client uses XML. `normaliseAbrRecord` still reads JSON records, in case you get them some other way.

## The NZBN client

```ts
import { createNzbnClient } from "@nexustech/au-business";

const nzbn = createNzbnClient({ subscriptionKey: env.NZBN_SUBSCRIPTION_KEY });

const record = await nzbn.lookup("9429000000017");
record?.name;
record?.gstNumbers; // ["96088373"]

await nzbn.search("example", { entityStatus: "Registered", pageSize: 20 });
await nzbn.isRegisteredForGst("9429000000017");
```

It calls the NZBN API v5 from MBIE: `https://api.business.govt.nz/gateway/nzbn/v5`, or `https://api.business.govt.nz/sandbox/nzbn/v5` with `environment: "sandbox"`. Subscribe to the NZBN API on the [developer portal](https://portal.api.business.govt.nz/api/nzbn) to get keys. The API is free.

| Method                                        | Does                                                                                                             |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `lookup(nzbn, { fresh? })`                    | `GET /entities/{nzbn}`. Returns `null` on 404.                                                                   |
| `search(term, options)`                       | `GET /entities`. Options: `page` (from 0), `pageSize`, `entityStatus`, `entityType`, `industryCode`. Not cached. |
| `isRegisteredForGst(nzbn, { asAt?, fresh? })` | True when the entity lists a GST number that started on or before `asAt` (default today, NZ time).               |

Authentication: pass `subscriptionKey` (sent as `Ocp-Apim-Subscription-Key`), or `getAccessToken` for a two-legged OAuth 2 token (sent as `Authorization: Bearer`), or both. One of them is required.

Businesses choose whether to show their GST number on the register. So `isRegisteredForGst` returning `false` means "no GST number shown", not "not registered". The register doesn't record when a GST number stopped.

The other options (`cache`, `cacheTtlMs`, `notFoundTtlMs`, `fetch`, `timeoutMs`, `baseUrl`, `includeRaw`) work as they do for the ABR client. Errors are `NzbnError`s with the same codes: 401 and 403 are `"auth"`, 400 is `"invalid"`, 429 is `"rate-limited"` (with `retryAfterMs`), and 5xx is `"unavailable"`.

## The record shape

`normaliseAbrRecord(input)` and `normaliseNzbnRecord(input)` are pure functions, and the clients use them. Both return the same base shape. List fields are always arrays, dates are ISO strings ("2000-07-01") or `null`, and the ABR's "0001-01-01" (no date) becomes `null`.

```ts
interface BusinessRecordBase {
  scheme: "abn" | "nzbn";
  id: string; // the ABN or NZBN, digits only
  name: string; // current legal or entity name
  status: string; // "Active", "Cancelled", "Registered", "Removed"...
  statusFrom: string | null;
  active: boolean;
  entityType: { code: string; name: string } | null;
  gst: {
    registered: boolean; // on the day the record was retrieved
    from: string | null; // current or latest period
    to: string | null; // null while open
    history: { from: string | null; to: string | null; number?: string }[];
  };
  tradingNames: { name: string; from: string | null; to: string | null; current: boolean }[];
  businessNames: NamedPeriod[]; // registered business names (Australia only)
  previousNames: NamedPeriod[]; // earlier legal names
  statusHistory: { status: string; from: string | null; to: string | null }[];
  location: { country: string; region: string | null; postcode: string | null } | null;
  acn: string | null;
  retrievedAt: string; // ISO date-time
  lastUpdated: string | null;
  raw?: unknown; // only with includeRaw
}

interface AbnRecord extends BusinessRecordBase {
  scheme: "abn";
  abn: string;
  suppressed: boolean; // the ABR withholds the names: name is ""
  individualName: { given: string | null; otherGiven: string | null; family: string | null } | null;
  replacedAbns: string[];
  dgr: {
    kind: "entity" | "fund";
    name: string | null;
    itemNumber: string | null;
    from;
    to;
    current;
  }[];
  acncRegistration: { status: string; from: string | null; to: string | null } | null;
}

interface NzbnRecord extends BusinessRecordBase {
  scheme: "nzbn";
  nzbn: string;
  abn: string | null; // Australian companies registered in NZ
  sourceRegister: string | null; // "COMPANY"...
  sourceRegisterId: string | null; // the company number
  registrationDate: string | null;
  gstNumbers: string[];
}
```

How the ABR record is built:

- **Shapes**: SearchByABN v200506, v200709, v201205, v201408 and v202001, and SearchByASIC, with or without the `ABRPayloadSearchResults` and `response` wrappers, as XML text or already parsed. Single and repeated elements are both fine, as are numbers and `#text` nodes from other XML parsers. The JSON service's `AbnDetails` object (or its JSONP text) works too, with fewer fields.
- **Name**: the current `mainName`, or for an individual the current `legalName` as "FAMILY, GIVEN OTHER". Earlier ones go to `previousNames`.
- **Trading names**: `mainTradingName` first, then `otherTradingName`, without exact repeats.
- **Current periods**: the latest-starting period with no end date, or failing that the latest-starting one. This picks the status, location and ACNC registration.
- **Business names** arrived in v201205, so older versions give an empty list.
- **ACN**: the ABR's `ASICNumber`. For a registered foreign company this is its ARBN.
- **Location**: the main business physical address's state and postcode. The ABR shows nothing more precise.
- **Individual names**: for a sole trader, `individualName` holds the current legal name in parts, so a printed "Alex Sample" can be compared with the given and family names in either order. `name` keeps the ABR's "SAMPLE, ALEX JORDAN".
- **Suppressed**: when an entity has asked the ABR to withhold its details, the record has only the ABN, its status and GST. The ABR has no flag for this, so `suppressed` is true when the record has no main or legal name. `name` is then "", and `entityType` is `null`. The ABR's test ABN for this is 34 241 177 887.

### On a given day

`gstRegisteredOn` and `statusOn` answer for a calendar day from a record you already have. They make no network call and read no clock, so they suit a sandbox or a batch run. The day is an ISO date string, not a `Date`, so a time zone can't move it to the day before. An invalid date throws a `TypeError`.

```ts
import { gstRegisteredOn, statusOn } from "@nexustech/au-business";

const record = await abr.lookupAbn("51 824 753 556", { history: true });
gstRegisteredOn(record, "2026-03-08"); // true
statusOn(record, "2026-03-08"); // { status: "Active", from: "1999-11-01", to: null, active: true }
```

- `statusOn` returns `null` when no status period covers the day: before the ABN existed, or when the record has no history for that day. Treat `null` as "unknown", not as "inactive". When two periods meet on a day, the later one wins.
- ABR status "Active" is active. NZBN statuses follow `isActiveNzbnStatus`.
- Both work on ABN and NZBN records.
- A record looked up without `history: true` carries only the current periods. For any day other than the day it was retrieved, look the ABN up with history. Otherwise an ABN whose GST was cancelled and later restored looks unregistered for its first period.

`periodCovers(period, day)` and `dateInZone(date, timeZone)` are exported too, for working with the periods directly.

## Business names

`normaliseBusinessName(name)` turns a name into the forms to compare, so a name printed on an invoice can be matched with the ABR's names. It returns an array, because one string can hold more than one name:

```ts
import { normaliseBusinessName } from "@nexustech/au-business";

normaliseBusinessName("The Smith Family Trust"); // ["smith family trust"]
normaliseBusinessName("ACME P/L"); // ["acme"]
normaliseBusinessName("J. Smith & Co Pty Ltd ATF The Smith Trust T/A Smith's Plumbing");
// ["j smith", "smith trust", "smiths plumbing"]
```

In order, it:

1. applies NFKC and lowercases, and reads "&" as "and";
2. splits on "t/a", "trading as", "ATF" and "as trustee for", which gives the trustee and the trust separately;
3. removes apostrophes and dots ("joe's" becomes "joes", "p.t.y." becomes "pty"), turns other punctuation into spaces, and collapses spaces;
4. drops the words pty, proprietary, ltd, limited, p/l, inc and co wherever they appear, then a leading "the", then an "and" left at the end ("Smith & Co").

Empty results are left out, and a name that appears twice is kept once.

`businessNameSimilarity(a, b)` scores how alike two business names are, from 0 to 1, so a buyer's name read from an invoice can be checked against the name you expect:

```ts
import { businessNameSimilarity } from "@nexustech/au-business";

businessNameSimilarity("Acme Pty Ltd", "ACME P/L"); // 1
businessNameSimilarity("Acme Building Supplies Pty Ltd", "Acme Bulding Supplies"); // ≈ 0.95
businessNameSimilarity("J. Smith", "Acme Building Supplies Pty Ltd"); // ≈ 0.14
```

Both names are normalised with `normaliseBusinessName` first. Each pair of forms is scored as one minus the edit (Levenshtein) distance over the length of the longer form, counted in Unicode code points, and the best pair wins. The score is the same in either order, names with no characters in common score 0, and an empty name, or one that normalises to nothing (such as "Pty Ltd"), scores 0 against anything. Pick the threshold that suits your use: 0.9 allows about one typing slip in a name of twenty-odd letters.

`normaliseAbrSearchResults` and `normaliseNzbnSearchResults` turn search responses into `BusinessSearchResult`s: `{ scheme, id, name, nameType, status, active, score, location }`.

An ABR exception throws an `AbrError` from either function, except "no records found" in a search, which gives an empty list.

## Caching

Each client keeps records in [Keyv](https://keyv.org) for `cacheTtlMs` (90 days). ABN details rarely change, and the cache keeps you well clear of any usage limits. Use `fresh: true` when you need today's data, for example before paying an invoice.

`cache` takes:

- a `Keyv` instance, used as it is (the client's keys start with `abn:`, `acn:` or `nzbn:`, so one Keyv can serve both clients);
- any Keyv storage adapter, such as `@keyv/redis`, wrapped in `new Keyv({ store, namespace: "abr" })` (or `"nzbn"`);
- a `Map`-like store.

The default is an in-memory Keyv, which forgets everything on restart and isn't shared between instances.

Each cached ABR record is stored with a record version (2 since 1.1.0). When the record gains fields the version changes, and a record stored under another version, or by 1.0 with none, is fetched again rather than returned without the new fields. Keys stay the same, so the refreshed record replaces the old one. "Not found" entries hold whatever the version.

### One client, made at startup

Create each client once, when the app starts, and share it. A client made per request gets a fresh, empty cache every time, and every lookup goes to the register.

```ts
// registers.ts
import KeyvRedis from "@keyv/redis";
import Keyv from "keyv";
import { createAbrClient, createNzbnClient } from "@nexustech/au-business";

const cache = new Keyv({ store: new KeyvRedis(process.env.REDIS_URL), namespace: "au-business" });

export const abr = createAbrClient({ guid: process.env.ABR_GUID ?? "", cache });
export const nzbn = createNzbnClient({
  subscriptionKey: process.env.NZBN_SUBSCRIPTION_KEY ?? "",
  cache,
});
```

```ts
// anywhere else
import { abr } from "./registers";

const record = await abr.lookupAbn(abn);
```

Other permanent stores work the same way:

```ts
import KeyvPostgres from "@keyv/postgres";
const abr = createAbrClient({
  guid,
  cache: new KeyvPostgres({ uri: "postgresql://localhost/app", table: "abr_cache" }),
});

import KeyvSqlite from "@keyv/sqlite";
const nzbn = createNzbnClient({ subscriptionKey, cache: new KeyvSqlite("sqlite://cache.sqlite") });
```

### Cloudflare Workers KV

Keyv has no Workers KV adapter, so here is a small one. It uses only `get`, `put`, `delete` and `list`, and it type-checks against Keyv's `KeyvBridgeStore`. Keyv passes the time to live in milliseconds; KV wants seconds, and at least 60.

```ts
import Keyv, { type KeyvBridgeStore } from "keyv";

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
```

In a Worker, keep the client at module scope so it lives as long as the isolate. Bindings arrive with the first request, so make it then and keep it:

```ts
import { type AbrClient, createAbrClient } from "@nexustech/au-business";

let abr: AbrClient | undefined;

export default {
  async fetch(request: Request, env: Env) {
    abr ??= createAbrClient({ guid: env.ABR_GUID, cache: workersKvStore(env.REGISTER_CACHE) });
    const record = await abr.lookupAbn(new URL(request.url).searchParams.get("abn") ?? "");
    return Response.json(record);
  },
};
```

KV is eventually consistent and allows one write per key per second, which suits a cache of records that change rarely.

## The XML parser

The ABR client reads XML with its own small parser, exported as `parseXml`. It reads elements, text, the five standard entities, numeric character references and CDATA. It ignores attributes, comments and namespace prefixes. It refuses DOCTYPE declarations, so nothing can define or expand an entity, and it limits size (5,000,000 characters) and depth (64). Objects it makes have no prototype, so an element called `__proto__` is harmless. It is meant for simple documents like the ABR's, not as a general XML library.

## Testing

Pass `fetch` to test without the network:

```ts
const abr = createAbrClient({
  guid: "00000000-0000-0000-0000-000000000000",
  fetch: async () => new Response(xmlFromAFixture, { status: 200 }),
});
```

The package's own tests use real ABR responses captured on 12 December 2026 (and the suppressed test ABN on 16 December 2026), with the GUID replaced by zeros, and NZBN responses built from the NZBN API's OpenAPI definition.

### Test vectors

The package ships its check-digit cases as JSON, so another implementation (such as a Rust identifier finder) can test that it agrees:

```ts
import vectors from "@nexustech/au-business/vectors/identifiers.json" with { type: "json" };
// {
//   version: 3,
//   vectors: [{ input: "51\u00a0824\u00a0753\u00a0556", type: "abn", valid: true, normalised: "51824753556" }, ...],
//   restore: [{ input: "4085616", type: "acn", value: "004085616", restored: true }, ...],
// }
```

Each entry gives the `input`, the `type` (`abn`, `gst-branch`, `acn` or `nzbn`), what `isValid<Type>` returns (`valid`; `isValidGstBranchNumber` for `gst-branch`), and what `normalise<Type>` returns (`normalised`: the digits, or `null`). The inputs include spaces, no-break and narrow no-break spaces, figure spaces, hyphens, en dashes, dots, slashes and an "ABN" or "ACN" label. Version 3 adds `restore`: each entry gives the `input`, the `type` (`acn` or `gln`), the `value` that `restoreAcn` or `restoreGln` returns (`null` when it refuses the input), and `restored` (true when leading zeros were put back). Earlier fields are unchanged. The package's tests check every entry, so the file can't drift from the code. It is also at `vectors/identifiers.json` in the published package.

## Sources

- ABN check: ABR, [Format of the ABN](https://abr.business.gov.au/Help/AbnFormat).
- ACN check, and ARBNs and ARSNs using the same formula: ASIC, [Australian Company Number digit check](https://web.archive.org/web/20221110042225/https://asic.gov.au/for-business/registering-a-company/steps-to-register-a-company/australian-company-numbers/australian-company-number-digit-check/) (archived 10 November 2022; the current page no longer shows the method).
- ABN from ACN prefix choice: [python-stdnum](https://github.com/arthurdejong/python-stdnum/blob/master/stdnum/au/abn.py), which gives 11 to 99.
- IRD number check and range: Inland Revenue, Payroll Calculations and Business Rules Specification 2026, section 6.1, and [Increase to IRD number validation upper limit](https://www.ird.govt.nz/updates/news-folder/2026/increase-to-ird-number-validation-upper-limit) (150,000,000 to 200,000,000).
- GTIN and GLN check digit: [GS1 check digit calculator](https://www.gs1.org/services/how-calculate-check-digit-manually).
- NZBN as a GS1 GLN, prefix 94: [About the NZBN](https://www.nzbn.govt.nz/whats-an-nzbn/about/) and [GS1 NZ company prefixes](https://support.gs1nz.org/hc/en-us/articles/360013360591-What-is-my-Company-Prefix-Company-Code).
- GST branch numbers (the parent's ABN plus a branch extension; the ATO's example is 12 345 678 901 004): ATO, [GST branches](https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst/registering-for-gst/gst-groups-and-branches/gst-branches) and [Register GST or PAYG withholding branch](https://www.ato.gov.au/Forms/Register-GST-or-PAYG-withholding-branch).
- Suppressed ABNs (only the ABN, status, GST and charity details are shown, and there are no legal or main names): ABR, [Web services response](https://abr.business.gov.au/Documentation/WebServiceResponse), and [ABN details help](https://abr.business.gov.au/AbnHistory/View/15509369910).
- ABR XML web services, methods and types: [AbrXmlSearch.asmx](https://abr.business.gov.au/abrxmlsearch/AbrXmlSearch.asmx) and its [WSDL](https://abr.business.gov.au/abrxmlsearch/AbrXmlSearch.asmx?WSDL).
- NZBN API v5: [NZBN API on the MBIE developer portal](https://portal.api.business.govt.nz/api/nzbn), including its OpenAPI definition.
- Keyv storage adapters: [Keyv](https://keyv.org). Workers KV limits: [Cloudflare KV limits](https://developers.cloudflare.com/kv/platform/limits/).

## Development

From the repository root:

```sh
bun install
bunx biome check packages/au-business
bun test --coverage packages/au-business
cd packages/au-business && bunx tsc --noEmit && bun run build
```

## Licence

Apache 2.0. See [LICENSE](../../LICENSE).
