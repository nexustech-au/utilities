# @nexustech/au-banking

Australian banking utilities for Node, Bun, browsers and Cloudflare Workers.

- **BSBs**: normalise and check them, read the institution and state from the digits, and put back a leading 0 that a spreadsheet dropped.
- **The BSB directory**: parse AusPayNet's downloadable BSB files and look branches up, with closed and merged branches flagged.
- **Account numbers**: normalise and check the format, and split a BSB and account number printed as one value.
- **BPAY**: check biller codes, and check or generate customer reference numbers (CRNs) with the biller's check digit routine.
- **ABA files**: write and read direct entry (BECS, also called Cemtex) files, with an optional balancing record.
- **No dependencies**, and nothing that needs Node: it uses only standard JavaScript.

Money is always a whole number of cents.

## Install

```sh
bun add @nexustech/au-banking
# or
npm install @nexustech/au-banking
```

ESM only. Needs Node 20 or later.

## BSBs

```ts
import { bsbInfo, isValidBsb, normaliseBsb } from "@nexustech/au-banking";

normaliseBsb("062000"); // "062-000"
normaliseBsb("062 000"); // "062-000"
normaliseBsb("062 - 000"); // "062-000"
normaliseBsb("62-000"); // null

isValidBsb("062-000"); // true

bsbInfo("062-000");
// {
//   bsb: "062-000",
//   institution: { prefix: "06", mnemonic: "CBA", name: "Commonwealth Bank of Australia" },
//   stateDigit: "2",
//   states: ["NSW", "ACT"],
// }
```

A BSB is six digits. The first two or three identify the financial institution. When the institution code is two digits, the third digit is the state: 2 NSW and ACT, 3 VIC, 4 QLD, 5 SA and NT, 6 WA, 7 TAS. Digits 0, 1, 8 and 9 have no state. The state digit is a convention, not a rule: many institutions use one BSB for the whole country.

`isValidBsb` checks the format only. To know whether a branch exists, use the BSB directory.

The institution table is AusPayNet's "Key to Abbreviations and BSB Numbers", taken on 12 December 2026 (`INSTITUTIONS_AS_OF`). AusPayNet changes it from time to time, so a new prefix may come back with `institution: null`. `findInstitution(bsb)` and `listInstitutions()` read the same table.

### Restoring dropped leading zeros

Spreadsheets and CSV exports often store a BSB as a number, so 012-003 becomes 12003. `normaliseBsb` and `isValidBsb` don't guess: they refuse 12003. `restoreBsb` puts the 0 back, but only when the result proves itself, and it always says so.

```ts
import { restoreBsb } from "@nexustech/au-banking";

restoreBsb("12003"); // { bsb: "012-003", restored: true, confirmedBy: "institution" }
restoreBsb("012 003"); // { bsb: "012-003", restored: false, confirmedBy: null }
restoreBsb("71234"); // null: no institution owns 07
restoreBsb("12003", directory); // { bsb: "012-003", restored: true, confirmedBy: "directory" }
```

- Five digits, with no leading 0, get a 0 in front. Whitespace around them is fine.
- With a directory, the padded BSB must be listed in it. Without one, an institution in the bundled table must own its prefix.
- A six-digit BSB comes back with `restored: false` and `confirmedBy: null`. It is not looked up, even when you pass a directory. Use `directory.lookup` to check that a BSB exists.
- Anything else gives `null`, including "12-003" and "12003.0". A number instead of a string throws a `TypeError`.
- When `restored` is true, tell the user or record it.

BSBs that start with 0 belong to ANZ (01), Westpac (03, 04), NAB (05, 08), CBA (06), the Reserve Bank (09) and Northern Trust (020).

## The BSB directory

The package does not bundle the full directory of about 17,000 BSBs. AusPayNet publishes it, free, at [auspaynet.com.au/BSBLinks](https://auspaynet.com.au/BSBLinks), and updates it on the first business day of each month. Download it yourself and parse it:

```ts
import { createBsbDirectory, parseBsbDirectory } from "@nexustech/au-banking";

const response = await fetch(
  "https://auspaynetbsbpublic.blob.core.windows.net/bsb-reports/BSBDirectoryFull.csv",
);
const directory = createBsbDirectory(parseBsbDirectory(await response.text()));

directory.lookup("062-000");
// {
//   bsb: "062-000", mnemonic: "CBA", name: "48 Martin Place Sydney",
//   address: "48 Martin Place", suburb: "Sydney", state: "NSW", postcode: "2000",
//   streams: ["P", "E", "H"], status: "open", referTo: null,
// }

directory.lookup("012-003");
// { ..., name: "Merged", status: "merged", referTo: "012-019" }
```

`parseBsbDirectory` reads all of AusPayNet's text layouts: the full directory as CSV or fixed-width text (with or without NPP), and the monthly update as CSV or tab-separated text. Update entries have `change` set to `"add"`, `"change"` or `"delete"`.

`status` is `"closed"` or `"merged"` when AusPayNet's file says so in the branch name. `referTo` is the BSB to use instead, read from "Refer to BSB ..." in the address.

`streams` lists the payment streams the BSB takes part in: P paper (cheques), E electronic (direct entry), H high value, N real time (New Payments Platform).

To apply a monthly update, put the update entries after the full ones. A later entry for the same BSB replaces an earlier one:

```ts
const directory = createBsbDirectory([...fullEntries, ...updateEntries]);
```

Deleted BSBs stay in the directory, with `change: "delete"`.

## Account numbers

```ts
import { isValidAccountNumber, normaliseAccountNumber } from "@nexustech/au-banking";

normaliseAccountNumber("00-1234"); // "001234"
isValidAccountNumber("1234 5678"); // true
isValidAccountNumber("1234567890"); // false: more than 9 digits
```

A valid account number is 1 to 9 digits, after removing spaces and hyphens, and not all zeros. Nine is the size of the account field in a direct entry file.

Australia has no public, universal check digit for account numbers. Each institution has its own rules. This package checks the format only; only the bank can say an account exists.

### BSB and account number together

Cheques and some forms print the BSB and account number as one value. `splitBsbAndAccount` takes the first six digits as the BSB and the rest as the account number:

```ts
import { splitBsbAndAccount } from "@nexustech/au-banking";

splitBsbAndAccount("062-000 12345678"); // { bsb: "062-000", account: "12345678" }
splitBsbAndAccount("062-000-12345678"); // same
splitBsbAndAccount("06200012345678"); // same
splitBsbAndAccount("0620001"); // null: account too short
```

Whitespace around the value is ignored. The BSB is 3 digits, an optional single space or hyphen, then 3 digits. An optional single space or hyphen may follow it. The account is digits, with single spaces or hyphens allowed between them. It must be `MIN_SPLIT_ACCOUNT_LENGTH` (6) to `MAX_ACCOUNT_LENGTH` (9) digits and not all zeros. Without the minimum, any run of 7 or more digits would split. Anything else gives `null`.

## BPAY

```ts
import { generateCrn, isValidBillerCode, isValidCrn } from "@nexustech/au-banking";

isValidBillerCode("75556"); // true

generateCrn("10000456"); // "100004563" (MOD10V01, the default)
isValidCrn("100004563"); // true

generateCrn("40007923", "MOD10V05"); // "400079231"
isValidCrn("400079231", "MOD10V05"); // true
```

A CRN is 2 to 20 digits, including the check digit. Spaces are ignored. Each biller chooses a check digit routine when it signs up with its bank, so use the routine your bank gave you:

| Routine     | How it works                                                                                                                 |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `MOD10V01`  | Luhn. BPAY recommends it for billers with no routine of their own. The default.                                              |
| `MOD10V05`  | Weights 1, 2, 3 and so on from the left; the check digit is the total modulo 10. Westpac's default.                          |
| `WxxMyyyFz` | Any BPAY rule code, such as `W01M101F3` (which is MOD10V01). Add a letter for modulus 11 translations, such as `W09M111F1d`. |

`crnCheckDigit(base, routine)` returns just the check digit(s). Some routines cannot make a check digit for some bases; then `generateCrn` and `crnCheckDigit` throw, and `isValidCrn` returns false.

`isValidBillerCode` accepts 3 to 10 digits. BPAY does not publish a format rule for biller codes; the codes in use are mostly 4 to 6 digits.

## ABA files

```ts
import { createAbaFile } from "@nexustech/au-banking";

const aba = createAbaFile({
  header: {
    bank: "CBA",
    userName: "EXAMPLE PTY LTD",
    userId: "123456",
    description: "PAYROLL",
    processingDate: "2026-12-15",
  },
  trace: { bsb: "062-000", account: "12345678" },
  remitterName: "EXAMPLE PTY LTD",
  transactions: [
    {
      bsb: "062-001",
      account: "11111111",
      accountName: "SMITH JANE",
      amount: 250000, // $2,500.00
      reference: "PAY 2026-12-15",
    },
  ],
});
```

The result is a string: a descriptive record (type 0), one detail record (type 1) per transaction, and a file total record (type 7). Each record is exactly 120 characters and ends with CRLF, including the last. Pass `lineEnding: "\n"` if you need LF.

To make a single payment line, use `abaDetailRecord(transaction, options)`. It returns the 120-character record without a line ending.

### The header

| Field            | Notes                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| `bank`           | Your bank's 3-letter abbreviation, e.g. `CBA`, `WBC`, `NAB`, `ANZ`, `BQL`.                                |
| `userName`       | Your "user preferred specification": the name your bank registered. Up to 26 characters.                  |
| `userId`         | Your direct entry (APCA) user ID. Up to 6 digits; zero filled.                                            |
| `description`    | What the file is, e.g. `PAYROLL`. Up to 12 characters.                                                    |
| `processingDate` | An ISO date string, used as written with no time zone conversion. A `Date` uses its local calendar date.  |
| `reelSequence`   | 1 to 99. Defaults to 1.                                                                                   |
| `time`           | HHmm in positions 81 to 84. Not in the Westpac, NAB or BOQ specifications. Only set it if your bank asks. |

### Transactions

| Field                      | Notes                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------ |
| `bsb`, `account`           | The account to credit or debit. Account up to 9 digits; spaces and hyphens are removed.                |
| `accountName`              | Up to 32 characters.                                                                                   |
| `amount`                   | Cents, 1 to 9,999,999,999.                                                                             |
| `reference`                | Lodgement reference, shown on the payee's statement. Up to 18 characters.                              |
| `transactionCode`          | Defaults to 50. See below.                                                                             |
| `indicator`                | Blank by default. `N`, `T`, `W`, `X` or `Y`. See below.                                                |
| `traceBsb`, `traceAccount` | Your account, for returns. Default to the `trace` option.                                              |
| `remitterName`             | Your name, shown on the payee's statement. Up to 16 characters. Defaults to the `remitterName` option. |
| `withholdingTax`           | Cents, up to 99,999,999. Needs indicator `W`, `X` or `Y`.                                              |

Transaction codes (`ABA_TRANSACTION_CODES`):

| Code | Meaning                                                         |
| ---- | --------------------------------------------------------------- |
| 13   | Debit (externally initiated debit items)                        |
| 50   | Credit (externally initiated credit items, other than 51 to 57) |
| 51   | Australian Government security interest                         |
| 52   | Basic family payments / additional family payment               |
| 53   | Pay                                                             |
| 54   | Pension                                                         |
| 55   | Allotment                                                       |
| 56   | Dividend                                                        |
| 57   | Debenture / note interest                                       |

Indicators: `N` new or varied BSB, account or name details; `T` a drawing under a Transaction Negotiation Authority (NAB); `W` dividend to a resident of a country with a double tax agreement; `X` dividend to a resident of any other country; `Y` interest to any non-resident.

### Text, truncation and errors

Text fields take the BECS character set: letters, digits, space, and `+ - @ ! ^ $ % & ' ( ) * . / # = : ; ? , [ ] _`. Anything else throws. Lower case is allowed; pass `uppercase: true` to convert.

Text that is too long throws, unless you pass `truncate: true`.

Errors are `AbaError`s. They name the field, and the transaction index when there is one:

```ts
import { AbaError, createAbaFile } from "@nexustech/au-banking";

try {
  createAbaFile({
    header: {
      bank: "CBA",
      userName: "EXAMPLE",
      userId: 1,
      description: "PAY",
      processingDate: "2026-12-15",
    },
    trace: { bsb: "062-000", account: "12345678" },
    remitterName: "EXAMPLE",
    transactions: [{ bsb: "62-001", account: "1", accountName: "A", amount: 1, reference: "R" }],
  });
} catch (error) {
  if (error instanceof AbaError) {
    error.message; // 'transactions[0].bsb: "62-001" is not a valid BSB (NNN-NNN)'
    error.field; // "transactions[0].bsb"
    error.index; // 0
  }
}
```

### Balancing record

Some banks want a self-balanced file: one last detail record to your own account, so that credits equal debits. BOQ requires it. Commonwealth Bank's CommBiz guide lists a balancing entry as required. NAB accepts self-balanced files. Westpac's guide does not mention them. Ask your bank.

```ts
const aba = createAbaFile({
  header,
  transactions,
  trace: { bsb: "062-000", account: "12345678" },
  remitterName: "EXAMPLE PTY LTD",
  balance: { bsb: "062-000", account: "12345678", accountName: "EXAMPLE PTY LTD" },
});
```

The balancing record debits (code 13) your account by the net credits, or credits it (code 50) by the net debits. Its reference defaults to the header description. If the file already balances, no record is added.

### Reading a file

```ts
import { parseAbaFile } from "@nexustech/au-banking";

const file = parseAbaFile(aba);
file.header.processingDate; // "2026-12-15"
file.transactions[0]?.amount; // 250000
file.totals; // { netTotal: 250000, creditTotal: 250000, debitTotal: 0, count: 1 }
```

`parseAbaFile` checks record lengths, field formats, the character set, and that the type 7 totals and count match the detail records. It throws an `AbaError` with the line number on the first problem. Pass `{ strict: false }` to get the problems in `file.issues` instead. A file it cannot read at all (records out of order, letters in a number field) always throws.

It accepts CRLF, LF, CR and LFCR line endings. The file's year has two digits, read as 2000 to 2099.

### Field layout

Positions are 1-based, as the banks' specifications number them.

| Record | Positions | Field                                      | Format                        |
| ------ | --------- | ------------------------------------------ | ----------------------------- |
| 0      | 1         | Record type                                | `0`                           |
| 0      | 2-18      | Blank                                      |                               |
| 0      | 19-20     | Reel sequence number                       | Zero filled, from `01`        |
| 0      | 21-23     | Financial institution abbreviation         | e.g. `CBA`                    |
| 0      | 24-30     | Blank                                      |                               |
| 0      | 31-56     | User preferred specification               | Left justified, blank filled  |
| 0      | 57-62     | User ID                                    | Right justified, zero filled  |
| 0      | 63-74     | Description                                | Left justified, blank filled  |
| 0      | 75-80     | Processing date                            | DDMMYY                        |
| 0      | 81-120    | Blank (81-84 optional time, HHmm)          |                               |
| 1      | 1         | Record type                                | `1`                           |
| 1      | 2-8       | BSB                                        | NNN-NNN                       |
| 1      | 9-17      | Account number                             | Right justified, blank filled |
| 1      | 18        | Indicator                                  | Blank, N, T, W, X or Y        |
| 1      | 19-20     | Transaction code                           | e.g. `50`                     |
| 1      | 21-30     | Amount in cents                            | Right justified, zero filled  |
| 1      | 31-62     | Account title                              | Left justified, blank filled  |
| 1      | 63-80     | Lodgement reference                        | Left justified, blank filled  |
| 1      | 81-87     | Trace BSB                                  | NNN-NNN                       |
| 1      | 88-96     | Trace account number                       | Right justified, blank filled |
| 1      | 97-112    | Remitter name                              | Left justified, blank filled  |
| 1      | 113-120   | Withholding tax in cents                   | Right justified, zero filled  |
| 7      | 1         | Record type                                | `7`                           |
| 7      | 2-8       | BSB filler                                 | `999-999`                     |
| 7      | 9-20      | Blank                                      |                               |
| 7      | 21-30     | Net total (credits minus debits, unsigned) | Right justified, zero filled  |
| 7      | 31-40     | Credit total                               | Right justified, zero filled  |
| 7      | 41-50     | Debit total                                | Right justified, zero filled  |
| 7      | 51-74     | Blank                                      |                               |
| 7      | 75-80     | Count of type 1 records                    | Right justified, zero filled  |
| 7      | 81-120    | Blank                                      |                               |

## Sources

- Westpac, [Australian Direct Entry import file format](https://www.westpac.com.au/content/dam/public/wbc/documents/pdf/col/olpimportaude.pdf), effective June 2026.
- NAB, [File Specifications: Australian Direct Entry Payments and Dishonour report](https://www.nab.com.au/content/dam/nab/documents/guides/banking/nab-connect-australian-direct-entry-payments-and-dishonour-report.pdf).
- Bank of Queensland, [Direct Entry File Specification](https://boq.com.au/content/dam/boq/files/help-and-support/internet-and-apps/direct-entry-file-specification.pdf).
- Commonwealth Bank, [CommBiz: import payment files](https://www.commbank.com.au/business/online-banking/commbiz/user-guides/import-payment-files.html).
- AusPayNet, [BSB file downloads](https://auspaynet.com.au/BSBLinks), including the Key to Abbreviations and BSB Numbers.
- AusPayPlus, [BPAY support](https://www.auspayplus.com.au/solutions/bpay-support): CRNs are 2 to 20 digits.
- Westpac, [BPAY FAQs](https://www.westpac.com.au/business-banking/merchant-services/manage/merchant-support/bpay-faqs/): Mod 10 Version 5 is Westpac's default routine.
- Tcler's Wiki, [bpay](https://wiki.tcl-lang.org/page/bpay): BPAY's rule code tables, from an older BPAY document. BPAY does not publish its check digit routines openly, so the rule code tables are not checked against a current BPAY document. MOD10V01 and MOD10V05 are checked against published examples.

## Licence

Apache 2.0.
