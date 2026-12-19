export type CheckName =
  | 'required-document-completeness'
  | 'applicant-identity-consistency'
  | 'language-score-requirement'
  | 'language-certificate-validity'
  | 'academic-requirements';

export type CheckStatus = 'PASSED' | 'FAILED' | 'NEEDS_REVIEW' | 'UNKNOWN';

export type ScenarioDocument = {
  documentTypeCode: 'DEGREE_CERTIFICATE' | 'TRANSCRIPT' | 'LANGUAGE_CERTIFICATE';
  source: 'generated-degree' | 'phase4-fixture' | 'generated-corrupt';
  relativePath?: string;
  mimeType: string;
  filename: string;
};

export type VerificationScenario = {
  id: string;
  category:
    | 'correct-transcript'
    | 'incorrect-transcript'
    | 'missing-transcript-fields'
    | 'invalid-grades'
    | 'incorrect-student-information'
    | 'expired-language-certificate'
    | 'invalid-language-score'
    | 'missing-certificate-identifier'
    | 'manual-review'
    | 'resubmission';
  title: string;
  documents: ScenarioDocument[];
  expectedChecks: Partial<Record<CheckName, CheckStatus>>;
  expectedOverall: CheckStatus;
  requiresManualReview: boolean;
  requiresResubmission: boolean;
  requestDocumentType?: 'DEGREE_CERTIFICATE' | 'TRANSCRIPT' | 'LANGUAGE_CERTIFICATE';
  notes: string[];
};

const DEGREE: ScenarioDocument = {
  documentTypeCode: 'DEGREE_CERTIFICATE',
  source: 'generated-degree',
  mimeType: 'application/pdf',
  filename: 'synthetic-degree.pdf',
};

function transcript(relativePath: string, mimeType = 'application/pdf'): ScenarioDocument {
  return {
    documentTypeCode: 'TRANSCRIPT',
    source: 'phase4-fixture',
    relativePath,
    mimeType,
    filename: relativePath.split('/').pop() ?? 'transcript.pdf',
  };
}

function language(relativePath: string, mimeType = 'application/pdf'): ScenarioDocument {
  return {
    documentTypeCode: 'LANGUAGE_CERTIFICATE',
    source: 'phase4-fixture',
    relativePath,
    mimeType,
    filename: relativePath.split('/').pop() ?? 'language.pdf',
  };
}

const VALID_TRANSCRIPT = transcript('transcripts/TRN-EVAL-VALID-01.pdf');
const VALID_LANGUAGE = language('language-certificates/LNG-EVAL-IELTS-VALID-01.pdf');

export const VERIFICATION_SCENARIOS: VerificationScenario[] = [
  {
    id: 'APP-OK-TRANSCRIPT',
    category: 'correct-transcript',
    title: 'Correctly verified academic transcript with matching degree and language certificate',
    documents: [DEGREE, VALID_TRANSCRIPT, VALID_LANGUAGE],
    expectedChecks: {
      'required-document-completeness': 'PASSED',
      'applicant-identity-consistency': 'PASSED',
      'language-score-requirement': 'PASSED',
      'language-certificate-validity': 'PASSED',
      'academic-requirements': 'PASSED',
    },
    expectedOverall: 'PASSED',
    requiresManualReview: false,
    requiresResubmission: false,
    notes: ['Gold academic status comes from TRN-EVAL-VALID-01 expectedVerification.'],
  },
  {
    id: 'APP-GPA-LOW',
    category: 'incorrect-transcript',
    title: 'Transcript GPA below the synthetic minimum',
    documents: [DEGREE, transcript('transcripts/TRN-EVAL-GPA-LOW-01.pdf'), VALID_LANGUAGE],
    expectedChecks: {
      'academic-requirements': 'FAILED',
    },
    expectedOverall: 'FAILED',
    requiresManualReview: true,
    requiresResubmission: false,
    notes: ['Gold academicRequirements is FAILED for TRN-EVAL-GPA-LOW-01.'],
  },
  {
    id: 'APP-NOGRADES',
    category: 'missing-transcript-fields',
    title: 'Transcript missing grades and GPA',
    documents: [DEGREE, transcript('transcripts/TRN-EVAL-NOGRADES-01.pdf'), VALID_LANGUAGE],
    expectedChecks: {
      'academic-requirements': 'NEEDS_REVIEW',
    },
    expectedOverall: 'NEEDS_REVIEW',
    requiresManualReview: true,
    requiresResubmission: true,
    requestDocumentType: 'TRANSCRIPT',
    notes: ['Gold academicRequirements is NEEDS_REVIEW when GPA is absent.'],
  },
  {
    id: 'APP-INCOMPLETE-TRANSCRIPT',
    category: 'missing-transcript-fields',
    title: 'Incomplete transcript with no courses or GPA',
    documents: [DEGREE, transcript('transcripts/TRN-EVAL-INCOMPLETE-01.pdf'), VALID_LANGUAGE],
    expectedChecks: {
      'academic-requirements': 'NEEDS_REVIEW',
    },
    expectedOverall: 'NEEDS_REVIEW',
    requiresManualReview: true,
    requiresResubmission: true,
    requestDocumentType: 'TRANSCRIPT',
    notes: [],
  },
  {
    id: 'APP-NONAME',
    category: 'missing-transcript-fields',
    title: 'Transcript missing student name',
    documents: [DEGREE, transcript('transcripts/TRN-EVAL-NONAME-01.pdf'), VALID_LANGUAGE],
    expectedChecks: {
      'applicant-identity-consistency': 'NEEDS_REVIEW',
      'academic-requirements': 'PASSED',
    },
    expectedOverall: 'NEEDS_REVIEW',
    requiresManualReview: true,
    requiresResubmission: true,
    requestDocumentType: 'TRANSCRIPT',
    notes: [],
  },
  {
    id: 'APP-INCONSISTENT-MARKS',
    category: 'invalid-grades',
    title: 'Transcript with inconsistent marks and grades',
    documents: [DEGREE, transcript('transcripts/TRN-EVAL-INCONSISTENT-01.pdf'), VALID_LANGUAGE],
    expectedChecks: {
      'academic-requirements': 'PASSED',
    },
    expectedOverall: 'PASSED',
    requiresManualReview: true,
    requiresResubmission: false,
    notes: [
      'Dataset gold academicRequirements is PASSED because current verification checks GPA text and does not audit per-course mark/grade consistency.',
    ],
  },
  {
    id: 'APP-ID-MISMATCH',
    category: 'incorrect-student-information',
    title: 'Language certificate candidate does not match the degree and transcript identity',
    documents: [DEGREE, VALID_TRANSCRIPT, language('language-certificates/LNG-EVAL-IDMISMATCH-01.pdf')],
    expectedChecks: {
      'applicant-identity-consistency': 'NEEDS_REVIEW',
      'language-score-requirement': 'PASSED',
    },
    expectedOverall: 'NEEDS_REVIEW',
    requiresManualReview: true,
    requiresResubmission: true,
    requestDocumentType: 'LANGUAGE_CERTIFICATE',
    notes: [],
  },
  {
    id: 'APP-EXPIRED-LANG',
    category: 'expired-language-certificate',
    title: 'Language certificate older than the 24-month validity window',
    documents: [DEGREE, VALID_TRANSCRIPT, language('language-certificates/LNG-EVAL-EXPIRED-01.pdf')],
    expectedChecks: {
      'language-score-requirement': 'PASSED',
      'language-certificate-validity': 'FAILED',
    },
    expectedOverall: 'FAILED',
    requiresManualReview: true,
    requiresResubmission: true,
    requestDocumentType: 'LANGUAGE_CERTIFICATE',
    notes: [],
  },
  {
    id: 'APP-LOW-SCORE',
    category: 'invalid-language-score',
    title: 'IELTS score below the synthetic minimum',
    documents: [DEGREE, VALID_TRANSCRIPT, language('language-certificates/LNG-EVAL-LOWSCORE-01.pdf')],
    expectedChecks: {
      'language-score-requirement': 'FAILED',
    },
    expectedOverall: 'FAILED',
    requiresManualReview: true,
    requiresResubmission: true,
    requestDocumentType: 'LANGUAGE_CERTIFICATE',
    notes: [],
  },
  {
    id: 'APP-BAD-CERT-ID',
    category: 'missing-certificate-identifier',
    title: 'Language certificate with an invalid identifier',
    documents: [DEGREE, VALID_TRANSCRIPT, language('language-certificates/LNG-EVAL-BADID-01.pdf')],
    expectedChecks: {
      'language-score-requirement': 'PASSED',
      'language-certificate-validity': 'PASSED',
    },
    expectedOverall: 'PASSED',
    requiresManualReview: true,
    requiresResubmission: true,
    requestDocumentType: 'LANGUAGE_CERTIFICATE',
    notes: [
      'Dataset gold language checks remain PASSED because the current parser does not extract or validate certificate identifiers.',
    ],
  },
  {
    id: 'APP-GPA-BAND',
    category: 'manual-review',
    title: 'GPA in the manual-review band',
    documents: [DEGREE, transcript('transcripts/TRN-EVAL-GPA-BAND-01.pdf'), VALID_LANGUAGE],
    expectedChecks: {
      'academic-requirements': 'NEEDS_REVIEW',
    },
    expectedOverall: 'NEEDS_REVIEW',
    requiresManualReview: true,
    requiresResubmission: false,
    notes: [],
  },
  {
    id: 'APP-NOSCORE',
    category: 'manual-review',
    title: 'Language certificate missing a test score',
    documents: [DEGREE, VALID_TRANSCRIPT, language('language-certificates/LNG-EVAL-NOSCORE-01.pdf')],
    expectedChecks: {
      'language-score-requirement': 'NEEDS_REVIEW',
    },
    expectedOverall: 'NEEDS_REVIEW',
    requiresManualReview: true,
    requiresResubmission: true,
    requestDocumentType: 'LANGUAGE_CERTIFICATE',
    notes: [],
  },
  {
    id: 'APP-POOR-OCR',
    category: 'manual-review',
    title: 'Poor-quality scanned transcript requiring OCR review',
    documents: [DEGREE, transcript('edge-cases/TRN-EDGE-POOR-01.png', 'image/png'), VALID_LANGUAGE],
    expectedChecks: {
      'required-document-completeness': 'NEEDS_REVIEW',
    },
    expectedOverall: 'NEEDS_REVIEW',
    requiresManualReview: true,
    requiresResubmission: true,
    requestDocumentType: 'TRANSCRIPT',
    notes: ['Gold requiredDocumentCompleteness is NEEDS_REVIEW for TRN-EDGE-POOR-01.'],
  },
  {
    id: 'APP-MISSING-LANGUAGE',
    category: 'resubmission',
    title: 'Application missing the required language certificate',
    documents: [DEGREE, VALID_TRANSCRIPT],
    expectedChecks: {
      'required-document-completeness': 'FAILED',
    },
    expectedOverall: 'FAILED',
    requiresManualReview: true,
    requiresResubmission: true,
    requestDocumentType: 'LANGUAGE_CERTIFICATE',
    notes: [],
  },
  {
    id: 'APP-MISSING-TRANSCRIPT',
    category: 'resubmission',
    title: 'Application missing the required academic transcript',
    documents: [DEGREE, VALID_LANGUAGE],
    expectedChecks: {
      'required-document-completeness': 'FAILED',
      'academic-requirements': 'NEEDS_REVIEW',
    },
    expectedOverall: 'FAILED',
    requiresManualReview: true,
    requiresResubmission: true,
    requestDocumentType: 'TRANSCRIPT',
    notes: [],
  },
  {
    id: 'APP-CORRUPT-TRANSCRIPT',
    category: 'resubmission',
    title: 'Corrupt transcript upload',
    documents: [
      DEGREE,
      {
        documentTypeCode: 'TRANSCRIPT',
        source: 'generated-corrupt',
        mimeType: 'application/pdf',
        filename: 'INV-CORRUPT-PDF-01.pdf',
        relativePath: 'invalid-documents/INV-CORRUPT-PDF-01.pdf',
      },
      VALID_LANGUAGE,
    ],
    expectedChecks: {
      'required-document-completeness': 'NEEDS_REVIEW',
    },
    expectedOverall: 'NEEDS_REVIEW',
    requiresManualReview: true,
    requiresResubmission: true,
    requestDocumentType: 'TRANSCRIPT',
    notes: [
      'If upload validation rejects the corrupt file, the scenario records that rejection instead of a stored verification report.',
    ],
  },
  {
    id: 'APP-SCANNED-TRANSCRIPT',
    category: 'resubmission',
    title: 'Scanned transcript PDF without embedded text',
    documents: [DEGREE, transcript('edge-cases/TRN-EDGE-SCANPDF-01.pdf'), VALID_LANGUAGE],
    expectedChecks: {
      'required-document-completeness': 'NEEDS_REVIEW',
    },
    expectedOverall: 'NEEDS_REVIEW',
    requiresManualReview: true,
    requiresResubmission: true,
    requestDocumentType: 'TRANSCRIPT',
    notes: ['Gold requiredDocumentCompleteness is NEEDS_REVIEW for TRN-EDGE-SCANPDF-01.'],
  },
];

export const DEGREE_CERTIFICATE_LINES = [
  'SYNTHETIC DEGREE CERTIFICATE',
  'Applicant Name: Jordan Synthetic',
  'Date of Birth: 1998-09-20',
  'Degree: Bachelor of Science in Software Engineering',
  'Institution: Synthetic University',
];
