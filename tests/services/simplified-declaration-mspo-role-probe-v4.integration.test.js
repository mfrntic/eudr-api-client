/**
 * Live (no-mock) role probe for EudrSimplifiedDeclarationClientV4 against the EUDR acceptance
 * environment.
 *
 * Question: can an account WITHOUT the "EUDR Micro or Small Primary Operator" (MSPO) role submit
 * a Simplified Declaration with operatorRole REPRESENTATIVE_MSPO? MICRO_OPERATOR is submitted
 * with the same payload (minus representedOperator) for comparison.
 *
 * For each role: on success the SD is read back with getSd and withdrawn; on failure the exact
 * EU fault (raw HTTP status, SOAP fault code/string, EUDR error codes) is logged and asserted.
 * All data is fake. Credentials come from .env, as in the other live suites.
 */

const { expect } = require('chai');
const EudrSimplifiedDeclarationClientV4 = require('../../services/simplified-declaration-service-v4');
const { logger } = require('../../utils/logger');
const { skipWithoutCredentials } = require('../helpers/credentials');
const { pollUntil } = require('../helpers/wait');

// V4 SD internalReferenceNumber allows up to 50 characters (InternalReferenceNumberType).
function probeRef(prefix) {
  return `${prefix}${Date.now()}`;
}

function buildStatement(internalReferenceNumber, representedOperator) {
  const statement = {
    internalReferenceNumber,
    activityType: 'DOMESTIC',
    countryOfActivity: 'DE',
    commodities: [{
      descriptors: {
        descriptionOfGoods: 'TEST ONLY - MSPO role probe - cocoa beans',
        goodsMeasure: { netWeight: 1 }
      },
      hsHeading: '1801',
      producers: [{
        producerCountry: 'DE',
        producerName: 'TEST ONLY Probe Producer',
        producerLocation: {
          postalAddress: {
            producerStreet: 'Teststrasse 1',
            producerPostalCode: '10115',
            producerCity: 'Berlin'
          }
        }
      }]
    }],
    geoLocationConfidential: false
  };
  if (representedOperator) {
    statement.representedOperator = representedOperator;
  }
  return statement;
}

// operatorReferenceNumber is minOccurs="0" in the V4 XSD, but the EU business rules require at least
// one for REPRESENTATIVE_MSPO (EUDR_BEHALF_OPERATOR_IDENTIFIERS_EMPTY). VAT and EORI values are checked
// for validity; comp_reg and oni are not, which is why the fake identifier uses comp_reg.
const FAKE_REPRESENTED_OPERATOR = {
  operatorName: 'TEST ONLY Fictitious Micro Operator GmbH',
  operatorAddress: {
    country: 'DE',
    street: 'Musterstrasse 99',
    postalCode: '10117',
    city: 'Berlin',
    fullAddress: 'Musterstrasse 99, 10117 Berlin, Germany (fictitious test data)'
  }
};

function describeError(error) {
  const fault = (error.details && error.details.soapFault) || {};
  return {
    rawHttpStatus: error.details && error.details.status,
    normalizedHttpStatus: error.httpStatus,
    faultCode: fault.faultCode,
    faultString: fault.faultString,
    faultType: fault.faultType,
    eudrErrorCode: error.eudrErrorCode,
    eudrErrors: error.eudrErrors,
    message: error.message
  };
}

describe('EudrSimplifiedDeclarationClientV4 - MSPO role probe - Integration Tests', function() {
  this.timeout(120000);

  let sdClient;

  before(function() {
    if (logger && logger.level) {
      logger.level = 'error';
    }
    require('dotenv').config();
    if (skipWithoutCredentials(this)) return;

    sdClient = new EudrSimplifiedDeclarationClientV4({
      username: process.env.EUDR_TRACES_USERNAME,
      password: process.env.EUDR_TRACES_PASSWORD,
      webServiceClientId: process.env.EUDR_WEB_SERVICE_CLIENT_ID || 'eudr-test'
    });
  });

  // Submit, and either read back + withdraw (success) or return the captured fault (failure).
  async function probe(operatorRole, statement) {
    let submitResult;
    try {
      submitResult = await sdClient.submitSd({ operatorRole, statement });
    } catch (error) {
      if (!error.details) throw error; // client-side validation error, not an EU answer
      const captured = describeError(error);
      console.log(`[${operatorRole}] submitSd REJECTED: ${JSON.stringify(captured, null, 2)}`);
      return { ok: false, error, captured };
    }

    const sdIdentifier = submitResult.sdIdentifier;
    console.log(`[${operatorRole}] submitSd OK, sdIdentifier=${sdIdentifier}`);
    // getSd answers NotFoundException for a few seconds after submit (indexing delay); poll briefly.
    const poll = await pollUntil(
      () => sdClient.getSd(sdIdentifier).catch((error) => {
        if (error.notFound) return { sdInfo: [] };
        throw error;
      }),
      (got) => Boolean(got.sdInfo && got.sdInfo.length > 0),
      { intervalMs: 3000, timeoutMs: 30000 }
    );
    console.log(`[${operatorRole}] getSd (ready=${poll.ready}): ${JSON.stringify(poll.result && poll.result.sdInfo)}`);
    const withdrawn = await sdClient.withdrawSd(sdIdentifier);
    console.log(`[${operatorRole}] withdrawSd: status=${withdrawn.status}`);
    return { ok: true, sdIdentifier, withdrawn };
  }

  // Observed on Acceptance 2026-11-12 with an account holding only EUDR Operator, EUDR Authorised
  // Representative and EUDR SME Downstream Operator or Trader (no MSPO role).

  it('REPRESENTATIVE_MSPO without an operator identifier is rejected by a business rule', async function() {
    const result = await probe(
      'REPRESENTATIVE_MSPO',
      buildStatement(probeRef('TEST-MSPO-'), FAKE_REPRESENTED_OPERATOR)
    );
    expect(result.ok, 'submit unexpectedly succeeded').to.equal(false);
    expect(result.captured.faultString).to.equal('Some business rules are not met');
    expect(result.captured.eudrErrorCode).to.equal('EUDR_BEHALF_OPERATOR_IDENTIFIERS_EMPTY');
  });

  it('REPRESENTATIVE_MSPO with a fake VAT is rejected because the VAT is checked', async function() {
    const result = await probe(
      'REPRESENTATIVE_MSPO',
      buildStatement(probeRef('TEST-MSPO-'), {
        ...FAKE_REPRESENTED_OPERATOR,
        operatorReferenceNumber: { identifierType: 'vat', identifierValue: 'DE999999999' }
      })
    );
    expect(result.ok, 'submit unexpectedly succeeded').to.equal(false);
    expect(result.captured.eudrErrorCode).to.equal('EUDR_OPERATOR_VAT_INVALID');
  });

  it('REPRESENTATIVE_MSPO with a fake company-register identifier is accepted without the MSPO role', async function() {
    const result = await probe(
      'REPRESENTATIVE_MSPO',
      buildStatement(probeRef('TEST-MSPO-'), {
        ...FAKE_REPRESENTED_OPERATOR,
        operatorReferenceNumber: { identifierType: 'comp_reg', identifierValue: 'HRB999999' }
      })
    );
    expect(result.ok, `submit rejected: ${JSON.stringify(result.captured)}`).to.equal(true);
    expect(result.sdIdentifier).to.be.a('string');
    expect(result.withdrawn.status).to.equal('WITHDRAWN');
  });

  it('MICRO_OPERATOR with the same payload is rejected for the missing role', async function() {
    const result = await probe('MICRO_OPERATOR', buildStatement(probeRef('TEST-MICRO-')));
    expect(result.ok, 'submit unexpectedly succeeded').to.equal(false);
    expect(result.captured.faultString).to.equal('You are not authorized to submit this SD');
    expect(result.captured.eudrErrorCode).to.equal('EUDR_WEBSERVICE_USER_ACTIVITY_NOT_ALLOWED');
  });
});
