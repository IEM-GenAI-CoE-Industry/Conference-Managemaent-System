import { useEffect, useState, type FormEvent } from "react";
import api from "../api";
import { isEventManagerRole } from "../access";

type Conference = { id: number; name?: string; title?: string; start_date?: string; end_date?: string };
type Speaker = { id: number; name?: string; username?: string; email?: string };
type Session = { id: number; conference_id: number; title: string; speaker_id?: number | null; speaker_name?: string; start_time: string; end_time: string; location: string; room_capacity: number; expected_attendees?: number };
type AgendaResponse = { conference: Conference; sessions: Session[] };
const initialForm = { conference_id: "", title: "", speaker_id: "", start_time: "", end_time: "", location: "", room_capacity: "", expected_attendees: "" };
const conferenceLabel = (c: Conference) => c.name || c.title || `Conference ${c.id}`;
const speakerLabel = (s: Speaker) => s.name || s.username || s.email || `Speaker ${s.id}`;
function errorText(error: unknown, fallback: string): string {
  const e = error as { response?: { status?: number; data?: { detail?: unknown } }; message?: string };
  const detail = e?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (detail != null) return JSON.stringify(detail);
  return e?.response?.status === 403 ? "Access denied (403)." : e?.message || fallback;
}

export default function SessionsPage() {
  const isOrganizer = isEventManagerRole(localStorage.getItem("role"));
  const [conferenceId, setConferenceId] = useState("");
  const [conferenceSearch, setConferenceSearch] = useState("");
  const [agenda, setAgenda] = useState<AgendaResponse | null>(null);
  const [conferences, setConferences] = useState<Conference[]>([]);
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  const [speakerSearch, setSpeakerSearch] = useState("");
  const [assignSpeakerIds, setAssignSpeakerIds] = useState<Record<number, string>>({});
  const [assignSpeakerSearch, setAssignSpeakerSearch] = useState<Record<number, string>>({});
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(false);
  const [loadingChoices, setLoadingChoices] = useState(true);
  const [loadingAgenda, setLoadingAgenda] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [sessionFilter, setSessionFilter] = useState("");
  const busy = loading || loadingAgenda || loadingChoices;
  const conferenceChoice = (c: Conference) => conferences.filter(x => conferenceLabel(x) === conferenceLabel(c)).length > 1 ? `${conferenceLabel(c)} (#${c.id})` : conferenceLabel(c);
  const speakerChoice = (s: Speaker) => speakers.filter(x => speakerLabel(x) === speakerLabel(s)).length > 1 ? `${speakerLabel(s)} (#${s.id})` : speakerLabel(s);
  const selectedConference = conferences.find(c => String(c.id) === conferenceId);
  const sessions = (agenda?.sessions ?? []).filter(s => `${s.title} ${s.location}`.toLowerCase().includes(sessionFilter.trim().toLowerCase()));

  useEffect(() => {
    let active = true;
    async function loadChoices() {
      try {
        const response = await api.get("/conferences/");
        if (!active) return;
        const list: Conference[] = Array.isArray(response.data) ? response.data : [];
        setConferences(list);
        const saved = localStorage.getItem("selected_conference_id");
        const selected = list.find(c => String(c.id) === saved) || list[0];
        if (selected) {
          const id = String(selected.id);
          setConferenceId(id);
          setConferenceSearch(list.filter(c => conferenceLabel(c) === conferenceLabel(selected)).length > 1 ? `${conferenceLabel(selected)} (#${selected.id})` : conferenceLabel(selected));
          setForm(prev => ({ ...prev, conference_id: id }));
          localStorage.setItem("selected_conference_id", id);
        }
        try {
          const response = await api.get(isOrganizer ? "/sessions/speakers" : "/users/speakers/");
          if (active) setSpeakers(Array.isArray(response.data) ? response.data : []);
        } catch (err) {
          if (active && isOrganizer) setError(errorText(err, "Unable to load speakers."));
        }
      } catch (err) {
        if (active) setError(errorText(err, "Unable to load conferences."));
      } finally {
        if (active) setLoadingChoices(false);
      }
    }
    void loadChoices();
    return () => { active = false; };
  }, [isOrganizer]);

  function selectConference(value: string) {
    setConferenceSearch(value);
    const matches = conferences.filter(c => conferenceChoice(c) === value);
    const id = matches.length === 1 ? String(matches[0].id) : "";
    setConferenceId(id);
    setForm(prev => ({ ...prev, conference_id: id }));
    setAgenda(null);
    setError("");
    setSuccess("");
    if (id) localStorage.setItem("selected_conference_id", id);
  }
  function selectSpeaker(value: string) {
    setSpeakerSearch(value);
    const matches = speakers.filter(s => speakerChoice(s) === value);
    setForm(prev => ({ ...prev, speaker_id: matches.length === 1 ? String(matches[0].id) : "" }));
  }
  function speakerName(id?: number | null) {
    if (id == null) return "Not assigned";
    const speaker = speakers.find(s => s.id === id);
    return speaker ? speakerLabel(speaker) : `Speaker ${id}`;
  }
  async function loadAgenda(id: string) {
    if (!id) return;
    setLoadingAgenda(true);
    setError("");
    try {
      const response = await api.get(`/conferences/${id}/agenda`);
      setAgenda(response.data);
    } catch (err) {
      setError(errorText(err, "Failed to load conference agenda."));
      setAgenda(null);
    } finally { setLoadingAgenda(false); }
  }
  async function createSession(event: FormEvent) {
    event.preventDefault();
    if (!isOrganizer || busy) return;
    if (!selectedConference) { setError("Select a valid conference."); return; }
    if (speakerSearch && !form.speaker_id) { setError("Select a valid speaker or clear the speaker field."); return; }
    const capacity = Number(form.room_capacity);
    const attendees = Number(form.expected_attendees);
    const start = new Date(form.start_time);
    const end = new Date(form.end_time);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) { setError("The end time must be after the start time."); return; }
    if (!Number.isInteger(capacity) || capacity < 1 || !Number.isInteger(attendees) || attendees < 0 || attendees > capacity) { setError("Expected attendees must be between zero and room capacity."); return; }
    if (selectedConference.start_date && selectedConference.end_date) {
      const first = new Date(`${selectedConference.start_date.slice(0, 10)}T00:00:00`);
      const last = new Date(`${selectedConference.end_date.slice(0, 10)}T23:59:59`);
      if (start < first || end > last) { setError("Session times must be within the selected conference dates."); return; }
    }
    setLoading(true); setError(""); setSuccess("");
    try {
      await api.post("/sessions/", { conference_id: Number(conferenceId), title: form.title, speaker_id: form.speaker_id ? Number(form.speaker_id) : null, start_time: start.toISOString(), end_time: end.toISOString(), location: form.location, room_capacity: capacity, expected_attendees: attendees });
      setForm({ ...initialForm, conference_id: conferenceId });
      setSpeakerSearch("");
      setSuccess("Session created successfully.");
      await loadAgenda(conferenceId);
    } catch (err) { setError(errorText(err, "Unable to create the session.")); }
    finally { setLoading(false); }
  }
  async function assignSpeaker(sessionId: number) {
    if (!isOrganizer || busy) return;
    const speakerId = assignSpeakerIds[sessionId];
    if (!speakers.some(s => String(s.id) === speakerId)) { setError("Select a valid speaker from the suggestions."); return; }
    setLoading(true); setError(""); setSuccess("");
    try {
      await api.post(`/sessions/${sessionId}/assign-speaker`, { speaker_id: Number(speakerId) });
      setSuccess("Speaker assigned successfully.");
      await loadAgenda(conferenceId);
    } catch (err) { setError(errorText(err, "Failed to assign speaker.")); }
    finally { setLoading(false); }
  }
  function handleLoadAgenda(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!selectedConference) { setError("Select a valid conference from the suggestions."); return; }
    void loadAgenda(conferenceId);
  }

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.eyebrow}>Program</p>
        <h1 style={styles.title}>Sessions &amp; Schedule</h1>
      </header>

      {error && <p role="alert" style={styles.error}>{error}</p>}
      {success && <p role="status" style={styles.muted}>{success}</p>}
      {loadingChoices && <p role="status" style={styles.muted}>Loading conferences...</p>}
      {!loadingChoices && !conferences.length && <p style={styles.muted}>No conferences available.</p>}
      {loadingAgenda && <p role="status" style={styles.muted}>Loading agenda...</p>}

      {isOrganizer && (
        <section style={styles.section}>
          <h2 style={styles.sectionTitle}>Create Session</h2>

          <form onSubmit={createSession} style={styles.form}>
            <label style={styles.label}>
              Conference
              <input
                style={styles.input}
                list="session-conferences"
                value={conferenceSearch}
                disabled={busy}
                onChange={(e) => selectConference(e.target.value)}
                placeholder="Search conference by name"
                required
              />
              <datalist id="session-conferences">
                {conferences.map((c) => (
                  <option
                    key={c.id}
                    value={conferenceChoice(c)}
                  />
                ))}
              </datalist>
            </label>

            <label style={{ ...styles.label, gridColumn: "1 / -1" }}>
              Session Title
              <input
                style={styles.input}
                type="text"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
              />
            </label>

            <label style={styles.label}>
              Speaker (optional)
              <input
                style={styles.input}
                list="session-speakers"
                value={speakerSearch}
                onChange={(e) => selectSpeaker(e.target.value)}
                placeholder="Search speaker by name"
              />
              <datalist id="session-speakers">
                {speakers.map((sp) => (
                  <option
                    key={sp.id}
                    value={speakerChoice(sp)}
                  />
                ))}
              </datalist>
            </label>

            <label style={styles.label}>
              Start Time
              <input
                style={styles.input}
                type="datetime-local"
                value={form.start_time}
                onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                required
              />
            </label>

            <label style={styles.label}>
              End Time
              <input
                style={styles.input}
                type="datetime-local"
                value={form.end_time}
                onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                required
              />
            </label>

            <label style={styles.label}>
              Room Name
              <input
                style={styles.input}
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                required
              />
            </label>

            <label style={styles.label}>
              Room Capacity
              <input
                style={styles.input}
                type="number"
                min="1"
                value={form.room_capacity}
                onChange={(e) => setForm({ ...form, room_capacity: e.target.value })}
                required
              />
            </label>

            <label style={styles.label}>
              Expected Attendees
              <input
                style={styles.input}
                type="number"
                min="0"
                value={form.expected_attendees}
                onChange={(e) =>
                  setForm({ ...form, expected_attendees: e.target.value })
                }
              />
            </label>

            <button type="submit" disabled={busy || !selectedConference} style={styles.button}>
              {loading ? "Creating..." : "Create Session"}
            </button>
          </form>
        </section>
      )}

      <section style={styles.section}>
        <h2 style={styles.sectionTitle}>View Conference Agenda</h2>

        <form onSubmit={handleLoadAgenda} style={styles.agendaForm}>
          <label style={styles.label}>
            Conference
            <input
              style={styles.input}
              list="agenda-conferences"
              value={conferenceSearch}
                disabled={busy}
              onChange={(e) => selectConference(e.target.value)}
              placeholder="Search conference by name"
              required
            />
            <datalist id="agenda-conferences">
              {conferences.map((c) => (
                <option
                  key={c.id}
                  value={conferenceChoice(c)}
                />
              ))}
            </datalist>
          </label>

          <button type="submit" disabled={busy || !selectedConference} style={styles.secondaryButton}>
            Load Agenda
          </button>
        </form>

        {agenda && (
          <div style={styles.agenda}>
            <h3 style={styles.agendaTitle}>{conferenceLabel(agenda.conference)}</h3>
            <label style={styles.label}>Search sessions
              <input style={styles.input} value={sessionFilter} onChange={e => setSessionFilter(e.target.value)} placeholder="Search title or room" />
            </label>

            {sessions.length === 0 ? (
              <p style={styles.muted}>{sessionFilter.trim() ? "No sessions match your search." : "No sessions found."}</p>
            ) : (
              <ol style={styles.sessionList}>
                {sessions.map((session) => (
                  <li key={session.id} style={styles.sessionItem}>
                    <strong style={styles.sessionTitle}>{session.title}</strong>

                    <p style={styles.sessionMeta}>
                      {session.start_time} - {session.end_time}
                    </p>

                    <p style={styles.sessionMeta}>
                      Room: {session.location} · Capacity: {session.room_capacity}
                      {" · "}Expected: {session.expected_attendees ?? "N/A"}
                    </p>

                    <p style={styles.sessionMeta}>
                      Speaker: {session.speaker_name || speakerName(session.speaker_id)}
                    </p>

                    {isOrganizer && (
                      <div style={styles.assignForm}>
                        <input
                          aria-label={`Search speaker for ${session.title}`}
                          style={styles.input}
                          list={`assign-speakers-${session.id}`}
                          placeholder="Search speaker by name"
                          value={assignSpeakerSearch[session.id] || ""}
                          onChange={(e) => {
                            const value = e.target.value;
                            const selected = speakers.find(
                              (sp) =>
                                speakerChoice(sp) === value
                            );

                            setAssignSpeakerSearch((prev) => ({
                              ...prev,
                              [session.id]: value,
                            }));

                            setAssignSpeakerIds((prev) => ({
                              ...prev,
                              [session.id]: selected ? String(selected.id) : "",
                            }));
                          }}
                        />

                        <datalist id={`assign-speakers-${session.id}`}>
                          {speakers.map((sp) => (
                            <option
                              key={sp.id}
                              value={speakerChoice(sp)}
                            />
                          ))}
                        </datalist>

                        <button
                          type="button"
                          style={styles.secondaryButton}
                          disabled={busy}
                          onClick={() => assignSpeaker(session.id)}
                        >
                          Assign Speaker
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </section>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    width: "100%",
    maxWidth: 1100,
    margin: "0 auto",
    padding: "12px 0 40px",
  },
  header: { marginBottom: 24 },
  eyebrow: {
    margin: "0 0 6px",
    color: "#67e8f9",
    fontSize: 12,
    fontWeight: 800,
    textTransform: "uppercase",
    letterSpacing: "0.12em",
  },
  title: { margin: 0, color: "#f8fafc", fontSize: 34 },
  section: {
    marginTop: 18,
    padding: 26,
    border: "1px solid rgba(148,163,184,0.2)",
    borderRadius: 14,
    background: "linear-gradient(145deg, rgba(15,23,42,0.96), rgba(30,41,59,0.88))",
    boxShadow: "0 16px 32px rgba(2,6,23,0.22)",
  },
  sectionTitle: { margin: "0 0 22px", color: "#f8fafc", fontSize: 22 },
  form: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 270px), 1fr))",
    gap: 20,
  },
  label: {
    display: "grid",
    alignContent: "start",
    gap: 9,
    color: "#dbeafe",
    fontSize: 15,
    fontWeight: 700,
  },
  input: {
    width: "100%",
    minWidth: 0,
    minHeight: 54,
    padding: "13px 15px",
    color: "#f8fafc",
    background: "#0b1220",
    border: "1px solid #475569",
    borderRadius: 8,
    fontSize: 16,
    boxSizing: "border-box",
  },
  button: {
    gridColumn: "1 / -1",
    justifySelf: "start",
    minHeight: 52,
    padding: "13px 22px",
    border: 0,
    borderRadius: 8,
    background: "#0e7490",
    color: "#fff",
    fontSize: 15,
    fontWeight: 800,
    cursor: "pointer",
  },
  secondaryButton: {
    minHeight: 52,
    padding: "13px 20px",
    border: "1px solid #64748b",
    borderRadius: 8,
    background: "#1e293b",
    color: "#f8fafc",
    fontSize: 15,
    fontWeight: 700,
    cursor: "pointer",
  },
  agendaForm: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "end",
    gap: 14,
  },
  agenda: { marginTop: 24 },
  agendaTitle: { color: "#f8fafc", fontSize: 20 },
  sessionList: { display: "grid", gap: 14, paddingLeft: 24 },
  sessionItem: {
    padding: 18,
    color: "#e2e8f0",
    background: "rgba(2,6,23,0.38)",
    border: "1px solid rgba(148,163,184,0.14)",
    borderRadius: 8,
  },
  sessionTitle: { color: "#f8fafc", fontSize: 18 },
  sessionMeta: {
    margin: "8px 0 0",
    color: "#cbd5e1",
    overflowWrap: "anywhere",
  },
  assignForm: {
    display: "flex",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 16,
  },
  muted: { color: "#cbd5e1" },
  error: {
    padding: "12px 16px",
    color: "#fecaca",
    background: "rgba(127,29,29,0.24)",
    border: "1px solid rgba(248,113,113,0.25)",
    borderRadius: 8,
  },
};
