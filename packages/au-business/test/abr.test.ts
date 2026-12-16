import { describe, expect, test } from "bun:test";
import Keyv from "keyv";
import {
  AbrError,
  abrErrorCode,
  createAbrClient,
  normaliseAbrRecord,
  normaliseAbrSearchResults,
  parseXml,
  RegisterError,
} from "../src/index";
import { deafFetch, fakeFetch, fixture, hangingFetch, jsonResponse, xmlResponse } from "./helpers";

// The fixtures in test/fixtures/abr are real ABR responses captured on
// 12 December 2026 (GUID replaced with zeros, long name lists trimmed).
// The synthetic records below follow the ABR's WSDL types for shapes the
// captured companies don't show: an individual, DGR, ACNC, cancelled GST.

const GUID = "00000000-0000-0000-0000-000000000000";
const RETRIEVED = "2026-12-11T23:19:14.536Z";

function wrap(entity: string, tag = "businessEntity202001"): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<ABRPayloadSearchResults xmlns="http://abr.business.gov.au/ABRXMLSearch/">
  <response>
    <dateTimeRetrieved>2026-12-12T10:19:14.5366743+11:00</dateTimeRetrieved>
    <${tag}>${entity}</${tag}>
  </response>
</ABRPayloadSearchResults>`;
}

const exception = (description: string) => `<?xml version="1.0" encoding="utf-8"?>
<ABRPayloadSearchResults xmlns="http://abr.business.gov.au/ABRXMLSearch/">
  <response>
    <exception>
      <exceptionDescription>${description}</exceptionDescription>
      <exceptionCode>WEBSERVICES</exceptionCode>
    </exception>
  </response>
</ABRPayloadSearchResults>`;

/** A fictional sole trader (synthetic). */
const INDIVIDUAL = wrap(`
  <recordLastUpdatedDate>2025-06-14</recordLastUpdatedDate>
  <ABN>
    <identifierValue>12345679016</identifierValue>
    <isCurrentIndicator>Y</isCurrentIndicator>
    <replacedIdentifierValue>98765432122</replacedIdentifierValue>
    <replacedFrom>2015-03-17</replacedFrom>
  </ABN>
  <entityStatus>
    <entityStatusCode>Cancelled</entityStatusCode>
    <effectiveFrom>2024-06-30</effectiveFrom>
    <effectiveTo>0001-01-01</effectiveTo>
  </entityStatus>
  <entityStatus>
    <entityStatusCode>Active</entityStatusCode>
    <effectiveFrom>2015-03-17</effectiveFrom>
    <effectiveTo>2024-06-30</effectiveTo>
  </entityStatus>
  <ASICNumber />
  <entityType>
    <entityTypeCode>IND</entityTypeCode>
    <entityDescription>Individual/Sole Trader</entityDescription>
  </entityType>
  <goodsAndServicesTax>
    <effectiveFrom>2015-04-01</effectiveFrom>
    <effectiveTo>2024-06-30</effectiveTo>
  </goodsAndServicesTax>
  <legalName>
    <givenName>ALEX</givenName>
    <otherGivenName>JORDAN</otherGivenName>
    <familyName>SAMPLE</familyName>
    <effectiveFrom>2015-03-17</effectiveFrom>
    <effectiveTo>0001-01-01</effectiveTo>
  </legalName>
  <mainBusinessPhysicalAddress>
    <stateCode>QLD</stateCode>
    <postcode>4000</postcode>
    <effectiveFrom>2015-03-17</effectiveFrom>
    <effectiveTo>0001-01-01</effectiveTo>
  </mainBusinessPhysicalAddress>`);

/** A fictional charity with DGR endorsements (synthetic). */
const CHARITY = wrap(`
  <ABN>
    <identifierValue>98765432122</identifierValue>
    <isCurrentIndicator>Y</isCurrentIndicator>
  </ABN>
  <entityStatus>
    <entityStatusCode>Active</entityStatusCode>
    <effectiveFrom>2001-02-12</effectiveFrom>
  </entityStatus>
  <entityType>
    <entityTypeCode>PUB</entityTypeCode>
    <entityDescription>Australian Public Company</entityDescription>
  </entityType>
  <dgrEndorsement>
    <endorsedFrom>2005-07-01</endorsedFrom>
    <endorsedTo>0001-01-01</endorsedTo>
    <entityEndorsement>Deductible Gift Recipient</entityEndorsement>
    <itemNumber>1</itemNumber>
    <isCurrentIndicator>Y</isCurrentIndicator>
  </dgrEndorsement>
  <dgrFund>
    <dgrFundName>
      <organisationName>EXAMPLE BUILDING FUND</organisationName>
    </dgrFundName>
    <endorsedFrom>2006-01-01</endorsedFrom>
    <endorsedTo>2019-12-31</endorsedTo>
    <itemNumber>2</itemNumber>
  </dgrFund>
  <mainName>
    <organisationName>EXAMPLE CHARITY LTD</organisationName>
    <effectiveFrom>2001-02-12</effectiveFrom>
  </mainName>
  <ACNCRegistration>
    <status>Registered</status>
    <effectiveFrom>2012-12-03</effectiveFrom>
    <effectiveTo>0001-01-01</effectiveTo>
  </ACNCRegistration>`);

describe("normaliseAbrRecord with captured responses", () => {
  test("SearchByABNv202001, history: Telstra", async () => {
    const record = normaliseAbrRecord(await fixture("abr/xml-abn-v202001-telstra.xml"));
    expect(record).toMatchObject({
      scheme: "abn",
      id: "33051775556",
      abn: "33051775556",
      name: "TELSTRA CORPORATION LIMITED",
      status: "Active",
      statusFrom: "1999-11-01",
      active: true,
      entityType: { code: "PUB", name: "Australian Public Company" },
      gst: {
        registered: true,
        from: "2000-07-01",
        to: null,
        history: [{ from: "2000-07-01", to: null }],
      },
      acn: "051775556",
      location: { country: "AU", region: "VIC", postcode: "3000" },
      lastUpdated: "2024-02-15",
      retrievedAt: RETRIEVED,
      replacedAbns: [],
      dgr: [],
      acncRegistration: null,
    });
    expect(record.previousNames).toEqual([
      { name: "TELSTRA CORP LTD", from: "1999-11-01", to: "2000-01-20", current: false },
    ]);
    expect(record.tradingNames[0]).toEqual({
      name: "TELSTRA",
      from: "2000-01-20",
      to: null,
      current: true,
    });
    // The same name with the same dates appears once.
    const keys = record.tradingNames.map((n) => `${n.name}|${n.from}|${n.to}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(record.businessNames.some((n) => n.current)).toBe(true);
    expect(record.businessNames.some((n) => !n.current && n.to !== null)).toBe(true);
    expect(record.raw).toBeUndefined();
  });

  test("every SearchByABN version gives the same core record", async () => {
    const versions = ["v200506", "v200709", "v201205", "v201408", "v202001"];
    const records = await Promise.all(
      versions.map(async (v) => normaliseAbrRecord(await fixture(`abr/xml-abn-${v}-telstra.xml`))),
    );
    for (const record of records) {
      expect(record.abn).toBe("33051775556");
      expect(record.name).toBe("TELSTRA CORPORATION LIMITED");
      expect(record.gst.registered).toBe(true);
      expect(record.location?.region).toBe("VIC");
      expect(record.tradingNames.map((n) => n.name)).toContain("TELSTRA");
    }
    // Business names arrived in v201205.
    expect(records[0]?.businessNames).toEqual([]);
    expect(records[1]?.businessNames).toEqual([]);
    expect(records[2]?.businessNames.length).toBeGreaterThan(0);
  });

  test("SearchByABNv202001 without history: the ATO, no ACN", async () => {
    const record = normaliseAbrRecord(await fixture("abr/xml-abn-v202001-ato.xml"));
    expect(record).toMatchObject({
      abn: "51824753556",
      name: "AUSTRALIAN TAXATION OFFICE",
      entityType: { code: "CGE", name: "Commonwealth Government Entity" },
      acn: null,
      location: { country: "AU", region: "NSW", postcode: "2640" },
      previousNames: [],
    });
    expect(record.tradingNames.map((n) => n.name)).toEqual([
      "AUSTRALIAN TAXATION OFFICE",
      "AUSTRALIAN TAXATION OFFICE-SUPERANNUATION GROUP",
    ]);
  });

  test("SearchByASICv201408: Woolworths", async () => {
    const record = normaliseAbrRecord(await fixture("abr/xml-asic-v201408-woolworths.xml"));
    expect(record.abn).toBe("88000014675");
    expect(record.acn).toBe("000014675");
    expect(record.name).toBe("WOOLWORTHS GROUP LIMITED");
    expect(record.lastUpdated).toBe("2026-09-15");
  });

  test("an ABR exception becomes a typed error", async () => {
    const xml = await fixture("abr/xml-abn-v202001-invalid-search-text.xml");
    try {
      normaliseAbrRecord(xml);
      throw new Error("expected an error");
    } catch (error) {
      expect(error).toBeInstanceOf(AbrError);
      expect(error).toBeInstanceOf(RegisterError);
      expect((error as AbrError).code).toBe("invalid");
      expect((error as AbrError).detail).toBe("WEBSERVICES");
      expect((error as AbrError).name).toBe("AbrError");
    }
  });

  test("the JSON service's 'GUID not registered' message is an auth error", async () => {
    const text = await fixture("abr/json-abn-ato.txt");
    expect(() => normaliseAbrRecord(text)).toThrow(
      expect.objectContaining({ code: "auth" }) as unknown as Error,
    );
    const invalid = await fixture("abr/json-abn-invalid.txt");
    expect(() => normaliseAbrRecord(invalid)).toThrow(
      expect.objectContaining({ code: "invalid" }) as unknown as Error,
    );
  });

  test("an unknown method's plain-text answer is 'unavailable'", async () => {
    const text = await fixture("abr/xml-abn-v201031-telstra.xml");
    expect(() => normaliseAbrRecord(text)).toThrow(
      expect.objectContaining({ code: "unavailable" }) as unknown as Error,
    );
  });
});

describe("normaliseAbrRecord with other shapes", () => {
  test("an individual: name, cancelled status, ended GST, replaced ABN", () => {
    const record = normaliseAbrRecord(INDIVIDUAL);
    expect(record).toMatchObject({
      abn: "12345679016",
      name: "SAMPLE, ALEX JORDAN",
      status: "Cancelled",
      statusFrom: "2024-06-30",
      active: false,
      acn: null,
      entityType: { code: "IND", name: "Individual/Sole Trader" },
      gst: { registered: false, from: "2015-04-01", to: "2024-06-30" },
      replacedAbns: ["98765432122"],
      location: { country: "AU", region: "QLD", postcode: "4000" },
    });
    expect(record.statusHistory).toHaveLength(2);
    expect(record.individualName).toEqual({
      given: "ALEX",
      otherGiven: "JORDAN",
      family: "SAMPLE",
    });
    expect(record.suppressed).toBe(false);
  });

  test("a suppressed ABN (the ABR's test case 34 241 177 887, captured 16 December 2026)", async () => {
    const record = normaliseAbrRecord(await fixture("abr/xml-abn-v202001-suppressed.xml"));
    expect(record).toMatchObject({
      abn: "34241177887",
      name: "",
      suppressed: true,
      individualName: null,
      entityType: null,
      status: "Active",
      active: true,
    });
  });

  test("an individual's name parts come from the current legal name", () => {
    const record = normaliseAbrRecord(
      wrap(`<ABN><identifierValue>12345679016</identifierValue></ABN>
        <legalName><givenName>OLD</givenName><familyName>NAME</familyName>
          <effectiveFrom>2010-01-15</effectiveFrom><effectiveTo>2015-03-17</effectiveTo></legalName>
        <legalName><givenName>ALEX</givenName><familyName>SAMPLE</familyName>
          <effectiveFrom>2015-03-17</effectiveFrom><effectiveTo>0001-01-01</effectiveTo></legalName>`),
    );
    expect(record.individualName).toEqual({ given: "ALEX", otherGiven: null, family: "SAMPLE" });
    const fullOnly = normaliseAbrRecord(
      wrap(`<ABN><identifierValue>12345679016</identifierValue></ABN>
        <legalName><fullName>SAMPLE, ALEX</fullName></legalName>`),
    );
    expect(fullOnly.individualName).toBeNull();
    expect(fullOnly.suppressed).toBe(false);
  });

  test("companies have no individual name and are not suppressed", async () => {
    const record = normaliseAbrRecord(await fixture("abr/xml-abn-v202001-telstra.xml"));
    expect(record.individualName).toBeNull();
    expect(record.suppressed).toBe(false);
  });

  test("DGR endorsements and ACNC registration", () => {
    const record = normaliseAbrRecord(CHARITY);
    expect(record.dgr).toEqual([
      { kind: "entity", name: null, itemNumber: "1", from: "2005-07-01", to: null, current: true },
      {
        kind: "fund",
        name: "EXAMPLE BUILDING FUND",
        itemNumber: "2",
        from: "2006-01-01",
        to: "2019-12-31",
        current: false,
      },
    ]);
    expect(record.acncRegistration).toEqual({ status: "Registered", from: "2012-12-03", to: null });
    expect(record.gst).toEqual({ registered: false, from: null, to: null, history: [] });
    expect(record.location).toBeNull();
    expect(record.lastUpdated).toBeNull();
  });

  test("already-parsed XML, a bare response, or a bare entity", async () => {
    const xml = await fixture("abr/xml-abn-v202001-ato.xml");
    const parsed = parseXml(xml);
    const fromParsed = normaliseAbrRecord(parsed);
    const response = (parsed.ABRPayloadSearchResults as Record<string, unknown>).response;
    const fromResponse = normaliseAbrRecord(response);
    const entity = (response as Record<string, unknown>).businessEntity202001;
    const fromEntity = normaliseAbrRecord(entity, { retrievedAt: fromParsed.retrievedAt });
    expect(fromResponse).toEqual(fromParsed);
    expect(fromEntity).toEqual(fromParsed);
  });

  test("output from another XML parser: numbers, #text nodes and single values", () => {
    const record = normaliseAbrRecord(
      {
        ABN: { identifierValue: 51824753556, isCurrentIndicator: "Y" },
        entityStatus: { entityStatusCode: "Active", effectiveFrom: "1999-11-01" },
        entityType: {
          entityTypeCode: { "#text": "CGE" },
          entityDescription: "Commonwealth Government Entity",
        },
        mainName: { organisationName: "AUSTRALIAN TAXATION OFFICE", effectiveFrom: "1999-11-01" },
        goodsAndServicesTax: [{ effectiveFrom: "2000-07-01", effectiveTo: "0001-01-01" }],
        mainBusinessPhysicalAddress: { stateCode: "NSW", postcode: 2640 },
        ASICNumber: "",
      },
      { retrievedAt: new Date("2026-12-12T00:00:00Z"), includeRaw: true },
    );
    expect(record.abn).toBe("51824753556");
    expect(record.entityType?.code).toBe("CGE");
    expect(record.location).toEqual({ country: "AU", region: "NSW", postcode: "2640" });
    expect(record.retrievedAt).toBe("2026-12-12T00:00:00.000Z");
    expect(record.raw).toBeDefined();
  });

  test("the JSON service's AbnDetails shape", () => {
    const json = {
      Abn: "51824753556",
      AbnStatus: "Active",
      AbnStatusEffectiveFrom: "1999-11-01",
      Acn: "",
      AddressDate: "2021-04-27",
      AddressPostcode: "2640",
      AddressState: "NSW",
      BusinessName: ["EXAMPLE BUSINESS NAME"],
      EntityName: "AUSTRALIAN TAXATION OFFICE",
      EntityTypeCode: "CGE",
      EntityTypeName: "Commonwealth Government Entity",
      Gst: "2000-07-01",
      Message: "",
    };
    const record = normaliseAbrRecord(`callback(${JSON.stringify(json)})`, {
      retrievedAt: "2026-12-12T00:00:00Z",
    });
    expect(record).toEqual({
      scheme: "abn",
      id: "51824753556",
      abn: "51824753556",
      name: "AUSTRALIAN TAXATION OFFICE",
      status: "Active",
      statusFrom: "1999-11-01",
      active: true,
      entityType: { code: "CGE", name: "Commonwealth Government Entity" },
      gst: {
        registered: true,
        from: "2000-07-01",
        to: null,
        history: [{ from: "2000-07-01", to: null }],
      },
      tradingNames: [],
      businessNames: [{ name: "EXAMPLE BUSINESS NAME", from: null, to: null, current: true }],
      previousNames: [],
      statusHistory: [{ status: "Active", from: "1999-11-01", to: null }],
      location: { country: "AU", region: "NSW", postcode: "2640" },
      acn: null,
      suppressed: false,
      individualName: null,
      replacedAbns: [],
      dgr: [],
      acncRegistration: null,
      retrievedAt: "2026-12-12T00:00:00.000Z",
      lastUpdated: null,
    });
    const noGst = normaliseAbrRecord(
      JSON.stringify({
        ...json,
        Gst: null,
        AddressState: "",
        AddressPostcode: "",
        EntityTypeCode: "",
      }),
    );
    expect(noGst.gst.registered).toBe(false);
    expect(noGst.location).toBeNull();
    expect(noGst.entityType).toBeNull();
  });

  test("rejects input with no record in it", () => {
    const cases: unknown[] = [
      null,
      "[]",
      "{not json",
      "cb({bad)",
      "<r><unclosed></r>",
      { something: "else" },
      { Abn: "", Message: "" },
      wrap("<ABN><identifierValue></identifierValue></ABN><entityStatus/>"),
    ];
    for (const input of cases) {
      expect(() => normaliseAbrRecord(input)).toThrow(AbrError);
    }
    expect(() => normaliseAbrRecord({ Names: [], Message: "" })).toThrow(AbrError);
    expect(() => normaliseAbrRecord(exception("Unexpected failure"))).toThrow(
      expect.objectContaining({ code: "unavailable" }) as unknown as Error,
    );
  });

  test("a name search response is not a record", async () => {
    const xml = await fixture("abr/xml-name-2017.xml");
    expect(() => normaliseAbrRecord(xml)).toThrow("name search");
  });

  test("a bad retrievedAt string falls back to now", () => {
    const record = normaliseAbrRecord(CHARITY, { retrievedAt: "not a date" });
    expect(Date.parse(record.retrievedAt)).not.toBeNaN();
    const noTime = normaliseAbrRecord(
      CHARITY.replace(/<dateTimeRetrieved>.*<\/dateTimeRetrieved>/, ""),
    );
    expect(Date.parse(noTime.retrievedAt)).not.toBeNaN();
  });

  test("falls back to a trading name, and to an empty name", () => {
    const noMainName = normaliseAbrRecord(
      wrap(`<ABN><identifierValue>51824753556</identifierValue></ABN>
        <mainTradingName><organisationName>JUST TRADING</organisationName></mainTradingName>`),
    );
    expect(noMainName.name).toBe("JUST TRADING");
    expect(noMainName.status).toBe("");
    expect(noMainName.active).toBe(false);
    const nothing = normaliseAbrRecord(wrap(`<ABN>51824753556</ABN><entityType/>`));
    expect(nothing.name).toBe("");
    expect(nothing.entityType).toBeNull();
  });

  test("individual name variants", () => {
    const name = (legal: string) =>
      normaliseAbrRecord(
        wrap(
          `<ABN><identifierValue>51824753556</identifierValue></ABN><legalName>${legal}</legalName>`,
        ),
      ).name;
    expect(name("<fullName>FULL NAME</fullName>")).toBe("FULL NAME");
    expect(name("<familyName>ONLY</familyName>")).toBe("ONLY");
    expect(name("<givenName>GIVEN</givenName>")).toBe("GIVEN");
    expect(name("<effectiveFrom>2000-01-01</effectiveFrom>")).toBe("");
  });

  test("the first ABN is used when none is marked current", () => {
    const record = normaliseAbrRecord(
      wrap(`<ABN><identifierValue>51824753556</identifierValue><isCurrentIndicator>N</isCurrentIndicator></ABN>
            <ABN><identifierValue>33051775556</identifierValue><isCurrentIndicator>N</isCurrentIndicator></ABN>`),
    );
    expect(record.abn).toBe("51824753556");
    expect(record.replacedAbns).toEqual(["33051775556"]);
  });
});

describe("normaliseAbrSearchResults", () => {
  test("the 2017 name search", async () => {
    const results = normaliseAbrSearchResults(await fixture("abr/xml-name-2017.xml"));
    expect(results).toHaveLength(5);
    expect(results[0]).toEqual({
      scheme: "abn",
      id: "33051775556",
      name: "TELSTRA",
      nameType: "trading",
      status: "Active",
      active: true,
      score: 99,
      location: { country: "AU", region: "VIC", postcode: "3000" },
    });
    expect(results[3]).toMatchObject({ name: "TELSTRA LIMITED", nameType: "main" });
  });

  test("legal names, missing fields and 'no records found'", () => {
    const xml = `<ABRPayloadSearchResults><response><searchResultsList>
      <numberOfRecords>3</numberOfRecords>
      <searchResultsRecord>
        <ABN><identifierValue>12345679016</identifierValue><identifierStatus>Cancelled</identifierStatus></ABN>
        <legalName><givenName>ALEX</givenName><familyName>SAMPLE</familyName><score>90</score></legalName>
      </searchResultsRecord>
      <searchResultsRecord>
        <ABN><identifierValue>51824753556</identifierValue></ABN>
        <mainName><organisationName></organisationName></mainName>
        <businessName><organisationName>A BUSINESS NAME</organisationName></businessName>
      </searchResultsRecord>
      <searchResultsRecord><ABN><identifierValue /></ABN></searchResultsRecord>
      <searchResultsRecord><ABN><identifierValue>33051775556</identifierValue></ABN></searchResultsRecord>
    </searchResultsList></response></ABRPayloadSearchResults>`;
    expect(normaliseAbrSearchResults(xml)).toEqual([
      {
        scheme: "abn",
        id: "12345679016",
        name: "SAMPLE, ALEX",
        nameType: "legal",
        status: "Cancelled",
        active: false,
        score: 90,
        location: null,
      },
      {
        scheme: "abn",
        id: "51824753556",
        name: "A BUSINESS NAME",
        nameType: "business",
        status: null,
        active: null,
        score: null,
        location: null,
      },
    ]);
    expect(normaliseAbrSearchResults(exception("No records found"))).toEqual([]);
    expect(() =>
      normaliseAbrSearchResults(exception("The GUID entered is not recognised")),
    ).toThrow(AbrError);
  });

  test("the JSON MatchingNames shape", async () => {
    const text = await fixture("abr/json-names-telstra.txt");
    expect(() => normaliseAbrSearchResults(text)).toThrow(
      expect.objectContaining({ code: "auth" }) as unknown as Error,
    );
    const ok = {
      Message: "",
      Names: [
        {
          Abn: "33051775556",
          AbnStatus: "0000000001",
          IsCurrent: true,
          Name: "TELSTRA",
          NameType: "Trading Name",
          Postcode: "3000",
          Score: 99,
          State: "VIC",
        },
        { Abn: "51824753556", AbnStatus: "", Name: "ATO", Postcode: "", State: "" },
        { Abn: "", Name: "NO ABN" },
      ],
    };
    expect(normaliseAbrSearchResults(ok)).toEqual([
      {
        scheme: "abn",
        id: "33051775556",
        name: "TELSTRA",
        nameType: "trading name",
        status: "0000000001",
        active: true,
        score: 99,
        location: { country: "AU", region: "VIC", postcode: "3000" },
      },
      {
        scheme: "abn",
        id: "51824753556",
        name: "ATO",
        nameType: "name",
        status: null,
        active: null,
        score: null,
        location: null,
      },
    ]);
  });

  test("a record response is not a search response", async () => {
    const xml = await fixture("abr/xml-abn-v202001-ato.xml");
    expect(() => normaliseAbrSearchResults(xml)).toThrow("not a name search");
  });
});

describe("abrErrorCode", () => {
  test.each([
    ["The GUID entered is not recognised as a Registered Party", "auth"],
    ["The party identified by this GUID has not been registered for the requested service", "auth"],
    ["No records found", "not-found"],
    ["Search text is not a valid ABN or ACN", "invalid"],
    ["Server too busy", "unavailable"],
  ])("%s", (description, code) => {
    expect(abrErrorCode(description)).toBe(code as ReturnType<typeof abrErrorCode>);
  });
});

describe("createAbrClient", () => {
  test("needs a GUID", () => {
    expect(() => createAbrClient({ guid: "" })).toThrow(TypeError);
    expect(() => createAbrClient({} as never)).toThrow("GUID");
  });

  test("looks up an ABN with the newest method and caches the record", async () => {
    const fetch = fakeFetch(xmlResponse(await fixture("abr/xml-abn-v202001-ato.xml")));
    const client = createAbrClient({ guid: GUID, fetch });
    const record = await client.lookupAbn("51 824 753 556");
    expect(record?.name).toBe("AUSTRALIAN TAXATION OFFICE");
    expect(fetch.calls).toHaveLength(1);
    const url = fetch.calls[0]?.url as URL;
    expect(url.origin + url.pathname).toBe(
      "https://abr.business.gov.au/abrxmlsearch/AbrXmlSearch.asmx/SearchByABNv202001",
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      searchString: "51824753556",
      includeHistoricalDetails: "N",
      authenticationGuid: GUID,
    });

    await client.lookupAbn("51824753556");
    expect(fetch.calls).toHaveLength(1);
    await client.lookupAbn("51824753556", { fresh: true });
    expect(fetch.calls).toHaveLength(2);
    await client.lookupAbn("51824753556", { history: true });
    expect(fetch.calls).toHaveLength(3);
    expect(fetch.calls[2]?.url.searchParams.get("includeHistoricalDetails")).toBe("Y");
    // The cached record has no raw copy of the response.
    const cached = (await client.cache.get("abn:51824753556")) as { record: { raw?: unknown } };
    expect(cached.record.raw).toBeUndefined();
  });

  test("a GST branch number looks up the parent ABN", async () => {
    const fetch = fakeFetch(xmlResponse(await fixture("abr/xml-abn-v202001-ato.xml")));
    const client = createAbrClient({ guid: GUID, fetch });
    const record = await client.lookupAbn("51 824 753 556 004");
    expect(record?.abn).toBe("51824753556");
    expect(fetch.calls[0]?.url.searchParams.get("searchString")).toBe("51824753556");
    expect(await client.isRegisteredForGst("51824753556004")).toBe(true);
    expect(fetch.calls).toHaveLength(1);
    await expect(client.lookupAbn("51 824 753 556 000")).rejects.toMatchObject({ code: "invalid" });
    await expect(client.lookupAbn("51 824 753 557")).rejects.toMatchObject({ code: "invalid" });
  });

  test("stores the record version, and refetches records cached by 1.0", async () => {
    const fetch = fakeFetch(xmlResponse(await fixture("abr/xml-abn-v202001-ato.xml")));
    const client = createAbrClient({ guid: GUID, fetch });
    // A 1.0 entry: same key, no version, and none of the 1.1 fields.
    await client.cache.set("abn:51824753556", { found: true, record: { name: "OLD SHAPE" } });
    const record = await client.lookupAbn("51824753556");
    expect(record?.name).toBe("AUSTRALIAN TAXATION OFFICE");
    expect(record?.suppressed).toBe(false);
    expect(fetch.calls).toHaveLength(1);
    expect(await client.cache.get("abn:51824753556")).toMatchObject({ found: true, version: 2 });
    await client.lookupAbn("51824753556");
    expect(fetch.calls).toHaveLength(1);
  });

  test("a 1.0 'not found' entry still counts", async () => {
    const fetch = fakeFetch([]);
    const client = createAbrClient({ guid: GUID, fetch });
    await client.cache.set("abn:51824753556", { found: false });
    expect(await client.lookupAbn("51824753556")).toBeNull();
    expect(fetch.calls).toHaveLength(0);
  });

  test("keeps raw only when asked", async () => {
    const xml = await fixture("abr/xml-abn-v202001-ato.xml");
    const client = createAbrClient({
      guid: GUID,
      fetch: fakeFetch(xmlResponse(xml)),
      includeRaw: true,
    });
    expect((await client.lookupAbn("51824753556"))?.raw).toBe(xml);
  });

  test("looks up an ACN with SearchByASICv201408", async () => {
    const fetch = fakeFetch(xmlResponse(await fixture("abr/xml-asic-v201408-woolworths.xml")));
    const client = createAbrClient({ guid: GUID, fetch, baseUrl: "https://proxy.example/abr/" });
    const record = await client.lookupAcn("000 014 675");
    expect(record?.abn).toBe("88000014675");
    expect(fetch.calls[0]?.url.href).toStartWith("https://proxy.example/abr/SearchByASICv201408?");
    expect(await client.cache.get("acn:000014675")).toBeDefined();
  });

  test("never calls the ABR for an invalid ABN or ACN", async () => {
    const fetch = fakeFetch([]);
    const client = createAbrClient({ guid: GUID, fetch });
    await expect(client.lookupAbn("51 824 753 557")).rejects.toMatchObject({ code: "invalid" });
    await expect(client.lookupAcn("000 014 676")).rejects.toMatchObject({ code: "invalid" });
    await expect(client.lookupAbn("hello")).rejects.toBeInstanceOf(AbrError);
    await expect(client.lookupAcn("1")).rejects.toBeInstanceOf(AbrError);
    await expect(client.isRegisteredForGst("123")).rejects.toMatchObject({ code: "invalid" });
    expect(fetch.calls).toHaveLength(0);
  });

  test("caches 'not found' with the short TTL, and never caches errors", async () => {
    const fetch = fakeFetch([
      xmlResponse(exception("No records found")),
      xmlResponse(exception("The GUID entered is not recognised as a Registered Party")),
      xmlResponse(exception("The GUID entered is not recognised as a Registered Party")),
    ]);
    const store = new Map<string, unknown>();
    const client = createAbrClient({ guid: GUID, fetch, cache: store, notFoundTtlMs: 5_000 });
    expect(await client.lookupAbn("33051775556")).toBeNull();
    expect(await client.lookupAbn("33051775556")).toBeNull();
    expect(fetch.calls).toHaveLength(1);
    expect(await client.isRegisteredForGst("33051775556")).toBe(false);

    const entry = store.get("abr::abn:33051775556") as { expires: number } | string;
    const expires =
      typeof entry === "string"
        ? (JSON.parse(entry) as { expires: number }).expires
        : entry.expires;
    expect(expires - Date.now()).toBeLessThanOrEqual(5_000);

    await expect(client.lookupAbn("51824753556")).rejects.toMatchObject({ code: "auth" });
    await expect(client.lookupAbn("51824753556")).rejects.toMatchObject({ code: "auth" });
    expect(fetch.calls).toHaveLength(3);
  });

  test("maps HTTP failures, timeouts and network errors", async () => {
    const client500 = createAbrClient({
      guid: GUID,
      fetch: fakeFetch(
        xmlResponse("SearchByABNv201031 Web Service method name is not valid.", 500),
      ),
    });
    await expect(client500.lookupAbn("51824753556")).rejects.toMatchObject({
      code: "unavailable",
      status: 500,
    });
    const client404 = createAbrClient({ guid: GUID, fetch: fakeFetch(xmlResponse("", 404)) });
    await expect(client404.lookupAbn("51824753556")).rejects.toMatchObject({ code: "unavailable" });
    const busy = (headers: Record<string, string>) =>
      createAbrClient({
        guid: GUID,
        fetch: fakeFetch(new Response("", { status: 429, headers })),
      }).lookupAbn("51824753556");
    await expect(busy({ "Retry-After": "120" })).rejects.toMatchObject({
      code: "rate-limited",
      status: 429,
      retryAfterMs: 120_000,
    });
    const later = new Date(Date.now() + 60_000).toUTCString();
    const fromDate = (await busy({ "Retry-After": later }).catch((e: unknown) => e)) as AbrError;
    expect(fromDate.retryAfterMs).toBeGreaterThan(50_000);
    expect(fromDate.retryAfterMs).toBeLessThanOrEqual(60_000);
    await expect(busy({ "Retry-After": "soon" })).rejects.toMatchObject({
      code: "rate-limited",
      retryAfterMs: undefined,
    });
    await expect(busy({})).rejects.toMatchObject({ code: "rate-limited", retryAfterMs: undefined });
    await expect(busy({ "Retry-After": "Wed, 21 Oct 2015 07:28:00 GMT" })).rejects.toMatchObject({
      retryAfterMs: 0,
    });
    const client403 = createAbrClient({ guid: GUID, fetch: fakeFetch(xmlResponse("", 403)) });
    await expect(client403.lookupAbn("51824753556")).rejects.toMatchObject({ code: "auth" });

    const offline = createAbrClient({ guid: GUID, fetch: fakeFetch(new TypeError("offline")) });
    await expect(offline.lookupAbn("51824753556")).rejects.toMatchObject({ code: "unavailable" });

    for (const fetch of [hangingFetch, deafFetch]) {
      const slow = createAbrClient({ guid: GUID, fetch, timeoutMs: 20 });
      const error = await slow.lookupAbn("51824753556").catch((e: unknown) => e);
      expect(error).toMatchObject({ code: "timeout" });
      expect(String((error as Error).message)).not.toContain(GUID);
    }
  });

  test("searches by name with every filter", async () => {
    const fetch = fakeFetch(xmlResponse(await fixture("abr/xml-name-2017.xml")));
    const client = createAbrClient({ guid: GUID, fetch });
    const results = await client.searchByName("  telstra ", {
      maxResults: 500,
      states: ["VIC", "NSW"],
      postcode: "3000",
      activeOnly: false,
      searchWidth: "narrow",
      minimumScore: 50,
    });
    expect(results).toHaveLength(5);
    const params = Object.fromEntries(fetch.calls[0]?.url.searchParams ?? []);
    expect(fetch.calls[0]?.url.pathname).toEndWith("/ABRSearchByNameAdvancedSimpleProtocol2017");
    expect(params).toMatchObject({
      name: "telstra",
      postcode: "3000",
      legalName: "Y",
      tradingName: "Y",
      businessName: "Y",
      activeABNsOnly: "N",
      searchWidth: "narrow",
      minimumScore: "50",
      maxSearchResults: "200",
      VIC: "Y",
      NSW: "Y",
      QLD: "N",
      authenticationGuid: GUID,
    });

    await client.searchByName("telstra");
    const defaults = Object.fromEntries(fetch.calls[1]?.url.searchParams ?? []);
    expect(defaults).toMatchObject({ activeABNsOnly: "Y", maxSearchResults: "10", QLD: "Y" });
    await expect(client.searchByName("   ")).rejects.toMatchObject({ code: "invalid" });
  });

  test("the 2023 name search drops the trading name flag", async () => {
    const fetch = fakeFetch(xmlResponse(await fixture("abr/xml-name-2017.xml")));
    const client = createAbrClient({
      guid: GUID,
      fetch,
      methods: { name: "ABRSearchByNameAdvancedSimpleProtocol2023" },
    });
    await client.searchByName("telstra");
    expect(fetch.calls[0]?.url.searchParams.has("tradingName")).toBe(false);
  });

  test("isRegisteredForGst uses the GST periods, with history for past dates", async () => {
    const fetch = fakeFetch(xmlResponse(INDIVIDUAL));
    const client = createAbrClient({ guid: GUID, fetch });
    expect(await client.isRegisteredForGst("12345679016")).toBe(false);
    expect(fetch.calls[0]?.url.searchParams.get("includeHistoricalDetails")).toBe("N");
    expect(
      await client.isRegisteredForGst("12345679016", { asAt: new Date("2020-01-01T00:00:00Z") }),
    ).toBe(true);
    expect(fetch.calls[1]?.url.searchParams.get("includeHistoricalDetails")).toBe("Y");
    // The last day of the period counts, in Sydney time.
    expect(
      await client.isRegisteredForGst("12345679016", { asAt: new Date("2024-06-30T13:00:00Z") }),
    ).toBe(true);
    expect(
      await client.isRegisteredForGst("12345679016", { asAt: new Date("2024-06-30T14:30:00Z") }),
    ).toBe(false);
    expect(
      await client.isRegisteredForGst("12345679016", { asAt: new Date("2015-03-31T00:00:00Z") }),
    ).toBe(false);
    expect(fetch.calls).toHaveLength(2);
  });

  test("open-ended GST (0001-01-01) is registered today", async () => {
    const fetch = fakeFetch(xmlResponse(await fixture("abr/xml-abn-v202001-ato.xml")));
    const client = createAbrClient({ guid: GUID, fetch });
    expect(await client.isRegisteredForGst("51824753556")).toBe(true);
  });

  test("accepts a Keyv instance, a Keyv adapter or a Map, and survives a broken cache", async () => {
    const xml = await fixture("abr/xml-abn-v202001-ato.xml");
    const keyv = new Keyv({ namespace: "shared" });
    const viaKeyv = createAbrClient({
      guid: GUID,
      fetch: fakeFetch(xmlResponse(xml)),
      cache: keyv,
    });
    expect(viaKeyv.cache).toBe(keyv);
    await viaKeyv.lookupAbn("51824753556");
    expect(await keyv.get("abn:51824753556")).toMatchObject({ found: true });

    const map = new Map<string, unknown>();
    const viaMap = createAbrClient({ guid: GUID, fetch: fakeFetch(xmlResponse(xml)), cache: map });
    await viaMap.lookupAbn("51824753556");
    expect([...map.keys()]).toEqual(["abr::abn:51824753556"]);

    // A Keyv from another copy of the package is recognised by its methods.
    const lookalike = {
      getRaw: () => undefined,
      setRaw: () => true,
      get: async () => undefined,
      set: async () => true,
    };
    const viaLookalike = createAbrClient({
      guid: GUID,
      fetch: fakeFetch(xmlResponse(xml)),
      cache: lookalike,
    });
    expect(viaLookalike.cache).toBe(lookalike as unknown as Keyv);

    const broken = {
      getRaw: () => undefined,
      setRaw: () => true,
      get: async () => {
        throw new Error("cache down");
      },
      set: async () => {
        throw new Error("cache down");
      },
    };
    const fetch = fakeFetch(xmlResponse(xml));
    const viaBroken = createAbrClient({ guid: GUID, fetch, cache: broken });
    expect((await viaBroken.lookupAbn("51824753556"))?.abn).toBe("51824753556");
    expect((await viaBroken.lookupAbn("51824753556"))?.abn).toBe("51824753556");
    expect(fetch.calls).toHaveLength(2);

    const junk = {
      getRaw: () => undefined,
      setRaw: () => true,
      get: async () => "junk",
      set: async () => true,
    };
    const viaJunk = createAbrClient({
      guid: GUID,
      fetch: fakeFetch(xmlResponse(xml)),
      cache: junk,
    });
    expect((await viaJunk.lookupAbn("51824753556"))?.abn).toBe("51824753556");
  });

  test("uses the global fetch by default", async () => {
    const xml = await fixture("abr/xml-abn-v202001-ato.xml");
    const original = globalThis.fetch;
    const fake = fakeFetch(xmlResponse(xml));
    globalThis.fetch = fake as unknown as typeof fetch;
    try {
      const client = createAbrClient({ guid: GUID });
      expect((await client.lookupAbn("51824753556"))?.abn).toBe("51824753556");
      expect(fake.calls).toHaveLength(1);
    } finally {
      globalThis.fetch = original;
    }
  });

  test("JSON from a proxy that converts the response works too", async () => {
    const client = createAbrClient({
      guid: GUID,
      fetch: fakeFetch(jsonResponse({ Abn: "51824753556", AbnStatus: "Active", Message: "" })),
    });
    expect((await client.lookupAbn("51824753556"))?.status).toBe("Active");
  });
});
