# Nexus Technology utilities

Small, dependable libraries for Australian and New Zealand business software. Each folder in `packages/` is its own npm package, with its own version, tests and README.

| Package                                          | What it does                                                                                                                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`@nexustech/business-id`](packages/business-id) | ABN, ACN, ARBN, ARSN, NZBN, GTIN and IRD number checks, plus ABR and NZBN register clients that normalise and cache their records                                  |
| [`@nexustech/au-contact`](packages/au-contact)   | Phone numbers for storage and display, with country allow and deny lists against SMS pumping, and addresses in one consistent shape with postcode and state checks |
| [`@nexustech/au-tax`](packages/au-tax)           | GST in integer cents with splits that always add up, BAS labels such as G10 and G11, and TFN checks                                                                |
| [`@nexustech/au-banking`](packages/au-banking)   | BSB and account checks, BPAY CRN check digits, and ABA (direct entry) files                                                                                        |
| [`@nexustech/convert`](packages/convert)         | Case conversion for strings and object keys, such as snake_case API payloads to camelCase, with exceptions                                                         |

They run in Node 20 or later, Bun, browsers and Cloudflare Workers, ship as ES modules with types, and have no dependencies apart from [keyv](https://keyv.org) in `business-id`.

## Working on them

```sh
bun install
bun run check    # Biome, then TypeScript in every package
bun test         # all packages
bun run build    # all packages
```

## Releasing

Each package is released on its own. Bump `version` in the package's `package.json`, merge, then publish a GitHub release whose tag is `<package>-v<version>`, such as `au-tax-v1.0.0`. The publish workflow checks the tag against the package, runs the checks, and stages that package on npm through trusted publishing. A maintainer then approves it on npm with 2FA.

## Licence

Apache-2.0. See [LICENSE](LICENSE).
