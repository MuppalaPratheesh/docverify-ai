import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addFieldScore,
  emptyTally,
  finalizeFieldMetrics,
  scoreField,
} from '../../scripts/evaluation/metrics.ts';
import { valuesMatch } from '../../scripts/evaluation/normalize.ts';

describe('Phase 4 evaluation metrics', () => {
  it('treats two missing values as an exact match and a true negative', () => {
    const scored = scoreField('applicantName', null, null);
    assert.equal(scored.match, true);
    assert.equal(scored.outcome, 'TN');
  });

  it('counts a predicted value with missing gold as a false positive', () => {
    const scored = scoreField('institutionName', null, 'Synthetic Harbor Institute');
    assert.equal(scored.outcome, 'FP');
  });

  it('counts a missing prediction with present gold as a false negative', () => {
    const scored = scoreField('registrationOrCertificateId', 'SYN-EVAL-2002', null);
    assert.equal(scored.outcome, 'FN');
  });

  it('normalizes names before exact comparison', () => {
    assert.equal(valuesMatch('applicantName', 'Jordan Synthetic', 'jordan  synthetic'), true);
  });

  it('computes precision, recall, F1, and missing-field detection from tallies', () => {
    let tally = emptyTally();
    tally = addFieldScore(tally, 'applicantName', 'Jordan Synthetic', 'Jordan Synthetic');
    tally = addFieldScore(tally, 'applicantName', 'Riley Placeholder', null);
    tally = addFieldScore(tally, 'applicantName', null, null);
    tally = addFieldScore(tally, 'applicantName', null, 'Unexpected Name');
    const metrics = finalizeFieldMetrics(tally);

    assert.equal(metrics.truePositive, 1);
    assert.equal(metrics.falseNegative, 1);
    assert.equal(metrics.falsePositive, 1);
    assert.equal(metrics.trueNegative, 1);
    assert.equal(metrics.precision, 0.5);
    assert.equal(metrics.recall, 0.5);
    assert.equal(metrics.f1, 0.5);
    assert.equal(metrics.missingFieldDetectionRate, 0.5);
    assert.equal(metrics.exactMatchAccuracy, 0.5);
  });
});
