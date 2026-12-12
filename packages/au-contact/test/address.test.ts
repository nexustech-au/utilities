import { describe, expect, test } from "bun:test";
import {
  AU_STATE_NAMES,
  AU_STATES,
  EXTERNAL_TERRITORY_NAMES,
  externalTerritory,
  formatAddress,
  inferState,
  isValidPostcode,
  lookupStreetType,
  normaliseAddress,
  normaliseAddressLines,
  normalisePostcode,
  parseAddress,
  parseState,
  parseStreetLine,
} from "../src/index";

describe("parseStreetLine", () => {
  const cases: Array<[string, string]> = [
    ["15 Smith St", "15 Smith Street"],
    ["15 smith st.", "15 Smith Street"],
    ["15 SMITH ST", "15 Smith Street"],
    ["45 St Kilda Rd", "45 St Kilda Road"],
    ["3 Cr Smith Dr", "3 Cr Smith Drive"],
    ["12 Sa Wa Cres", "12 Sa Wa Crescent"],
    ["101 Sunset Blvd", "101 Sunset Boulevard"],
    ["8 Maple Ln", "8 Maple Lane"],
    ["3 Park Ave", "3 Park Avenue"],
    ["3 Park Av", "3 Park Avenue"],
    ["4 Ocean Tce", "4 Ocean Terrace"],
    ["17 Esplanade Pde", "17 Esplanade Parade"],
    ["10 Esplanade", "10 Esplanade"],
    ["15 The Avenue", "15 The Avenue"],
    ["15 the strand", "15 The Strand"],
    ["7 Browns Rd W", "7 Browns Road West"],
    ["7 Browns Rd Nth", "7 Browns Road North"],
    ["7 Browns W", "7 Browns W"],
    ["15 The Avenue North", "15 The Avenue North"],
    ["11b Waterman Ave", "11B Waterman Avenue"],
    ["101 - 105 Wentworth Rd", "101-105 Wentworth Road"],
    ["2/15 Pine St", "Unit 2, 15 Pine Street"],
    ["2 / 15 Pine St", "Unit 2, 15 Pine Street"],
    ["2/15 main st", "Unit 2, 15 Main Street"],
    ["G/15 Pine St", "Unit G, 15 Pine Street"],
    ["Unit 2, 15 Pine Street", "Unit 2, 15 Pine Street"],
    ["U2/15 Pine St", "Unit 2, 15 Pine Street"],
    ["Unit 2 / 15 Pine Street", "Unit 2, 15 Pine Street"],
    ["unit 2 15 pine street", "Unit 2, 15 Pine Street"],
    ["Apt 5 12 Pine St", "Apartment 5, 12 Pine Street"],
    ["Suite 304/100 King St", "Suite 304, 100 King Street"],
    ["Shop 4 12 Mall Rd", "Shop 4, 12 Mall Road"],
    ["Lvl 3 100 King St", "Level 3, 100 King Street"],
    ["L7 17 Jones St", "Level 7, 17 Jones Street"],
    ["Level 7 Suite 3 17 Jones St", "Level 7, Suite 3, 17 Jones Street"],
    ["Ground Floor 17 Jones St", "Ground Floor, 17 Jones Street"],
    ["Basement 2 17 Jones St", "Basement 2, 17 Jones Street"],
    ["Lot 17 Jones St", "Lot 17 Jones Street"],
    ["15 O'connor st", "15 O'connor Street"],
    ["15 o'connor st", "15 O'Connor Street"],
    ["15 McDonald St", "15 McDonald Street"],
    ["15 Smith Street–North", "15 Smith Street-North"],
  ];
  for (const [input, output] of cases) {
    test(input, () => expect(parseStreetLine(input).text).toBe(output));
  }

  test("parts", () => {
    expect(parseStreetLine("Level 7 U2/15 Smith St N")).toEqual({
      kind: "street",
      level: "Level 7",
      unit: "Unit 2",
      number: "15",
      name: "Smith",
      type: "Street",
      suffix: "North",
      text: "Level 7, Unit 2, 15 Smith Street North",
    });
  });

  test("abbreviated style", () => {
    expect(parseStreetLine("15 Smith Street", "abbreviated").text).toBe("15 Smith St");
    expect(parseStreetLine("15 Smith Avenue", "abbreviated").text).toBe("15 Smith Ave");
    expect(parseStreetLine("15 Smith Cr", "abbreviated").text).toBe("15 Smith Cres");
  });

  test("lines that are only a unit or level", () => {
    expect(parseStreetLine("Suite 3")).toMatchObject({ kind: "unit", text: "Suite 3" });
    expect(parseStreetLine("LEVEL 7")).toMatchObject({ kind: "unit", text: "Level 7" });
    expect(parseStreetLine("Mezzanine")).toMatchObject({ kind: "unit", text: "Mezzanine" });
    expect(parseStreetLine("Upper Ground Floor").text).toBe("Upper Ground Floor");
    expect(parseStreetLine("LG").text).toBe("Lower Ground Floor");
  });

  test("other lines keep their words", () => {
    expect(parseStreetLine("TRAVEL WORLD HOUSE")).toEqual({
      kind: "other",
      text: "Travel World House",
    });
    expect(parseStreetLine("Cnr Smith St and Jones Rd").text).toBe("Cnr Smith St and Jones Rd");
    expect(parseStreetLine("F Street").kind).toBe("other");
    expect(parseStreetLine("Level 3 Travel World House").text).toBe("Level 3, Travel World House");
    expect(parseStreetLine("Foo 3 Smith St").kind).toBe("other");
  });

  test("a street number on its own", () => {
    expect(parseStreetLine("15")).toEqual({ kind: "street", number: "15", text: "15" });
  });

  const postal: Array<[string, string]> = [
    ["PO Box 123", "PO Box 123"],
    ["P.O. Box 456", "PO Box 456"],
    ["p o box 7", "PO Box 7"],
    ["POBox 7", "PO Box 7"],
    ["Post Office Box 9", "PO Box 9"],
    ["G.P.O. Box 1777q", "GPO Box 1777Q"],
    ["Locked Bag 801", "Locked Bag 801"],
    ["Locked Mail Bag 2", "Locked Bag 2"],
    ["Private Bag 5", "Private Bag 5"],
    ["Private Mail Bag 1", "PMB 1"],
    ["PMB 1", "PMB 1"],
    ["RMB 26", "RMB 26"],
    ["Roadside Mail Box 26", "RMB 26"],
    ["RSD 4", "RSD 4"],
    ["rms 765", "RMS 765"],
    ["CMB 3", "CMB 3"],
    ["CMA 3", "CMA 3"],
    ["CPA 3", "CPA 3"],
    ["MS 12", "MS 12"],
    ["Care PO", "Care PO"],
    ["Care of Post Office", "Care PO"],
    ["C/- PO", "Care PO"],
  ];
  for (const [input, output] of postal) {
    test(`postal: ${input}`, () => {
      const line = parseStreetLine(input);
      expect(line.kind).toBe("postal");
      expect(line.text).toBe(output);
    });
  }

  test("lookupStreetType", () => {
    expect(lookupStreetType("st")).toEqual({ name: "Street", abbreviation: "ST" });
    expect(lookupStreetType("Cul-de-sac")?.abbreviation).toBe("CSAC");
    expect(lookupStreetType("Kilda")).toBeUndefined();
  });
});

describe("states", () => {
  test("parseState", () => {
    expect(parseState("qld")).toBe("QLD");
    expect(parseState("Q.L.D.")).toBe("QLD");
    expect(parseState("Queensland")).toBe("QLD");
    expect(parseState("Western Australia")).toBe("WA");
    expect(parseState("new south wales")).toBe("NSW");
    expect(parseState("OT")).toBeUndefined();
    expect(parseState("JBT")).toBeUndefined();
  });

  test("lists", () => {
    expect(AU_STATES).toHaveLength(8);
    expect(AU_STATE_NAMES.ACT).toBe("Australian Capital Territory");
    expect(EXTERNAL_TERRITORY_NAMES.CC).toBe("Cocos (Keeling) Islands");
  });

  test("externalTerritory", () => {
    expect(externalTerritory("6798")).toBe("CX");
    expect(externalTerritory("6799")).toBe("CC");
    expect(externalTerritory("2899")).toBe("NF");
    expect(externalTerritory("2540", "Jervis Bay")).toBe("JBT");
    expect(externalTerritory("2540", "Huskisson")).toBeUndefined();
    expect(externalTerritory("2540")).toBeUndefined();
    expect(externalTerritory("3000")).toBeUndefined();
  });
});

describe("postcodes", () => {
  test("normalisePostcode", () => {
    expect(normalisePostcode(800)).toBe("0800");
    expect(normalisePostcode("800")).toBe("0800");
    expect(normalisePostcode(" 3182 ")).toBe("3182");
    expect(normalisePostcode("31820")).toBeUndefined();
    expect(normalisePostcode("abcd")).toBeUndefined();
  });

  test("isValidPostcode", () => {
    for (const code of ["0200", "0800", 800, "0909", "1001", "2000", "2600", "2899", "2914"]) {
      expect(isValidPostcode(code)).toBe(true);
    }
    for (const code of ["3000", "6798", "6799", "7000", "8001", "9726", "5800"]) {
      expect(isValidPostcode(code)).toBe(true);
    }
    for (const code of ["0000", "0100", "0300", "0799", "12345", "", "x"]) {
      expect(isValidPostcode(code)).toBe(false);
    }
  });

  const ranges: Array<[string, string]> = [
    ["0200", "ACT"],
    ["0800", "NT"],
    ["0909", "NT"],
    ["1001", "NSW"],
    ["2000", "NSW"],
    ["2600", "ACT"],
    ["2619", "NSW"],
    ["2900", "ACT"],
    ["2921", "NSW"],
    ["3000", "VIC"],
    ["4000", "QLD"],
    ["5000", "SA"],
    ["5800", "SA"],
    ["6000", "WA"],
    ["6798", "WA"],
    ["6800", "WA"],
    ["7000", "TAS"],
    ["8000", "VIC"],
    ["9000", "QLD"],
    ["2899", "NSW"],
  ];
  for (const [postcode, state] of ranges) {
    test(`${postcode} is ${state}`, () => {
      expect(inferState(postcode)).toMatchObject({
        state: state as never,
        certainty: "certain",
        candidates: [state as never],
      });
    });
  }

  test("unknown postcodes", () => {
    expect(inferState("0100")).toEqual({
      state: undefined,
      certainty: "unknown",
      candidates: [],
      accepted: [],
    });
    expect(inferState("nope").certainty).toBe("unknown");
  });

  const crossBorder: Array<[string, string, string]> = [
    ["2540", "Jervis Bay", "ACT"],
    ["2540", "HMAS Creswell", "ACT"],
    ["2540", "Huskisson", "NSW"],
    ["0872", "Amata", "SA"],
    ["0872", "Ernabella (Pukatja)", "SA"],
    ["0872", "Kiwirrkurra", "WA"],
    ["0872", "Ngaanyatjarra-Giles", "WA"],
    ["0872", "Alice Springs", "NT"],
    ["2611", "Brindabella", "NSW"],
    ["2611", "Weston", "ACT"],
    ["2618", "Wallaroo", "NSW"],
    ["2618", "Hall", "ACT"],
    ["2620", "Tharwa", "ACT"],
    ["2620", "Queanbeyan", "NSW"],
    ["2406", "Weemelah", "NSW"],
    ["3644", "Barooga", "NSW"],
    ["3644", "Cobram", "VIC"],
    ["3691", "Lake Hume Village", "NSW"],
    ["3707", "Bringenbrong", "NSW"],
    ["4377", "Maryland", "NSW"],
    ["4380", "Ruby Creek", "NSW"],
    ["4380", "Mingoola", "QLD"],
    ["4383", "Jennings", "NSW"],
    ["4385", "Camp Creek", "NSW"],
    ["4825", "Alpurrurulam", "NT"],
    ["4825", "Mount Isa", "QLD"],
    ["9999", "North Pole", "VIC"],
  ];
  for (const [postcode, suburb, state] of crossBorder) {
    test(`${postcode} ${suburb} is ${state}`, () => {
      const inferred = inferState(postcode, suburb);
      expect(inferred.state).toBe(state as never);
      expect(inferred.certainty).toBe("certain");
    });
  }

  test("localities in two states are ambiguous", () => {
    expect(inferState("2406", "Mungindi")).toEqual({
      state: "NSW",
      certainty: "ambiguous",
      candidates: ["NSW", "QLD"],
      accepted: ["NSW", "QLD"],
    });
    expect(inferState("2620", "Williamsdale").candidates).toEqual(["ACT", "NSW"]);
    expect(inferState("4385", "Texas").certainty).toBe("ambiguous");
    expect(inferState("4375", "Cottonvale").certainty).toBe("ambiguous");
  });

  test("cross-border postcodes without a suburb are ambiguous", () => {
    expect(inferState("0872")).toEqual({
      state: "NT",
      certainty: "ambiguous",
      candidates: ["NT", "SA", "WA"],
      accepted: ["NT", "SA", "WA"],
    });
    expect(inferState(872).candidates).toEqual(["NT", "SA", "WA"]);
    expect(inferState("2540", "").candidates).toEqual(["NSW", "ACT"]);
  });

  test("territories accept their state, OT and JBT", () => {
    expect(inferState("2540", "Jervis Bay").accepted).toEqual(["ACT", "OT", "JBT", "NSW"]);
    expect(inferState("2540").accepted).toEqual(["NSW", "ACT", "OT", "JBT"]);
    expect(inferState("2540", "Huskisson").accepted).toEqual(["NSW"]);
    expect(inferState("6798").accepted).toEqual(["WA", "OT"]);
    expect(inferState("6799", "Home Island").accepted).toEqual(["WA", "OT"]);
    expect(inferState("2899").accepted).toEqual(["NSW", "OT"]);
    expect(inferState("4385", "Texas").accepted).toEqual(["NSW", "QLD"]);
    expect(inferState("2600").accepted).toEqual(["ACT"]);
  });
});

describe("normaliseAddress", () => {
  test("loose input", () => {
    const result = normaliseAddress({
      addressLine: ["  unit 2, 15  smith st "],
      suburb: "ST KILDA",
      state: "Victoria",
      postcode: 3182,
      country: "Australia",
    });
    expect(result).toEqual({
      address: {
        addressLine: ["Unit 2, 15 Smith Street"],
        suburb: "St Kilda",
        state: "VIC",
        postcode: "3182",
        country: "AU",
      },
      issues: [],
      valid: true,
    });
  });

  test("the suburb is never rewritten", () => {
    const { address } = normaliseAddress({
      addressLine: "1 Main Rd",
      suburb: "St Kilda",
      state: "vic",
      postcode: "3182",
    });
    expect(address.suburb).toBe("St Kilda");
  });

  test("a numeric postcode keeps its leading zero", () => {
    const { address, valid } = normaliseAddress({
      addressLine: "1 Mitchell St",
      suburb: "Darwin",
      state: "NT",
      postcode: 800,
    });
    expect(address.postcode).toBe("0800");
    expect(valid).toBe(true);
  });

  test("abbreviated street types", () => {
    const { address } = normaliseAddress(
      { addressLine: "15 Smith Street", suburb: "St Kilda", state: "VIC", postcode: "3182" },
      { streetTypes: "abbreviated" },
    );
    expect(address.addressLine).toEqual(["15 Smith St"]);
  });

  test("the state is inferred when missing and certain", () => {
    const { address, issues } = normaliseAddress({
      addressLine: "1 Main St",
      suburb: "Sydney",
      postcode: "2000",
    });
    expect(address.state).toBe("NSW");
    expect(issues).toEqual([]);
  });

  test("a missing state is an error when the postcode crosses a border", () => {
    const { issues, valid } = normaliseAddress({
      addressLine: "1 Main St",
      suburb: "",
      postcode: "2620",
    });
    expect(valid).toBe(false);
    expect(issues.map((issue) => `${issue.field}:${issue.code}`)).toEqual([
      "suburb:required",
      "state:required",
    ]);
  });

  test("a mismatch is an error when certain", () => {
    const { issues, valid } = normaliseAddress({
      addressLine: "1 Main St",
      suburb: "Sydney",
      state: "VIC",
      postcode: "2000",
    });
    expect(valid).toBe(false);
    expect(issues).toEqual([
      {
        field: "state",
        code: "state-postcode-mismatch",
        message: "Postcode 2000 is in NSW, not VIC",
        severity: "error",
      },
    ]);
  });

  test("a mismatch is a warning when the locality is in two states", () => {
    const { issues, valid } = normaliseAddress({
      addressLine: "1 Main St",
      suburb: "Mungindi",
      state: "SA",
      postcode: "2406",
    });
    expect(valid).toBe(true);
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.message).toBe("Postcode 2406 is in NSW or QLD, not SA");
  });

  test("a matching cross-border address is fine", () => {
    const { issues } = normaliseAddress({
      addressLine: "1 Main St",
      suburb: "Mungindi",
      state: "QLD",
      postcode: "2406",
    });
    expect(issues).toEqual([]);
  });

  test("territory addresses keep the state they were given", () => {
    for (const state of ["OT", "WA"]) {
      const { address, issues } = normaliseAddress({
        addressLine: "1 Gaze Rd",
        suburb: "Christmas Island",
        state,
        postcode: "6798",
      });
      expect(address.state).toBe(state as never);
      expect(issues).toEqual([]);
    }
    for (const state of ["ACT", "JBT", "OT", "NSW", "Jervis Bay Territory"]) {
      const { address, issues } = normaliseAddress({
        addressLine: "1 Naval College Rd",
        suburb: "HMAS Creswell",
        state,
        postcode: "2540",
      });
      expect(address.state).toBe(state === "Jervis Bay Territory" ? "JBT" : (state as never));
      expect(issues).toEqual([]);
    }
  });

  test("a territory address needs no state", () => {
    const { address, issues } = normaliseAddress({
      addressLine: "1 Taylors Rd",
      suburb: "Norfolk Island",
      postcode: "2899",
    });
    expect(address.state).toBe("");
    expect(issues).toEqual([]);
  });

  test("OT outside the territories is a mismatch", () => {
    const { issues, valid } = normaliseAddress({
      addressLine: "1 Main St",
      suburb: "Brisbane",
      state: "OT",
      postcode: "4000",
    });
    expect(valid).toBe(false);
    expect(issues[0]?.message).toBe("Postcode 4000 is in QLD, not OT");
  });

  test("Texas is fine in either state, and other states are only a warning there", () => {
    for (const state of ["QLD", "NSW"]) {
      const { issues } = normaliseAddress({
        addressLine: "1 High St",
        suburb: "Texas",
        state,
        postcode: "4385",
      });
      expect(issues).toEqual([]);
    }
  });

  test("an unknown state is an error, and is not replaced", () => {
    const { address, issues } = normaliseAddress({
      addressLine: "1 Main St",
      suburb: "Brisbane",
      state: "Qeensland",
      postcode: "4000",
    });
    expect(address.state).toBe("");
    expect(issues).toEqual([
      {
        field: "state",
        code: "unknown-state",
        message: '"Qeensland" is not an Australian state or territory; postcode 4000 is QLD',
        severity: "error",
      },
    ]);
  });

  test("an unknown state with no postcode to go on is an error", () => {
    const { issues } = normaliseAddress({
      addressLine: "1 Main St",
      suburb: "Atlantis",
      state: "Mars",
      postcode: "0100",
    });
    expect(issues.map((issue) => `${issue.code}:${issue.severity}`)).toEqual([
      "invalid-postcode:error",
      "unknown-state:error",
    ]);
  });

  test("missing fields", () => {
    const { issues, address } = normaliseAddress({});
    expect(issues.map((issue) => issue.field)).toEqual([
      "addressLine",
      "suburb",
      "postcode",
      "state",
    ]);
    expect(address.country).toBe("AU");
  });

  test("long lines and other countries are warnings", () => {
    const { issues, valid, address } = normaliseAddress({
      addressLine: ["The Very Long Building Name Of The Head Office Pty Ltd", "1 Main St"],
      suburb: "Sydney",
      state: "NSW",
      postcode: "2000",
      country: "nz",
    });
    expect(valid).toBe(true);
    expect(address.country).toBe("NZ");
    expect(issues.map((issue) => issue.code)).toEqual(["not-australian", "line-too-long"]);
  });

  test("a string is parsed", () => {
    expect(normaliseAddress("15 Smith St, St Kilda VIC 3182").address.suburb).toBe("St Kilda");
  });
});

describe("normaliseAddressLines", () => {
  test("joins a unit line to the street line", () => {
    expect(normaliseAddressLines(["Unit 2", "15 Smith St"])).toEqual(["Unit 2, 15 Smith Street"]);
    expect(normaliseAddressLines("Level 7\n17 Jones St")).toEqual(["Level 7, 17 Jones Street"]);
    expect(normaliseAddressLines("Level 7, Unit 2, 17 Jones St")).toEqual([
      "Level 7, Unit 2, 17 Jones Street",
    ]);
    expect(normaliseAddressLines(normaliseAddressLines("2/15 Main St"))).toEqual([
      "Unit 2, 15 Main Street",
    ]);
    expect(normaliseAddressLines(["Suite 3", "Travel World House"])).toEqual([
      "Suite 3",
      "Travel World House",
    ]);
    expect(normaliseAddressLines(["", "  "])).toEqual([]);
  });
});

describe("parseAddress", () => {
  const cases: Array<[string, string[], string, string, string]> = [
    ["U2/15 Smith St, St Kilda VIC 3182", ["Unit 2, 15 Smith Street"], "St Kilda", "VIC", "3182"],
    ["PO Box 123, Fortitude Valley QLD 4006", ["PO Box 123"], "Fortitude Valley", "QLD", "4006"],
    ["PO Box 123 Fortitude Valley QLD 4006", ["PO Box 123"], "Fortitude Valley", "QLD", "4006"],
    [
      "Locked Bag 801 Fortitude Valley Qld 4006",
      ["Locked Bag 801"],
      "Fortitude Valley",
      "QLD",
      "4006",
    ],
    ["15 Smith St St Kilda VIC 3182", ["15 Smith Street"], "St Kilda", "VIC", "3182"],
    ["45 St Kilda Rd Melbourne Vic 3004", ["45 St Kilda Road"], "Melbourne", "VIC", "3004"],
    ["3 Cr Smith Dr, Kings Cross, N.S.W. 2011", ["3 Cr Smith Drive"], "Kings Cross", "NSW", "2011"],
    ["10 Esplanade, Darwin NT 800", ["10 Esplanade"], "Darwin", "NT", "0800"],
    [
      "Travel World House, Level 7 17 Jones St, North Sydney, New South Wales 2060, Australia",
      ["Travel World House", "Level 7, 17 Jones Street"],
      "North Sydney",
      "NSW",
      "2060",
    ],
    ["1 Smith St, Perth, WA", ["1 Smith Street"], "Perth", "WA", ""],
    ["Care PO Alice Springs NT 0870", ["Care PO"], "Alice Springs", "NT", "0870"],
    ["1 Smith St, Sydney 2000", ["1 Smith Street"], "Sydney", "NSW", "2000"],
    ["12 Sa Wa Rd Sa Town SA 5000 AU", ["12 Sa Wa Road"], "Sa Town", "SA", "5000"],
  ];
  for (const [input, lines, suburb, state, postcode] of cases) {
    test(input, () => {
      const { address } = parseAddress(input);
      expect(address.addressLine).toEqual(lines);
      expect(address.suburb).toBe(suburb);
      expect(address.state).toBe(state as never);
      expect(address.postcode).toBe(postcode);
    });
  }

  test("without a street type, everything is the address line", () => {
    const { address, issues } = parseAddress("Travel World House 2000");
    expect(address.addressLine).toEqual(["Travel World House"]);
    expect(issues.map((issue) => issue.code)).toContain("required");
  });

  test("a number but no street type", () => {
    const { address } = parseAddress("15 Something Else NSW 2000");
    expect(address.addressLine).toEqual(["15 Something Else"]);
    expect(address.suburb).toBe("");
  });

  test("empty input", () => {
    expect(parseAddress("").address.addressLine).toEqual([]);
  });
});

describe("formatAddress", () => {
  const address = {
    addressLine: ["Unit 2, 15 Smith Street"],
    suburb: "St Kilda",
    state: "VIC" as const,
    postcode: "3182",
    country: "AU",
  };

  test("lines", () => {
    expect(formatAddress(address)).toBe("Unit 2, 15 Smith Street\nSt Kilda VIC 3182");
    expect(formatAddress(address, "lines")).toBe("Unit 2, 15 Smith Street\nSt Kilda VIC 3182");
  });

  test("single", () => {
    expect(formatAddress(address, "single")).toBe("Unit 2, 15 Smith Street, St Kilda VIC 3182");
  });

  test("envelope", () => {
    expect(formatAddress(address, "envelope")).toBe("Unit 2, 15 Smith Street\nST KILDA VIC 3182");
    expect(formatAddress({ ...address, country: "NZ" }, "envelope")).toBe(
      "Unit 2, 15 Smith Street\nST KILDA VIC 3182\nNZ",
    );
  });

  test("blank lines and fields are skipped", () => {
    expect(
      formatAddress({ ...address, addressLine: ["", "PO Box 1"], postcode: "" }, "single"),
    ).toBe("PO Box 1, St Kilda VIC");
  });
});
