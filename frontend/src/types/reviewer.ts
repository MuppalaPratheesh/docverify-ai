import type {
  ApplicationDetail,
  ApplicationDocument,
  ApplicationStatus,
  DocumentRequestItem,
  DocumentTypeSummary,
} from './applications';

export type ReviewDecision = 'APPROVED' | 'NEEDS_INFORMATION' | 'REJECTED';

export type ReviewActionItem = {
  id: string;
  applicationId: string;
  reviewerId: string;
  decision: ReviewDecision;
  comment?: string | null;
  verificationReportId?: string | null;
  aiSuggestedStatus?: string | null;
  overrideAction?: 'ACCEPTED_AI' | 'OVERRIDDEN_AI' | null;
  overrideReason?: string | null;
  createdAt: string;
  reviewer: {
    id: string;
    name: string;
    email: string;
  };
};

export type VerificationCheckStatus = 'PASSED' | 'FAILED' | 'NEEDS_REVIEW' | 'UNKNOWN';

export type VerificationCitationItem = {
  chunkId: string;
  documentId: string;
  sourceTitle: string;
  sourceVersion: string;
  effectiveDate: string;
  pageNumber: number | null;
  sectionTitle: string | null;
  locationLabel: string;
  excerpt: string;
  score: number;
};

export type VerificationCheckItem = {
  checkName: string;
  status: VerificationCheckStatus;
  explanation: string;
  extractedValues: Record<string, unknown>;
  citations: VerificationCitationItem[];
  sourceDocumentReferences: Array<{
    documentId: string;
    documentTypeCode: string;
    originalFilename: string;
    extractionStatus: string | null;
  }>;
  modelName: string;
  promptName: string;
  promptVersion: string;
};

export type VerificationReportItem = {
  id: string;
  applicationId: string;
  overallStatus: VerificationCheckStatus;
  advisoryNotice: string;
  authenticityClaimed: boolean;
  autoDecisionApplied: boolean;
  modelName: string;
  promptName: string;
  promptVersion: string;
  checks: VerificationCheckItem[];
  createdAt: string;
};

export type ReviewerCorrectionItem = {
  id: string;
  applicationId: string;
  verificationReportId?: string | null;
  documentId?: string | null;
  fieldName: string;
  originalAiValue?: string | null;
  correctedValue: string;
  reason: string;
  createdAt: string;
  reviewer: {
    id: string;
    name: string;
    email: string;
  };
};

export type CitedReferenceSourceDetail = {
  id: string;
  title: string;
  version: string;
  effectiveDate: string;
  sourceDescription?: string | null;
  chunks: Array<{
    id: string;
    chunkIndex: number;
    pageNumber: number | null;
    sectionTitle: string | null;
    locationLabel: string;
    content: string;
  }>;
};

export type QaCitationItem =
  | {
      sourceType: 'KNOWLEDGE_BASE';
      chunkId: string;
      documentId: string;
      sourceTitle: string;
      sourceVersion: string;
      locationLabel: string;
      excerpt: string;
      score: number;
    }
  | {
      sourceType: 'APPLICATION_DOCUMENT';
      documentId: string;
      documentTypeCode: string;
      originalFilename: string;
      excerpt: string;
    };

export type ReviewerQaLogItem = {
  id: string;
  applicationId: string;
  question: string;
  answer: string;
  insufficientEvidence: boolean;
  retrievedSourceIds: string[];
  citations: QaCitationItem[];
  modelName: string;
  promptName: string;
  promptVersion: string;
  createdAt?: string;
  askedAt?: string;
  reviewer?: {
    id: string;
    name: string;
    email: string;
  };
};

export type ReviewerApplicationSummary = {
  id: string;
  applicationNumber: string;
  applicantId: string;
  status: Exclude<ApplicationStatus, 'DRAFT'>;
  notes?: string | null;
  reviewerNotes?: string | null;
  createdAt: string;
  updatedAt: string;
  applicant: {
    id: string;
    name: string;
    email: string;
  };
  documents: Array<
    Pick<ApplicationDocument, 'id' | 'status' | 'documentTypeId' | 'originalFilename' | 'mimeType'> & {
      documentType: DocumentTypeSummary;
    }
  >;
  _count?: {
    documents: number;
    documentRequests: number;
    reviewActions: number;
  };
};

export type ReviewerApplicationDetail = Omit<ApplicationDetail, 'documents' | 'documentRequests'> & {
  reviewerNotes?: string | null;
  applicant: {
    id: string;
    name: string;
    email: string;
    createdAt?: string;
  };
  documents: ApplicationDocument[];
  documentRequests: DocumentRequestItem[];
  reviewActions: ReviewActionItem[];
};

export type ReviewerDashboardData = {
  counts: {
    SUBMITTED: number;
    UNDER_REVIEW: number;
    NEEDS_INFORMATION: number;
    COMPLETED: number;
    total: number;
  };
  openRequests: number;
  recentDecisions: Array<
    ReviewActionItem & {
      application: {
        id: string;
        applicationNumber: string;
        status: ApplicationStatus;
        applicant: {
          id: string;
          name: string;
          email: string;
        };
      };
    }
  >;
};
