import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { TranscriptPanel, type DisplaySegment } from "@/components/TranscriptPanel";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";
import type { TranscriptLine } from "../../shared/protocol";

const log = createLogger("SessionHistory");

export function SessionHistory() {
  const history = useEngineStore((s) => s.history);
  const setHistory = useEngineStore((s) => s.setHistory);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [openedSessionId, setOpenedSessionId] = useState<string | null>(null);
  const [openedLines, setOpenedLines] = useState<TranscriptLine[] | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [summarizing, setSummarizing] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      // Empty query: SessionDB.search() treats "" as "list all" per its own code.
      const results = await engineService.search("");
      setHistory(results);
    } catch (err) {
      log.error("refresh failed", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function openSession(sessionId: string) {
    setOpenedSessionId(sessionId);
    setOpenedLines(null);
    setSummary(null);
    try {
      const lines = await engineService.getTranscript(sessionId);
      setOpenedLines(lines);
    } catch (err) {
      log.error("open session failed", err);
      setToast(`Failed to open session: ${String(err)}`);
    }
  }

  function closeSession() {
    setOpenedSessionId(null);
    setOpenedLines(null);
    setSummary(null);
  }

  async function exportSession(sessionId: string) {
    try {
      const path = await engineService.exportSession(sessionId);
      setToast(`Exported to ${path}`);
    } catch (err) {
      log.error("export failed", err);
      setToast(`Export failed: ${String(err)}`);
    }
  }

  async function summarizeOpened() {
    if (!openedLines) return;
    setSummarizing(true);
    try {
      const transcriptText = openedLines.map((line) => line.text).join("\n");
      setSummary(await engineService.summarize(transcriptText));
    } catch (err) {
      log.error("summarize failed", err);
      setToast(`Summarize failed: ${String(err)}`);
    } finally {
      setSummarizing(false);
    }
  }

  const openedSegments: DisplaySegment[] = summary
    ? [{ text: summary, start: 0 }]
    : (openedLines ?? []).map((line) => ({ text: line.text, start: line.start_sec }));

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">Session history</h3>
        <Button variant="ghost" size="sm" onClick={() => void refresh()} disabled={loading}>
          Refresh
        </Button>
      </div>
      {toast && (
        <div className="flex items-center justify-between gap-2 rounded-md border bg-muted px-2 py-1.5 text-xs">
          <span className="truncate">{toast}</span>
          <Button variant="ghost" size="xs" onClick={() => setToast(null)}>
            Dismiss
          </Button>
        </div>
      )}
      <ScrollArea className="flex-1">
        <div className="flex flex-col gap-2 pr-2">
          {history.map((session) => (
            <Card
              key={session.session_id}
              className="cursor-pointer transition-colors hover:bg-accent"
              onClick={() => void openSession(session.session_id)}
            >
              <CardContent className="flex items-start justify-between gap-2 p-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{session.session_id}</p>
                  {session.preview && <p className="truncate text-muted-foreground">{session.preview}</p>}
                </div>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={(e) => {
                    e.stopPropagation();
                    void exportSession(session.session_id);
                  }}
                >
                  Export
                </Button>
              </CardContent>
            </Card>
          ))}
          {history.length === 0 && !loading && (
            <p className="text-sm text-muted-foreground">No sessions yet.</p>
          )}
        </div>
      </ScrollArea>

      <Dialog open={openedSessionId !== null} onOpenChange={(open) => !open && closeSession()}>
        <DialogContent className="flex max-h-[80vh] max-w-2xl flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle className="truncate">{openedSessionId}</DialogTitle>
          </DialogHeader>
          <div className="flex items-center justify-end">
            <Button size="sm" onClick={() => void summarizeOpened()} disabled={!openedLines || summarizing}>
              {summarizing ? "Summarizing…" : summary ? "Re-summarize" : "Summarize"}
            </Button>
          </div>
          <div className="h-96 min-h-0">
            <TranscriptPanel segments={openedSegments} />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
