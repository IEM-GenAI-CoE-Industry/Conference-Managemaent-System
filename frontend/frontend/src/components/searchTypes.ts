export type SearchType = "Conference" | "Session" | "Speaker";

export function normalizeSearchType(value: string | null): SearchType {
  const normalized = value?.toLowerCase();
  if (normalized === "session") return "Session";
  if (normalized === "speaker") return "Speaker";
  return "Conference";
}
