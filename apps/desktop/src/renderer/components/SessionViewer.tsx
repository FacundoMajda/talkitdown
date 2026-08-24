import { Component, type ErrorInfo, type ReactNode, useEffect, useState } from "react";
import {
  Copy,
  Download,
  FileText,
  FolderOpen,
  Loader2,
  MessageSquare,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Message, MessageContent, MessageResponse } from "@/components/ui/ai-elements/message";
import { Shimmer } from "@/components/ui/ai-elements/shimmer";
import { EditableTitle } from "@/components/EditableTitle";
import { TranscriptChat } from "@/components/TranscriptChat";
import { TranscriptPanel, type DisplaySegment } from "@/components/TranscriptPanel";
import { refreshHistory } from "@/lib/history";
import { sessionDayGroup, sessionKind, sessionTimeLabel, sessionTitle, transcriptToMarkdown } from "@/lib/sessionDisplay";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { useViewerStore } from "@/stores/useViewerStore";
import { useAiSummarize } from "@/hooks/useAiSummarize";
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
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [resuming, setResuming] = useState(false);
  // 0.5.4: view mode -- transcript, summary, or chat
  const [viewMode, setViewMode] = useState<"transcript" | "summary" | "chat">("transcript");
  const engineStatus = useEngineStore((s) => s.status);
  const setMode = useEngineStore((s) => s.setMode);
  const engineIdle = engineStatus === "Idle" || engineStatus === "Error";
  // 0.5.4: GPU backend badge
  const backend = useEngineStore((s) => s.backend);
  // 0.5.4: streaming summary via Vercel AI SDK IPC
  const aiSummary = useAiSummarize();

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
      // Clear any active AI summary stream
      aiSummary.reset();
      return;
    }
    let cancelled = false;
    setLines(null);
    setLoadError(false);
    setSummary(null);
    // Clear any active AI summary when switching sessions
    aiSummary.reset();
    engineService
      .getTranscript(openedSessionId)
      .then((next) => {
        if (cancelled) return;
        setLines(next);
        console.log("[SessionViewer] lines loaded:", next.length);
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
    try {
      // A fast reachability check first
      const { available, provider } = await engineService.checkLlmProvider();
      if (!available) {
        toast.error(`Can't reach the LLM provider (${provider})`, {
          description: "Check it's running, or update the provider in Settings.",
        });
        return;
      }
      const transcriptText = lines.map((line) => line.text).join("\n");

      // 0.5.4: use streaming via Vercel AI SDK IPC
      await aiSummary.start(transcriptText, "clean");
      // The stream completes via onAiStream; we render from aiSummary state.
      // Clear the batch summary.
      setSummary(null);
    } catch (err) {
      log.error("summarize failed", err);
      toast.error("Couldn't summarize this transcript");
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

  async function confirmDeleteSession() {
    if (!session) return;
    setConfirmDelete(false);
    try {
      await engineService.deleteSession(session.row.id);
      closeViewer(null);
      await refreshHistory();
    } catch (err) {
      log.error("delete failed", err);
      toast.error("Delete failed");
    }
  }

  function deleteOpened() {
    if (!session) return;
    setConfirmDelete(true);
  }

  const segments: DisplaySegment[] = summary
    ? [{ text: summary, start: 0 }]
    : (lines ?? []).map((line) => ({ text: line.text, start: line.start_sec, source: line.source }));

  // 0.5.4: streaming summary is active when aiSummary is streaming
  const isStreaming = aiSummary.isStreaming;

  // SRT needs real per-segment start timestamps -- a loaded session whose lines
  // came back without any (legacy rows, or a dictation session) can't be turned
  // into subtitles. Disabling here is a courtesy; the engine still validates.
  const canExportSrt = !!lines && lines.some((line) => line.start_sec != null);
  const lineCount = lines?.length ?? 0;
  const resumableKind = session ? sessionKind(session) : null;

  // Content renderer -- extracted from the JSX to avoid a long chain of
  // nested ternary expressions that esbuild mis-parses as JSX generics.
  function renderContent() {
    if (loadError) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3">
          <p className="text-sm text-muted-foreground">
            Couldn't load this transcript.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (openedSessionId) {
                void engineService
                  .getTranscript(openedSessionId)
                  .then(setLines)
                  .catch(() => setLoadError(true));
              }
            }}
          >
            Try again
          </Button>
        </div>
      );
    }
    if (lines === null) {
      return (
        <div className="flex flex-col gap-3">
          <Shimmer className="h-5 w-full">Loading transcript...</Shimmer>
          <Shimmer className="h-5 w-11/12" duration={2.5} />
          <Shimmer className="h-5 w-4/5" duration={3} />
        </div>
      );
    }
    if (isStreaming) {
      return (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Generating summary...</span>
          </div>
          {aiSummary.text.length > 0 ? (
            <Message from="assistant">
              <MessageContent>
                <MessageResponse>{aiSummary.text}</MessageResponse>
              </MessageContent>
            </Message>
          ) : null}
        </div>
      );
    }
    if (aiSummary.done && aiSummary.text.length > 0) {
      return (
        <Message from="assistant">
          <MessageContent>
            <MessageResponse>{aiSummary.text}</MessageResponse>
          </MessageContent>
        </Message>
      );
    }
    if (aiSummary.done && aiSummary.error) {
      return (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-center text-muted-foreground">
          <p className="text-sm font-medium">Summary failed</p>
          <p className="max-w-xs text-xs text-muted-foreground/70">
            {aiSummary.error}
          </p>
          <Button variant="outline" size="sm" onClick={() => void summarizeOpened()}>
            Retry
          </Button>
        </div>
      );
    }
    if (summary) {
      return (
        <Message from="assistant">
          <MessageContent>
            <MessageResponse>{summary}</MessageResponse>
          </MessageContent>
        </Message>
      );
    }
    if (viewMode === "chat") {
      return (
        <TranscriptChat
          transcript={lines.map((l) => l.text).join("\n")}
          sessionId={openedSessionId}
          className="h-full"
        />
      );
    }
    return <TranscriptPanel segments={segments} />;
  }

  return (
    <>
    <Dialog open={openedSessionId !== null} onOpenChange={(open) => !open && closeViewer(null)}>
      <DialogContent className="overflow-hidden p-0 md:max-h-[600px] md:max-w-[750px] lg:max-w-[850px]">
        <DialogTitle className="sr-only">Session</DialogTitle>
        <DialogDescription className="sr-only">
          View transcript, summary, and chat.
        </DialogDescription>

        <div className="flex h-[560px]">
          {/* Left sidebar -- nav, session info, actions, delete */}
          <aside className="flex w-56 shrink-0 flex-col border-r bg-muted/20">
            {/* Navigation buttons */}
            <nav className="flex flex-col gap-0.5 p-2">
              <SidebarButton
                icon={FileText}
                label="Transcript"
                badge={lineCount > 0 ? lineCount : undefined}
                active={viewMode === "transcript"}
                onClick={() => {
                  setViewMode("transcript");
                  setSummary(null);
                  aiSummary.reset();
                }}
              />
              <SidebarButton
                icon={Sparkles}
                label="AI Summary"
                active={viewMode === "summary"}
                streaming={isStreaming}
                onClick={() => {
                  if (viewMode === "summary") {
                    setViewMode("transcript");
                    setSummary(null);
                    aiSummary.reset();
                    return;
                  }
                  setViewMode("summary");
                  if (!aiSummary.done && !aiSummary.isStreaming) {
                    void summarizeOpened();
                  }
                }}
              />
              <SidebarButton
                icon={MessageSquare}
                label="Chat"
                active={viewMode === "chat"}
                onClick={() => setViewMode(viewMode === "chat" ? "transcript" : "chat")}
              />
            </nav>

            <div className="mx-2 h-px bg-border" />

            {/* Session info */}
            {session && (
              <div className="flex flex-col gap-1.5 p-3">
                <EditableTitle
                  value={sessionTitle(session)}
                  placeholder="Untitled session"
                  className="text-sm font-semibold"
                  onSave={(title) => {
                    void engineService
                      .renameSession(session.row.id, title)
                      .then(() => refreshHistory());
                  }}
                />
                <p className="text-[11px] text-muted-foreground">
                  {sessionDayGroup(session)} · {sessionTimeLabel(session)}
                </p>
                {backend.kind !== "cpu" && (
                  <Badge variant="secondary" className="self-start text-[10px] px-1.5 py-0">
                    {backend.kind.toUpperCase()}
                    {backend.rtFactor ? ` · ${backend.rtFactor.toFixed(1)}×` : ""}
                  </Badge>
                )}
              </div>
            )}

            <div className="mx-2 h-px bg-border" />

            {/* Actions */}
            <div className="flex flex-col gap-0.5 p-2">
              {session && resumableKind && (
                <SidebarButton
                  icon={RotateCcw}
                  label={resuming ? "Resuming…" : "Resume"}
                  disabled={!engineIdle || resuming}
                  onClick={() => void resumeOpened()}
                />
              )}
              <SidebarButton
                icon={Copy}
                label="Copy"
                disabled={!lines || lines.length === 0}
                onClick={() => void copyTranscript()}
              />

              {/* Export -- two plain buttons instead of a nested Radix
               * DropdownMenu, which nests another Popper/DismissableLayer
               * portal inside this Dialog and triggers the React 19 infinite
               * render loop bug (see Radix issue #3963). */}
              <SidebarButton
                icon={Download}
                label="Export Markdown"
                disabled={!session}
                onClick={() => void exportOpened()}
              />
              <SidebarButton
                icon={Download}
                label="Export SRT"
                disabled={!canExportSrt}
                onClick={() => void exportSrtOpened()}
              />

              <SidebarButton
                icon={FolderOpen}
                label="Open folder"
                onClick={() => void openSessionsFolder()}
              />
            </div>

            <div className="mt-auto" />
            <div className="mx-2 h-px bg-border" />

            {/* Delete */}
            <div className="p-2">
              <SidebarButton
                icon={Trash2}
                label="Delete"
                destructive
                onClick={() => void deleteOpened()}
              />
            </div>
          </aside>

          {/* Right content -- wraps rendering in an ErrorBoundary so a bad
              transcript/segment/chat payload surfaces visibly instead of
              nuking the whole dialog. */}
          <main className="flex flex-1 flex-col overflow-hidden">
            <ErrorBoundaryWrapper>
              <div className="flex-1 overflow-y-auto px-4 py-3">
                {renderContent()}
              </div>
            </ErrorBoundaryWrapper>
          </main>
        </div>
      </DialogContent>
    </Dialog>

    {confirmDelete ? (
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
            <AlertDialogAction variant="destructive" onClick={() => void confirmDeleteSession()}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    ) : null}
    </>
  );
}

/** Thin wrapper around the class-based boundary so the JSX reads naturally and
 * we can swap in a fallback / reset hook later without touching call sites. */
function ErrorBoundaryWrapper({ children }: { children: ReactNode }) {
  return <ContentErrorBoundary>{children}</ContentErrorBoundary>;
}

interface EBState {
  error: Error | null;
}

/** Catches render-time crashes inside the right pane and surfaces them inline
 * instead of nuking the whole dialog. Logs the message + stack + React
 * component stack so we can grep the console after a crash report. */
class ContentErrorBoundary extends Component<{ children: ReactNode }, EBState> {
  state: EBState = { error: null };

  static getDerivedStateFromError(error: Error): EBState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[SessionViewer] render crash:", error.message, error.stack);
    console.error("[SessionViewer] component stack:", info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex flex-col gap-2 p-4">
          <p className="text-sm font-semibold text-destructive">Render error caught</p>
          <pre className="whitespace-pre-wrap rounded-md bg-destructive/10 p-3 text-xs text-destructive">
            {this.state.error.message}
          </pre>
          <p className="text-xs text-muted-foreground">
            Check DevTools console for full stack.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

interface SidebarButtonProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  active?: boolean;
  streaming?: boolean;
  badge?: number | string | undefined;
  destructive?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** Plain button styled to fit the sidebar nav/action list. Keeps icon + label
 * + optional badge on one row, with active/streaming/destructive variants. */
function SidebarButton({
  icon: Icon,
  label,
  active,
  streaming,
  badge,
  destructive,
  disabled,
  onClick,
}: SidebarButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium transition-colors",
        active
          ? "bg-accent text-accent-foreground"
          : "hover:bg-accent/50 text-muted-foreground",
        destructive && "text-destructive hover:bg-destructive/10",
        disabled && "pointer-events-none opacity-50"
      )}
    >
      {streaming ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <Icon className="h-4 w-4" />
      )}
      <span className="flex-1 text-left">{label}</span>
      {badge != null && (
        <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
          {badge}
        </Badge>
      )}
    </button>
  );
}

/** Tiny classnames helper. Filters falsy values, joins the rest with spaces. */
function cn(...classes: (string | boolean | undefined | null)[]) {
  return classes.filter(Boolean).join(" ");
}
