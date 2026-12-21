import { useCallback, useEffect, useState } from "react";
import api from "../api";


interface Exhibitor {
  id: number;
  conference_id: number;
  name: string;
  booth_location: string | null;
  description: string | null;
}

function errorMessage(err: any, fallback: string): string {
  const detail = err?.response?.data?.detail;
  return typeof detail === "string" ? detail : detail ? JSON.stringify(detail) : err?.message || fallback;
}

type Conference = { id: number; name?: string; title?: string };
const conferenceName = (c: Conference) => c.name || c.title || `Conference ${c.id}`;

export default function ExhibitorsPage() {
  const [exhibitors, setExhibitors] = useState<Exhibitor[]>([]);
  const [conferenceId, setConferenceId] = useState("");
  const [conferences, setConferences] = useState<Conference[]>([]);
  const [search, setSearch] = useState("");
  const [loadingChoices, setLoadingChoices] = useState(true);
  const [choicesError, setChoicesError] = useState("");
  const [listError, setListError] = useState("");
  const [loadedId, setLoadedId] = useState("");
  const selected = conferences.find(c => String(c.id) === conferenceId);
  const filtered = conferences.filter(c => String(c.id) === conferenceId || conferenceName(c).toLowerCase().includes(search.trim().toLowerCase()));
  useEffect(() => {
    let active = true;
    api.get("/conferences/").then(res => {
      if (!active) return;
      const list: Conference[] = Array.isArray(res.data) ? res.data : [];
      setConferences(list);
      const saved = list.find(c => String(c.id) === localStorage.getItem("selected_conference_id")) || list[0];
      if (saved) {
        setConferenceId(String(saved.id));
        localStorage.setItem("selected_conference_id", String(saved.id));
      }
    }).catch(err => { if (active) setChoicesError(errorMessage(err, "Failed to load conferences.")); })
      .finally(() => { if (active) setLoadingChoices(false); });
    return () => { active = false; };
  }, []);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [form, setForm] = useState({
    name: "",
    booth_location: "",
    description: "",
  });

  const fetchExhibitors = useCallback(async (id: string, active: () => boolean = () => true) => {
    if (!id) return;
    setLoading(true);
    setListError("");
    try {
      const res = await api.get(`/exhibitors/?conference_id=${Number(id)}`);
      if (active()) { setExhibitors(res.data); setLoadedId(id); }
    } catch (err: any) {
      if (active()) { setExhibitors([]); setLoadedId(id); setListError(errorMessage(err, "Failed to load exhibitors.")); }
    } finally {
      if (active()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    if (conferenceId) void fetchExhibitors(conferenceId, () => active);
    return () => { active = false; };
  }, [conferenceId, fetchExhibitors]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    setError("");
    setSuccess("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) { setError("Choose a conference first."); return; }
    if (!form.name.trim()) {
      setError("Exhibitor name is required.");
      return;
    }
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      await api.post("/exhibitors/", {
        conference_id: Number(conferenceId),
        name: form.name.trim(),
        booth_location: form.booth_location.trim() || null,
        description: form.description.trim() || null,
      });
      setSuccess("Exhibitor added successfully.");
      setForm({ name: "", booth_location: "", description: "" });
      await fetchExhibitors(conferenceId);
    } catch (err: any) {
      setError(errorMessage(err, "Failed to add exhibitor."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="exhibitors-page" style={styles.page}>
      <h1 style={styles.heading}>Exhibitor Management</h1>

      <section style={styles.card}>
        <label style={styles.row}>Search conference by name
          <input style={styles.input} value={search} onChange={e => setSearch(e.target.value)} placeholder="Type conference name" />
        </label>
        <label style={styles.row}>Conference
          <select style={styles.select} value={conferenceId} disabled={loadingChoices || submitting} onChange={e => {
            const id = e.target.value;
            setConferenceId(id);
            setLoadedId("");
            setError(""); setSuccess(""); setListError("");
            if (id) localStorage.setItem("selected_conference_id", id);
          }}>
            <option value="">Choose a conference</option>
            {filtered.map(c => <option key={c.id} value={c.id}>{conferenceName(c)}</option>)}
          </select>
        </label>
        {loadingChoices ? <p role="status">Loading conferences...</p> : choicesError ? <p role="alert" style={styles.errorMsg}>{choicesError}</p> : !conferences.length ? <p>No conferences available.</p> : !conferences.some(c => conferenceName(c).toLowerCase().includes(search.trim().toLowerCase())) ? <p>No matching conferences. Clear your search to see all options.</p> : null}
      </section>

      {/* ── Add Exhibitor Form ── */}
      <section style={styles.card}>
        <h2 style={styles.subheading}>Add Exhibitor</h2>
        <form onSubmit={handleSubmit} style={styles.form}>
          <div style={styles.row}>
            <label style={styles.label}>
              Exhibitor Name <span style={styles.required}>*</span>
            </label>
            <input
              name="name"
              value={form.name}
              onChange={handleChange}
              placeholder="e.g. TechStart Inc."
              style={styles.input}
            />
          </div>

          <div style={styles.row}>
            <label style={styles.label}>Booth / Location</label>
            <input
              name="booth_location"
              value={form.booth_location}
              onChange={handleChange}
              placeholder="e.g. Hall B, Booth 12 (optional)"
              style={styles.input}
            />
          </div>

          <div style={styles.row}>
            <label style={styles.label}>Description</label>
            <textarea
              name="description"
              value={form.description}
              onChange={handleChange}
              placeholder="Brief description of the exhibitor (optional)"
              rows={3}
              style={styles.textarea}
            />
          </div>

          {error && <p role="alert" style={styles.errorMsg}>{error}</p>}
          {success && <p role="status" style={styles.successMsg}>{success}</p>}

          <button type="submit" disabled={submitting || !selected || loadingChoices} style={styles.btn}>
            {submitting ? "Adding…" : "Add Exhibitor"}
          </button>
        </form>
      </section>

      {/* ── Exhibitors Table ── */}
      <section style={styles.card}>
        <h2 style={styles.subheading}>Exhibitors for  {selected ? conferenceName(selected) : "selected conference"}</h2>
        {!selected ? (
          <p style={styles.muted}>Choose a conference to view records.</p>
        ) : loading || loadedId !== conferenceId ? (
          <p style={styles.muted}>Loading…</p>
        ) : listError ? (
          <p role="alert" style={styles.errorMsg}>{listError}</p>
        ) : exhibitors.length === 0 ? (
          <p style={styles.muted}>No exhibitors added yet.</p>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr>
                {["#", "Name", "Booth / Location", "Description"].map((h) => (
                  <th key={h} style={styles.th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {exhibitors.map((ex, i) => (
                <tr key={ex.id} style={i % 2 === 0 ? styles.rowEven : styles.rowOdd}>
                  <td style={styles.td}>{i + 1}</td>
                  <td style={{ ...styles.td, fontWeight: 600 }}>{ex.name}</td>
                  <td style={styles.td}>
                    {ex.booth_location ? (
                      <span style={styles.boothBadge}>{ex.booth_location}</span>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td style={{ ...styles.td, color: "#555" }}>
                    {ex.description ?? "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { padding: "2rem", maxWidth: 900, margin: "0 auto" },
  heading: { fontSize: "1.6rem", fontWeight: 700, marginBottom: "1.5rem", color: "#f8fafc" },
  subheading: { fontSize: "1.1rem", fontWeight: 600, marginBottom: "1rem", color: "#333" },
  card: { background: "#fff", color: "#1e293b", border: "1px solid #e2e8f0", borderRadius: 10, padding: "1.5rem", marginBottom: "1.5rem", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" },
  form: { display: "flex", flexDirection: "column", gap: "0.85rem" },
  row: { display: "flex", flexDirection: "column", gap: "0.3rem", color: "#334155" },
  label: { fontSize: "0.85rem", fontWeight: 600, color: "#555" },
  required: { color: "#e53e3e" },
  input: { padding: "0.5rem 0.75rem", border: "1px solid #64748b", borderRadius: 6, fontSize: "0.95rem", color: "#0f172a", colorScheme: "light", background: "#fff", outline: "none" },
  textarea: { padding: "0.5rem 0.75rem", border: "1px solid #64748b", borderRadius: 6, fontSize: "0.95rem", color: "#0f172a", colorScheme: "light", background: "#fff", resize: "vertical" },
  btn: { alignSelf: "flex-start", padding: "0.55rem 1.4rem", background: "#0d9488", color: "#fff", border: "none", borderRadius: 7, fontWeight: 600, fontSize: "0.95rem", cursor: "pointer" },
  errorMsg: { color: "#c53030", fontSize: "0.875rem", margin: 0 },
  successMsg: { color: "#276749", fontSize: "0.875rem", margin: 0 },
  muted: { color: "#475569", fontStyle: "italic" },
  table: { width: "100%", borderCollapse: "collapse" },
  th: { textAlign: "left", padding: "0.6rem 0.75rem", borderBottom: "2px solid #e2e8f0", fontSize: "0.85rem", fontWeight: 700, color: "#4a5568" },
  td: { padding: "0.6rem 0.75rem", fontSize: "0.9rem", color: "#2d3748", verticalAlign: "top" },
  rowEven: { background: "#fff" },
  rowOdd: { background: "#f8fafc" },
  boothBadge: { background: "#ebf8ff", color: "#2b6cb0", border: "1px solid #bee3f8", borderRadius: 10, padding: "0.15rem 0.6rem", fontSize: "0.82rem", fontWeight: 600 },
};
