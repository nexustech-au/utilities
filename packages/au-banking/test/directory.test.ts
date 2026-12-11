import { describe, expect, test } from "bun:test";
import { createBsbDirectory, parseBsbDirectory } from "../src/index";

// Lines in the layouts AusPayNet publishes at https://auspaynet.com.au/BSBLinks.
const FULL_CSV = [
  '"012-002","ANZ","ANZ Smart Choice","115 Pitt Street","Sydney","NSW","2000","PEH"',
  '"012-003","ANZ","Merged","Refer to BSB 012-019","Sydney","NSW","2000","PEH"',
  '"012-212","ANZ","Closed","Refer to BSB 012-298 05/09","Belrose","NSW","2085","PEH"',
  '"062-000","CBA","48 Martin Place Sydney","48 Martin Place","Sydney","NSW","2000","PENH"',
  '"953-954","ADY","Adyen Australia Pty Ltd","1/255 Riley Street","Surry Hills","NSW","2010",""',
  '"942-001","LBA","Bank of Sydney LtdMerged","Refer to BSB 942-200","Sydney","NSW","2000","PEH"',
  '"999-001","TST","Say ""hello""","1 Test Street","Testville","VIC","3000","E"',
].join("\r\n");

const pad = (value: string, width: number) => value.padEnd(width, " ");
const fixed = (
  bsb: string,
  fi: string,
  name: string,
  addr: string,
  sub: string,
  st: string,
  pc: string,
  streams: string,
) => bsb + fi + pad(name, 35) + pad(addr, 35) + pad(sub, 20) + pad(st, 3) + pc + streams;

const FULL_TEXT = [
  "HEADER RECORD  Effective Date: 01 Dec 2026     File Created At: 01 Dec 2026 01:02:21    Report Number: 369     ",
  fixed("012-002", "ANZ", "ANZ Smart Choice", "115 Pitt Street", "Sydney", "NSW", "2000", "PEH"),
  fixed("012-003", "ANZ", "Merged", "Refer to BSB 012-019", "Sydney", "NSW", "2000", "PEH "),
  fixed("012-004", "ANZ", "SMEDC", "Level 17, 530 Collins Street", "Melbourne", "VIC", "3000", ""),
  "TRAILER RECORD    Total number of records (except header and trailer): 3",
  "",
].join("\r\n");

const UPDATE_CSV = [
  'CHG,WBC,032-916,"Financial Markets","Level 3, 275 Kent Street","Sydney",NSW,2000,PEH',
  'ADD,BCP,252-100,"Banking Circle Australia","Level 11, 345 George Street","Sydney",NSW,2000, EH',
  'DEL,CUS,703-810,"Baptist Financial Services","Level 5, 111 Cecil St","South Melbourne",VIC,3205,PE ',
].join("\n");

const UPDATE_TEXT = [
  "Update Report No. 369 for BSB Directory, effective from 1/12/2026 (all changes between 03/11/2026 and 01/12/2026).",
  "Ind.\tMnemonic\tBSB\tBSB Name\tBSB Address\tCity/Town/Suburb\tState\tPostc.\tP/T",
  "ADD\tBQL\t122-894\t(894) BUSINESS BANKING\t10 Smith Street\tParramatta\tNSW\t2150\tPEH",
].join("\r\n");

describe("parseBsbDirectory", () => {
  test("reads the full CSV, with closed and merged branches flagged", () => {
    const entries = parseBsbDirectory(`﻿${FULL_CSV}`);
    expect(entries).toHaveLength(7);
    expect(entries[0]).toEqual({
      bsb: "012-002",
      mnemonic: "ANZ",
      name: "ANZ Smart Choice",
      address: "115 Pitt Street",
      suburb: "Sydney",
      state: "NSW",
      postcode: "2000",
      streams: ["P", "E", "H"],
      status: "open",
      referTo: null,
    });
    expect(entries[1]).toMatchObject({ status: "merged", referTo: "012-019" });
    expect(entries[2]).toMatchObject({ status: "closed", referTo: "012-298" });
    expect(entries[3]?.streams).toEqual(["P", "E", "N", "H"]);
    expect(entries[4]?.streams).toEqual([]);
    expect(entries[5]?.status).toBe("merged");
    expect(entries[6]?.name).toBe('Say "hello"');
  });

  test("reads the fixed-width text file and skips its header and trailer", () => {
    const entries = parseBsbDirectory(FULL_TEXT);
    expect(entries.map((e) => e.bsb)).toEqual(["012-002", "012-003", "012-004"]);
    expect(entries[1]).toMatchObject({ name: "Merged", status: "merged", referTo: "012-019" });
    expect(entries[2]).toMatchObject({
      address: "Level 17, 530 Collins Street",
      suburb: "Melbourne",
      state: "VIC",
      postcode: "3000",
      streams: [],
    });
  });

  test("reads the update CSV and the update text", () => {
    const csv = parseBsbDirectory(UPDATE_CSV);
    expect(csv.map((e) => e.change)).toEqual(["change", "add", "delete"]);
    expect(csv[0]?.address).toBe("Level 3, 275 Kent Street");
    expect(csv[1]?.streams).toEqual(["E", "H"]);
    const text = parseBsbDirectory(UPDATE_TEXT);
    expect(text).toEqual([
      {
        bsb: "122-894",
        mnemonic: "BQL",
        name: "(894) BUSINESS BANKING",
        address: "10 Smith Street",
        suburb: "Parramatta",
        state: "NSW",
        postcode: "2150",
        streams: ["P", "E", "H"],
        status: "open",
        referTo: null,
        change: "add",
      },
    ]);
  });

  test("reads unquoted CSV and skips a column heading row", () => {
    const entries = parseBsbDirectory(
      "BSB,Mnemonic,Name\n123-456,TST,Test,1 Road,Town,WA,6000,E\n",
    );
    expect(entries[0]).toMatchObject({ bsb: "123-456", state: "WA", streams: ["E"] });
  });

  test("throws on a line it cannot read, naming the line", () => {
    expect(() => parseBsbDirectory('"012-002","ANZ"')).toThrow("line 1");
    expect(() => parseBsbDirectory("ADD,ANZ,012-002")).toThrow("line 1");
    expect(() => parseBsbDirectory("\nsomething else")).toThrow("line 2");
    expect(() => parseBsbDirectory('"12-002","ANZ","a","b","c","NSW","2000","PEH"')).toThrow(
      "line 1",
    );
  });
});

describe("createBsbDirectory", () => {
  test("looks up BSBs however they are written", () => {
    const directory = createBsbDirectory(parseBsbDirectory(FULL_CSV));
    expect(directory.size).toBe(7);
    expect(directory.lookup("062000")?.name).toBe("48 Martin Place Sydney");
    expect(directory.lookup("012 003")?.status).toBe("merged");
    expect(directory.lookup("111-111")).toBeNull();
    expect(directory.lookup("bad")).toBeNull();
    expect(directory.entries()).toHaveLength(7);
  });

  test("lets a later entry replace an earlier one, so updates can be applied", () => {
    const full = parseBsbDirectory(FULL_CSV);
    const update = parseBsbDirectory(
      'CHG,CBA,062-000,"New Name","48 Martin Place","Sydney",NSW,2000,PEH',
    );
    const directory = createBsbDirectory([...full, ...update]);
    expect(directory.size).toBe(7);
    expect(directory.lookup("062-000")).toMatchObject({ name: "New Name", change: "change" });
  });
});
