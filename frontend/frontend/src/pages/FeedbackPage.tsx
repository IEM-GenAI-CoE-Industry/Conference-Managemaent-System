import { useCallback, useEffect, useState } from 'react';
import api, { getApiErrorMessage } from '../api';

type Conference = { id: number; name: string };
type Session = { id: number; conference_id: number; title: string };
type Feedback = {
  id: number;
  session_id: number;
  rating: number;
  comments?: string | null;
  created_at: string;
};
type FeedbackSummary = {
  overall_avg_rating: number;
  per_session: Array<{
    session_id: number;
    avg_rating: number;
    total_responses: number;
  }>;
};

export default function FeedbackPage() {
  const [sessionId, setSessionId] = useState('');
  const [conferenceId, setConferenceId] = useState(localStorage.getItem('selected_conference_id') || '');
  const [conferences, setConferences] = useState<Conference[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [rating, setRating] = useState(5);
  const [comments, setComments] = useState('');
  const [feedbackList, setFeedbackList] = useState<Feedback[]>([]);
  const [summary, setSummary] = useState<FeedbackSummary | null>(null);
  const [error, setError] = useState('');
  const [sessionError, setSessionError] = useState('');
  const [summaryError, setSummaryError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadingConferences, setLoadingConferences] = useState(true);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const role = localStorage.getItem('role');

  useEffect(() => {
    let active = true;

    async function loadConferences() {
      try {
        const response = await api.get('/conferences/');
        if (!active) return;

        const list: Conference[] = Array.isArray(response.data)
          ? response.data
          : [];
        setConferences(list);

        const savedId = localStorage.getItem('selected_conference_id');
        const selected = list.find((item) => String(item.id) === savedId) || list[0];
        const selectedId = selected ? String(selected.id) : '';
        setConferenceId(selectedId);
        if (selectedId) {
          localStorage.setItem('selected_conference_id', selectedId);
        } else {
          localStorage.removeItem('selected_conference_id');
          setLoading(false);
          setLoadingSessions(false);
        }
      } catch (caughtError) {
        if (active) {
          setError(getApiErrorMessage(caughtError, 'Unable to load conferences.'));
          setLoading(false);
          setLoadingSessions(false);
        }
      } finally {
        if (active) setLoadingConferences(false);
      }
    }

    void loadConferences();
    return () => {
      active = false;
    };
  }, []);

  const loadSessions = useCallback(async (
    selectedConferenceId: string,
    isCurrent: () => boolean = () => true
  ) => {
    try {
      const response = await api.get(
        `/conferences/${selectedConferenceId}/agenda`
      );
      if (!isCurrent()) return;
      const rows: Session[] = Array.isArray(response.data?.sessions)
        ? response.data.sessions
        : [];
      setSessions(rows);
    } catch (caughtError) {
      if (!isCurrent()) return;
      setSessions([]);
      setSessionError(getApiErrorMessage(caughtError, 'Unable to load sessions.'));
    } finally {
      if (isCurrent()) setLoadingSessions(false);
    }
  }, []);

  const loadFeedback = useCallback(async (
    selectedConferenceId: string,
    isCurrent: () => boolean = () => true
  ) => {
    try {
      const response = await api.get('/feedback/', {
        params: { conference_id: Number(selectedConferenceId) },
      });
      if (!isCurrent()) return;
      setFeedbackList(Array.isArray(response.data) ? response.data : []);

      if (role === 'organizer') {
        try {
          const summaryResponse = await api.get('/feedback/summary', {
            params: { conference_id: Number(selectedConferenceId) },
          });
          if (!isCurrent()) return;
          setSummary(summaryResponse.data);
        } catch (caughtError) {
          if (!isCurrent()) return;
          setSummary(null);
          setSummaryError(
            getApiErrorMessage(caughtError, 'Organizer summary is unavailable.')
          );
        }
      } else {
        setSummary(null);
      }
    } catch (caughtError) {
      if (!isCurrent()) return;
      setFeedbackList([]);
      setSummary(null);
      setError(getApiErrorMessage(caughtError, 'Failed to load feedback.'));
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    if (!conferenceId) return;
    let active = true;
    void loadSessions(conferenceId, () => active);
    void loadFeedback(conferenceId, () => active);
    return () => {
      active = false;
    };
  }, [conferenceId, loadFeedback, loadSessions]);

  function selectConference(value: string) {
    setConferenceId(value);
    setLoading(true);
    setLoadingSessions(true);
    setSessionId('');
    setSessions([]);
    setFeedbackList([]);
    setSummary(null);
    setError('');
    setSummaryError('');
    setSessionError('');
    setSuccess('');
    if (value) {
      localStorage.setItem('selected_conference_id', value);
    } else {
      localStorage.removeItem('selected_conference_id');
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(''); setSuccess('');
    setSubmitting(true);
    try {
      await api.post('/feedback/', { session_id: Number(sessionId), rating, comments });
      setSuccess('Feedback submitted!');
      setComments('');
      await loadFeedback(conferenceId);
    } catch (caughtError) {
      setError(getApiErrorMessage(caughtError, 'Failed to submit feedback.'));
    } finally {
      setSubmitting(false);
    }
  }

  const sessionTitle = (id: number) =>
    sessions.find((session) => session.id === id)?.title || `Session #${id}`;

  function refreshFeedback() {
    setLoading(true);
    setError('');
    void loadFeedback(conferenceId);
  }

  return (
    <div style={styles.page}>
      <h1 style={styles.title}>Participant Feedback</h1>

      <div style={styles.card}>
        <h2 style={styles.sectionTitle}>Submit Feedback</h2>
        {error && <div style={styles.error}>{error}</div>}
        {sessionError && <div role="alert" style={styles.error}>{sessionError}</div>}
        {summaryError && <div style={styles.error}>{summaryError}</div>}
        {success && <div style={styles.success}>{success}</div>}
        <form onSubmit={handleSubmit}>
          <div style={styles.field}>
            <label htmlFor="feedback-conference">Conference</label>
            <select
              id="feedback-conference"
              value={conferenceId}
              onChange={(event) => selectConference(event.target.value)}
              required
              disabled={loadingConferences || conferences.length === 0}
              style={styles.input}
            >
              <option value="">
                {loadingConferences ? 'Loading conferences...' : 'Choose a conference'}
              </option>
              {conferences.map((conference) => (
                <option key={conference.id} value={conference.id}>
                  {conference.name}
                </option>
              ))}
            </select>
            {!loadingConferences && conferences.length === 0 && (
              <p role="status">No conferences are available.</p>
            )}
          </div>
          <div style={styles.field}>
            <label htmlFor="feedback-session">Session</label>
            <select
              id="feedback-session"
              value={sessionId}
              onChange={e => setSessionId(e.target.value)}
              required
              disabled={loadingSessions || sessions.length === 0}
              style={styles.input}
            >
              <option value="">Choose an attended session</option>
              {sessions.map(s => <option key={s.id} value={s.id}>{s.title || `Session #${s.id}`}</option>)}
            </select>
            {loadingSessions && <p role="status">Loading sessions...</p>}
            {!loadingSessions && conferenceId && !sessionError && sessions.length === 0 && (
              <p role="status">No sessions are available for this conference.</p>
            )}
          </div>
          <div style={styles.field}>
            <label>Rating (1-5 stars)</label>
            <div style={{ display: 'flex', gap: 8 }}>
              
                {[1, 2, 3, 4, 5].map(s => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={rating === s}
                    aria-label={`Rate ${s} out of 5 stars`}
                    onClick={() => setRating(s)}
                    style={{
                      ...styles.star,
                      background: s <= rating ? '#f59e0b' : '#e5e7eb',
                      color: s <= rating ? '#fff' : '#374151',
                      border: rating === s ? '3px solid #92400e' : '3px solid transparent',
                      outlineOffset: 2,
                    }}
                  >
                    ★ {s}
                  </button>
                ))}

            </div>
          </div>
          <div style={styles.field}>
            <label>Comments</label>
            <textarea value={comments} onChange={e => setComments(e.target.value)} rows={3} style={styles.input} />
          </div>
          <button type="submit" disabled={loading || submitting || !conferenceId || !sessionId} style={styles.button}>
            {submitting ? 'Submitting...' : 'Submit Feedback'}
          </button>
        </form>
      </div>

      {summary && (
        <div style={styles.card}>
          <h2 style={styles.sectionTitle}>Feedback Summary (Organizer View)</h2>
          <p><strong>Overall Average:</strong> {summary.overall_avg_rating}/5</p>
          <table style={styles.table}>
            <thead><tr><th>Session</th><th>Avg Rating</th><th>Responses</th></tr></thead>
            <tbody>
              {summary.per_session.map(s => (
                <tr key={s.session_id}>
                  <td>{sessionTitle(s.session_id)}</td>
                  <td>{s.avg_rating}</td>
                  <td>{s.total_responses}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={styles.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <h2 style={styles.sectionTitle}>All Feedback</h2>
          <button type="button" onClick={refreshFeedback} disabled={loading || !conferenceId} style={styles.button}>
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>
        {error ? <p style={{ color: '#6b7280' }}>Feedback could not be loaded. Check the message above and retry.</p> : loading && feedbackList.length === 0 ? <p style={{ color: '#6b7280' }}>Loading feedback...</p> : feedbackList.length === 0 ? <p style={{ color: '#6b7280' }}>No feedback yet.</p> : (
          <table style={styles.table}>
            <thead><tr><th>Session</th><th>Rating</th><th>Comments</th><th>Date</th></tr></thead>
            <tbody>
              {feedbackList.map(f => (
                <tr key={f.id}>
                  <td>{sessionTitle(f.session_id)}</td>
                  <td>{'★'.repeat(f.rating)}</td>
                  <td>{f.comments || '-'}</td>
                  <td>{new Date(f.created_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

const styles = {
  page: { padding: 32, background: 'transparent', minHeight: '100vh', color: '#e2e8f0' },
  title: { fontSize: 26, fontWeight: 700, color: '#f8fafc', marginBottom: 24 },
  card: { background: 'linear-gradient(145deg, rgba(15,23,42,0.96), rgba(30,41,59,0.88))', color: '#e2e8f0', border: '1px solid rgba(148,163,184,0.2)', borderRadius: 10, padding: 24, boxShadow: '0 2px 8px rgba(0,0,0,0.18)', marginBottom: 24 },
  sectionTitle: { fontSize: 16, fontWeight: 600, color: '#374151', marginBottom: 16 },
  field: {
  marginBottom: 16,
  display: 'flex',
  flexDirection: 'column' as const,
  gap: 6,
},
  input: { padding: '10px 12px', border: '1px solid #d1d5db', borderRadius: 8, fontSize: 14 },
  button: { padding: '10px 24px', background: '#4f46e5', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 14 },
  star: { padding: '6px 12px', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 13, fontWeight: 600 },
  table: { width: '100%', borderCollapse: 'collapse' as const, fontSize: 14 },
  error: { background: '#fee2e2', color: '#dc2626', padding: 10, borderRadius: 8, marginBottom: 12 },
  success: { background: '#d1fae5', color: '#065f46', padding: 10, borderRadius: 8, marginBottom: 12 },
};