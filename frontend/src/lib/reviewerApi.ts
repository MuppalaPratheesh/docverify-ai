import { apiRequest } from './api';
import type {
  CitedReferenceSourceDetail,
  ReviewDecision,
  ReviewerApplicationDetail,
  ReviewerApplicationSummary,
  ReviewerCorrectionItem,
  ReviewerDashboardData,
  ReviewerQaLogItem,
  ReviewActionItem,
  VerificationReportItem,
} from '../types/reviewer';
import type { DocumentRequestItem } from '../types/applications';

type DashboardResponse = {
  success: true;
  data: ReviewerDashboardData;
};

type ListResponse = {
  success: true;
  data: { applications: ReviewerApplicationSummary[] };
};

type DetailResponse = {
  success: true;
  data: { application: ReviewerApplicationDetail };
};

type DecisionResponse = {
  success: true;
  data: {
    reviewAction: ReviewActionItem;
    application: ReviewerApplicationDetail;
  };
};

type RequestResponse = {
  success: true;
  data: {
    request: DocumentRequestItem;
    application: ReviewerApplicationDetail;
  };
};

export function getReviewerDashboard() {
  return apiRequest<DashboardResponse>('/reviewer/dashboard');
}

export function listReviewerApplications(params?: { status?: string; q?: string }) {
  const search = new URLSearchParams();
  if (params?.status) {
    search.set('status', params.status);
  }
  if (params?.q) {
    search.set('q', params.q);
  }
  const query = search.toString();
  return apiRequest<ListResponse>(`/reviewer/applications${query ? `?${query}` : ''}`);
}

export function getReviewerApplication(id: string) {
  return apiRequest<DetailResponse>(`/reviewer/applications/${id}`);
}

export function updateReviewerNotes(id: string, reviewerNotes: string | null) {
  return apiRequest<DetailResponse>(`/reviewer/applications/${id}/notes`, {
    method: 'PATCH',
    body: { reviewerNotes },
  });
}

export function recordReviewDecision(
  id: string,
  payload: {
    decision: ReviewDecision;
    comment?: string;
    verificationReportId?: string;
    aiSuggestedStatus?: string;
    overrideAction?: 'ACCEPTED_AI' | 'OVERRIDDEN_AI';
    overrideReason?: string;
  },
) {
  return apiRequest<DecisionResponse>(`/reviewer/applications/${id}/decisions`, {
    method: 'POST',
    body: payload,
  });
}

export function createReviewerDocumentRequest(
  id: string,
  payload: { documentTypeId: string; message: string },
) {
  return apiRequest<RequestResponse>(`/reviewer/applications/${id}/requests`, {
    method: 'POST',
    body: payload,
  });
}

export function runApplicationVerification(id: string) {
  return apiRequest<{
    success: true;
    data: { verification: VerificationReportItem & { reportId: string } };
  }>(`/reviewer/applications/${id}/verify`, { method: 'POST' });
}

export function getLatestApplicationVerification(id: string) {
  return apiRequest<{ success: true; data: { report: VerificationReportItem | null } }>(
    `/reviewer/applications/${id}/verification`,
  );
}

export function listReviewerCorrections(id: string) {
  return apiRequest<{ success: true; data: { corrections: ReviewerCorrectionItem[] } }>(
    `/reviewer/applications/${id}/corrections`,
  );
}

export function createReviewerCorrection(
  id: string,
  payload: {
    fieldName: string;
    originalAiValue?: string | null;
    correctedValue: string;
    reason: string;
    documentId?: string;
    verificationReportId?: string;
  },
) {
  return apiRequest<{ success: true; data: { correction: ReviewerCorrectionItem } }>(
    `/reviewer/applications/${id}/corrections`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function getCitedReferenceSource(referenceSourceId: string) {
  return apiRequest<{ success: true; data: { source: CitedReferenceSourceDetail } }>(
    `/reviewer/reference-sources/${referenceSourceId}`,
  );
}

export function listReviewerQuestions(applicationId: string) {
  return apiRequest<{ success: true; data: { questions: ReviewerQaLogItem[] } }>(
    `/reviewer/applications/${applicationId}/questions`,
  );
}

export function askReviewerQuestion(applicationId: string, question: string) {
  return apiRequest<{ success: true; data: { qa: ReviewerQaLogItem } }>(
    `/reviewer/applications/${applicationId}/questions`,
    {
      method: 'POST',
      body: { question },
    },
  );
}
