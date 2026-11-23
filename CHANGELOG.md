# Changelog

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
