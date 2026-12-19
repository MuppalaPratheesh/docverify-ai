import { parseDocumentFields } from '../../src/services/verification/fieldParser';

describe('US-04 field parser', () => {
  it('extracts labelled transcript identity, GPA, ECTS, and institution fields', () => {
    const parsed = parseDocumentFields(
      [
        'Student Name: Jordan Synthetic',
        'Date of Birth: 1998-09-20',
        'Institution: Synthetic Harbor Institute',
        'Degree Title: Bachelor of Science in Software Engineering',
        'Cumulative GPA: 3.55 / 4.0',
        'Total ECTS: 180',
        'Issue Date: 2025-07-01',
      ].join('\n'),
    );

    expect(parsed.applicantName).toBe('Jordan Synthetic');
    expect(parsed.dateOfBirth).toBe('1998-09-20');
    expect(parsed.institutionName).toBe('Synthetic Harbor Institute');
    expect(parsed.degreeTitle).toContain('Bachelor of Science');
    expect(parsed.gpa).toEqual({ value: 3.55, scale: 4, raw: 'Cumulative GPA: 3.55 / 4.0' });
    expect(parsed.ects?.value).toBe(180);
    expect(parsed.issueDate).toBe('2025-07-01');
  });

  it('extracts IELTS score and test date from a language certificate', () => {
    const parsed = parseDocumentFields(
      [
        'IELTS Academic',
        'Candidate Name: Jordan Synthetic',
        'Overall Band Score: 7.5',
        'Test Date: 2026-04-01',
      ].join('\n'),
    );

    expect(parsed.languageTestName).toBe('IELTS');
    expect(parsed.languageScore?.value).toBe(7.5);
    expect(parsed.issueDate).toBe('2026-04-01');
    expect(parsed.applicantName).toBe('Jordan Synthetic');
  });

  it('returns null for missing transcript and language fields instead of inventing values', () => {
    const parsed = parseDocumentFields('SYNTHETIC ACADEMIC TRANSCRIPT\nCourse Marks Grade\nCS101 Algorithms');

    expect(parsed.applicantName).toBeNull();
    expect(parsed.dateOfBirth).toBeNull();
    expect(parsed.gpa).toBeNull();
    expect(parsed.ects).toBeNull();
    expect(parsed.languageTestName).toBeNull();
    expect(parsed.languageScore).toBeNull();
    expect(parsed.issueDate).toBeNull();
  });

  it('leaves language score null when the certificate names IELTS but omits a numeric score', () => {
    const parsed = parseDocumentFields('IELTS Academic\nCandidate Name: Jordan Synthetic\nTest Date: 2026-04-01');
    expect(parsed.languageTestName).toBe('IELTS');
    expect(parsed.languageScore).toBeNull();
  });
});
