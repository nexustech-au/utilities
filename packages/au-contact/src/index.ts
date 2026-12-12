// Phone numbers

// Addresses
export {
  type Address,
  type AddressFormat,
  type AddressInput,
  type AddressIssue,
  formatAddress,
  type NormalisedAddress,
  type NormaliseOptions,
  normaliseAddress,
  normaliseAddressLines,
  parseAddress,
} from "./address/address";
export {
  type AusPostLookupOptions,
  checkAddressOnline,
  createAusPostLocalityLookup,
  createHttpLocalityLookup,
  type HttpLookupOptions,
  type Locality,
  type LocalityLookup,
  type LookupOptions,
  type OnlineCheck,
} from "./address/lookup";
export {
  inferState,
  isValidPostcode,
  normalisePostcode,
  type StateCertainty,
  type StateInference,
} from "./address/postcodes";
export {
  AU_STATE_NAMES,
  AU_STATES,
  type AuState,
  EXTERNAL_TERRITORY_NAMES,
  type ExternalTerritory,
  externalTerritory,
  parseState,
  parseStateCode,
  type StateCode,
} from "./address/states";
export {
  lookupStreetType,
  parseStreetLine,
  type StreetLine,
  type StreetTypeStyle,
} from "./address/street";
export {
  callingCodeFor,
  NON_GEOGRAPHIC_CODES,
  regionFor,
  regionsForCallingCode,
} from "./phone/calling-codes";
export { formatPhone, type PhoneFormat } from "./phone/format";
export { type ParsePhoneOptions, parsePhone, toE164 } from "./phone/parse";
export {
  AU_NZ,
  AU_NZ_PACIFIC,
  AU_ONLY,
  createPhonePolicy,
  KNOWN_ABUSE,
  type PhonePolicy,
  type PhonePolicyOptions,
  type PhonePolicyReason,
  type PhonePolicyResult,
} from "./phone/policy";
export type { ParsedPhone, PhoneInvalidReason, PhoneType } from "./phone/types";
