# API documentation v1.4 — conformance audit

**Date:** 2026-11-26
**Trigger:** the Commission published *EUDR Operator API Reference v1.4* and *EUDR Downstream
Operator and Trader API Reference v1.4* (documentation release date 2026-11-30), replacing v1.3.

**Sources compared**

1. `docs/eudr_docs_v4/EUDR Operator API Reference v1.3.pdf` against `... v1.4.pdf`, and the
   Downstream Operator and Trader reference v1.3 against v1.4. Both were text-extracted with
   `pdftotext -layout` and diffed with page footers removed.
2. Live WSDL/XSD for all three services (DDS, SD, Verify) in V3 and V4 on Acceptance, fetched on
   2026-11-26, against the vendored snapshot [`docs/eudr_docs 8.2.2/`](../eudr_docs%208.2.2/README.md).

## Outcome

**No wire change.** All 44 vendored files (WSDL, `?wsdl=1..2`, `?xsd=1..5`, for 6 services) are
identical to the live files, ignoring line endings and the JAX-WS banner. The snapshot stays
current, and no new snapshot folder was created.

v1.4 is a documentation release. Two items are worth acting on in the library (released as 2.2.2).

## Changes, item by item

| # | v1.4 change (Operator reference unless noted) | Library action |
|---|---|---|
| 1 | `GoodsMeasureType` section now states the quantity rules explicitly: IMPORT/EXPORT require `netWeight` in kg; DOMESTIC requires at least one of `netWeight` or `supplementaryUnit`; a `supplementaryUnit` requires its `supplementaryUnitQualifier`. v1.3 only said "netWeight mandatory if IMPORT/EXPORT" in the field table, and the business-rule table (§ business rules, "Quantities") already listed these rules. | `validateGoodsMeasure(measure, activityType)` in `utils/eudr-v3-schema.js`, called from the DDS and SD commodity generators (V3 and V4 inherit it). Codes: `EUDR_V3_NET_WEIGHT_REQUIRED`, `EUDR_V3_GOODS_MEASURE_QUANTITY_REQUIRED`, `EUDR_V3_SUPPLEMENTARY_UNIT_QUALIFIER_REQUIRED`. The XSD keeps every `GoodsMeasureType` child optional, so these are business rules, not schema rules. A `netWeight` of `0` counts as provided; the server decides whether it is acceptable. |
| 2 | Echo Service: "available in the acceptance environment only". In production, do not call the API on a schedule for connectivity checks; check the status page `https://status.eudr.webcloud.ec.europa.eu/status.html`. (Both references.) | `EudrEchoClient` logs a warning when its endpoint is the production host. No request is blocked: custom endpoints and future changes stay possible. |
| 3 | New "Authentication Key validity and renewal" section: 40 alphanumeric characters, system-generated, valid 2 years from activation, renewable from 180 days before expiry and after expiry, renewal does not revoke the old key. (Both references.) | README guidance only. |
| 4 | `getDDSByIdentifiers` / `getSdByIdentifiers`: reworded to "discontinued as an API operation", detail is available in the web UI only, and only to the non-SME Downstream Operator or Trader role. The fault message is no longer quoted. | None. The fault is matched by a loose regex (`details? … only … UI`), not the documented wording, and is surfaced as `EUDR_DETAIL_RETRIEVAL_UNSUPPORTED`. Not re-verified live in this audit. |
| 5 | Business rule "Maximum of commodities": 100 → 200 per DDS. | None. `MAX_COMMODITIES` was already 200 (XSD `maxOccurs`); v1.3 contradicted its own schema. |
| 6 | Grouping: "Referenced declarations **and/or statements** receive GROUPED status". | None (wording). |
| 7 | Competent Authority service (`EUDR4Authorities`) now has its own V4 (previously "remains at V3"). | Out of scope: the library has no Competent Authority client. |
| 8 | Layout-only changes (table re-flow, page numbers). | None. |

## Tests

Unit tests added to `tests/services/submission-service-v3.test.js` and
`tests/services/simplified-declaration-service-v3.test.js` (describe block
"goodsMeasure quantity rules (API Reference v1.4)"). V3+V4 unit-only run: 242 passing (234 before).
No existing fixture broke, because all of them already followed the rules.
