// Country calling codes (ITU-T E.164 assigned codes), with the regions that share each code.
// Source: ITU-T E.164 "List of ITU-T Recommendation E.164 assigned country codes" (Operational
// Bulletin annex), cross-checked against Google libphonenumber PhoneNumberMetadata.xml
// (December 2026). The first region listed for a shared code is the default.

const TABLE =
  "1:US,AG,AI,AS,BB,BM,BS,CA,DM,DO,GD,GU,JM,KN,KY,LC,MP,MS,PR,SX,TC,TT,VC,VG,VI 7:RU,KZ 20:EG " +
  "27:ZA 30:GR 31:NL 32:BE 33:FR 34:ES 36:HU 39:IT,VA 40:RO 41:CH 43:AT 44:GB,GG,IM,JE 45:DK " +
  "46:SE 47:NO,SJ 48:PL 49:DE 51:PE 52:MX 53:CU 54:AR 55:BR 56:CL 57:CO 58:VE 60:MY " +
  "61:AU,CC,CX 62:ID 63:PH 64:NZ 65:SG 66:TH 81:JP 82:KR 84:VN 86:CN 90:TR 91:IN 92:PK 93:AF " +
  "94:LK 95:MM 98:IR 211:SS 212:MA,EH 213:DZ 216:TN 218:LY 220:GM 221:SN 222:MR 223:ML 224:GN " +
  "225:CI 226:BF 227:NE 228:TG 229:BJ 230:MU 231:LR 232:SL 233:GH 234:NG 235:TD 236:CF 237:CM " +
  "238:CV 239:ST 240:GQ 241:GA 242:CG 243:CD 244:AO 245:GW 246:IO 247:AC 248:SC 249:SD 250:RW " +
  "251:ET 252:SO 253:DJ 254:KE 255:TZ 256:UG 257:BI 258:MZ 260:ZM 261:MG 262:RE,YT 263:ZW " +
  "264:NA 265:MW 266:LS 267:BW 268:SZ 269:KM 290:SH,TA 291:ER 297:AW 298:FO 299:GL 350:GI " +
  "351:PT 352:LU 353:IE 354:IS 355:AL 356:MT 357:CY 358:FI,AX 359:BG 370:LT 371:LV 372:EE " +
  "373:MD 374:AM 375:BY 376:AD 377:MC 378:SM 380:UA 381:RS 382:ME 383:XK 385:HR 386:SI 387:BA " +
  "389:MK 420:CZ 421:SK 423:LI 500:FK 501:BZ 502:GT 503:SV 504:HN 505:NI 506:CR 507:PA 508:PM " +
  "509:HT 590:GP,BL,MF 591:BO 592:GY 593:EC 594:GF 595:PY 596:MQ 597:SR 598:UY 599:CW,BQ " +
  "670:TL 672:NF,AQ 673:BN 674:NR 675:PG 676:TO 677:SB 678:VU 679:FJ 680:PW 681:WF 682:CK " +
  "683:NU 685:WS 686:KI 687:NC 688:TV 689:PF 690:TK 691:FM 692:MH 850:KP 852:HK 853:MO 855:KH " +
  "856:LA 880:BD 886:TW 960:MV 961:LB 962:JO 963:SY 964:IQ 965:KW 966:SA 967:YE 968:OM 970:PS " +
  "971:AE 972:IL 973:BH 974:QA 975:BT 976:MN 977:NP 992:TJ 993:TM 994:AZ 995:GE 996:KG 998:UZ";

/**
 * Non-geographic calling codes: international freephone (800), shared-cost (808),
 * Inmarsat (870), global satellite and networks (881, 882, 883), international
 * premium rate (979) and the others ITU assigns to services, not countries.
 */
export const NON_GEOGRAPHIC_CODES: readonly string[] = [
  "800",
  "808",
  "870",
  "878",
  "881",
  "882",
  "883",
  "888",
  "979",
];

const byCode = new Map<string, string[]>();
const byRegion = new Map<string, string>();
for (const entry of TABLE.split(" ")) {
  const [code = "", regions = ""] = entry.split(":");
  const list = regions.split(",");
  byCode.set(code, list);
  for (const region of list) byRegion.set(region, code);
}

/** The regions (ISO 3166-1 alpha-2) that use a calling code, default first. */
export function regionsForCallingCode(code: string): readonly string[] {
  return byCode.get(code) ?? [];
}

/** The calling code for a region, such as "61" for "AU", or undefined. */
export function callingCodeFor(region: string): string | undefined {
  return byRegion.get(region.toUpperCase());
}

/**
 * Split international digits (no "+") into a calling code and the rest.
 * Calling codes are prefix-free, so the first match of 1, 2 or 3 digits wins.
 */
export function splitCallingCode(
  digits: string,
): { code: string; rest: string; nonGeographic: boolean } | undefined {
  for (let length = 1; length <= 3; length++) {
    const code = digits.slice(0, length);
    if (byCode.has(code)) return { code, rest: digits.slice(length), nonGeographic: false };
    if (NON_GEOGRAPHIC_CODES.includes(code)) {
      return { code, rest: digits.slice(length), nonGeographic: true };
    }
  }
  return undefined;
}

// North American Numbering Plan area codes outside the United States.
// Source: NANPA "Area codes by geographic area" (nationalnanpa.com), cross-checked with
// libphonenumber. Canada's list includes its overlays in service or announced.
const NANP_CARIBBEAN_AND_PACIFIC: Record<string, string> = {
  "242": "BS",
  "246": "BB",
  "264": "AI",
  "268": "AG",
  "284": "VG",
  "340": "VI",
  "345": "KY",
  "441": "BM",
  "473": "GD",
  "649": "TC",
  "658": "JM",
  "664": "MS",
  "670": "MP",
  "671": "GU",
  "684": "AS",
  "721": "SX",
  "758": "LC",
  "767": "DM",
  "784": "VC",
  "787": "PR",
  "809": "DO",
  "829": "DO",
  "849": "DO",
  "868": "TT",
  "869": "KN",
  "876": "JM",
  "939": "PR",
};

const CANADA =
  "204 226 236 249 250 257 263 273 289 306 343 354 365 367 368 382 403 416 418 428 431 437 438 " +
  "450 468 474 506 514 519 548 579 581 584 587 600 604 613 622 639 647 672 683 705 709 742 753 " +
  "778 780 782 807 819 825 867 873 879 902 905 942";
const canadaCodes = new Set(CANADA.split(" "));

/** NANP non-geographic area codes: toll free (8xx) and premium (900). */
export const NANP_TOLL_FREE: readonly string[] = ["800", "833", "844", "855", "866", "877", "888"];

/** The region for a NANP number (10 digits after the +1). */
export function nanpRegion(national: string): string {
  const area = national.slice(0, 3);
  return NANP_CARIBBEAN_AND_PACIFIC[area] ?? (canadaCodes.has(area) ? "CA" : "US");
}

// Prefixes (of the national significant number) that pick a region within a shared code.
// Sources noted per entry; checked against libphonenumber's leading digits and patterns.
const SHARED_PREFIXES: Record<string, ReadonlyArray<readonly [string, string]>> = {
  // Kazakhstan was given zones 6 and 7 of +7; Russia uses 3, 4, 8 and 9.
  "7": [
    ["6", "KZ"],
    ["7", "KZ"],
  ],
  // Vatican City: +39 06 698.
  "39": [["06698", "VA"]],
  // Crown Dependencies (libphonenumber, from the Ofcom number allocations).
  "44": [
    ["1481", "GG"],
    ["7781", "GG"],
    ["7839", "GG"],
    ["79111", "GG"],
    ["79117", "GG"],
    ["1534", "JE"],
    ["7509", "JE"],
    ["77003", "JE"],
    ["77007", "JE"],
    ["77008", "JE"],
    ["7797", "JE"],
    ["7829", "JE"],
    ["7937", "JE"],
    ["1624", "IM"],
    ["74576", "IM"],
    ["7524", "IM"],
    ["7624", "IM"],
    ["7924", "IM"],
  ],
  // Svalbard and Jan Mayen: +47 79.
  "47": [["79", "SJ"]],
  // Christmas Island (08 9164) and Cocos (Keeling) Islands (08 9162): libphonenumber and
  // the islands' published numbers. ACMA's plan lists them only as charging districts.
  "61": [
    ["89164", "CX"],
    ["89162", "CC"],
  ],
  // Western Sahara: +212 5288 and 5289.
  "212": [
    ["5288", "EH"],
    ["5289", "EH"],
  ],
  // Mayotte: +262 269 (fixed), 639 and 70935 to 70937 (mobile).
  "262": [
    ["269", "YT"],
    ["639", "YT"],
    ["70935", "YT"],
    ["70936", "YT"],
    ["70937", "YT"],
  ],
  // Tristan da Cunha: +290 8.
  "290": [["8", "TA"]],
  // Åland: +358 18.
  "358": [["18", "AX"]],
  // +590 (Guadeloupe, Saint Barthélemy, Saint Martin) is not split: their mobiles share
  // ranges and the fixed blocks overlap, so +590 numbers report GP.
  // Caribbean Netherlands: Sint Eustatius +599 3, Saba +599 4, Bonaire +599 7.
  "599": [
    ["3", "BQ"],
    ["4", "BQ"],
    ["7", "BQ"],
  ],
  // Australian Antarctic Territory: +672 1. Norfolk Island: +672 3.
  "672": [["1", "AQ"]],
};

/** The region for a number, given its calling code and national significant number. */
export function regionFor(code: string, national: string): string | undefined {
  if (code === "1") return nanpRegion(national);
  const prefixes = SHARED_PREFIXES[code];
  if (prefixes) {
    for (const [prefix, region] of prefixes) if (national.startsWith(prefix)) return region;
  }
  return byCode.get(code)?.[0];
}
