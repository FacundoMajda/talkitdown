// Pure presentation helpers for SessionSummary rows -- shared by HomePage's
// recent teaser and HistoryPage's full list so title/date logic exists once.
import type { SessionSummary } from "../../shared/protocol";

/** Falls back to the first ~8 words of the preview when no custom title has
 * been set yet -- mirrors the spirit of apps/tui/tui.py's _maybe_auto_title,
 * but this is pure UI presentation; it never writes back to the DB. */
export function sessionTitle(session: SessionSummary): string {
  const title = session.row.title?.trim();
  if (title) return title;
  const words = session.preview.trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 8).join(" ") || "Untitled session";
}

export type SessionKind = "dictate" | "transcribe" | null;

/** Which mode produced this session -- Dictate (mic, typed at your cursor)
 * and Transcribe (speakers, saved as a transcript) are two separate
 * features and must stay tellable apart in history, not just two labels
 * over otherwise-identical rows. Sessions from before this distinction
 * existed (or created some other way) return null -- no icon shown,
 * rather than guessing. */
export function sessionKindFromId(id: string): SessionKind {
  if (id.startsWith("dictate_")) return "dictate";
  if (id.startsWith("transcribe_")) return "transcribe";
  return null;
}

export function sessionKind(session: SessionSummary): SessionKind {
  return sessionKindFromId(session.row.id);
}

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** "Today" / "Yesterday" / a plain date for anything older -- client-side
 * day-math, no date library needed. Shared by sessionDayGroup (a persisted
 * row) and formatSessionMoment (a live, not-yet-persisted moment) so the
 * two never drift into disagreeing about what counts as "today". */
function dayLabelFor(date: Date, now: Date): string {
  const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return date.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}

export function sessionDayGroup(session: SessionSummary, now = new Date()): string {
  return dayLabelFor(new Date(session.row.started_at * 1000), now);
}

/** Right-aligned clock time for a row, e.g. "10:42". */
export function sessionTimeLabel(session: SessionSummary): string {
  return new Date(session.row.started_at * 1000).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

/** "Today · 1:24 AM" for the transcript panel's live session header -- a
 * recording in progress has no SessionRow yet (nothing persisted until it
 * stops), so this takes a plain Date instead of a SessionSummary. */
export function formatSessionMoment(date: Date, now = new Date()): string {
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${dayLabelFor(date, now)} · ${time}`;
}

/** "0:42", "12:05" -- seconds since the recording began. Shared by the
 * transcript panel's inline labels and the markdown export below so both
 * render identical timestamps. */
export function formatTimestamp(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** Structured markdown for "copy whole transcript" -- title, day/time, then
 * one timestamped line per segment, matching what Granola-style exports
 * look like: a heading block followed by `**m:ss** text` lines. */
export function transcriptToMarkdown(
  session: SessionSummary,
  lines: { start_sec: number; text: string }[],
): string {
  const header = `# ${sessionTitle(session)}\n\n${sessionDayGroup(session)} · ${sessionTimeLabel(session)}\n`;
  const body = lines.map((line) => `**${formatTimestamp(line.start_sec)}** ${line.text}`).join("\n\n");
  return `${header}\n${body}\n`;
}

export interface SessionGroup {
  label: string;
  sessions: SessionSummary[];
}

/** Groups sessions (assumed already ordered newest-first, as list_sessions/
 * search return them) into consecutive "Today" / "Yesterday" / date buckets. */
export function groupByDay(sessions: SessionSummary[], now = new Date()): SessionGroup[] {
  const groups: SessionGroup[] = [];
  for (const session of sessions) {
    const label = sessionDayGroup(session, now);
    const last = groups[groups.length - 1];
    if (last && last.label === label) {
      last.sessions.push(session);
    } else {
      groups.push({ label, sessions: [session] });
    }
  }
  return groups;
}
