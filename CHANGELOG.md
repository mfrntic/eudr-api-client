# Changelog

## 2.2.3 - 2026-12-22

Documentation and package metadata only. The code is identical to 2.2.2.

- README: "Library or hosted REST API?", a comparison of this library and the hosted
  [EUDR REST API](https://www.eudr-api.eu).
- `package.json`: the commercial license link opens the contact page; keywords `traces`, `traces-nt`
  and `simplified-declaration`.

## 2.2.2 - 2026-11-26

Conformance with Information System release **8.2.3**, *Operator API Reference v1.4* and
*Downstream Operator and Trader API Reference v1.4* (documentation release 2026-11-30). The live V3 and V4 WSDL/XSD files on Acceptance were
re-fetched and are identical to the 8.2.2 snapshot, so there is no wire change. Audit:
[docs/analysis/api-docs-v1.4-conformance.md](docs/analysis/api-docs-v1.4-conformance.md).

### Added

- **Client-side `goodsMeasure` quantity checks** for DDS and SD (V3 and V4), as stated in v1.4 for
  `GoodsMeasureType`:
  - `IMPORT` / `EXPORT` without `netWeight` → `EUDR_V3_NET_WEIGHT_REQUIRED`
  - `DOMESTIC` with neither `netWeight` nor `supplementaryUnit` → `EUDR_V3_GOODS_MEASURE_QUANTITY_REQUIRED`
  - `supplementaryUnit` without `supplementaryUnitQualifier` → `EUDR_V3_SUPPLEMENTARY_UNIT_QUALIFIER_REQUIRED`

  The server already rejected such payloads; the error is now raised before the request is sent.
  Payloads that break these rules, which previously failed at the server, now fail locally.
- `EudrEchoClient` logs a warning when pointed at production: per v1.4 the Echo Service exists in
  acceptance only.

### Changed

- Release 8.2.3 behaviour: V4 `getDds` by UUID no longer returns `referenceNumberInfo`, while
  `getDdsByInternalReference` still does. The field is optional in the XSD, and the client already
  leaves it `undefined` when absent. The live retrieval suite now treats it as optional on `getDds`
  and asserts it on `getDdsByInternalReference`. All other retrieval and verification responses were
  re-checked live on V3 and V4 and are unchanged.

### Documentation

- README: "Release 8.2.3 and documentation v1.4 changes" section (live re-check table, authentication-key validity and renewal, Echo in
  acceptance only, status page, commodities limit 200, `get*ByIdentifiers` wording), updated
  units-of-measure FAQ, HS code length corrected to 2–10 digits in the type reference.
- v1.4 PDFs added to `docs/eudr_docs_v4/`.

## 2.2.1 - 2026-11-23

### Fixed

- **V4 multi-operator authentication (`bodyIdentity`) was ignored by the EU.** The EU V4 services
  `EUDRDueDiligenceStatementServiceV4` and `EUDRSimplifiedDeclarationServiceV4` only read the
  `BodyIdentity` SOAP header in the namespace `http://ec.europa.eu/tracesnt/body/v3`. A header in
  `http://ec.europa.eu/tracesnt/body/v4` - which the V4 WSDL/XSD declare, and which 2.2.0 sent - is
  silently ignored. For a TRACES user belonging to several operators every V4 submit then failed
  with `EUDR_WEBSERVICE_USER_FROM_MANY_OPERATOR`.

  V4 clients now send the header twice with the same identifier: first in `body/v4` (per the
  WSDL), then in `body/v3` (what the EU actually reads). This applies to DDS submission, DDS
  retrieval and Simplified Declarations. V3 clients are unchanged (`body/v3` only), and envelopes
  without a `bodyIdentity` are byte-identical to before.

  Evidence (Acceptance, 2026-11-23; withdraw of a random, nonexistent UUID with a single-operator
  account and a foreign identifier):

  | Endpoint | BodyIdentity header(s) | EU answer | Header read? |
  |---|---|---|---|
  | V3 | `body/v3` | 401 `UnauthenticatedException` | yes |
  | V4 DDS and SD | `body/v4` | `EUDR_API_DECLARATION_NOT_FOUND` | **no** |
  | V4 DDS and SD | `body/v3` | 401 `UnauthenticatedException` | yes |
  | V4 DDS and SD | `body/v4` + `body/v3` | 401 `UnauthenticatedException` | yes |
  | all | none | `EUDR_API_DECLARATION_NOT_FOUND` | - |

  The `body/v3` header on V4 is a workaround and can be dropped once the EU reads `body/v4`.

### Added

- Version profiles expose `bodyIdentityNamespaces` (`utils/eudr-api-versions.js`);
  `buildBodyIdentityHeaderXml` accepts an array of namespaces and emits one header per namespace.
- On-demand Acceptance probe `npm run test:probe:body-identity`
  (`tests/services/body-identity-namespace-v4.integration.probe.js`, not part of `npm test`). It
  guards the workaround (401 on V4 DDS and SD with both headers) and has canary tests that fail
  once the EU starts reading a `body/v4`-only header.
