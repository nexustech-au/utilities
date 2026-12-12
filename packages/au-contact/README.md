# @nexustech/au-contact

Australian contact details: phone numbers and addresses, checked and stored in one consistent shape.

- **Phone numbers in E.164**: parse any common way of writing a number, store `+61412345678`, show `0412 345 678` or `+61 412 345 678`.
- **Real Australian ranges**: numbers are checked against ACMA's Telecommunications Numbering Plan 2025, not a rough pattern.
- **Every country**: the full ITU calling-code table, with shared codes split by prefix, so `+1 876` is Jamaica and `+61 8 9164` is Christmas Island.
- **SMS pumping protection**: allow and deny lists of countries and number types, with ready-made presets.
- **Addresses in one shape**: street lines, units, levels and PO boxes canonicalised the Australia Post way, with state and postcode checks.
- **No dependencies and no bundled data**: works the same in Cloudflare Workers, browsers, Node 20+ and Bun. About 45 KB unminified, 15 KB gzipped.

## Install

```sh
bun add @nexustech/au-contact
# or
npm install @nexustech/au-contact
```

ESM only. Needs Node 20 or later.

## Phone numbers

```ts
import { formatPhone, parsePhone } from "@nexustech/au-contact";

const phone = parsePhone("+61 (0)412 345 678");
// {
//   valid: true,
//   input: "+61 (0)412 345 678",
//   e164: "+61412345678",
//   country: "AU",
//   callingCode: "61",
//   nationalNumber: "412345678",
//   type: "mobile",
// }

formatPhone(phone, "national"); // "0412 345 678"
formatPhone(phone, "international"); // "+61 412 345 678"
formatPhone(phone, "e164"); // "+61412345678"
formatPhone(phone, "rfc3966"); // "tel:+61-412-345-678"
```

Store the `e164` value. Format it when you show it.

### Input

All of these give `+61412345678`:

```
0412 345 678      0412.345.678      0412-345-678      (04) 1234 5678
+61 412 345 678   +61 (0)412 345 678   +610412345678   61412345678
0061 412 345 678  0011 61 412 345 678  tel:+61-412-345-678
```

A number with no `+` or international prefix is read as a number from `defaultCountry`, which is `"AU"` unless you say otherwise:

```ts
parsePhone("021 123 4567", { defaultCountry: "NZ" }).e164; // "+64211234567"
parsePhone("(212) 555-0123", { defaultCountry: "US" }).e164; // "+12125550123"
parsePhone("011 61 412 345 678", { defaultCountry: "US" }).e164; // "+61412345678"
```

Australia's international prefix `0011` is understood for AU, CX and CC, `011` for North America, and `00` everywhere.

`toE164(input)` is a shortcut that returns the E.164 string, or `undefined` for an invalid number.

### Invalid numbers

An invalid number has `valid: false` and a `reason`:

| Reason                    | Means                                                        |
| ------------------------- | ------------------------------------------------------------ |
| `empty`                   | Nothing to parse                                             |
| `invalid-characters`      | Letters, extensions or other characters that aren't a number |
| `too-short`, `too-long`   | Too few or too many digits                                   |
| `unknown-calling-code`    | No country uses the calling code                             |
| `unknown-default-country` | `defaultCountry` isn't a country with a calling code         |
| `invalid-number`          | The number doesn't fit the country's numbering plan          |

`formatPhone` returns an invalid number as it was given.

### Number types

`type` is one of `mobile`, `landline`, `freephone`, `local-rate`, `premium`, `satellite`, `voip`, `non-geographic`, `other` or `unknown`.

For Australia, the types follow the [Telecommunications Numbering Plan 2025](https://www.legislation.gov.au/F2025L00409/latest/text) (F2025L00409), as ACMA reproduced it in its [ITU-T E.129 communication](https://www.itu.int/oth/T020200000D) of 18 March 2026:

| Numbers                                            | Type         | National format |
| -------------------------------------------------- | ------------ | --------------- |
| 04 and 05, 10 digits                               | `mobile`     | `0412 345 678`  |
| 02, 03, 07, 08 and 8 digits                        | `landline`   | `07 3123 4567`  |
| 0141, 0142, 0143, 0145, 0147                       | `satellite`  | `0145 123 456`  |
| 1800 and 1801 (10 digits), 1802 to 1809 (7)        | `freephone`  | `1800 123 456`  |
| 1300 (10 digits), 13 (6), 1345 (8)                 | `local-rate` | `13 12 34`      |
| 01980, 01982, 01983, 01989 (data)                  | `other`      | `0198 012 345`  |
| 0900 to 0940 and 1900 to 1920 (Internet of Things) | `other`      | `0900 123 456`  |

Some things to know:

- **Only designated local numbers are valid.** Each area code has a list of designated first digits. `07 3123 4567` is valid; `07 1234 5678` and `02 1234 5678` are not.
- **There's no Australian premium rate any more.** The 2025 plan removed 190x premium numbers, 0163 paging and the 0550 location-independent range. 1900 to 1920 are now Internet of Things numbers that only work inside one network.
- **05 is mobile.** The plan designates all of 05 as mobile numbers, though ACMA hasn't released any yet.
- **13, 1300 and 1800 numbers have an E.164 form** (`+611300123456`), and the plan allows calls from overseas, but many of them don't answer international calls.
- **Christmas Island and Cocos (Keeling) Islands** use `+61 8 9164` and `+61 8 9162`, and report `CX` and `CC`. These blocks come from libphonenumber; ACMA's plan lists the islands only as charging districts.
- **Numbers for films and TV**, such as `0491 570 156`, `02 5550 1234` and `1800 160 401`, are valid but marked `fictitious: true`, so you can use them in tests. Policies refuse them unless you set `allowFictitious`. The list is from ACMA's [Phone numbers for use in TV shows, films and creative works](https://www.acma.gov.au/phone-numbers-use-tv-shows-films-and-creative-works).

New Zealand follows its [E.129 dialling plan](https://www.itu.int/oth/T0202000099) of 21 July 2025: mobiles 020 to 029 (021 is 8 to 10 digits after the 0, 020, 022, 027 to 029 are 9 or 10, 026 is 8 or 9), landlines 03, 04, 06, 07 and 09 with 7 digits, freephone 0800, 0508 and 0809, and premium 0900.

| Number        | National        | International      |
| ------------- | --------------- | ------------------ |
| +64211234567  | `021 123 4567`  | `+64 21 123 4567`  |
| +6421123456   | `021 123 456`   | `+64 21 123 456`   |
| +642212345678 | `022 1234 5678` | `+64 22 1234 5678` |
| +6499123456   | `09 912 3456`   | `+64 9 912 3456`   |
| +64800123456  | `0800 123 456`  | `+64 800 123 456`  |

Norfolk Island (`+672 3`, `NF`) and the Australian Antarctic Territory stations (`+672 1`, `AQ`) have their own rules too. North American numbers are checked for shape, and toll free (800, 833 to 888) and premium (900) area codes are typed; the rest are `unknown`, because the plan doesn't separate mobiles from landlines.

For every other country the number is checked for length only (E.164 allows up to 15 digits), the type is `unknown`, and both `national` and `international` give a generic `+33 612 345 678` grouping. That country's own grouping and trunk prefix aren't known here.

### Countries

The calling-code table covers every ITU-T E.164 country code. Where countries share a code, the prefix decides:

| Code                                 | Split                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------- |
| `+1`                                 | United States, Canada and 25 Caribbean and Pacific territories, by area code          |
| `+7`                                 | Russia, and Kazakhstan for `+7 6` and `+7 7`                                          |
| `+44`                                | United Kingdom, Guernsey, Jersey and the Isle of Man                                  |
| `+61`                                | Australia, Christmas Island (`+61 8 9164`) and Cocos (Keeling) Islands (`+61 8 9162`) |
| `+672`                               | Norfolk Island (`+672 3`) and Australian Antarctic Territory (`+672 1`)               |
| `+262`                               | Réunion and Mayotte                                                                   |
| `+599`                               | Curaçao and the Caribbean Netherlands                                                 |
| `+47`, `+358`, `+39`, `+212`, `+290` | Svalbard, Åland, Vatican City, Western Sahara, Tristan da Cunha                       |

`+590` isn't split: Guadeloupe, Saint Barthélemy and Saint Martin share mobile ranges, so every `+590` number reports `GP`. Svalbard and Åland mobiles share Norway's and Finland's ranges and report `NO` and `FI`.

The non-geographic codes (`+800`, `+808`, `+870`, `+878`, `+881`, `+882`, `+883`, `+888`, `+979`) have no country, and their type is `non-geographic`.

```ts
import { callingCodeFor, regionsForCallingCode } from "@nexustech/au-contact";

parsePhone("+1 876 555 0123").country; // "JM"
callingCodeFor("NZ"); // "64"
regionsForCallingCode("61"); // ["AU", "CC", "CX"]
```

## SMS policies

SMS pumping (also called artificially inflated traffic, or toll fraud) is when bots request one-time codes to numbers whose carriers share the fees with the fraudster. The cheapest defence is to only send to the places your customers are.

`createPhonePolicy` takes one or more rule sets and checks numbers against them:

```ts
import { AU_ONLY, createPhonePolicy } from "@nexustech/au-contact";

const policy = createPhonePolicy(AU_ONLY);

policy.check("0412 345 678");
// { ok: true, phone: { ... } }

policy.check("+64 21 123 4567");
// { ok: false, reason: "country-not-allowed", message: "Numbers from NZ are not accepted", phone: { ... } }
```

A rule set has four optional lists. Countries are ISO 3166-1 alpha-2 codes. An entry that starts with `+` is a number prefix instead.

| Option       | Does                                                |
| ------------ | --------------------------------------------------- |
| `allow`      | Accept only these countries or prefixes             |
| `deny`       | Refuse these countries or prefixes, even if allowed |
| `allowTypes` | Accept only these number types                      |
| `denyTypes`  | Refuse these number types                           |

Rule sets are merged: allow lists are combined, deny lists are combined, and a deny always beats an allow. Invalid numbers are always refused.

### Presets

| Preset          | Accepts                                                                 |
| --------------- | ----------------------------------------------------------------------- |
| `AU_ONLY`       | Australia, Christmas Island, Cocos (Keeling) Islands and Norfolk Island |
| `AU_NZ`         | `AU_ONLY` and New Zealand                                               |
| `AU_NZ_PACIFIC` | `AU_NZ` and the Pacific (below)                                         |
| `KNOWN_ABUSE`   | Everything except the countries and number types below                  |

```ts
// Australia only
createPhonePolicy(AU_ONLY);

// Australia and New Zealand
createPhonePolicy(AU_NZ);

// Australia, New Zealand and the Pacific
createPhonePolicy(AU_NZ_PACIFIC);

// Everywhere except known abuse targets
createPhonePolicy(KNOWN_ABUSE);

// The Pacific, minus known abuse targets (so Kiribati is refused)
createPhonePolicy(AU_NZ_PACIFIC, KNOWN_ABUSE);

// Your own lists
createPhonePolicy(AU_NZ, { allow: ["SG", "GB"], denyTypes: ["satellite"] });
createPhonePolicy(KNOWN_ABUSE, { deny: ["+8823", "PK"] });
createPhonePolicy({ allowTypes: ["mobile"] });
```

**The Pacific** is the [Pacific Islands Forum](https://forumsec.org/)'s members and associate members, because they're the neighbours Australian businesses most often have customers in: Cook Islands (CK), Fiji (FJ), French Polynesia (PF), Kiribati (KI), Marshall Islands (MH), Micronesia (FM), Nauru (NR), New Caledonia (NC), Niue (NU), Palau (PW), Papua New Guinea (PG), Samoa (WS), Solomon Islands (SB), Tonga (TO), Tuvalu (TV) and Vanuatu (VU) as members, and Tokelau (TK), Wallis and Futuna (WF), American Samoa (AS), Guam (GU) and the Northern Mariana Islands (MP) as associates. Timor-Leste is a Forum observer and is left out. Add it with `{ allow: ["TL"] }` if you need it.

### KNOWN_ABUSE

`KNOWN_ABUSE` denies the countries that at least two independent published sources name as SMS pumping or toll fraud targets, **as at December 2026**. It also denies `non-geographic`, `premium` and `satellite` numbers.

**Review this list before you rely on it.** Providers change their lists often, most publish no list at all, and some countries on it have plenty of genuine customers. Use it as a starting point, and watch your own delivery and conversion rates by country.

Denied: AF, AO, BD, MN, NG, TJ (three sources each), and AG, AM, AZ, BF, BG, BI, BO, BZ, CD, CF, CI, DZ, GH, GM, GY, ID, IR, JM, KH, KI, MA, MG, MM, PH, RU, SL, TL, UA, UG, ZM, ZW (two sources each).

| Source                                                                                                                                                                                                                      | Names                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Microsoft Entra External ID, [SMS regional opt-in](https://learn.microsoft.com/en-us/entra/external-id/customers/how-to-region-code-opt-in) (updated 8 December 2026): SMS off by default to counter toll fraud             | About 113 calling codes, including every denied country except AG               |
| Prelude, [2025 SMS Pumping Fraud Report](https://prelude.so/blog/2025-sms-fraud-report) (December 2026): block rates by country                                                                                             | MG, TJ, AO, MN, BD, MM, AF, NG, IR, BG, RU, MY, MA, ID, UA, RO, PH, FR, BR      |
| Telnyx, [Verify rate limiting and fraud prevention](https://developers.telnyx.com/docs/identity/verify/rate-limiting-fraud-prevention.md)                                                                                   | SL, CI, GH, NG, ZM, UG, BD, KH, LA, MV, GY                                      |
| Braze, [SMS traffic pumping protections](https://www.braze.com/resources/articles/sms-traffic-pumping-protections) (2 July 2026)                                                                                            | CF, ZW, GM, TL, TJ, MN, KI, NU, BO, PY                                          |
| Vonage, [Verify API service to restricted countries](https://api.support.vonage.com/hc/en-us/articles/360018406532) (partly read)                                                                                           | AF, AG, AI, AL, AM, AO, AW, BB, BF, BI, BQ, BZ, CD                              |
| Twilio, [Verify geo permission update](https://www.twilio.com/en-us/changelog/Verify_Geo_Permission_Update0) (11 November 2026) and [SMS geo permissions](https://www.twilio.com/docs/messaging/guides/sms-geo-permissions) | Moved AU, BR, CO, CL, TR, TH, JP, IT and AR to "monitor"; shows DZ as high risk |
| US FTC, [one-ring scam alert](https://consumer.ftc.gov/consumer-alerts/2014/02/one-ring-cell-phone-scam-can-ding-your-wallet) (voice)                                                                                       | NANP area codes 268 (AG), 284, 473, 649, 664, 767, 809, 829, 849, 876 (JM)      |

Some choices behind the list:

- **Brazil and Japan** are named twice (Prelude and Twilio) but left off: both are large markets, Twilio only moved them to "monitor", and Prelude's block rates for them are low.
- **One source only** isn't enough to deny. That leaves out, among others, Twilio's "monitor" countries (including Australia), Prelude's low-rate countries (FR, GB, DE, MX) and much of Microsoft's longer list.
- **AWS, Google Firebase, Stytch, Auth0 and Okta, Sinch, Plivo, Bird and Telesign** publish guidance but name no countries. They all recommend allowing only the countries you serve, which is what `AU_ONLY`, `AU_NZ` and `AU_NZ_PACIFIC` do.
- **Non-geographic codes** (`+881`, `+882`, `+883` and others) aren't named by any provider, but they're expensive to reach and rarely a customer's own phone. Some IoT and eCall numbers use them.
- **North America** is split by area code, so `+1 876` is denied as Jamaica while the US and Canada are not.

## Addresses

Every address has the same shape:

```ts
interface Address {
  addressLine: string[]; // ["Unit 2, 15 Smith Street"]
  suburb: string; // "St Kilda"
  state: StateCode | ""; // "VIC", or "OT" or "JBT" as given
  postcode: string; // "3182"
  country: string; // "AU"
}
```

### Normalise

`normaliseAddress` takes loose input and returns the address in canonical form, with any problems:

```ts
import { normaliseAddress } from "@nexustech/au-contact";

normaliseAddress({
  addressLine: "unit 2, 15  smith st",
  suburb: "ST KILDA",
  state: "Victoria",
  postcode: 3182,
});
// {
//   address: {
//     addressLine: ["Unit 2, 15 Smith Street"],
//     suburb: "St Kilda",
//     state: "VIC",
//     postcode: "3182",
//     country: "AU",
//   },
//   issues: [],
//   valid: true,
// }
```

It accepts state names and abbreviations in any case (`"Queensland"`, `"Qld"`, `"Q.L.D."`), postcodes as numbers (`800` becomes `"0800"`), extra whitespace, and text in all capitals or all lower case. Mixed case is kept, so `McDonald` stays `McDonald`. If the state is missing and the postcode settles it, the state is filled in.

The state is checked, never changed. Postcodes exist for sorting mail, and some cross state borders: Texas QLD and Texas NSW share 4385, and Queanbeyan NSW shares 2620 with part of the ACT. Any state that fits the postcode and suburb is accepted as given, and a state that doesn't fit is an error only when the postcode and suburb settle the state.

Each issue has a `field`, a `code`, a `message` and a `severity`. `valid` is true when there are no errors.

| Code                      | Severity          | When                                                                                  |
| ------------------------- | ----------------- | ------------------------------------------------------------------------------------- |
| `required`                | error             | A field is missing                                                                    |
| `invalid-postcode`        | error             | The postcode isn't in an allocated range                                              |
| `unknown-state`           | error             | Not a state or territory code. The state is left empty, not guessed                   |
| `state-postcode-mismatch` | error, or warning | The state doesn't fit the postcode. An error only when the postcode settles the state |
| `line-too-long`           | warning           | A line is over Australia Post's 40 characters                                         |
| `not-australian`          | warning           | The country isn't Australia, so nothing else is checked                               |

Pass `{ streetTypes: "abbreviated" }` to write street types the short way (`15 Smith St`, `3 Park Ave`, `9 Hill Cres`).

### Street lines

Street lines follow Australia Post's Address Presentation Standards (summarised in the UPU's [Australia addressing page](https://www.upu.int/UPU/media/upu/PostalEntitiesFiles/addressingUnit/ausEn.pdf)): the level and unit go on the street line, before the number. Australia Post writes them without punctuation; this library puts a comma after each, so the unit and street numbers can't run together. A bare `2/15` is read as unit 2 at number 15.

| Input                    | Becomes                      |
| ------------------------ | ---------------------------- |
| `U2/15 Smith St`         | `Unit 2, 15 Smith Street`    |
| `Unit 2, 15 Smith St`    | `Unit 2, 15 Smith Street`    |
| `2/15 Smith St`          | `Unit 2, 15 Smith Street`    |
| `Lvl 3 100 King St`      | `Level 3, 100 King Street`   |
| `Shop 4 12 Mall Rd`      | `Shop 4, 12 Mall Road`       |
| `Suite 304/100 King St`  | `Suite 304, 100 King Street` |
| `45 St Kilda Rd`         | `45 St Kilda Road`           |
| `7 Browns Rd W`          | `7 Browns Road West`         |
| `101 - 105 Wentworth Rd` | `101-105 Wentworth Road`     |
| `Lot 17 Jones St`        | `Lot 17 Jones Street`        |
| `10 Esplanade`           | `10 Esplanade`               |
| `P.O. Box 456`           | `PO Box 456`                 |
| `G.P.O. Box 1777q`       | `GPO Box 1777Q`              |
| `Locked Mail Bag 2`      | `Locked Bag 2`               |
| `Private Mail Bag 1`     | `PMB 1`                      |
| `Care of Post Office`    | `Care PO`                    |

A street type is only recognised as the last word of a line that starts with a number, or second last before a suffix such as `North` or `W`. So `St` in `45 St Kilda Rd` stays `St`, and the suburb is never touched: `St Kilda` stays `St Kilda`. Words like `Dr`, `Cr`, `SA` and `WA` in the middle of a line are left alone.

PO Box, GPO Box, Locked Bag, Private Bag, PMB, Care PO, RMB, RSD, RMS, CMB, CMA, CPA and MS are all valid postal addresses.

Street types and their abbreviations come from G-NAF's street type list (AS 4590:2006), with Australia Post's abbreviations where they differ (`AVE` and `CRES`, where G-NAF uses `AV` and `CR`). `parseStreetLine` returns the parts:

```ts
import { parseStreetLine } from "@nexustech/au-contact";

parseStreetLine("Level 7 U2/15 Smith St N");
// {
//   kind: "street",
//   level: "Level 7",
//   unit: "Unit 2",
//   number: "15",
//   name: "Smith",
//   type: "Street",
//   suffix: "North",
//   text: "Level 7, Unit 2, 15 Smith Street North",
// }
```

### Parse one line

```ts
import { parseAddress } from "@nexustech/au-contact";

parseAddress("U2/15 Smith St, St Kilda VIC 3182").address;
// { addressLine: ["Unit 2, 15 Smith Street"], suburb: "St Kilda", state: "VIC", postcode: "3182", country: "AU" }

parseAddress("PO Box 123, Fortitude Valley QLD 4006").address.addressLine;
// ["PO Box 123"]

parseAddress("15 Smith St St Kilda VIC 3182").address.suburb;
// "St Kilda"
```

Commas separate lines, and the part before the state is the suburb. Without commas, the suburb is the words after the first street type that follows a number. A trailing `Australia` is dropped.

### Format

```ts
import { formatAddress } from "@nexustech/au-contact";

formatAddress(address); // "Unit 2, 15 Smith Street\nSt Kilda VIC 3182"
formatAddress(address, "single"); // "Unit 2, 15 Smith Street, St Kilda VIC 3182"
formatAddress(address, "envelope"); // "Unit 2, 15 Smith Street\nST KILDA VIC 3182"
```

The envelope form puts the locality line in capitals, as Australia Post asks. A country line is added only for an address outside Australia.

### States and the external territories

The state is kept as given. It can be one of Australia Post's codes, `ACT`, `NSW`, `NT`, `QLD`, `SA`, `TAS`, `VIC` and `WA`, or `OT` or `JBT`.

Australia Post has no code for Jervis Bay or the external territories, and files them under a state. G-NAF and the ABS call them `OT`. People write all of these, so all of them are accepted, and nothing is converted:

| Territory               | Postcode | Accepted                  |
| ----------------------- | -------- | ------------------------- |
| Jervis Bay Territory    | 2540     | `ACT`, `JBT`, `OT`, `NSW` |
| Christmas Island        | 6798     | `WA`, `OT`                |
| Cocos (Keeling) Islands | 6799     | `WA`, `OT`                |
| Norfolk Island          | 2899     | `NSW`, `OT`               |

An address in one of these territories may also have no state at all. `inferState(...).accepted` lists every code that fits a postcode and suburb. To find the territory behind an address, use `externalTerritory`:

```ts
import { externalTerritory } from "@nexustech/au-contact";

externalTerritory("6798"); // "CX"
externalTerritory("2540", "Wreck Bay"); // "JBT"
externalTerritory("2540", "Huskisson"); // undefined (NSW)
```

The Antarctic bases, Heard Island and Macquarie Island use postcode 7151 in Tasmania.

### Postcodes

```ts
import { inferState, isValidPostcode } from "@nexustech/au-contact";

isValidPostcode("0800"); // true
isValidPostcode(800); // true
isValidPostcode("0100"); // false

inferState("3182"); // { state: "VIC", certainty: "certain", candidates: ["VIC"], accepted: ["VIC"] }
inferState("0872"); // { state: "NT", certainty: "ambiguous", candidates: ["NT", "SA", "WA"] }
inferState("0872", "Amata"); // { state: "SA", certainty: "certain", candidates: ["SA"] }
inferState("2406", "Mungindi"); // { state: "NSW", certainty: "ambiguous", candidates: ["NSW", "QLD"], ... }
inferState("6798").accepted; // ["WA", "OT"]
```

`isValidPostcode` checks the allocated ranges, not that a postcode is in use. For that, check online (below).

The ranges, including the PO box and large-volume ranges:

| State | Ranges                                     |
| ----- | ------------------------------------------ |
| NSW   | 1000-1999, 2000-2599, 2619-2899, 2921-2999 |
| ACT   | 0200-0299, 2600-2618, 2900-2920            |
| VIC   | 3000-3999, 8000-8999                       |
| QLD   | 4000-4999, 9000-9999                       |
| SA    | 5000-5999                                  |
| WA    | 6000-6999 (including 6798 and 6799)        |
| TAS   | 7000-7999                                  |
| NT    | 0800-0999                                  |

Australia Post doesn't publish a range table. These are the ranges summarised on [Postcodes in Australia](https://en.wikipedia.org/wiki/Postcodes_in_Australia), checked on 12 December 2026 against the postcodes Australia Post's postcode search returns. No postcode in 7800-7999 is in use yet.

Some postcodes cross a state border, so the suburb decides. Only these need a suburb. All come from Australia Post's postcode search and [postcode finder](https://auspost.com.au/postcode), read on 12 December 2026:

| Postcode | Default | Other localities                                                                                                                                           |
| -------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0872     | NT      | SA: the APY Lands (Amata, Ernabella, Indulkana, Mimili, Pukatja and 16 more). WA: the Ngaanyatjarra Lands (Kiwirrkurra, Warakurna, Wingellina and 11 more) |
| 2406     | NSW     | Mungindi is in both NSW and QLD                                                                                                                            |
| 2540     | NSW     | ACT (Jervis Bay Territory): HMAS Creswell, Jervis Bay, Wreck Bay                                                                                           |
| 2611     | ACT     | NSW: Bimberi, Brindabella, Cooleman, Uriarra                                                                                                               |
| 2618     | ACT     | NSW: Springrange, Wallaroo                                                                                                                                 |
| 2620     | NSW     | ACT: Beard, Booth, Hume, Kowen, Oaks Estate, Paddys River, Tennent, Tharwa. Williamsdale is in both                                                        |
| 3644     | VIC     | NSW: Barooga, Lalalty                                                                                                                                      |
| 3691     | VIC     | NSW: Lake Hume Village                                                                                                                                     |
| 3707     | VIC     | NSW: Bringenbrong                                                                                                                                          |
| 4375     | QLD     | Cottonvale is in both NSW and QLD                                                                                                                          |
| 4377     | QLD     | NSW: Maryland                                                                                                                                              |
| 4380     | QLD     | NSW: Amosfield, Ruby Creek, Undercliffe                                                                                                                    |
| 4383     | QLD     | NSW: Jennings                                                                                                                                              |
| 4385     | QLD     | NSW: Camp Creek. Texas is in both                                                                                                                          |
| 4825     | QLD     | NT: Alpurrurulam, Ranken                                                                                                                                   |
| 9999     | QLD     | VIC: North Pole (Australia Post's Christmas mail)                                                                                                          |

### Check online

There's no suburb list in this package, to keep it small. To check that a suburb, state and postcode belong together, use a `LocalityLookup`:

```ts
import { checkAddressOnline, createAusPostLocalityLookup } from "@nexustech/au-contact";

const lookup = createAusPostLocalityLookup({ apiKey: env.AUSPOST_API_KEY });
const result = await checkAddressOnline(address, lookup);
// { checked: true, ok: false, issues: [{ code: "suburb-postcode-mismatch", ... }], candidates: [...] }
```

`checked` is false if the lookup failed (with a `lookup-failed` warning), so a network problem never looks like a bad address. `candidates` suggests what might have been meant.

Both adapters take `fetch` (defaults to the global one) and `timeoutMs` (default 5000).

**Australia Post.** `createAusPostLocalityLookup` uses Australia Post's [postcode search](https://developers.auspost.com.au/content/apis/pac/reference-postcode-search.html): `GET https://digitalapi.auspost.com.au/postcode/search.json?q=...&state=...`, with the key in the `AUTH-KEY` header. Register for a key through the [Australia Post developer centre](https://developers.auspost.com.au/apis/pacpcs-registration). Australia Post's documentation says the API isn't rate limited, but its responses carry a limit of 10,000 requests a minute. On 12 December 2026 the API also answered without a key; don't rely on that. Its coordinates are sometimes wrong (0, 0 for some localities), so implausible ones are dropped.

**Your own service.** `createHttpLocalityLookup` calls a service you host, for example one built from [G-NAF](https://data.gov.au/data/dataset/geocoded-national-address-file-g-naf):

```ts
import { createHttpLocalityLookup } from "@nexustech/au-contact";

const lookup = createHttpLocalityLookup({
  baseUrl: "https://localities.example.com/v1",
  headers: { authorization: `Bearer ${env.LOCALITIES_TOKEN}` },
});
```

It makes two requests:

```
GET {baseUrl}/postcodes/3182
GET {baseUrl}/localities?name=St%20Kilda&state=VIC     (state is optional)
```

Both must answer with JSON like this, where `category`, `latitude` and `longitude` are optional:

```json
{
  "localities": [
    {
      "suburb": "St Kilda",
      "state": "VIC",
      "postcode": "3182",
      "category": "Delivery Area",
      "latitude": -37.86,
      "longitude": 144.98
    }
  ]
}
```

`state` must be one of the eight Australia Post codes, and `postcode` four digits as a string. An empty list or a 404 means nothing was found. Any other error status throws, and `checkAddressOnline` reports it as `lookup-failed`. `/localities` should match the name exactly, ignoring case.

You can also write your own `LocalityLookup`: it's an object with `suburbsForPostcode(postcode)` and `postcodesForSuburb(suburb, state?)`, both returning a promise of `Locality[]`.

## Sources

- ACMA, [Telecommunications Numbering Plan 2025](https://www.legislation.gov.au/F2025L00409/latest/text) and its [ITU-T E.129 communication](https://www.itu.int/oth/T020200000D) of 18 March 2026.
- ACMA, [Phone numbers for use in TV shows, films and creative works](https://www.acma.gov.au/phone-numbers-use-tv-shows-films-and-creative-works).
- New Zealand, [ITU-T E.129 dialling plan](https://www.itu.int/oth/T0202000099) of 21 July 2025.
- ITU-T E.164 [assigned country codes](https://www.itu.int/pub/T-SP-E.164D), cross-checked with Google's [libphonenumber metadata](https://github.com/google/libphonenumber), which also supplies the Crown Dependency, Mayotte, Kazakhstan, Christmas Island and Cocos prefixes.
- NANPA, [area codes by geographic area](https://nationalnanpa.com/).
- Australia Post, Address Presentation Standards (based on AS 4590-1999), the UPU's [Australia addressing page](https://www.upu.int/UPU/media/upu/PostalEntitiesFiles/addressingUnit/ausEn.pdf), and Australia Post's [postcode search](https://developers.auspost.com.au/content/apis/pac/reference-postcode-search.html).
- Geoscape, [G-NAF Data Product Description](https://docs.geoscape.com.au/projects/gnaf_desc/en/stable/), November 2026: street types, suffixes, flat and level types, and the `OT` state.
- ABS, [Australian Statistical Geography Standard](https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs-edition-3/jul2021-jun2026/main-structure-and-greater-capital-city-statistical-areas/australia-and-stateterritory), for Other Territories.
- SMS pumping sources: see [KNOWN_ABUSE](#known_abuse).

## Development

This package is developed with [Bun](https://bun.sh), from the repository root:

```sh
bun install
bunx biome check packages/au-contact
bun test --coverage packages/au-contact
cd packages/au-contact && bunx tsc --noEmit && bun run build
```

## Licence

Apache 2.0. See [LICENSE](../../LICENSE).
