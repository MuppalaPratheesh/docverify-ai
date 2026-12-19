import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  coursesMatch,
  extractJsonObject,
  hasRequiredKeys,
  mapExtractionPrediction,
  mapOverallStatus,
  unsupportedFieldCount,
  valueSupportedBySource,
} from '../../scripts/evaluation/promptComparisonMetrics';

describe('Phase 4 prompt comparison metrics', () => {
  it('accepts raw JSON and recovers fenced JSON without treating fences as raw-valid', () => {
    const raw = extractJsonObject('{"predictedDocumentType":"TRANSCRIPT"}');
    assert.equal(raw.rawJsonValid, true);
    assert.equal(raw.value?.predictedDocumentType, 'TRANSCRIPT');

    const fenced = extractJsonObject('```json\n{"predictedDocumentType":"TRANSCRIPT"}\n```');
    assert.equal(fenced.rawJsonValid, false);
    assert.equal(fenced.recoveredJson, true);
    assert.equal(hasRequiredKeys(fenced.value, ['predictedDocumentType']), true);
  });

  it('maps baseline extraction keys onto the shared gold field names', () => {
    const mapped = mapExtractionPrediction({
      applicantName: 'Jordan Synthetic',
      institutionName: 'Synthetic University',
      documentDate: '2025-06-15',
      degreeTitle: 'Bachelor of Science',
      gpaOrGrade: '3.55 / 4.0',
      languageTestName: null,
      languageScore: null,
      additionalFields: {},
    });
    assert.equal(mapped.qualification, 'Bachelor of Science');
    assert.equal(mapped.marksGradesScores, 3.55);
  });

  it('counts unsupported fields only when gold is missing and a value was generated', () => {
    const counts = unsupportedFieldCount(
      { applicantName: null, institutionName: 'Synthetic University' },
      { applicantName: 'Invented Name', institutionName: 'Synthetic University' },
    );
    assert.equal(counts.goldMissing, 1);
    assert.equal(counts.unsupported, 1);
  });

  it('parses printed GPA strings and maps PASS/FAIL to product statuses', () => {
    const mapped = mapExtractionPrediction({ gpaOrGrade: '3.60 / 4.0' });
    assert.equal(mapped.marksGradesScores, 3.6);
    assert.equal(mapped.applicantName, null);
  });

  it('uses a numeric GPA key when marksGradesScores is not a score', () => {
    const mapped = mapExtractionPrediction({
      marksGradesScores: { CS101: { mark: 78 } },
      cumulativeGPA: '3.55 / 4.0',
    });
    assert.equal(mapped.marksGradesScores, 3.55);
  });

  it('treats a predicted value as faithful only when the source text supports it', () => {
    assert.equal(valueSupportedBySource('Jordan Synthetic', 'Student Name: Jordan Synthetic'), true);
    assert.equal(valueSupportedBySource(7.5, 'Overall Band Score: 7.5'), true);
    assert.equal(valueSupportedBySource('Invented College', 'Student Name: Jordan Synthetic'), false);
  });

  it('treats equivalent course rows as a match after mark and title normalisation', () => {
    assert.equal(
      coursesMatch(
        [{ code: 'CS101', title: 'DiscreteMath', marks: '78', grade: 'B' }],
        [{ code: 'CS101', title: 'Discrete Math', marks: 78, grade: 'B' }],
      ),
      true,
    );
    assert.equal(
      coursesMatch(
        [{ code: 'CS101', title: 'Algorithms', marks: '78', grade: 'B' }],
        ['CS101 Algorithms'],
      ),
      false,
    );
  });

  it('maps baseline verification statuses onto the product vocabulary', () => {
    assert.equal(mapOverallStatus('PASS'), 'PASSED');
    assert.equal(mapOverallStatus('FAIL'), 'FAILED');
    assert.equal(mapOverallStatus('NEEDS_REVIEW'), 'NEEDS_REVIEW');
  });
});
