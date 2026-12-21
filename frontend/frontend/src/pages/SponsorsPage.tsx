import { useCallback, useEffect, useState } from "react";
import api from "../api";


type Tier = "gold" | "silver" | "bronze";

interface Sponsor {
  id: number;
  conference_id: number;
  name: string;
  tier: Tier;
  contact_email: string | null;
}

const TIER_COLORS: Record<Tier, string> = {
  gold: "#b8860b",
  silver: "#708090",
  bronze: "#8b4513",
};

const TIER_BG: Record<Tier, string> = {
  gold: "#fffbe6",
  silver: "#f5f5f5",
  bronze: "#fff3e0",
};

function errorMessage(err: any, fallback: string): string {
  const detail = err?.response?.data?.detail;
  return typeof detail === "string" ? detail : detail ? JSON.stringify(detail) : err?.message || fallback;
}

type Conference = { id: number; name?: string; title?: string };
const conferenceName = (c: Conference) => c.name || c.title || `Conference ${c.id}`;

export default function SponsorsPage() {
  const [sponsors, setSponsors] = useState<Sponsor[]>([]);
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
    tier: "gold" as Tier,
    contact_email: "",
  });

 const fetchSponsors = useCallback(async (id: string, active: () => boolean = () => true) => {
    if (!id) return;
    setLoading(true);
    setListError("");
    try {
      const res = await api.get(`/sponsors/?conference_id=${Number(id)}`);
      if (active()) { setSponsors(res.data); setLoadedId(id); }
    } catch (err: any) {
      if (active()) { setSponsors([]); setLoadedId(id); setListError(errorMessage(err, "Failed to load sponsors.")); }
    } finally {
      if (active()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    if (conferenceId) void fetchSponsors(conferenceId, () => active);
    return () => { active = false; };
  }, [conferenceId, fetchSponsors]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    setError("");
    setSuccess("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) { setError("Choose a conference first."); return; }
    if (!form.name.trim()) {
      setError("Sponsor name is required.");
      return;
    }
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      await api.post("/sponsors/", {
        conference_id: Number(conferenceId),
        name: form.name.trim(),
        tier: form.tier,
        contact_email: form.contact_email.trim() || null,
      });
      setSuccess("Sponsor added successfully.");
      setForm({ name: "", tier: "gold", contact_email: "" });
      await fetchSponsors(conferenceId);
    } catch (err: any) {
      setError(errorMessage(err, "Failed to add sponsor."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sponsors-page" style={styles.page}>
      <h1 style={styles.heading}>Sponsor Management</h1>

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

      {/* ── Add Sponsor Form ── */}
      <section style={styles.card}>
        <h2 style={styles.subheading}>Add Sponsor</h2>
        <form onSubmit={handleSubmit} style={styles.form}>
          <div style={styles.row}>
            <label style={styles.label}>
              Sponsor Name <span style={styles.required}>*</span>
            </label>
            <input
              name="name"
              value={form.name}
              onChange={handleChange}
              placeholder="e.g. Acme Corp"
              style={styles.input}
            />
          </div>

          <div style={styles.row}>
            <label style={styles.label}>Tier</label>
            <select
              name="tier"
              value={form.tier}
              onChange={handleChange}
              style={styles.select}
            >
              <option value="gold">Gold</option>
              <option value="silver">Silver</option>
              <option value="bronze">Bronze</option>
            </select>
          </div>

          <div style={styles.row}>
            <label style={styles.label}>Contact Email</label>
            <input
              name="contact_email"
              type="email"
              value={form.contact_email}
              onChange={handleChange}
              placeholder="contact@sponsor.com (optional)"
              style={styles.input}
            />
          </div>

          {error && <p role="alert" style={styles.errorMsg}>{error}</p>}
          {success && <p role="status" style={styles.successMsg}>{success}</p>}

          <button type="submit" disabled={submitting || !selected || loadingChoices} style={styles.btn}>
            {submitting ? "Adding…" : "Add Sponsor"}
          </button>
        </form>
      </section>

      {/* ── Sponsors Table ── */}
      <section style={styles.card}>
        <h2 style={styles.subheading}>Sponsors for  {selected ? conferenceName(selected) : "selected conference"}</h2>
        {!selected ? (
          <p style={styles.muted}>Choose a conference to view records.</p>
        ) : loading || loadedId !== conferenceId ? (
          <p style={styles.muted}>Loading…</p>
        ) : listError ? (
          <p role="alert" style={styles.errorMsg}>{listError}</p>
        ) : sponsors.length === 0 ? (
          <p style={styles.muted}>No sponsors added yet.</p>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr>
                {["#", "Name", "Tier", "Contact Email"].map((h) => (
                  <th key={h} style={styles.th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sponsors.map((s, i) => (
                <tr key={s.id} style={i % 2 === 0 ? styles.rowEven : styles.rowOdd}>
                  <td style={styles.td}>{i + 1}</td>
                  <td style={styles.td}>{s.name}</td>
                  <td style={styles.td}>
                    <span
                      style={{
                        ...styles.badge,
                        color: TIER_COLORS[s.tier],
                        background: TIER_BG[s.tier],
                        border: `1px solid ${TIER_COLORS[s.tier]}`,
                      }}
                    >
                      {s.tier.charAt(0).toUpperCase() + s.tier.slice(1)}
                    </span>
                  </td>
                  <td style={styles.td}>{s.contact_email ?? "-"}</td>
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
  page: { padding: "2rem", maxWidth: 860, margin: "0 auto" },
  heading: { fontSize: "1.6rem", fontWeight: 700, marginBottom: "1.5rem", color: "#f8fafc" },
  subheading: { fontSize: "1.1rem", fontWeight: 600, marginBottom: "1rem", color: "#333" },
  card: { background: "#fff", color: "#1e293b", border: "1px solid #e2e8f0", borderRadius: 10, padding: "1.5rem", marginBottom: "1.5rem", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" },
  form: { display: "flex", flexDirection: "column", gap: "0.85rem" },
  row: { display: "flex", flexDirection: "column", gap: "0.3rem", color: "#334155" },
  label: { fontSize: "0.85rem", fontWeight: 600, color: "#555" },
  required: { color: "#b91c1c" },
  input: { padding: "0.5rem 0.75rem", border: "1px solid #64748b", borderRadius: 6, fontSize: "0.95rem", color: "#0f172a", colorScheme: "light", background: "#fff", outline: "none" },
  select: { padding: "0.5rem 0.75rem", border: "1px solid #64748b", borderRadius: 6, fontSize: "0.95rem", color: "#0f172a", colorScheme: "light", background: "#fff" },
  btn: { alignSelf: "flex-start", padding: "0.55rem 1.4rem", background: "#4f46e5", color: "#fff", border: "none", borderRadius: 7, fontWeight: 600, fontSize: "0.95rem", cursor: "pointer" },
  errorMsg: { color: "#c53030", fontSize: "0.875rem", margin: 0 },
  successMsg: { color: "#276749", fontSize: "0.875rem", margin: 0 },
  muted: { color: "#475569", fontStyle: "italic" },
  table: { width: "100%", borderCollapse: "collapse" },
  th: { textAlign: "left", padding: "0.6rem 0.75rem", borderBottom: "2px solid #e2e8f0", fontSize: "0.85rem", fontWeight: 700, color: "#4a5568" },
  td: { padding: "0.6rem 0.75rem", fontSize: "0.9rem", color: "#2d3748" },
  rowEven: { background: "#fff" },
  rowOdd: { background: "#f8fafc" },
  badge: { padding: "0.2rem 0.65rem", borderRadius: 12, fontSize: "0.78rem", fontWeight: 700, display: "inline-block" },
};
