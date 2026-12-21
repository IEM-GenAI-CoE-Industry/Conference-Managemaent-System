export const appRoles = ["organizer", "volunteer", "author", "reviewer", "speaker"] as const;

export type AppRole = (typeof appRoles)[number];

type RoleOption = { value: AppRole; label: string };

export const roleOptions: RoleOption[] = [
  { value: "organizer", label: "Organizer" },
  { value: "volunteer", label: "Volunteer" },
  { value: "author", label: "Author" },
  { value: "reviewer", label: "Reviewer" },
  { value: "speaker", label: "Speaker" },
];

const everyone: AppRole[] = [...appRoles];
const eventAudience: AppRole[] = ["organizer", "volunteer", "author", "reviewer", "speaker"];
const attendeeRoles: AppRole[] = ["author", "reviewer", "speaker"];
const payingRoles: AppRole[] = ["organizer", "author"];
const announcementRoles: AppRole[] = ["organizer", "volunteer", "author", "reviewer", "speaker"];
const certificateRoles: AppRole[] = [...appRoles];

export const routeRoles: Record<string, AppRole[]> = {
  "/profile": everyone,
  "/dashboard": everyone,
  "/conferences": eventAudience,
  "/sessions": eventAudience,
  "/registrations": attendeeRoles,
  "/payments": payingRoles,
  "/attendance": ["organizer", "volunteer", ...attendeeRoles],
  "/submissions": ["author"],
  "/organizer/submissions": ["organizer"],
  "/reviews": ["organizer", "reviewer"],
  "/sponsors": ["organizer", "volunteer"],
  "/exhibitors": ["organizer", "volunteer"],
  "/forecast": ["organizer", "volunteer"],
  "/content-management": ["organizer"],
  "/announcements": announcementRoles,
  "/certificates": certificateRoles,
  "/search": everyone,
  "/feedback": ["organizer"],
  "/rooms": ["organizer", "volunteer"],
  "/reviewer-workload": ["organizer"],
  "/bottlenecks": ["organizer", "volunteer"],
};

const navigationRoleOverrides: Partial<Record<string, readonly AppRole[]>> = {
  "/reviews": ["reviewer"],
  "/feedback": [],
};

export const navigationItems = [
  ["Dashboard", "/dashboard"],
  ["Conferences", "/conferences"],
  ["Sessions", "/sessions"],
  ["Registrations", "/registrations"],
  ["Payments", "/payments"],
  ["Attendance", "/attendance"],
  ["Submissions", "/submissions"],
  ["Content Management", "/content-management"],
  ["Reviews", "/reviews"],
  ["Sponsors", "/sponsors"],
  ["Exhibitors", "/exhibitors"],
  ["Resource Forecast", "/forecast"],
  ["Bottleneck Detector", "/bottlenecks"],
  ["Room Utilization", "/rooms"],
  ["Reviewer Workload", "/reviewer-workload"],
  ["Feedback", "/feedback"],
  ["Announcements", "/announcements"],
  ["Certificates", "/certificates"],
  ["Profile", "/profile"],
] as const;

export function isAppRole(role: string | null): role is AppRole {
  return role !== null && appRoles.some((appRole) => appRole === role);
}

export function roleHome(role: string | null): string {
  if (!isAppRole(role)) return "/login";
  return "/dashboard";
}

/** Deny unknown routes by default; use the same policy for route and nav visibility. */
export function getAllowedRoles(path: string): readonly AppRole[] { return routeRoles[path] ?? []; }
export function canAccessRoute(path: string, role: string | null): boolean {
  return isAppRole(role) && getAllowedRoles(path).includes(role);
}
export function canSeeNavigationItem(path: string, role: string | null): boolean {
  if (!isAppRole(role)) return false;
  return (navigationRoleOverrides[path] ?? getAllowedRoles(path)).includes(role);
}
export function isEventManagerRole(
  role: string | null
): role is Extract<AppRole, "organizer" | "volunteer"> {
  return role === "organizer" || role === "volunteer";
}
