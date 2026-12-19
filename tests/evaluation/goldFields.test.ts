import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { goldExtractionFields, predictedExtractionFields } from '../../scripts/evaluation/goldFields.ts';
import { valuesMatch } from '../../scripts/evaluation/normalize.ts';

describe('Phase 4 gold and predicted field mapping', () => {
  it('uses explicit null gold values and does not refill them from printed lines', () => {
    const gold = goldExtractionFields({
      id: 'TRN-EVAL-NONAME-01',
      split: 'evaluation',
      category: 'transcript',
      scenario: 'missing-student-name',
      relativePath: 'transcripts/TRN-EVAL-NONAME-01.pdf',
      mimeType: 'application/pdf',
      declaredDocumentType: 'TRANSCRIPT',
      expectedClassification: 'TRANSCRIPT',
      sourceLines: [
        'Student Name: Jordan Synthetic',
        'Institution: Synthetic Harbor Institute',
        'Registration Number: SYN-EVAL-2002',
      ],
      visibleFields: {
        applicantName: null,
        institutionName: 'Synthetic Harbor Institute',
        registrationNumber: 'SYN-EVAL-2002',
      },
    });

    assert.equal(gold.applicantName, null);
    assert.equal(gold.institutionName, 'Synthetic Harbor Institute');
    assert.equal(gold.registrationOrCertificateId, 'SYN-EVAL-2002');
  });

  it('reads printed fields when a visible key is absent', () => {
    const gold = goldExtractionFields({
      id: 'LNG-EVAL-IELTS-VALID-01',
      split: 'evaluation',
      category: 'language-certificate',
      scenario: 'valid-language-certificate',
      relativePath: 'language-certificates/LNG-EVAL-IELTS-VALID-01.pdf',
      mimeType: 'application/pdf',
      declaredDocumentType: 'LANGUAGE_CERTIFICATE',
      expectedClassification: 'LANGUAGE_CERTIFICATE',
      sourceLines: [
        'Candidate Name: Jordan Synthetic',
        'Certificate ID: SYN-IELTS-EVAL-2002',
        'Proficiency Level: C1',
        'Overall Band Score: 7.5',
        'Test Date: 2026-04-01',
        'Institution: Synthetic Harbor Institute',
      ],
      visibleFields: {
        applicantName: 'Jordan Synthetic',
        certificateId: 'SYN-IELTS-EVAL-2002',
        languageScore: 7.5,
        proficiencyLevel: 'C1',
        issueDate: '2026-04-01',
      },
    });

    assert.equal(gold.institutionName, 'Synthetic Harbor Institute');
    assert.equal(gold.expiryDate, null);
    assert.equal(gold.qualification, null);
  });

  it('maps actual parser output and leaves unsupported parser fields null', () => {
    const predicted = predictedExtractionFields({
      applicantName: 'Jordan Synthetic',
      institutionName: 'Synthetic Harbor Institute',
      degreeTitle: 'Bachelor of Science in Software Engineering',
      gpa: { value: 3.55 },
      languageScore: null,
      issueDate: '2025-07-01',
    });

    assert.equal(predicted.applicantName, 'Jordan Synthetic');
    assert.equal(predicted.marksGradesScores, 3.55);
    assert.equal(predicted.registrationOrCertificateId, null);
    assert.equal(predicted.courses, null);
    assert.equal(predicted.proficiencyLevel, null);
    assert.equal(predicted.expiryDate, null);
  });

  it('normalizes invalid printed dates without inventing a calendar date', () => {
    assert.equal(valuesMatch('documentDate', '2025-99-40', '2025-99-40'), true);
    assert.equal(valuesMatch('documentDate', '2025-07-01', '01/07/2025'), true);
  });
});
