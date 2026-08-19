import { useEffect, useState } from "react";
import { Copy, Download, FolderOpen, MoreHorizontal, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { EditableTitle } from "@/components/EditableTitle";
import { TranscriptPanel, type DisplaySegment } from "@/components/TranscriptPanel";
import { refreshHistory } from "@/lib/history";
import { sessionDayGroup, sessionKind, sessionTimeLabel, sessionTitle, transcriptToMarkdown } from "@/lib/sessionDisplay";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { useViewerStore } from "@/stores/useViewerStore";
import { createLogger } from "../../shared/logger";
import type { SessionSummary, TranscriptLine } from "../../shared/protocol";

const log = createLogger("SessionViewer");

/** Read-only transcript view for a past session -- the one "open a session"
 * experience shared by Home's recent teaser and the full History list. The
 * session being viewed lives in useViewerStore (single instance, one source
 * of truth), so opening from Home and then History doesn't open two
 * viewers side by side -- the same dialog re-targets to the new id. */
export function SessionViewer() {
  const openedSessionId = useViewerStore((s) => s.openedSessionId);
  const closeViewer = useViewerStore((s) => s.setOpenedSessionId);
  const history = useEngineStore((s) => s.history);
  const session: SessionSummary | null = openedSessionId
    ? (history.find((s) => s.row.id === openedSessionId) ?? null)
    : null;
  const [lines, setLines] = useState<TranscriptLine[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [resuming, setResuming] = useState(false);
  const engineStatus = useEngineStore((s) => s.status);
  const setMode = useEngineStore((s) => s.setMode);
  const engineIdle = engineStatus === "Idle" || engineStatus === "Error";

  // B1 fix: a stale response from session A must NOT clobber session B when
  // the user switches fast. The `cancelled` flag closes over the specific
  // load attempt; the effect cleanup flips it when `openedSessionId` changes.
  // B4 fix: dep is the id (string), not the session object -- a rename
  // refreshes `history` with a new object reference but the id stays the
  // same, so the effect doesn't re-fire and reload the whole transcript.
  useEffect(() => {
    if (!openedSessionId) {
      setLines(null);
      setLoadError(false);
      setSummary(null);
      return;
    }
    let cancelled = false;
    setLines(null);
    setLoadError(false);
    setSummary(null);
    engineService
      .getTranscript(openedSessionId)
      .then((next) => {
        if (cancelled) return;
        setLines(next);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        log.error("open session failed", err);
        setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [openedSessionId]);

  async function summarizeOpened() {
    if (!lines) return;
    setSummarizing(true);
    try {
      // A fast reachability check first -- summarize() itself swallows a
      // down provider into "return the transcript unchanged" only after
      // its own full retry budget (up to ~45s at default settings), which
      // reads as the button being stuck with no explanation. This turns
      // that into an immediate, actionable message instead.
      const { available, provider } = await engineService.checkLlmProvider();
      if (!available) {
        toast.error(`Can't reach the LLM provider (${provider})`, {
          description: "Check it's running, or update the provider in Settings.",
        });
        return;
      }
      const transcriptText = lines.map((line) => line.text).join("\n");
      setSummary(await engineService.summarize(transcriptText));
    } catch (err) {
      log.error("summarize failed", err);
      toast.error("Couldn't summarize this transcript");
    } finally {
      setSummarizing(false);
    }
  }

  async function copyTranscript() {
    if (!session || !lines) return;
    try {
      await navigator.clipboard.writeText(transcriptToMarkdown(session, lines));
      toast.success("Transcript copied", { description: "Markdown with timestamps" });
    } catch (err) {
      log.error("copy failed", err);
      toast.error("Copy failed");
    }
  }

  async function exportOpened() {
    if (!session) return;
    try {
      const path = await engineService.exportSession(session.row.id);
      toast.success("Exported", {
        description: path,
        action: {
          label: "Open folder",
          onClick: () => {
            void engineService.revealInFolder(path);
          },
        },
      });
    } catch (err) {
      log.error("export failed", err);
      toast.error("Export failed");
    }
  }

  async function exportSrtOpened() {
    if (!session) return;
    try {
      const path = await engineService.exportSessionSrt(session.row.id);
      toast.success("Exported as SRT", {
        description: path,
        action: {
          label: "Open folder",
          onClick: () => {
            void engineService.revealInFolder(path);
          },
        },
      });
    } catch (err) {
      log.error("srt export failed", err);
      toast.error("SRT export failed", {
        description: err instanceof Error ? err.message : "This session has no timestamps",
      });
    }
  }

  async function openSessionsFolder() {
    try {
      const paths = await engineService.getPaths();
      await engineService.openFolder(paths.sessionsDir);
    } catch (err) {
      log.error("open sessions folder failed", err);
      toast.error("Couldn't open the sessions folder");
    }
  }

  async function resumeOpened() {
    if (!session) return;
    const kind = sessionKind(session);
    if (!kind) return; // sessions from before the dictate_/transcribe_ split can't be resumed safely
    setResuming(true);
    try {
      setMode(kind);
      const args = { mic: kind === "dictate", resume_session_id: session.row.id };
      await (kind === "dictate" ? engineService.startDictation(args) : engineService.startTranscription(args));
      closeViewer(null);
    } catch (err) {
      log.error("resume failed", err);
      toast.error("Couldn't resume this session");
    } finally {
      setResuming(false);
    }
  }

  async function deleteOpened() {
    if (!session) return;
    try {
      await engineService.deleteSession(session.row.id);
      setConfirmDelete(false);
      closeViewer(null);
      await refreshHistory();
    } catch (err) {
      log.error("delete failed", err);
      toast.error("Delete failed");
    }
  }

  const segments: DisplaySegment[] = summary
    ? [{ text: summary, start: 0 }]
    : (lines ?? []).map((line) => ({ text: line.text, start: line.start_sec, source: line.source }));

  // SRT needs real per-segment start timestamps -- a loaded session whose lines
  // came back without any (legacy rows, or a dictation session) can't be turned
  // into subtitles. Disabling here is a courtesy; the engine still validates.
  const canExportSrt = !!lines && lines.some((line) => line.start_sec != null);

  return (
    <Dialog open={openedSessionId !== null} onOpenChange={(open) => !open && closeViewer(null)}>
      <DialogContent className="flex max-h-[85vh] max-w-3xl flex-col gap-1 overflow-hidden">
        <DialogHeader className="gap-1">
          <DialogTitle asChild>
            <div>
              {/* EditableTitle renders as a <button>, not a heading -- give
               * screen readers a real heading to land on without touching
               * the visible, click-to-rename control. */}
              {session && <h2 className="sr-only">{sessionTitle(session)}</h2>}
              {session && (
                <EditableTitle
                  value={sessionTitle(session)}
                  placeholder="Untitled session"
                  className="text-lg font-semibold"
                  onSave={(title) => {
                    void engineService.renameSession(session.row.id, title).then(() => refreshHistory());
                  }}
                />
              )}
            </div>
          </DialogTitle>
          {session && (
            <p className="text-xs text-muted-foreground">
              {sessionDayGroup(session)} · {sessionTimeLabel(session)}
            </p>
          )}
        </DialogHeader>
        <div className="flex items-center justify-end gap-1">
        {session && sessionKind(session) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void resumeOpened()}
            disabled={!engineIdle || resuming}
            title={!engineIdle ? "Stop the current recording first" : undefined}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {resuming ? "Resuming" : "Resume"}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void copyTranscript()}
          disabled={!lines || lines.length === 0}
        >
          <Copy className="h-3.5 w-3.5" />
          Copy
        </Button>
        {/* B2 fix: once summarized, there was no way to see the raw transcript
         * again without closing and reopening. Now the Summarize button
         * becomes a "Show original" toggle when a summary is active. */}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => (summary ? setSummary(null) : void summarizeOpened())}
          disabled={!lines || summarizing}
        >
          {summarizing ? "Summarizing" : summary ? "Show original" : "Summarize"}
        </Button>
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-xs" aria-label="Session actions">
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent side="bottom">Session actions</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end">
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Download className="h-3.5 w-3.5" />
                Export
              </DropdownMenuSubTrigger>
              <DropdownMenuPortal>
                <DropdownMenuSubContent align="end">
                  <DropdownMenuItem onSelect={() => void exportOpened()}>
                    Markdown (.md)
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => void exportSrtOpened()}
                    disabled={!canExportSrt}
                    title={canExportSrt ? undefined : "This session has no timestamps"}
                  >
                    SRT subtitles (.srt)
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>
            <DropdownMenuItem onSelect={() => void openSessionsFolder()}>
              <FolderOpen className="h-3.5 w-3.5" />
              Open sessions folder
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}>
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        </div>
        <div className="h-[60vh] min-h-0">
          {loadError ? (
            <div className="flex h-full flex-col items-center justify-center gap-3">
              <p className="text-sm text-muted-foreground">Couldn't load this transcript.</p>
              <Button variant="outline" size="sm" onClick={() => openedSessionId && void engineService.getTranscript(openedSessionId).then(setLines).catch(() => setLoadError(true))}>
                Try again
              </Button>
            </div>
          ) : lines === null ? (
            <div className="flex flex-col gap-3 px-2 pt-2">
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-11/12" />
              <Skeleton className="h-5 w-4/5" />
            </div>
          ) : (
            <TranscriptPanel segments={segments} />
          )}
        </div>
      </DialogContent>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this session?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the transcript and its markdown export, if any. This can't be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void deleteOpened()}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}