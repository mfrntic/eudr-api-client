/**
 * Live (no-mock) guard for the V4 BodyIdentity namespace workaround, against the EUDR acceptance
 * environment. ON DEMAND ONLY: the `.probe.js` suffix keeps it out of `npm test` and
 * `npm run test:integration`. Run it with:
 *
 *   npm run test:probe:body-identity
 *
 * Background (Acceptance, 2026-11-23): the EU V4 services (EUDRDueDiligenceStatementServiceV4 and
 * EUDRSimplifiedDeclarationServiceV4) only read the BodyIdentity header in body/v3; a body/v4 header,
 * which the V4 WSDL/XSD declare, is silently ignored. Since 2.2.1 the V4 clients send both
 * (utils/body-identity.js).
 *
 * Method: withdraw a random, nonexistent UUID while acting as a FOREIGN body (an identifier our
 * account does not belong to).
 * - header read    -> 401 UnauthenticatedException (we may not act as that body)
 * - header ignored -> EUDR_API_DECLARATION_NOT_FOUND (same answer as sending no identity)
 *
 * The first two tests guard the workaround. The canary tests send body/v4 ONLY: when they start
 * failing with a 401, the EU reads body/v4 and the body/v3 entry can be dropped from the V4
 * profile (utils/eudr-api-versions.js).
 *
 * Needs the usual .env credentials plus EUDR_FOREIGN_BODY_IDENTITY: an OperatorAccessIdentifier
 * of an operator the test account does NOT belong to (e.g. EUDR_FOREIGN_BODY_IDENTITY=XXXXXXXX).
 * The suite skips when it is not set. Keep the real value in .env only - never commit it.
 */

const crypto = require('crypto');
const { expect } = require('chai');
const EudrSubmissionClientV4 = require('../../services/submission-service-v4');
const EudrSimplifiedDeclarationClientV4 = require('../../services/simplified-declaration-service-v4');
const { buildBodyIdentityHeaderXml, BODY_IDENTITY_NAMESPACE_V4 } = require('../../utils/body-identity');
const { logger } = require('../../utils/logger');

const FOREIGN_IDENTITY_ENV = 'EUDR_FOREIGN_BODY_IDENTITY';
const { DEFAULT_REQUIRED, skipWithoutCredentials } = require('../helpers/credentials');

function describeError(error) {
  const fault = (error.details && error.details.soapFault) || {};
  return {
    rawHttpStatus: error.details && error.details.status,
    httpStatus: error.httpStatus,
    faultString: fault.faultString,
    eudrErrorCode: error.eudrErrorCode,
    eudrErrors: error.eudrErrors
  };
}

async function captureFailure(promise) {
  try {
    const result = await promise;
    throw new Error(`call unexpectedly succeeded: ${JSON.stringify(result)}`);
  } catch (error) {
    if (!error.details && error.httpStatus === undefined) throw error; // not an EU answer
    return describeError(error);
  }
}

function isUnauthenticated(captured) {
  return captured.httpStatus === 401 ||
    String(captured.faultString || '').includes('UnauthenticatedException');
}

function isDeclarationNotFound(captured) {
  return JSON.stringify(captured).includes('EUDR_API_DECLARATION_NOT_FOUND');
}

// Make a client send the header in body/v4 only (the 2.2.0 wire format).
function forceBodyV4Only(target) {
  target.createBodyIdentityHeaderXml = (bodyIdentity) => buildBodyIdentityHeaderXml(
    bodyIdentity === undefined ? target.config.bodyIdentity : bodyIdentity,
    BODY_IDENTITY_NAMESPACE_V4
  );
}

describe('BodyIdentity namespace on V4 - Acceptance probe', function() {
  this.timeout(120000);

  let config;
  let FOREIGN_IDENTIFIER;

  before(function() {
    if (logger && logger.level) {
      logger.level = 'error';
    }
    require('dotenv').config();
    if (skipWithoutCredentials(this, [...DEFAULT_REQUIRED, FOREIGN_IDENTITY_ENV])) return;

    FOREIGN_IDENTIFIER = process.env[FOREIGN_IDENTITY_ENV];
    config = {
      username: process.env.EUDR_TRACES_USERNAME,
      password: process.env.EUDR_TRACES_PASSWORD,
      webServiceClientId: process.env.EUDR_WEB_SERVICE_CLIENT_ID || 'eudr-test'
    };
  });

  describe('workaround (body/v4 + body/v3)', function() {
    it('V4 DDS withdraw with a foreign identifier is rejected with 401 (header read)', async function() {
      const client = new EudrSubmissionClientV4(config);
      const captured = await captureFailure(
        client.withdrawDds(crypto.randomUUID(), { bodyIdentity: FOREIGN_IDENTIFIER })
      );
      console.log(`[V4 DDS, v4+v3] ${JSON.stringify(captured)}`);
      expect(isUnauthenticated(captured), `expected 401, got ${JSON.stringify(captured)}`).to.equal(true);
    });

    it('V4 SD withdraw with a foreign identifier is rejected with 401 (header read)', async function() {
      const client = new EudrSimplifiedDeclarationClientV4(config);
      const captured = await captureFailure(
        client.withdrawSd(crypto.randomUUID(), { bodyIdentity: FOREIGN_IDENTIFIER })
      );
      console.log(`[V4 SD, v4+v3] ${JSON.stringify(captured)}`);
      expect(isUnauthenticated(captured), `expected 401, got ${JSON.stringify(captured)}`).to.equal(true);
    });
  });

  describe('canary (body/v4 only) - fails once the EU reads body/v4', function() {
    const changed = 'the EU now reads body/v4: the body/v3 BodyIdentity can be dropped from the V4 profile';

    it('V4 DDS ignores a body/v4-only header (EUDR_API_DECLARATION_NOT_FOUND)', async function() {
      const client = new EudrSubmissionClientV4(config);
      forceBodyV4Only(client.transport);
      const captured = await captureFailure(
        client.withdrawDds(crypto.randomUUID(), { bodyIdentity: FOREIGN_IDENTIFIER })
      );
      console.log(`[V4 DDS, v4 only] ${JSON.stringify(captured)}`);
      expect(isUnauthenticated(captured), changed).to.equal(false);
      expect(isDeclarationNotFound(captured), `unexpected answer: ${JSON.stringify(captured)}`).to.equal(true);
    });

    it('V4 SD ignores a body/v4-only header (EUDR_API_DECLARATION_NOT_FOUND)', async function() {
      const client = new EudrSimplifiedDeclarationClientV4(config);
      forceBodyV4Only(client);
      const captured = await captureFailure(
        client.withdrawSd(crypto.randomUUID(), { bodyIdentity: FOREIGN_IDENTIFIER })
      );
      console.log(`[V4 SD, v4 only] ${JSON.stringify(captured)}`);
      expect(isUnauthenticated(captured), changed).to.equal(false);
      expect(isDeclarationNotFound(captured), `unexpected answer: ${JSON.stringify(captured)}`).to.equal(true);
    });
  });
});
