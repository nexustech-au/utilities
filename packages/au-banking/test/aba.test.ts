import { describe, expect, test } from "bun:test";
import {
  ABA_RECORD_LENGTH,
  ABA_TRANSACTION_CODES,
  AbaError,
  type AbaHeader,
  type AbaTransaction,
  abaDetailRecord,
  createAbaFile,
  MAX_ABA_AMOUNT,
  parseAbaFile,
} from "../src/index";

const sp = (n: number) => " ".repeat(n);
const pad = (value: string, width: number) => value.padEnd(width, " ");

const header: AbaHeader = {
  bank: "CBA",
  userName: "TEST COMPANY PTY LTD",
  userId: 301500,
  description: "PAYROLL",
  processingDate: "2026-12-15",
};

const payee: AbaTransaction = {
  bsb: "062000",
  account: "1234-5678",
  accountName: "TEST PAYEE ONE",
  amount: 123456,
  reference: "INV 1001",
  traceBsb: "062 001",
  traceAccount: "98765432",
  remitterName: "TEST COMPANY",
};

const trace = { bsb: "062-001", account: "98765432" };

/** Cut a record into fields using the 1-based positions in the Westpac guide. */
const at = (record: string, from: number, to: number) => record.slice(from - 1, to);

const catchError = (fn: () => unknown): AbaError => {
  try {
    fn();
  } catch (error) {
    if (error instanceof AbaError) return error;
    throw error;
  }
  throw new Error("expected an AbaError");
};

describe("abaDetailRecord", () => {
  test("lays the fields out as the spec says", () => {
    const record = abaDetailRecord(payee);
    expect(record).toHaveLength(ABA_RECORD_LENGTH);
    expect(record).toBe(
      "1" +
        "062-000" +
        " 12345678" +
        " " +
        "50" +
        "0000123456" +
        pad("TEST PAYEE ONE", 32) +
        pad("INV 1001", 18) +
        "062-001" +
        " 98765432" +
        pad("TEST COMPANY", 16) +
        "00000000",
    );
    expect(at(record, 1, 1)).toBe("1");
    expect(at(record, 2, 8)).toBe("062-000");
    expect(at(record, 9, 17)).toBe(" 12345678");
    expect(at(record, 18, 18)).toBe(" ");
    expect(at(record, 19, 20)).toBe("50");
    expect(at(record, 21, 30)).toBe("0000123456");
    expect(at(record, 31, 62).trimEnd()).toBe("TEST PAYEE ONE");
    expect(at(record, 63, 80).trimEnd()).toBe("INV 1001");
    expect(at(record, 81, 87)).toBe("062-001");
    expect(at(record, 88, 96)).toBe(" 98765432");
    expect(at(record, 97, 112).trimEnd()).toBe("TEST COMPANY");
    expect(at(record, 113, 120)).toBe("00000000");
  });

  test("takes trace and remitter defaults from the options", () => {
    const { traceBsb, traceAccount, remitterName, ...bare } = payee;
    expect(abaDetailRecord(bare, { trace, remitterName: "TEST COMPANY" })).toBe(
      abaDetailRecord(payee),
    );
  });

  test("writes a debit, an indicator and withholding tax", () => {
    const record = abaDetailRecord({
      ...payee,
      transactionCode: 13,
      indicator: "W",
      withholdingTax: 1500,
    });
    expect(at(record, 18, 20)).toBe("W13");
    expect(at(record, 113, 120)).toBe("00001500");
  });

  test("keeps leading zeros in account numbers", () => {
    expect(at(abaDetailRecord({ ...payee, account: "00-1234" }), 9, 17)).toBe("   001234");
  });

  test("converts to upper case when asked", () => {
    const record = abaDetailRecord({ ...payee, accountName: "Test Payee" }, { uppercase: true });
    expect(at(record, 31, 62).trimEnd()).toBe("TEST PAYEE");
  });

  test("allows the BECS punctuation", () => {
    const name = "A+B-C@D!E^F$G%H&I'J(K)L*M.N/O#P";
    expect(at(abaDetailRecord({ ...payee, accountName: name }), 31, 62)).toBe(pad(name, 32));
    const more = "=:;?,[]_ abc";
    expect(at(abaDetailRecord({ ...payee, reference: more }), 63, 80)).toBe(pad(more, 18));
  });

  test("truncates long text only when asked", () => {
    const long = { ...payee, accountName: "X".repeat(40) };
    const error = catchError(() => abaDetailRecord(long));
    expect(error.field).toBe("accountName");
    expect(error.message).toContain("longer than 32 characters");
    expect(at(abaDetailRecord(long, { truncate: true }), 31, 62)).toBe("X".repeat(32));
  });

  test("names the field that is wrong", () => {
    const cases: [Partial<AbaTransaction>, string, string][] = [
      [{ bsb: "62-000" }, "bsb", "not a valid BSB"],
      [{ account: "1234567890" }, "account", "longer than 9 digits"],
      [{ account: "12AB" }, "account", "must be digits"],
      [{ account: "000-000" }, "account", "all zeros"],
      [{ amount: 0 }, "amount", "must be from 1"],
      [{ amount: -5 }, "amount", "must be from 1"],
      [{ amount: MAX_ABA_AMOUNT + 1 }, "amount", "must be from 1 to 9,999,999,999"],
      [{ amount: 12.5 }, "amount", "not a whole number"],
      [{ accountName: "   " }, "accountName", "is required"],
      [{ accountName: "Zoë" }, "accountName", "not in the BECS character set"],
      [{ reference: "INV~1" }, "reference", "not in the BECS character set"],
      [{ traceBsb: undefined }, "traceBsb", "not a valid BSB"],
      [{ traceAccount: undefined }, "traceAccount", "must be digits"],
      [{ remitterName: undefined }, "remitterName", "is required"],
      [{ transactionCode: 99 as 50 }, "transactionCode", "not a direct entry transaction code"],
      [{ indicator: "Z" as "N" }, "indicator", "must be blank, N, T, W, X or Y"],
      [{ withholdingTax: 100 }, "indicator", "must be W, X or Y"],
      [{ withholdingTax: 100_000_000, indicator: "Y" }, "withholdingTax", "must be from 0"],
    ];
    for (const [change, field, message] of cases) {
      const error = catchError(() => abaDetailRecord({ ...payee, ...change }));
      expect(error.field).toBe(field);
      expect(error.message).toContain(message);
      expect(error.index).toBeUndefined();
    }
  });
});

describe("createAbaFile", () => {
  test("writes the descriptive record as the spec says", () => {
    const file = createAbaFile({ header, transactions: [payee] });
    const first = file.split("\r\n")[0] as string;
    expect(first).toBe(
      `0${sp(17)}01CBA${sp(7)}${pad("TEST COMPANY PTY LTD", 26)}301500${pad("PAYROLL", 12)}151226${sp(40)}`,
    );
    expect(at(first, 19, 20)).toBe("01");
    expect(at(first, 21, 23)).toBe("CBA");
    expect(at(first, 57, 62)).toBe("301500");
    expect(at(first, 75, 80)).toBe("151226");
  });

  test("ends every record, including the last, with CRLF", () => {
    const file = createAbaFile({ header, transactions: [payee, payee] });
    const records = file.split("\r\n");
    expect(records).toHaveLength(5);
    expect(records[4]).toBe("");
    for (const record of records.slice(0, 4)) expect(record).toHaveLength(120);
    expect(createAbaFile({ header, transactions: [payee], lineEnding: "\n" })).not.toContain("\r");
  });

  test("writes the file total record", () => {
    const file = createAbaFile({
      header,
      transactions: [payee, { ...payee, amount: 1000, transactionCode: 13 }],
    });
    const last = file.split("\r\n")[3] as string;
    expect(last).toBe(`7999-999${sp(12)}000012245600001234560000001000${sp(24)}000002${sp(40)}`);
    expect(at(last, 1, 8)).toBe("7999-999");
    expect(at(last, 21, 30)).toBe("0000122456");
    expect(at(last, 31, 40)).toBe("0000123456");
    expect(at(last, 41, 50)).toBe("0000001000");
    expect(at(last, 75, 80)).toBe("000002");
  });

  test("matches the totals in BOQ's self-balanced sample file", () => {
    // BOQ, Direct Entry File Specification, "ABA file example": eleven credits and a balancing
    // debit of 44,667,788 cents; the trailer reads net 0, credits and debits 0044667788, count 12.
    // The balancing record and trailer below match the sample's text; the payee details are fake.
    const amounts = [15800, 7800, 4600, 21198, 8600, 44996, 4350, 24200, 27800, 64000, 44444444];
    const file = createAbaFile({
      header: {
        ...header,
        bank: "BQL",
        userName: "USER NAME",
        userId: "123456",
        description: "WAGES",
        processingDate: "2016-09-30",
      },
      transactions: amounts.map((amount, i) => ({
        ...payee,
        accountName: `EMPLOYEE ${String(i + 1).padStart(2, "0")}`,
        amount,
        reference: "WAGES",
      })),
      balance: {
        bsb: "124-001",
        account: "234567890",
        accountName: "Company Account",
        reference: "CONTRA WAGES",
        remitterName: "WAGES Payment",
      },
    });
    const records = file.split("\r\n");
    expect(records[0]).toContain("01BQL");
    expect(records[0]).toContain("123456WAGES       300916");
    expect(records[12]).toBe(
      `1124-001234567890 130044667788${pad("Company Account", 32)}${pad("CONTRA WAGES", 18)}124-001234567890${pad("WAGES Payment", 16)}00000000`,
    );
    expect(records[13]).toBe(
      `7999-999${sp(12)}000000000000446677880044667788${sp(24)}000012${sp(40)}`,
    );
  });

  test("balances a debit file with a credit", () => {
    const file = createAbaFile({
      header,
      transactions: [{ ...payee, transactionCode: 13, amount: 500 }],
      trace,
      remitterName: "TEST COMPANY",
      balance: { bsb: "062-001", account: "98765432", accountName: "TEST COMPANY" },
    });
    const parsed = parseAbaFile(file);
    expect(parsed.transactions[1]).toMatchObject({
      transactionCode: 50,
      amount: 500,
      reference: "PAYROLL",
      traceBsb: "062-001",
      remitterName: "TEST COMPANY",
    });
    expect(parsed.totals).toEqual({ netTotal: 0, creditTotal: 500, debitTotal: 500, count: 2 });
  });

  test("traces a balancing record to its own account when there is no trace option", () => {
    const parsed = parseAbaFile(
      createAbaFile({
        header,
        transactions: [payee],
        balance: {
          bsb: "062-111",
          account: "11111111",
          accountName: "TEST COMPANY",
          remitterName: "TEST CO",
        },
      }),
    );
    expect(parsed.transactions[1]).toMatchObject({ traceBsb: "062-111", traceAccount: "11111111" });
  });

  test("adds no balancing record when the file already balances", () => {
    const file = createAbaFile({
      header,
      transactions: [payee, { ...payee, transactionCode: 13 }],
      balance: { bsb: "062-001", account: "98765432", accountName: "TEST COMPANY" },
    });
    expect(parseAbaFile(file).transactions).toHaveLength(2);
  });

  test("names the transaction index in errors", () => {
    const error = catchError(() =>
      createAbaFile({ header, transactions: [payee, { ...payee, bsb: "1234" }] }),
    );
    expect(error.field).toBe("transactions[1].bsb");
    expect(error.index).toBe(1);
    expect(error.message).toStartWith("transactions[1].bsb:");
    const balance = catchError(() =>
      createAbaFile({
        header,
        transactions: [payee],
        balance: { bsb: "062-001", account: "1", accountName: "" },
      }),
    );
    expect(balance.field).toBe("balance.accountName");
  });

  test("checks the header", () => {
    const cases: [Partial<AbaHeader>, string, string][] = [
      [{ bank: "COMMBANK" }, "header.bank", "3-letter"],
      [{ userId: "1234567" }, "header.userId", "1 to 6 digits"],
      [{ userId: -1 }, "header.userId", "1 to 6 digits"],
      [{ userName: "" }, "header.userName", "is required"],
      [{ description: "WEEKLY PAYROLL" }, "header.description", "longer than 12"],
      [{ reelSequence: 100 }, "header.reelSequence", "from 1 to 99"],
      [{ processingDate: "15/12/2026" }, "header.processingDate", "not an ISO date"],
      [{ processingDate: "2026-02-30" }, "header.processingDate", "not a real date"],
      [{ processingDate: "1999-12-31" }, "header.processingDate", "2000 to 2099"],
      [{ processingDate: new Date(Number.NaN) }, "header.processingDate", "invalid Date"],
      [{ time: "2460" }, "header.time", "HHmm"],
    ];
    for (const [change, field, message] of cases) {
      const error = catchError(() =>
        createAbaFile({ header: { ...header, ...change }, transactions: [payee] }),
      );
      expect(error.field).toBe(field);
      expect(error.message).toContain(message);
    }
  });

  test("reads dates without time zone surprises", () => {
    const date = (processingDate: Date | string) =>
      at(createAbaFile({ header: { ...header, processingDate }, transactions: [payee] }), 75, 80);
    expect(date("2026-01-02")).toBe("020126");
    expect(date("2026-01-02T23:30:00-10:00")).toBe("020126");
    expect(date(new Date(2026, 0, 2, 23, 59))).toBe("020126");
  });

  test("pads the user ID, upper-cases the bank and writes an optional time", () => {
    const file = createAbaFile({
      header: { ...header, bank: "wbc", userId: "42", reelSequence: 3, time: "0930" },
      transactions: [payee],
    });
    expect(at(file, 19, 23)).toBe("03WBC");
    expect(at(file, 57, 62)).toBe("000042");
    expect(at(file, 81, 84)).toBe("0930");
    expect(at(file, 85, 120)).toBe(sp(36));
  });

  test("refuses an empty file and totals that do not fit", () => {
    expect(catchError(() => createAbaFile({ header, transactions: [] })).field).toBe(
      "transactions",
    );
    const big = { ...payee, amount: MAX_ABA_AMOUNT };
    expect(catchError(() => createAbaFile({ header, transactions: [big, big] })).field).toBe(
      "netTotal",
    );
  });
});

describe("parseAbaFile", () => {
  const file = createAbaFile({
    header: { ...header, time: "1200" },
    transactions: [
      payee,
      { ...payee, account: "11111111", amount: 2500, transactionCode: 13, indicator: "N" },
      { ...payee, transactionCode: 56, indicator: "W", withholdingTax: 300 },
    ],
  });

  test("reads a file back into the same values", () => {
    const parsed = parseAbaFile(file);
    expect(parsed.header).toEqual({
      reelSequence: 1,
      bank: "CBA",
      userName: "TEST COMPANY PTY LTD",
      userId: "301500",
      description: "PAYROLL",
      processingDate: "2026-12-15",
      time: "1200",
    });
    expect(parsed.transactions[0]).toEqual({
      bsb: "062-000",
      account: "12345678",
      indicator: " ",
      transactionCode: 50,
      amount: 123456,
      accountName: "TEST PAYEE ONE",
      reference: "INV 1001",
      traceBsb: "062-001",
      traceAccount: "98765432",
      remitterName: "TEST COMPANY",
      withholdingTax: 0,
    });
    expect(parsed.totals).toEqual({
      netTotal: 244412,
      creditTotal: 246912,
      debitTotal: 2500,
      count: 3,
    });
    expect(parsed.issues).toEqual([]);
    expect(createAbaFile({ header: parsed.header, transactions: parsed.transactions })).toBe(file);
  });

  test("accepts LF, CR and LFCR line endings", () => {
    for (const ending of ["\n", "\r", "\n\r"]) {
      expect(parseAbaFile(file.replaceAll("\r\n", ending)).transactions).toHaveLength(3);
    }
  });

  test("lists every code in the transaction code table", () => {
    expect(Object.keys(ABA_TRANSACTION_CODES)).toEqual([
      "13",
      "50",
      "51",
      "52",
      "53",
      "54",
      "55",
      "56",
      "57",
    ]);
  });

  const lines = file.split("\r\n");
  const edit = (line: number, from: number, value: string) => {
    const copy = [...lines];
    const record = copy[line - 1] as string;
    copy[line - 1] = record.slice(0, from - 1) + value + record.slice(from - 1 + value.length);
    return copy.join("\r\n");
  };

  test("checks the totals and the count", () => {
    const wrong = edit(5, 31, "0000000001");
    expect(() => parseAbaFile(wrong)).toThrow("totals.creditTotal");
    const { issues } = parseAbaFile(edit(5, 75, "000009"), { strict: false });
    expect(issues).toEqual([
      { line: 5, field: "totals.count", message: "file says 9, records add up to 3" },
    ]);
  });

  test("collects issues when strict is false", () => {
    let text = edit(2, 31, "Zoë");
    text = text.replace("PAYROLL     ", "            ");
    text = text.replace(`7999-999${sp(12)}`, `7123-456${sp(11)}X`);
    const parsed = parseAbaFile(text, { strict: false });
    expect(parsed.issues.map((issue) => issue.field)).toEqual([
      "header.description",
      "accountName",
      "totals.bsb",
      "totals",
    ]);
  });

  test("reports field problems in detail records", () => {
    const fields = (text: string) =>
      parseAbaFile(text, { strict: false }).issues.map((i) => i.field);
    expect(fields(edit(2, 2, "062000 "))).toEqual(["bsb"]);
    expect(fields(edit(2, 9, "000000000"))).toEqual(["account"]);
    expect(fields(edit(2, 18, "Q"))).toEqual(["indicator"]);
    expect(fields(edit(2, 19, "99"))).toEqual(["transactionCode"]);
    expect(fields(edit(1, 81, "9999"))).toEqual(["header.time"]);
    expect(fields(edit(1, 2, "X"))).toEqual(["header"]);
    expect(fields(edit(2, 21, "0000000000"))).toEqual([
      "amount",
      "totals.creditTotal",
      "totals.netTotal",
    ]);
  });

  test("pads a short record and reports it", () => {
    const text = lines.map((line, i) => (i === 0 ? line.trimEnd() : line)).join("\r\n");
    expect(() => parseAbaFile(text)).toThrow("line 1: record: is 84 characters");
    expect(parseAbaFile(text, { strict: false }).header.time).toBe("1200");
  });

  test("throws when the file cannot be read", () => {
    const error = catchError(() =>
      parseAbaFile(`${lines[0]}X\r\n${lines.slice(1).join("\r\n")}`, { strict: false }),
    );
    expect(error.line).toBe(1);
    expect(error.field).toBe("record");
    expect(() => parseAbaFile("")).toThrow("needs a type 0");
    expect(() => parseAbaFile([lines[1], lines[0], lines[4]].join("\n"))).toThrow("must be type 0");
    expect(() => parseAbaFile([lines[0], lines[1], lines[2]].join("\n"))).toThrow("must be type 7");
    expect(() => parseAbaFile([lines[0], lines[0], lines[4]].join("\n"))).toThrow("must be type 1");
    expect(() => parseAbaFile(edit(2, 21, "00000ABCDE"), { strict: false })).toThrow("amount");
    expect(() => parseAbaFile(edit(1, 75, "310226"), { strict: false })).toThrow("DDMMYY");
    expect(() => parseAbaFile(edit(1, 75, "15 226"), { strict: false })).toThrow("DDMMYY");
    const index = catchError(() => parseAbaFile(edit(3, 19, "AB")));
    expect(index.index).toBe(1);
  });
});
