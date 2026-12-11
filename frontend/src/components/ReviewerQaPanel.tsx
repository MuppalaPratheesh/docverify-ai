import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../lib/api';
import { askReviewerQuestion, listReviewerQuestions } from '../lib/reviewerApi';
import type { ReviewerQaLogItem } from '../types/reviewer';
import { formatDateTime } from '../utils/format';

type Props = {
  applicationId: string;
};

const SUGGESTED_QUESTIONS = [
  'Does this applicant meet the language requirement?',
  'Why was this transcript marked Needs Review?',
  'Which documents are missing?',
  'What GPA requirement applies to this programme?',
];

export function ReviewerQaPanel({ applicationId }: Props) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<ReviewerQaLogItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const res = await listReviewerQuestions(applicationId);
      setHistory(res.data.questions);
    } catch {
      // Non-fatal if history is empty or unavailable.
    }
  }, [applicationId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  async function submitQuestion(text: string) {
    const trimmed = text.trim();
    if (trimmed.length < 3) {
      setError('Enter a question of at least 3 characters.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await askReviewerQuestion(applicationId, trimmed);
      setHistory((prev) => [res.data.qa, ...prev]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to answer reviewer question');
    } finally {
      setBusy(false);
    }
  }

  function handleFormSubmit(event: FormEvent) {
    event.preventDefault();
    void submitQuestion(question);
  }

  return (
    <section className="panel" aria-label="Reviewer Grounded Q&A">
      <h2>Grounded Reviewer Q&amp;A (US-10)</h2>
      <p className="muted">
        Answers use only extracted data from this application and retrieved approved admissions
        rules. If evidence is insufficient, the system refuses to guess.
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => void submitQuestion(q)}
          >
            {q}
          </button>
        ))}
      </div>

      <form onSubmit={handleFormSubmit} style={{ marginBottom: '1rem' }}>
        <label>
          Ask a question about this application
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. Does this applicant meet the language requirement?"
            minLength={3}
            required
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Searching sources...' : 'Ask Question'}
        </button>
      </form>

      {error && <div className="alert alert-error">{error}</div>}

      {history.length === 0 ? (
        <p className="muted">No reviewer questions asked for this application yet.</p>
      ) : (
        <div>
          {history.map((item) => (
            <article
              key={item.id}
              className="card"
              style={{ padding: '0.85rem', marginBottom: '0.75rem' }}
            >
              <div>
                <strong>Q:</strong> {item.question}
              </div>
              <p style={{ margin: '0.4rem 0' }}>
                <strong>A:</strong> {item.answer}
              </p>
              {item.insufficientEvidence && (
                <div className="muted" style={{ fontSize: '0.85rem' }}>
                  Insufficient evidence — answer not guessed.
                </div>
              )}
              {item.citations.length > 0 && (
                <div style={{ marginTop: '0.4rem', fontSize: '0.85rem' }}>
                  <strong>Citations:</strong>
                  <ul>
                    {item.citations.map((c, idx) => (
                      <li key={idx}>
                        {c.sourceType === 'KNOWLEDGE_BASE'
                          ? `${c.sourceTitle} (v${c.sourceVersion}) — ${c.locationLabel}`
                          : `Application Document: ${c.documentTypeCode} (${c.originalFilename})`}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="muted" style={{ fontSize: '0.8rem', marginTop: '0.4rem' }}>
                Model: <code>{item.modelName}</code> · Prompt:{' '}
                <code>
                  {item.promptName}@{item.promptVersion}
                </code>{' '}
                · {formatDateTime(item.askedAt ?? item.createdAt ?? new Date().toISOString())}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
