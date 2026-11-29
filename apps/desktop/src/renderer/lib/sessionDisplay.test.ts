import { describe, expect, it } from "vitest";
import type { SessionSummary } from "../../shared/protocol";
import {
  formatTimestamp,
  groupByDay,
  sessionDayGroup,
  sessionKind,
  sessionTimeLabel,
  sessionTitle,
  transcriptToMarkdown,
} from "./sessionDisplay";

function makeSession(overrides: Partial<SessionSummary["row"]> = {}, preview = ""): SessionSummary {
  return {
    row: {
      id: "s1",
      started_at: Math.floor(Date.now() / 1000),
      ended_at: null,
      model: null,
      device: null,
      word_count: 0,
      duration_sec: 0,
      title: null,
      md_path: null,
      notes: null,
      enhanced: null,
      elapsed_sec: 0,
      capture_active: false,
      is_auto_title: true,
      ...overrides,
    },
    preview,
    line_count: 1,
  };
}

describe("sessionTitle", () => {
  it("uses the custom title when set", () => {
    expect(sessionTitle(makeSession({ title: "Meeting with Bruno" }))).toBe("Meeting with Bruno");
  });

  it("derives from the first 8 words of preview when untitled", () => {
    const session = makeSession({}, "one two three four five six seven eight nine ten");
    expect(sessionTitle(session)).toBe("one two three four five six seven eight");
  });

  it("falls back when preview is empty too", () => {
    expect(sessionTitle(makeSession({}, ""))).toBe("Untitled session");
  });

  it("does not crash when the rust engine returns null preview", () => {
    const session = makeSession({});
    (session as { preview: string | null }).preview = null;
    expect(sessionTitle(session)).toBe("Untitled session");
    expect(sessionDayGroup(session)).toBeTruthy();
    expect(sessionTimeLabel(session)).toBeTruthy();
  });

  it("does not crash when all summary fields are null from the engine", () => {
    const session = makeSession({ title: null, model: null, device: null });
    (session as { preview: string | null }).preview = null;
    expect(sessionTitle(session)).toBe("Untitled session");
  });
});

describe("sessionKind", () => {
  it("recognizes a Dictate session by its id prefix", () => {
    expect(sessionKind(makeSession({ id: "dictate_1785700000000000000" }))).toBe("dictate");
  });

  it("recognizes a Transcribe session by its id prefix", () => {
    expect(sessionKind(makeSession({ id: "transcribe_1785700000000000000" }))).toBe("transcribe");
  });

  it("returns null for sessions from before the two modes were distinguished", () => {
    expect(sessionKind(makeSession({ id: "dictation_1785697995" }))).toBeNull();
    expect(sessionKind(makeSession({ id: "2026-07-25_20-59" }))).toBeNull();
  });
});

describe("formatTimestamp", () => {
  it("pads seconds and clamps negative input to 0:00", () => {
    expect(formatTimestamp(65)).toBe("1:05");
    expect(formatTimestamp(-3)).toBe("0:00");
  });
});

describe("transcriptToMarkdown", () => {
  it("renders a title/date header followed by bolded timestamps per line", () => {
    const session = makeSession({ title: "Standup", started_at: new Date(2026, 0, 15, 10, 0, 0).getTime() / 1000 });
    const md = transcriptToMarkdown(session, [
      { start_sec: 0, text: "hello" },
      { start_sec: 65, text: "world" },
    ]);

    expect(md).toContain("# Standup");
    expect(md).toContain("**0:00** hello");
    expect(md).toContain("**1:05** world");
  });
});

describe("sessionDayGroup / groupByDay", () => {
  const now = new Date(2026, 0, 15, 12, 0, 0);

  it("labels the same calendar day as Today", () => {
    expect(sessionDayGroup(makeSession({ started_at: now.getTime() / 1000 }), now)).toBe("Today");
  });

  it("labels the previous calendar day as Yesterday", () => {
    const yesterday = new Date(2026, 0, 14, 23, 0, 0);
    expect(sessionDayGroup(makeSession({ started_at: yesterday.getTime() / 1000 }), now)).toBe("Yesterday");
  });

  it("groups consecutive same-day sessions into one bucket, preserving order", () => {
    const today1 = makeSession({ id: "a", started_at: now.getTime() / 1000 });
    const today2 = makeSession({ id: "b", started_at: now.getTime() / 1000 - 3600 });
    const yesterday = makeSession({
      id: "c",
      started_at: new Date(2026, 0, 14, 10, 0, 0).getTime() / 1000,
    });

    const groups = groupByDay([today1, today2, yesterday], now);

    expect(groups.map((g) => g.label)).toEqual(["Today", "Yesterday"]);
    expect(groups[0]?.sessions).toHaveLength(2);
    expect(groups[1]?.sessions).toHaveLength(1);
  });
});
