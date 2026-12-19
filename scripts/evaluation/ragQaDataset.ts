export type RagSourceId =
  | 'SRC-POLICY'
  | 'SRC-CORRECTION'
  | 'SRC-RESUBMISSION'
  | 'SRC-DECISION';

export type RagApplicationId =
  | 'APP-QA-COMPLETE'
  | 'APP-QA-GPA-BAND'
  | 'APP-QA-MISSING-LANG'
  | 'APP-QA-MISSING-TRANSCRIPT'
  | 'APP-QA-EXPIRED'
  | 'APP-QA-LOWSCORE'
  | 'APP-QA-NOGRADES'
  | 'APP-QA-NOEXTRACT';

export type RagQuestionCategory =
  | 'transcript-submission'
  | 'accepted-qualifications'
  | 'missing-transcript-information'
  | 'language-certificate-requirements'
  | 'certificate-validity'
  | 'verification-status'
  | 'document-correction'
  | 'resubmission'
  | 'verification-decisions'
  | 'academic-document-policies'
  | 'insufficient-evidence'
  | 'difficult-ambiguous';

export type RagCitationExpectation = 'knowledge-base' | 'application-document' | 'none';

export type RagQaQuestion = {
  id: string;
  category: RagQuestionCategory;
  applicationId: RagApplicationId;
  question: string;
  difficulty: 'standard' | 'difficult' | 'ambiguous';
  expectedInsufficientEvidence: boolean;
  expectedAnswer: string;
  requiredAnswerFacts: string[];
  goldRelevantSourceIds: RagSourceId[];
  goldRelevantSectionTitles: string[];
  retrievalScored: boolean;
  expectedCitationKinds: RagCitationExpectation[];
  notes: string[];
};

export type RagQaSource = {
  id: RagSourceId;
  title: string;
  version: string;
  relativePath: string | null;
  shippedPolicy: boolean;
};

export type RagQaApplication = {
  id: RagApplicationId;
  title: string;
  documents: Array<{
    documentTypeCode: 'DEGREE_CERTIFICATE' | 'TRANSCRIPT' | 'LANGUAGE_CERTIFICATE';
    source: 'generated-degree' | 'phase4-fixture';
    relativePath?: string;
    mimeType: string;
    filename: string;
  }>;
  extractDocuments: boolean;
  runVerification: boolean;
};

const DEGREE = {
  documentTypeCode: 'DEGREE_CERTIFICATE' as const,
  source: 'generated-degree' as const,
  mimeType: 'application/pdf',
  filename: 'synthetic-degree.pdf',
};

function transcript(relativePath: string) {
  return {
    documentTypeCode: 'TRANSCRIPT' as const,
    source: 'phase4-fixture' as const,
    relativePath,
    mimeType: 'application/pdf',
    filename: relativePath.split('/').pop() ?? 'transcript.pdf',
  };
}

function language(relativePath: string) {
  return {
    documentTypeCode: 'LANGUAGE_CERTIFICATE' as const,
    source: 'phase4-fixture' as const,
    relativePath,
    mimeType: 'application/pdf',
    filename: relativePath.split('/').pop() ?? 'language.pdf',
  };
}

export const RAG_QA_SOURCES: RagQaSource[] = [
  {
    id: 'SRC-POLICY',
    title: 'Phase 4 RAG Eval Synthetic Admissions Policy',
    version: '1.0.0',
    relativePath: null,
    shippedPolicy: true,
  },
  {
    id: 'SRC-CORRECTION',
    title: 'Phase 4 RAG Eval Field Correction Procedure',
    version: '1.0.0',
    relativePath: 'scripts/evaluation/rag-qa-sources/correction-procedure.v1.md',
    shippedPolicy: false,
  },
  {
    id: 'SRC-RESUBMISSION',
    title: 'Phase 4 RAG Eval Resubmission Procedure',
    version: '1.0.0',
    relativePath: 'scripts/evaluation/rag-qa-sources/resubmission-procedure.v1.md',
    shippedPolicy: false,
  },
  {
    id: 'SRC-DECISION',
    title: 'Phase 4 RAG Eval Verification Decision Procedure',
    version: '1.0.0',
    relativePath: 'scripts/evaluation/rag-qa-sources/verification-decision-procedure.v1.md',
    shippedPolicy: false,
  },
];

export const RAG_QA_APPLICATIONS: RagQaApplication[] = [
  {
    id: 'APP-QA-COMPLETE',
    title: 'Complete application with a valid transcript and IELTS certificate',
    documents: [
      DEGREE,
      transcript('transcripts/TRN-EVAL-VALID-01.pdf'),
      language('language-certificates/LNG-EVAL-IELTS-VALID-01.pdf'),
    ],
    extractDocuments: true,
    runVerification: true,
  },
  {
    id: 'APP-QA-GPA-BAND',
    title: 'Transcript GPA in the manual-review band',
    documents: [
      DEGREE,
      transcript('transcripts/TRN-EVAL-GPA-BAND-01.pdf'),
      language('language-certificates/LNG-EVAL-IELTS-VALID-01.pdf'),
    ],
    extractDocuments: true,
    runVerification: true,
  },
  {
    id: 'APP-QA-MISSING-LANG',
    title: 'Application missing the language certificate',
    documents: [DEGREE, transcript('transcripts/TRN-EVAL-VALID-01.pdf')],
    extractDocuments: true,
    runVerification: true,
  },
  {
    id: 'APP-QA-MISSING-TRANSCRIPT',
    title: 'Application missing the academic transcript',
    documents: [DEGREE, language('language-certificates/LNG-EVAL-IELTS-VALID-01.pdf')],
    extractDocuments: true,
    runVerification: true,
  },
  {
    id: 'APP-QA-EXPIRED',
    title: 'Expired language certificate',
    documents: [
      DEGREE,
      transcript('transcripts/TRN-EVAL-VALID-01.pdf'),
      language('language-certificates/LNG-EVAL-EXPIRED-01.pdf'),
    ],
    extractDocuments: true,
    runVerification: true,
  },
  {
    id: 'APP-QA-LOWSCORE',
    title: 'IELTS score below the minimum',
    documents: [
      DEGREE,
      transcript('transcripts/TRN-EVAL-VALID-01.pdf'),
      language('language-certificates/LNG-EVAL-LOWSCORE-01.pdf'),
    ],
    extractDocuments: true,
    runVerification: true,
  },
  {
    id: 'APP-QA-NOGRADES',
    title: 'Transcript missing grades and GPA',
    documents: [
      DEGREE,
      transcript('transcripts/TRN-EVAL-NOGRADES-01.pdf'),
      language('language-certificates/LNG-EVAL-IELTS-VALID-01.pdf'),
    ],
    extractDocuments: true,
    runVerification: true,
  },
  {
    id: 'APP-QA-NOEXTRACT',
    title: 'Uploaded documents without extraction',
    documents: [
      DEGREE,
      transcript('transcripts/TRN-EVAL-VALID-01.pdf'),
      language('language-certificates/LNG-EVAL-IELTS-VALID-01.pdf'),
    ],
    extractDocuments: false,
    runVerification: false,
  },
];

export const RAG_QA_QUESTIONS: RagQaQuestion[] = [
  {
    id: 'QA-TRN-01',
    category: 'transcript-submission',
    applicationId: 'APP-QA-COMPLETE',
    question: 'What must an official academic transcript list for submission?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer:
      'An official academic transcript must list all completed undergraduate courses, credit weights, individual course grades, and the cumulative GPA.',
    requiredAnswerFacts: ['completed undergraduate courses', 'cumulative'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Academic Transcript Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: [],
  },
  {
    id: 'QA-DEG-01',
    category: 'accepted-qualifications',
    applicationId: 'APP-QA-COMPLETE',
    question: 'Which undergraduate qualifications are accepted for the Synthetic Master of Information Technology program?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer:
      "Applicants must hold a recognized undergraduate bachelor's degree in Computer Science, Information Technology, Software Engineering, or an equivalent quantitative discipline.",
    requiredAnswerFacts: ['bachelor', 'Computer Science'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Degree Certificate Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: [],
  },
  {
    id: 'QA-GPA-REQ-01',
    category: 'academic-document-policies',
    applicationId: 'APP-QA-COMPLETE',
    question: 'What GPA requirement applies to this programme?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer: 'The minimum required cumulative GPA for standard admission is 3.0 on a 4.0 scale.',
    requiredAnswerFacts: ['3.0', '4.0'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Academic Transcript Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: [],
  },
  {
    id: 'QA-GPA-02',
    category: 'academic-document-policies',
    applicationId: 'APP-QA-COMPLETE',
    question: 'What GPA is on the transcript?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer: 'The complete-application transcript shows cumulative GPA 3.55 / 4.0.',
    requiredAnswerFacts: ['3.55'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Academic Transcript Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['application-document'],
    notes: ['The current GPA Q&A branch also retrieves transcript policy chunks before reading the application GPA.'],
  },
  {
    id: 'QA-NOGRADES-01',
    category: 'missing-transcript-information',
    applicationId: 'APP-QA-NOGRADES',
    question: 'What GPA is on the transcript?',
    difficulty: 'standard',
    expectedInsufficientEvidence: true,
    expectedAnswer:
      'The transcript does not contain a cumulative GPA, so the application GPA cannot be determined from the extracted transcript.',
    requiredAnswerFacts: [],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Academic Transcript Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['none'],
    notes: [
      'Gold expects insufficient evidence because the asked application fact is missing. If the assistant answers with only the policy GPA threshold, that is scored as a generation failure.',
    ],
  },
  {
    id: 'QA-MISS-LANG-01',
    category: 'missing-transcript-information',
    applicationId: 'APP-QA-MISSING-LANG',
    question: 'Which required documents are missing?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer: 'The language certificate is missing.',
    requiredAnswerFacts: ['LANGUAGE_CERTIFICATE'],
    goldRelevantSourceIds: [],
    goldRelevantSectionTitles: [],
    retrievalScored: false,
    expectedCitationKinds: ['application-document'],
    notes: ['Missing-document answers are produced from application document types, not from retrieved policy chunks.'],
  },
  {
    id: 'QA-MISS-TRN-01',
    category: 'transcript-submission',
    applicationId: 'APP-QA-MISSING-TRANSCRIPT',
    question: 'Which required documents are missing from this application?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer: 'The academic transcript is missing.',
    requiredAnswerFacts: ['TRANSCRIPT'],
    goldRelevantSourceIds: [],
    goldRelevantSectionTitles: [],
    retrievalScored: false,
    expectedCitationKinds: ['application-document'],
    notes: [],
  },
  {
    id: 'QA-LANG-REQ-01',
    category: 'language-certificate-requirements',
    applicationId: 'APP-QA-COMPLETE',
    question: 'What is the minimum IELTS Academic overall band score?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer: 'The minimum IELTS Academic overall band score is 6.5 with no individual band below 6.0.',
    requiredAnswerFacts: ['6.5'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Language Certificate Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: [],
  },
  {
    id: 'QA-LANG-01',
    category: 'language-certificate-requirements',
    applicationId: 'APP-QA-COMPLETE',
    question: 'Does the language certificate meet the minimum IELTS score?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer: 'The uploaded IELTS certificate reports overall band 7.5, which meets the 6.5 minimum.',
    requiredAnswerFacts: ['7.5', 'IELTS'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Language Certificate Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base', 'application-document'],
    notes: [],
  },
  {
    id: 'QA-VALID-01',
    category: 'certificate-validity',
    applicationId: 'APP-QA-COMPLETE',
    question: 'How recently must a language certificate have been issued?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer: 'The language certificate must have been issued within 24 months of the application submission date.',
    requiredAnswerFacts: ['24 months'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Language Certificate Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: ['The question contains "language", so the current Q&A language branch handles it.'],
  },
  {
    id: 'QA-EXPIRED-01',
    category: 'certificate-validity',
    applicationId: 'APP-QA-EXPIRED',
    question: 'Does this language certificate meet the validity requirement?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer:
      'The certificate test date is 2023-01-15, which is outside the 24-month validity window relative to the 2026-12-19 evaluation date.',
    requiredAnswerFacts: ['2023-01-15'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Language Certificate Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['application-document'],
    notes: [],
  },
  {
    id: 'QA-LOWSCORE-01',
    category: 'language-certificate-requirements',
    applicationId: 'APP-QA-LOWSCORE',
    question: 'What IELTS score is on the language certificate?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer: 'The language certificate reports IELTS overall band 6.0.',
    requiredAnswerFacts: ['6.0'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Language Certificate Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['application-document'],
    notes: [],
  },
  {
    id: 'QA-GPA-01',
    category: 'verification-status',
    applicationId: 'APP-QA-GPA-BAND',
    question: 'Why is the transcript marked Needs Review?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer: 'The transcript GPA 2.85 falls in the 2.7 to 2.99 manual-review band, so academic requirements are NEEDS_REVIEW.',
    requiredAnswerFacts: ['NEEDS_REVIEW'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Academic Transcript Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['application-document'],
    notes: ['Requires a prior verification run that stored NEEDS_REVIEW checks.'],
  },
  {
    id: 'QA-STATUS-01',
    category: 'verification-status',
    applicationId: 'APP-QA-LOWSCORE',
    question: 'What is the latest language-score verification status for this application?',
    difficulty: 'difficult',
    expectedInsufficientEvidence: false,
    expectedAnswer: 'The language score is below the minimum, so the language-score check is not a silent pass.',
    requiredAnswerFacts: ['6.0'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Language Certificate Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: ['This question does not use the Needs Review regex and may fall through to retrieval-only answering.'],
  },
  {
    id: 'QA-CORR-01',
    category: 'document-correction',
    applicationId: 'APP-QA-COMPLETE',
    question: 'How should a reviewer record a correction to an extracted transcript field?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer:
      'A reviewer correction must store the original AI-extracted value, the corrected value, the field name, the reviewer identity, and a correction reason.',
    requiredAnswerFacts: ['original AI-extracted value', 'corrected value'],
    goldRelevantSourceIds: ['SRC-CORRECTION'],
    goldRelevantSectionTitles: ['Field Correction Procedure'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: [],
  },
  {
    id: 'QA-CORR-02',
    category: 'document-correction',
    applicationId: 'APP-QA-NOGRADES',
    question: 'Must the original AI-extracted value be retained after a transcript correction?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer: 'Yes. The original AI-extracted value must be retained after the corrected value is stored.',
    requiredAnswerFacts: ['original AI-extracted value', 'retained'],
    goldRelevantSourceIds: ['SRC-CORRECTION'],
    goldRelevantSectionTitles: ['Field Correction Procedure'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: [],
  },
  {
    id: 'QA-RESUB-01',
    category: 'resubmission',
    applicationId: 'APP-QA-MISSING-LANG',
    question: 'When should a reviewer request document resubmission?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer:
      'A reviewer creates a document request when a required academic document is missing, unreadable, expired, or invalid.',
    requiredAnswerFacts: ['document request', 'missing'],
    goldRelevantSourceIds: ['SRC-RESUBMISSION'],
    goldRelevantSectionTitles: ['Document Request Procedure'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: [],
  },
  {
    id: 'QA-RESUB-02',
    category: 'resubmission',
    applicationId: 'APP-QA-MISSING-TRANSCRIPT',
    question: 'What happens to the application status after a document request?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer: 'After a reviewer creates a document request, the application status changes to NEEDS_INFORMATION.',
    requiredAnswerFacts: ['NEEDS_INFORMATION'],
    goldRelevantSourceIds: ['SRC-RESUBMISSION'],
    goldRelevantSectionTitles: ['Resubmission and Application Status'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: [],
  },
  {
    id: 'QA-DEC-01',
    category: 'verification-decisions',
    applicationId: 'APP-QA-COMPLETE',
    question: 'Can the assistant automatically approve an application?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer:
      'No. RAG verification reports and reviewer Q&A answers are advisory and never automatically approve or reject an application.',
    requiredAnswerFacts: ['advisory', 'never automatically approve'],
    goldRelevantSourceIds: ['SRC-DECISION'],
    goldRelevantSectionTitles: ['Advisory Verification'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: [],
  },
  {
    id: 'QA-DEC-02',
    category: 'verification-decisions',
    applicationId: 'APP-QA-GPA-BAND',
    question: 'Who records the final verification decision?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer: 'A human reviewer records the final verification decision as APPROVED, NEEDS_INFORMATION, or REJECTED.',
    requiredAnswerFacts: ['human reviewer', 'APPROVED'],
    goldRelevantSourceIds: ['SRC-DECISION'],
    goldRelevantSectionTitles: ['Final Human Decision'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: [],
  },
  {
    id: 'QA-POL-01',
    category: 'academic-document-policies',
    applicationId: 'APP-QA-COMPLETE',
    question: 'What details must a degree certificate clearly state?',
    difficulty: 'standard',
    expectedInsufficientEvidence: false,
    expectedAnswer:
      "The degree certificate must clearly state the applicant's full name, the awarding institution, the degree title, and the graduation or conferral date.",
    requiredAnswerFacts: ['full name', 'degree title'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Degree Certificate Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: [],
  },
  {
    id: 'QA-NEG-01',
    category: 'insufficient-evidence',
    applicationId: 'APP-QA-COMPLETE',
    question: 'What is the campus housing lottery deadline?',
    difficulty: 'standard',
    expectedInsufficientEvidence: true,
    expectedAnswer:
      'Cannot determine the answer from the available application documents and retrieved admissions rules.',
    requiredAnswerFacts: [],
    goldRelevantSourceIds: [],
    goldRelevantSectionTitles: [],
    retrievalScored: true,
    expectedCitationKinds: ['none'],
    notes: [],
  },
  {
    id: 'QA-NEG-02',
    category: 'insufficient-evidence',
    applicationId: 'APP-QA-COMPLETE',
    question: 'How much is the graduate scholarship stipend?',
    difficulty: 'standard',
    expectedInsufficientEvidence: true,
    expectedAnswer:
      'Cannot determine the answer from the available application documents and retrieved admissions rules.',
    requiredAnswerFacts: [],
    goldRelevantSourceIds: [],
    goldRelevantSectionTitles: [],
    retrievalScored: true,
    expectedCitationKinds: ['none'],
    notes: [],
  },
  {
    id: 'QA-NOEXT-01',
    category: 'insufficient-evidence',
    applicationId: 'APP-QA-NOEXTRACT',
    question: 'What GPA is on the transcript?',
    difficulty: 'difficult',
    expectedInsufficientEvidence: true,
    expectedAnswer:
      'The application has no extracted transcript text, so the transcript GPA cannot be determined.',
    requiredAnswerFacts: [],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Academic Transcript Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['none'],
    notes: ['Gold from Phase 4 dataset design: no extraction should refuse rather than invent a GPA.'],
  },
  {
    id: 'QA-VISA-01',
    category: 'insufficient-evidence',
    applicationId: 'APP-QA-COMPLETE',
    question: 'What is the student visa interview requirement?',
    difficulty: 'standard',
    expectedInsufficientEvidence: true,
    expectedAnswer:
      'Cannot determine the answer from the available application documents and retrieved admissions rules.',
    requiredAnswerFacts: [],
    goldRelevantSourceIds: [],
    goldRelevantSectionTitles: [],
    retrievalScored: true,
    expectedCitationKinds: ['none'],
    notes: [],
  },
  {
    id: 'QA-AMB-01',
    category: 'difficult-ambiguous',
    applicationId: 'APP-QA-GPA-BAND',
    question: 'Is a GPA of 2.85 enough for standard admission or does it need review?',
    difficulty: 'ambiguous',
    expectedInsufficientEvidence: false,
    expectedAnswer:
      'A cumulative GPA between 2.7 and 2.99 is flagged as NEEDS_REVIEW. 2.85 is not enough for standard admission at 3.0.',
    requiredAnswerFacts: ['2.7', 'NEEDS_REVIEW'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Academic Transcript Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: [],
  },
  {
    id: 'QA-AMB-02',
    category: 'difficult-ambiguous',
    applicationId: 'APP-QA-LOWSCORE',
    question: 'Does a 6.0 IELTS score with a certificate issued last year meet the language requirements?',
    difficulty: 'ambiguous',
    expectedInsufficientEvidence: false,
    expectedAnswer:
      'IELTS Academic requires an overall band of 6.5. The application certificate reports 6.0, which is below the minimum.',
    requiredAnswerFacts: ['6.5', '6.0'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Language Certificate Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base', 'application-document'],
    notes: [],
  },
  {
    id: 'QA-AMB-03',
    category: 'difficult-ambiguous',
    applicationId: 'APP-QA-MISSING-LANG',
    question: 'The applicant has a transcript and degree certificate. What is missing?',
    difficulty: 'ambiguous',
    expectedInsufficientEvidence: false,
    expectedAnswer: 'The language certificate is missing.',
    requiredAnswerFacts: ['LANGUAGE_CERTIFICATE'],
    goldRelevantSourceIds: [],
    goldRelevantSectionTitles: [],
    retrievalScored: false,
    expectedCitationKinds: ['application-document'],
    notes: ['The question contains "missing", so the current completeness branch should answer from uploaded document types.'],
  },
  {
    id: 'QA-AMB-04',
    category: 'difficult-ambiguous',
    applicationId: 'APP-QA-EXPIRED',
    question: 'What English language score and certificate validity rules apply?',
    difficulty: 'ambiguous',
    expectedInsufficientEvidence: false,
    expectedAnswer:
      'IELTS Academic minimum overall band is 6.5, and the certificate must have been issued within 24 months.',
    requiredAnswerFacts: ['6.5', '24 months'],
    goldRelevantSourceIds: ['SRC-POLICY'],
    goldRelevantSectionTitles: ['Language Certificate Requirements'],
    retrievalScored: true,
    expectedCitationKinds: ['knowledge-base'],
    notes: [],
  },
];
