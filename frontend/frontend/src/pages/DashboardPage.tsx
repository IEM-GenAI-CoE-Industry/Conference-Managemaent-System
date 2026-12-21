import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api, { getApiErrorMessage } from "../api";
import {
  canSeeNavigationItem,
  isAppRole,
  isEventManagerRole,
  navigationItems,
  type AppRole,
} from "../access";

type DashboardStats = {
  total_conferences: number;
  total_sessions: number;
  total_registrations: number;
  total_revenue?: number;
  total_submissions?: number;
  submissions_accepted?: number;
  submissions_rejected?: number;
  total_certificates: number;
  total_attendance_records?: number;
  total_feedback?: number;
  satisfaction_avg?: number | null;
  reviewer_workload_summary?: {
    overloaded: number;
    moderate: number;
    available: number;
  };
};

const roleTitles: Record<AppRole, string> = {
  organizer: "Organizer",
  volunteer: "Volunteer",
  author: "Author",
  reviewer: "Reviewer",
  speaker: "Speaker",
};

const roleDescriptions: Record<AppRole, string> = {
  organizer: "Manage conferences and review event operations.",
  volunteer: "Support conference operations and attendee services.",
  author: "Manage your submissions and conference participation.",
  reviewer: "Review assigned submissions and manage review tasks.",
  speaker: "View your speaking schedule and conference sessions.",
};

export default function DashboardPage() {
  const role = localStorage.getItem("role");
  const roleName = isAppRole(role) ? roleTitles[role] : "Conference";
  const isManager = isEventManagerRole(role);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(isManager);

  const loadStats = useCallback(async () => {
    if (!isEventManagerRole(role)) return;

    try {
      let conferenceId = localStorage.getItem("selected_conference_id");
      if (!conferenceId) {
        const conferenceResponse = await api.get("/conferences/");
        const firstConference = Array.isArray(conferenceResponse.data)
          ? conferenceResponse.data[0]
          : null;

        if (!firstConference) {
          setStats(null);
          setError("No conferences are available for dashboard reporting.");
          return;
        }

        conferenceId = String(firstConference.id);
        localStorage.setItem("selected_conference_id", conferenceId);
      }

      const response = await api.get<DashboardStats>("/dashboard/stats", {
        params: { conference_id: Number(conferenceId) },
      });
      setStats(response.data);
      setError("");
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, "Failed to load dashboard."));
    } finally {
      setLoading(false);
    }
  }, [role]);

  const refreshStats = useCallback(async () => {
    setLoading(true);
    await loadStats();
  }, [loadStats]);

  useEffect(() => {
    if (isManager) void loadStats();
  }, [isManager, loadStats]);

  const availableTools = navigationItems.filter(
    ([, path]) =>
      path !== "/dashboard" &&
      path !== "/profile" &&
      canSeeNavigationItem(path, role)
  );

  const statCards =
    role === "volunteer"
      ? [
          { label: "Conferences", value: stats?.total_conferences },
          { label: "Sessions", value: stats?.total_sessions },
          { label: "Registrations", value: stats?.total_registrations },
          { label: "Attendance Records", value: stats?.total_attendance_records },
          { label: "Certificates", value: stats?.total_certificates },
        ]
      : [
          { label: "Conferences", value: stats?.total_conferences },
          { label: "Sessions", value: stats?.total_sessions },
          { label: "Registrations", value: stats?.total_registrations },
          {
            label: "Revenue",
            value:
              stats?.total_revenue !== undefined
                ? `₹${stats.total_revenue}`
                : "-",
          },
          { label: "Submissions", value: stats?.total_submissions },
          { label: "Accepted", value: stats?.submissions_accepted },
          { label: "Rejected", value: stats?.submissions_rejected },
          { label: "Certificates", value: stats?.total_certificates },
          { label: "Feedback Count", value: stats?.total_feedback },
          {
            label: "Satisfaction Avg",
            value: stats?.satisfaction_avg
              ? `${stats.satisfaction_avg}/5`
              : "-",
          },
        ];

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <div style={styles.kicker}>{roleName} workspace</div>
          <h1 style={styles.title}>{roleName} Dashboard</h1>
          <p style={styles.description}>
            {isAppRole(role) ? roleDescriptions[role] : ""}
          </p>
        </div>
        {isManager && (
          <button
            type="button"
            onClick={() => void refreshStats()}
            style={styles.refresh}
            disabled={loading}
          >
            {loading ? "Loading..." : "↻ Refresh"}
          </button>
        )}
      </div>

      {error && <div role="alert" style={styles.error}>{error}</div>}

      {isManager && (
        <section>
          <h2 style={styles.sectionTitle}>Conference Overview</h2>
          {loading && !stats ? (
            <p style={styles.description}>Loading dashboard data...</p>
          ) : stats ? (
            <div style={styles.grid}>
              {statCards.map((card, index) => (
                <StatCard
                  key={card.label}
                  label={card.label}
                  value={card.value}
                  color={colors[index % colors.length]}
                />
              ))}
            </div>
          ) : null}
          {role === "organizer" && stats?.reviewer_workload_summary && (
            <section style={{ marginTop: 32 }}>
              <h2 style={styles.sectionTitle}>Reviewer Workload Summary</h2>
              <div style={styles.chips}>
                <Chip
                  label={`Overloaded: ${stats.reviewer_workload_summary.overloaded}`}
                  color="#fecaca"
                  bg="rgba(239, 68, 68, 0.16)"
                />
                <Chip
                  label={`Moderate: ${stats.reviewer_workload_summary.moderate}`}
                  color="#fde68a"
                  bg="rgba(245, 158, 11, 0.16)"
                />
                <Chip
                  label={`Available: ${stats.reviewer_workload_summary.available}`}
                  color="#bbf7d0"
                  bg="rgba(34, 197, 94, 0.16)"
                />
              </div>
            </section>
          )}
        </section>
      )}

      {!isManager && (
        <section>
          <h2 style={styles.sectionTitle}>Your Modules</h2>
          {availableTools.length ? (
            <div style={styles.grid}>
              {availableTools.map(([label, path], index) => (
                <Link
                  key={path}
                  to={path}
                  style={{
                    ...styles.toolCard,
                    borderLeftColor: colors[index % colors.length],
                  }}
                >
                  {label}
                  <span style={styles.toolArrow} aria-hidden="true">→</span>
                </Link>
              ))}
            </div>
          ) : (
            <p style={styles.description}>No modules are available for this account.</p>
          )}
        </section>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  color,
}: {
  label: string;
  value: string | number | undefined;
  color: string;
}) {
  return (
    <div style={{ ...styles.statCard, borderLeftColor: color }}>
      <div style={styles.statLabel}>{label}</div>
      <div style={styles.statValue}>{value ?? "-"}</div>
    </div>
  );
}

function Chip({
  label,
  color,
  bg,
}: {
  label: string;
  color: string;
  bg: string;
}) {
  return <span style={{ ...styles.chip, color, background: bg }}>{label}</span>;
}

const colors = ["#7c3aed", "#38bdf8", "#2dd4bf", "#f59e0b", "#a78bfa"];

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    padding: 32,
    background:
      "radial-gradient(circle at top, rgba(124,58,237,0.18), transparent 20%), linear-gradient(135deg, rgba(2,6,23,0.7), rgba(15,23,42,0.26))",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 24,
    gap: 16,
  },
  kicker: {
    fontSize: 12,
    fontWeight: 800,
    color: "#93c5fd",
    letterSpacing: "0.12em",
    textTransform: "uppercase",
    marginBottom: 8,
  },
  title: { fontSize: 32, fontWeight: 800, color: "#f8fafc", margin: 0 },
  description: { color: "#a5b4cf", marginTop: 10 },
  refresh: {
    padding: "10px 18px",
    background: "linear-gradient(135deg, #7c3aed, #38bdf8)",
    color: "#fff",
    border: "none",
    borderRadius: 12,
    cursor: "pointer",
    fontSize: 14,
    fontWeight: 800,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 700,
    color: "#f8fafc",
    marginBottom: 16,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
    gap: 16,
  },
  statCard: {
    background:
      "linear-gradient(135deg, rgba(15, 23, 42, 0.9), rgba(30, 41, 59, 0.8))",
    borderRadius: 18,
    padding: "22px 22px 18px",
    boxShadow: "0 16px 32px rgba(15, 23, 42, 0.3)",
    border: "1px solid rgba(148, 163, 184, 0.18)",
    borderLeft: "4px solid",
  },
  statLabel: {
    fontSize: 12,
    color: "#a5b4cf",
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: "0.08em",
  },
  statValue: { fontSize: 28, fontWeight: 800, color: "#f8fafc" },
  toolCard: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    minHeight: 82,
    padding: 20,
    color: "#f8fafc",
    background:
      "linear-gradient(135deg, rgba(15, 23, 42, 0.9), rgba(30, 41, 59, 0.8))",
    border: "1px solid rgba(148, 163, 184, 0.18)",
    borderLeft: "4px solid",
    borderRadius: 14,
    textDecoration: "none",
    fontWeight: 700,
  },
  toolArrow: { color: "#93c5fd", fontSize: 20 },
  chips: { display: "flex", gap: 16, flexWrap: "wrap" },
  chip: {
    padding: "9px 16px",
    borderRadius: 999,
    fontWeight: 700,
    fontSize: 14,
    border: "1px solid rgba(148, 163, 184, 0.18)",
  },
  error: {
    background: "rgba(127, 29, 29, 0.25)",
    color: "#fecaca",
    border: "1px solid rgba(248, 113, 113, 0.2)",
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
};
