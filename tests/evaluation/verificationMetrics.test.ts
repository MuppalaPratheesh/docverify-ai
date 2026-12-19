import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addAcceptanceScore,
  emptyBinaryTally,
  finalizeBinaryMetrics,
} from '../../scripts/evaluation/verificationMetrics.ts';

describe('Phase 4 verification metrics', () => {
  it('computes precision, recall, F1, false acceptance, and false rejection', () => {
    let tally = emptyBinaryTally();
    tally = addAcceptanceScore(tally, true, true);
    tally = addAcceptanceScore(tally, true, false);
    tally = addAcceptanceScore(tally, false, true);
    tally = addAcceptanceScore(tally, false, false);
    const metrics = finalizeBinaryMetrics(tally);

    assert.equal(metrics.truePositive, 1);
    assert.equal(metrics.falseNegative, 1);
    assert.equal(metrics.falsePositive, 1);
    assert.equal(metrics.trueNegative, 1);
    assert.equal(metrics.precision, 0.5);
    assert.equal(metrics.recall, 0.5);
    assert.equal(metrics.f1, 0.5);
    assert.equal(metrics.falseAcceptanceRate, 0.5);
    assert.equal(metrics.falseRejectionRate, 0.5);
  });

  it('reports n/a when no accepted gold or predicted cases exist', () => {
    let tally = emptyBinaryTally();
    tally = addAcceptanceScore(tally, false, false);
    const metrics = finalizeBinaryMetrics(tally);
    assert.equal(metrics.precision, null);
    assert.equal(metrics.recall, null);
    assert.equal(metrics.f1, null);
    assert.equal(metrics.falseAcceptanceRate, 0);
    assert.equal(metrics.falseRejectionRate, null);
  });
});
