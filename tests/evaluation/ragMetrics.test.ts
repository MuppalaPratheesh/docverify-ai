import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  claimSupported,
  containsFact,
  extractAnswerClaims,
  mean,
  precisionAtK,
  reciprocalRank,
  recallAtK,
} from '../../scripts/evaluation/ragMetrics.ts';

describe('Phase 4 RAG metrics', () => {
  it('computes Precision@K, Recall@K, and reciprocal rank from retrieved relevance labels', () => {
    const retrieved = [
      { relevant: false },
      { relevant: true },
      { relevant: true },
      { relevant: false },
      { relevant: false },
    ];

    assert.equal(precisionAtK(retrieved, 5), 0.4);
    assert.equal(recallAtK(retrieved, 2, 5), 1);
    assert.equal(reciprocalRank(retrieved), 0.5);
  });

  it('returns n/a recall when a query has no gold relevant chunks', () => {
    assert.equal(recallAtK([{ relevant: false }], 0, 5), null);
    assert.equal(reciprocalRank([{ relevant: false }, { relevant: false }]), 0);
  });

  it('averages only measured numeric values', () => {
    assert.equal(mean([1, null, 0.5]), 0.75);
    assert.equal(mean([null, undefined]), null);
  });

  it('extracts claims from an actual answer and checks support against context', () => {
    const claims = extractAnswerClaims(
      'The transcript shows GPA 3.55. Latest verification check (NEEDS_REVIEW).',
      false,
    );
    assert.deepEqual(claims.sort(), ['3.55', 'NEEDS_REVIEW'].sort());
    assert.equal(claimSupported('3.55', 'Cumulative GPA: 3.55 / 4.0'), true);
    assert.equal(claimSupported('7.5', 'Cumulative GPA: 3.55 / 4.0'), false);
    assert.deepEqual(
      extractAnswerClaims(
        'Cannot determine the answer from the available application documents and retrieved admissions rules.',
        true,
      ),
      [],
    );
    assert.deepEqual(extractAnswerClaims('Based on policy v1.0.0: minimum GPA 3.0.', false), ['3.0']);
    assert.equal(containsFact('Extracted IELTS score (6) is below the minimum', '6.0'), true);
    assert.equal(containsFact('Extracted IELTS score (6.5) meets the minimum', '6.0'), false);
  });
});
