import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../lib/api';
import {
  createReviewerCorrection,
  getCitedReferenceSource,
  getLatestApplicationVerification,
  listReviewerCorrections,
  recordReviewDecision,
  runApplicationVerification,
} from '../lib/reviewerApi';
import type { ApplicationDocument } from '../types/applications';
import type {
  CitedReferenceSourceDetail,
  ReviewActionItem,
  ReviewDecision,
  ReviewerApplicationDetail,
  ReviewerCorrectionItem,
  VerificationCitationItem,
  VerificationReportItem,
} from '../types/reviewer';
import { formatDateTime } from '../utils/format';

type Props = {
  application: ReviewerApplicationDetail;
  canAct: boolean;
  onApplicationUpdated: (updated: ReviewerApplicationDetail) => void;
  onPreviewDocument: (documentId: string, filename: string) => void;
};

const DECISION_LABELS: Record<ReviewDecision, string> = {
  APPROVED: 'Verified',
  NEEDS_INFORMATION: 'Needs Review',
  REJECTED: 'Rejected',
};

export function ReviewerVerificationPanel({
  application,
  canAct,
  onApplicationUpdated,
  onPreviewDocument,
}: Props) {
  const [report, setReport] = useState<VerificationReportItem | null>(null);
  const [corrections, setCorrections] = useState<ReviewerCorrectionItem[]>([]);
  const [citedSource, setCitedSource] = useState<CitedReferenceSourceDetail | null>(null);
  const [highlightedChunkId, setHighlightedChunkId] = useState<string | null>(null);

  // Correction form state
  const [fieldName, setFieldName] = useState('applicantName');
  const [originalAiValue, setOriginalAiValue] = useState('');
  const [correctedValue, setCorrectedValue] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionDocId, setCorrectionDocId] = useState('');

  // Accept / Override decision form state
  const [overrideAction, setOverrideAction] = useState<'ACCEPTED_AI' | 'OVERRIDDEN_AI'>(
    'ACCEPTED_AI',
  );
  const [overrideReason, setOverrideReason] = useState('');
  const [decision, setDecision] = useState<ReviewDecision>('APPROVED');
  const [justification, setJustification] = useState('');

  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadVerificationState = useCallback(async () => {
    try {
      const [reportRes, correctionsRes] = await Promise.all([
        getLatestApplicationVerification(application.id),
        listReviewerCorrections(application.id),
      ]);
      setReport(reportRes.data.report);
      setCorrections(correctionsRes.data.corrections);
    } catch {
      // Non-fatal if no verification report exists yet.
    }
  }, [application.id]);

  useEffect(() => {
    void loadVerificationState();
  }, [loadVerificationState]);

  async function handleRunVerification() {
    setBusy(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await runApplicationVerification(application.id);
      const created = res.data.verification;
      setReport({
        ...created,
        id: created.reportId ?? created.id,
        createdAt: created.createdAt ?? new Date().toISOString(),
      });
      setStatusMessage(
        'RAG verification completed. Review the advisory checks below and record your human decision.',
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to run RAG verification');
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenCitation(citation: VerificationCitationItem) {
    setError(null);
    try {
      const res = await getCitedReferenceSource(citation.documentId);
      setCitedSource(res.data.source);
      setHighlightedChunkId(citation.chunkId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load cited admission rule');
    }
  }

  async function handleSaveCorrection(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await createReviewerCorrection(application.id, {
        fieldName: fieldName.trim(),
        originalAiValue: originalAiValue.trim() || null,
        correctedValue: correctedValue.trim(),
        reason: correctionReason.trim(),
        documentId: correctionDocId || undefined,
        verificationReportId: report?.id,
      });
      setCorrections((prev) => [res.data.correction, ...prev]);
      setCorrectedValue('');
      setCorrectionReason('');
      setStatusMessage(
        `Correction saved for "${res.data.correction.fieldName}". Original AI value preserved.`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save field correction');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitDecision(event: FormEvent) {
    event.preventDefault();
    if (!justification.trim() || justification.trim().length < 5) {
      setError('A justification of at least 5 characters is required to record a final decision.');
      return;
    }
    if (overrideAction === 'OVERRIDDEN_AI' && overrideReason.trim().length < 5) {
      setError('An override reason of at least 5 characters is required when overriding the AI suggestion.');
      return;
    }

    setBusy(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await recordReviewDecision(application.id, {
        decision,
        comment: justification.trim(),
        verificationReportId: report?.id,
        aiSuggestedStatus: report?.overallStatus,
        overrideAction: report ? overrideAction : undefined,
        overrideReason: overrideAction === 'OVERRIDDEN_AI' ? overrideReason.trim() : undefined,
      });
      onApplicationUpdated(res.data.application);
      setJustification('');
      setOverrideReason('');
      setStatusMessage(`Final reviewer decision recorded: ${DECISION_LABELS[decision]}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to record reviewer decision');
    } finally {
      setBusy(false);
    }
  }

  const activeDocs: ApplicationDocument[] = application.documents.filter(
    (doc) => doc.status === 'ACTIVE',
  );

  return (
    <section className="panel" aria-label="AI RAG Verification Review">
      <div className="panel-header">
        <div>
          <h2>Verification and reviewer decision</h2>
          <p className="muted">
            AI verification is assistive only and never becomes the final decision automatically.
          </p>
        </div>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => void handleRunVerification()}
        >
          {busy ? 'Running...' : report ? 'Re-run RAG Verification' : 'Run RAG Verification'}
        </button>
      </div>

      {statusMessage && <div className="alert alert--success">{statusMessage}</div>}
      {error && <div className="alert alert--error">{error}</div>}

      {report ? (
        <>
          <div className="card">
            <div className="meta-row">
              <div>
                <strong>AI Suggested Status:</strong> <span>{report.overallStatus}</span>
              </div>
              <div>
                <strong>Model:</strong> <code>{report.modelName}</code>
              </div>
              <div>
                <strong>Prompt:</strong>{' '}
                <code>
                  {report.promptName}@{report.promptVersion}
                </code>
              </div>
              <div>
                <strong>Generated:</strong> {formatDateTime(report.createdAt)}
              </div>
            </div>
            <p className="muted">
              {report.advisoryNotice}
            </p>
          </div>

          {/* Side-by-side Original Documents & Extracted Fields */}
          <div className="review-split">
            <div className="card">
              <h3>Original application documents</h3>
              {activeDocs.length === 0 ? (
                <p className="muted">No active documents uploaded.</p>
              ) : (
                <ul className="plain-list">
                  {activeDocs.map((doc) => (
                    <li key={doc.id} className="plain-list__item">
                      <div>
                        <strong>{doc.documentType.name}:</strong> {doc.originalFilename}
                      </div>
                      <button
                        type="button"
                        className="btn btn--secondary"
                        onClick={() => onPreviewDocument(doc.id, doc.originalFilename)}
                      >
                        Preview
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card">
              <h3>Correct extracted field</h3>
              <p className="muted">The original extracted value is preserved after a correction.</p>
              <form className="form-grid form-grid--wide" onSubmit={(e) => void handleSaveCorrection(e)}>
                <div className="form-field">
                  <label htmlFor="correction-field">Field name</label>
                  <input
                    id="correction-field"
                    type="text"
                    value={fieldName}
                    onChange={(e) => setFieldName(e.target.value)}
                    placeholder="e.g. applicantName, cumulativeGpa, languageScore"
                    required
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="correction-document">Document (optional)</label>
                  <select
                    id="correction-document"
                    value={correctionDocId}
                    onChange={(e) => setCorrectionDocId(e.target.value)}
                  >
                    <option value="">All / Application-level</option>
                    {activeDocs.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.documentType.name} — {doc.originalFilename}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label htmlFor="correction-original">Original value (preserved)</label>
                  <input
                    id="correction-original"
                    type="text"
                    value={originalAiValue}
                    onChange={(e) => setOriginalAiValue(e.target.value)}
                    placeholder="Value extracted from the document"
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="correction-value">Corrected value</label>
                  <input
                    id="correction-value"
                    type="text"
                    value={correctedValue}
                    onChange={(e) => setCorrectedValue(e.target.value)}
                    placeholder="Reviewer-verified value"
                    required
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="correction-reason">Correction reason (required)</label>
                  <input
                    id="correction-reason"
                    type="text"
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                    placeholder="Explain why the extracted value was corrected"
                    required
                    minLength={5}
                  />
                </div>
                <button type="submit" className="btn btn--secondary" disabled={busy || !canAct}>
                  Save correction
                </button>
              </form>
            </div>
          </div>

          {/* Verification Checks & Citations */}
          <div style={{ marginBottom: '1.25rem' }}>
            <h3>Verification Checks &amp; Citations</h3>
            {report.checks.map((check) => (
              <div key={check.checkName} className="card">
                <div className="meta-row">
                  <strong>{check.checkName}</strong>
                  <span>
                    Status: <strong>{check.status}</strong>
                  </span>
                </div>
                <p>{check.explanation}</p>
                <div className="muted check-values">
                  Extracted values: <code>{JSON.stringify(check.extractedValues)}</code>
                </div>
                {check.citations.length > 0 && (
                  <div>
                    <strong>Citations:</strong>
                    <ul className="citation-list">
                      {check.citations.map((citation) => (
                        <li key={citation.chunkId}>
                          <span>
                            {citation.sourceTitle} (v{citation.sourceVersion}) —{' '}
                            {citation.locationLabel}
                          </span>
                          <button
                            type="button"
                            className="btn btn--secondary"
                            onClick={() => void handleOpenCitation(citation)}
                          >
                            Open cited rule
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Cited Admission-Rule Source Viewer */}
          {citedSource && (
            <div className="card">
              <div className="panel-header">
                <h3>
                  Cited Rule Source: {citedSource.title} (v{citedSource.version})
                </h3>
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => setCitedSource(null)}
                >
                  Close
                </button>
              </div>
              <p className="muted">
                Effective date: {formatDateTime(citedSource.effectiveDate)}
              </p>
              {citedSource.chunks.map((chunk) => (
                <div
                  key={chunk.id}
                  className={`citation-chunk${chunk.id === highlightedChunkId ? ' citation-chunk--active' : ''}`}
                >
                  <div className="muted">{chunk.locationLabel}</div>
                  <p className="citation-chunk__content">{chunk.content}</p>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="muted">
          No verification report has been run for this application yet.
        </p>
      )}

      {/* Accept or Override AI Result & Record Final Decision */}
      {canAct && (
        <div className="card">
          <h3>Record final human decision</h3>
          <form className="form-grid form-grid--wide" onSubmit={(e) => void handleSubmitDecision(e)}>
            {report && (
              <div className="choice-row">
                <label>
                  <input
                    type="radio"
                    name="overrideAction"
                    value="ACCEPTED_AI"
                    checked={overrideAction === 'ACCEPTED_AI'}
                    onChange={() => setOverrideAction('ACCEPTED_AI')}
                  />{' '}
                  Accept suggestion ({report.overallStatus})
                </label>
                <label>
                  <input
                    type="radio"
                    name="overrideAction"
                    value="OVERRIDDEN_AI"
                    checked={overrideAction === 'OVERRIDDEN_AI'}
                    onChange={() => setOverrideAction('OVERRIDDEN_AI')}
                  />{' '}
                  Override suggestion
                </label>
              </div>
            )}

            {report && overrideAction === 'OVERRIDDEN_AI' && (
              <div className="form-field">
                <label htmlFor="override-reason">Override reason (required)</label>
                <input
                  id="override-reason"
                  type="text"
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Explain why you are overriding the suggestion"
                  required
                  minLength={5}
                />
              </div>
            )}

            <div className="form-field">
              <label htmlFor="final-decision">Final decision</label>
              <select
                id="final-decision"
                value={decision}
                onChange={(e) => setDecision(e.target.value as ReviewDecision)}
              >
                <option value="APPROVED">Verified</option>
                <option value="NEEDS_INFORMATION">Needs Review</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="decision-justification">Decision justification (required)</label>
              <textarea
                id="decision-justification"
                rows={3}
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                placeholder="Provide required justification for this decision"
                required
                minLength={5}
              />
            </div>

            <button type="submit" className="btn" disabled={busy}>
              Record {DECISION_LABELS[decision]} Decision
            </button>
          </form>
        </div>
      )}

      {/* Reviewer Corrections History */}
      {corrections.length > 0 && (
        <div className="card">
          <h3>Reviewer field corrections history</h3>
          <ul>
            {corrections.map((item) => (
              <li key={item.id} style={{ marginBottom: '0.5rem' }}>
                <strong>{item.fieldName}</strong>: AI value{' '}
                <code>{item.originalAiValue ?? '(none)'}</code> → Corrected{' '}
                <code>{item.correctedValue}</code> — {item.reason} ({item.reviewer.name},{' '}
                {formatDateTime(item.createdAt)})
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Decision Audit History */}
      {application.reviewActions.length > 0 && (
        <div className="card" style={{ padding: '1rem' }}>
          <h3>Decision History</h3>
          <ul>
            {application.reviewActions.map((action: ReviewActionItem) => (
              <li key={action.id} style={{ marginBottom: '0.5rem' }}>
                <strong>{DECISION_LABELS[action.decision]}</strong> by {action.reviewer.name} on{' '}
                {formatDateTime(action.createdAt)}
                {action.overrideAction && (
                  <span>
                    {' '}
                    [{action.overrideAction === 'OVERRIDDEN_AI' ? 'Overrode AI' : 'Accepted AI'}]
                  </span>
                )}
                {action.overrideReason && <div>Override reason: {action.overrideReason}</div>}
                {action.comment && <div>Justification: {action.comment}</div>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
