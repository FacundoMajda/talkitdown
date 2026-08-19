import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Download, History as HistoryIcon, Inbox, Loader2, MoreHorizontal, Trash2, X } from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SessionRow } from "@/components/SessionRow";
import { groupByDay, sessionTitle, transcriptToMarkdown } from "@/lib/sessionDisplay";
import { refreshHistory } from "@/lib/history";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { useViewerStore } from "@/stores/useViewerStore";
import { createLogger } from "../../shared/logger";
import type { SessionSummary, TranscriptLine } from "../../shared/protocol";

const log = createLogger("HistorySheet");

/** The only way past sessions ever appear -- a sidebar nav item opens this
 * Dialog over the current screen; there is no standalone History page.
 * Same dialog+sidebar shell as SettingsDialog (a left rail next to a
 * scrollable content pane) -- "Sessions" is the only rail item today since
 * there's no trash/soft-delete concept in the engine to back a "Trash" item
 * yet, but the shell is ready for one. Same day-grouped list and hover-only
 * row actions HistoryPage had, just centered instead of sliding from the
 * side, with a search box added to filter the already-loaded list. */
export function HistorySheet() {
  const history = useEngineStore((s) => s.history);
  const openSession = useViewerStore((s) => s.setOpenedSessionId);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [renameTarget, setRenameTarget] = useState<SessionSummary | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SessionSummary | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  useEffect(() => {
    if (open) void refreshHistory();
  }, [open]);

  // Selection and any in-progress search are per-visit things, not state
  // worth preserving across opens.
  useEffect(() => {
    if (!open) {
      setSelected(new Set());
      setQuery("");
    }
  }, [open]);

  // Server-side FTS search: when the query box is non-empty we run
  // engineService.search() (SQLite FTS5 across the FULL transcript, not
  // just title+preview) and pair each result with a 2-line snippet built
  // from the actual transcript lines, so "find the meeting where we
  // talked about Q3 roadmap" finds it even when "Q3 roadmap" never made
  // it into the title. Debounced + cancelled so fast typing doesn't
  // stack requests.
  const [searchHits, setSearchHits] = useState<SessionSummary[] | null>(null);
  const [snippets, setSnippets] = useState<Record<string, { preview: React.ReactNode; matchKind: "title" | "content" }>>({});
  const [searching, setSearching] = useState(false);
  const searchReqRef = useRef(0);

  useEffect(() => {
    const needle = query.trim();
    if (!open || needle.length === 0) {
      setSearchHits(null);
      setSnippets({});
      setSearching(false);
      return;
    }
    setSearching(true);
    const reqId = ++searchReqRef.current;
    const handle = setTimeout(async () => {
      try {
        const hits = await engineService.search(needle, 50);
        if (reqId !== searchReqRef.current) return; // a newer query superseded us
        setSearchHits(hits);
        // Build a snippet per hit. getTranscript() per hit is the only way to
        // get the surrounding match context without teaching the FTS query to
        // return snippet() output -- and parallelizing them is fine since the
        // typical result count is small and the IPC channel is already a
        // round-trip per call.
        const entries = await Promise.all(
          hits.map(async (h) => {
            const title = (h.row.title ?? "").toLowerCase();
            const matchKind: "title" | "content" = title.includes(needle.toLowerCase())
              ? "title"
              : "content";
            if (matchKind === "title") {
              return [h.row.id, { preview: truncate(h.preview, 160), matchKind }] as const;
            }
            try {
              const lines = await engineService.getTranscript(h.row.id);
              const snippet = buildSnippet(lines, needle);
              return [h.row.id, { preview: snippet, matchKind }] as const;
            } catch {
              return [h.row.id, { preview: truncate(h.preview, 160), matchKind }] as const;
            }
          }),
        );
        if (reqId !== searchReqRef.current) return;
        setSnippets(Object.fromEntries(entries));
      } catch (err) {
        log.error("search failed", err);
        if (reqId !== searchReqRef.current) return;
        setSearchHits([]);
        setSnippets({});
      } finally {
        if (reqId === searchReqRef.current) setSearching(false);
      }
    }, 200);
    return () => clearTimeout(handle);
  }, [query, open]);

  /** Plain-text truncate for the cheap "title match" preview path -- the real
   * 2-line snippet is only worth the getTranscript round-trip when the
   * match is in the body. */
  function truncate(s: string, n: number): string {
    return s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`;
  }

  /** Build a 2-line preview around the first transcript line that contains
   * any of the query's terms. Surrounding lines give just enough context
   * to confirm "yes, this is the one" without dumping the full transcript
   * into a search result; the line-clamp-2 in SessionRow takes care of
   * truncating visually. Matched terms are wrapped in <mark> so the eye
   * lands on the word that triggered the hit. */
  function buildSnippet(lines: TranscriptLine[], query: string): React.ReactNode {
    const terms = query
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 0 && t.length < 32);
    if (terms.length === 0) return truncate(lines.map((l) => l.text).join(" "), 160);
    const hitIdx = lines.findIndex((l) => terms.some((t) => l.text.toLowerCase().includes(t)));
    if (hitIdx === -1) return truncate(lines.map((l) => l.text).join(" "), 160);
    const start = Math.max(0, hitIdx - 1);
    const end = Math.min(lines.length - 1, hitIdx + 1);
    const window = lines.slice(start, end + 1).map((l) => l.text);
    const text = window.join(" ");
    const pattern = new RegExp(
      `(${terms.map(escapeRegExp).join("|")})`,
      "gi",
    );
    const parts = text.split(pattern);
    return parts.map((part, i) =>
      // Odd indices are the captured groups from the alternation.
      i % 2 === 1 ? (
        <mark
          key={i}
          className="rounded-sm bg-yellow-200/60 px-0.5 text-foreground dark:bg-yellow-500/30"
        >
          {part}
        </mark>
      ) : (
        <span key={i}>{part}</span>
      ),
    );
  }

  function escapeRegExp(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleCopy(session: SessionSummary) {
    try {
      const lines = await engineService.getTranscript(session.row.id);
      await navigator.clipboard.writeText(transcriptToMarkdown(session, lines));
      toast.success("Transcript copied", { description: "Markdown with timestamps" });
    } catch (err) {
      log.error("copy failed", err);
      toast.error("Copy failed");
    }
  }

  async function handleExport(session: SessionSummary) {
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

  async function handleExportSrt(session: SessionSummary) {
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

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    try {
      await engineService.deleteSession(deleteTarget.row.id);
      setDeleteTarget(null);
      await refreshHistory();
    } catch (err) {
      log.error("delete failed", err);
      toast.error("Delete failed");
    }
  }

  async function handleBulkDeleteConfirm() {
    setBulkDeleting(true);
    // Settled, not all -- one failed delete (already-gone row, a storage
    // hiccup) shouldn't stop the rest of a batch from going through.
    const results = await Promise.allSettled([...selected].map((id) => engineService.deleteSession(id)));
    const failed = results.filter((r) => r.status === "rejected").length;
    setBulkDeleting(false);
    setBulkDeleteOpen(false);
    setSelected(new Set());
    await refreshHistory();
    if (failed > 0) {
      log.error(`bulk delete: ${failed}/${results.length} failed`);
      toast.error(failed === results.length ? "Delete failed" : `Deleted, but ${failed} couldn't be removed`);
    }
  }

  async function handleRenameSave() {
    if (!renameTarget) return;
    try {
      await engineService.renameSession(renameTarget.row.id, renameValue.trim());
      setRenameTarget(null);
      await refreshHistory();
    } catch (err) {
      log.error("rename failed", err);
      toast.error("Rename failed");
    }
  }

  // When a query is active, the displayed list comes from server-side FTS
  // (searchHits) -- matches against the full transcript, not just title +
  // preview. When empty, fall back to the in-memory history list so the
  // default browse experience stays instant. `needle` is kept around for
  // the "no matches" empty state below.
  const needle = query.trim();
  const filtered = needle
    ? (searchHits ?? [])
    : history;
  const groups = groupByDay(filtered);
  const allSelected = filtered.length > 0 && selected.size === filtered.length;

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <SidebarMenuButton tooltip="History">
            <HistoryIcon />
            <span>History</span>
          </SidebarMenuButton>
        </DialogTrigger>
        <DialogContent className="overflow-hidden p-0 md:max-h-[600px] md:max-w-[750px] lg:max-w-[850px]">
          <DialogTitle className="sr-only">Sessions</DialogTitle>
          <DialogDescription className="sr-only">Browse, rename, export, and delete past sessions.</DialogDescription>
          <SidebarProvider className="items-start">
            <Sidebar collapsible="none" className="hidden md:flex">
              <SidebarContent>
                <SidebarGroup>
                  <SidebarGroupContent>
                    <SidebarMenu>
                      <SidebarMenuItem>
                        <SidebarMenuButton isActive>
                          <Inbox />
                          <span>Sessions</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    </SidebarMenu>
                  </SidebarGroupContent>
                </SidebarGroup>
              </SidebarContent>
            </Sidebar>
            <main className="flex h-[560px] flex-1 flex-col overflow-hidden">
              <header className="flex h-14 shrink-0 items-center justify-between gap-2 px-4">
                <span className="text-sm font-semibold">Sessions</span>
                <div className="flex items-center gap-2">
                  {searching && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                  <Input
                    placeholder="Search transcripts"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="h-8 w-56"
                    aria-label="Search sessions"
                  />
                </div>
              </header>

              <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
                {selected.size > 0 && (
                  <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2">
                    <div className="flex items-center gap-3">
                      <Checkbox
                        checked={allSelected}
                        onCheckedChange={() =>
                          setSelected(allSelected ? new Set() : new Set(filtered.map((s) => s.row.id)))
                        }
                        aria-label={allSelected ? "Deselect all" : "Select all"}
                      />
                      <span className="text-sm font-medium">
                        {selected.size} selected
                        {!allSelected && (
                          <button
                            type="button"
                            className="ml-2 text-xs font-normal text-muted-foreground underline-offset-2 hover:underline"
                            onClick={() => setSelected(new Set(filtered.map((s) => s.row.id)))}
                          >
                            Select all {filtered.length}
                          </button>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="destructive" size="sm" onClick={() => setBulkDeleteOpen(true)}>
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Clear selection"
                        onClick={() => setSelected(new Set())}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex flex-col">
                  {groups.map((group, i) => (
                    <div key={group.label} className="flex flex-col">
                      {i > 0 && <Separator className="my-4" />}
                      <h3 className="pb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        {group.label}
                      </h3>
                      <div className="flex flex-col divide-y divide-border/60">
                        {group.sessions.map((session) => (
                          <SessionRow
                            key={session.row.id}
                            session={session}
                            onOpen={() => openSession(session.row.id)}
                            selection={{
                              checked: selected.has(session.row.id),
                              onToggle: () => toggleSelected(session.row.id),
                              active: selected.size > 0,
                            }}
                            searchResult={needle ? snippets[session.row.id] : undefined}
                            actions={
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
                                  <DropdownMenuItem
                                    onSelect={() => {
                                      setRenameTarget(session);
                                      setRenameValue(session.row.title ?? "");
                                    }}
                                  >
                                    Rename
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onSelect={() => void handleCopy(session)}>
                                    <Copy className="h-3.5 w-3.5" />
                                    Copy transcript
                                  </DropdownMenuItem>
                                  <DropdownMenuSub>
                                    <DropdownMenuSubTrigger>
                                      <Download className="h-3.5 w-3.5" />
                                      Export
                                    </DropdownMenuSubTrigger>
                                    <DropdownMenuPortal>
                                      <DropdownMenuSubContent align="end">
                                        <DropdownMenuItem onSelect={() => void handleExport(session)}>
                                          Markdown (.md)
                                        </DropdownMenuItem>
                                        <DropdownMenuItem onSelect={() => void handleExportSrt(session)}>
                                          SRT subtitles (.srt)
                                        </DropdownMenuItem>
                                      </DropdownMenuSubContent>
                                    </DropdownMenuPortal>
                                  </DropdownMenuSub>
                                  <DropdownMenuItem
                                    variant="destructive"
                                    onSelect={(e) => {
                                      e.preventDefault();
                                      setDeleteTarget(session);
                                    }}
                                  >
                                    Delete
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            }
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                  {groups.length === 0 && needle && (
                    <Empty className="min-h-[50vh]">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <Inbox />
                        </EmptyMedia>
                        <EmptyTitle>No matching sessions</EmptyTitle>
                        <EmptyDescription>Try a different search term.</EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  )}
                  {groups.length === 0 && !needle && (
                    <Empty className="min-h-[50vh]">
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <Inbox />
                        </EmptyMedia>
                        <EmptyTitle>No sessions yet</EmptyTitle>
                        <EmptyDescription>
                          Start a Dictate or Transcribe recording and it'll show up here.
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  )}
                </div>
              </div>
            </main>
          </SidebarProvider>
        </DialogContent>
      </Dialog>

      <Dialog open={renameTarget !== null} onOpenChange={(open) => !open && setRenameTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Rename session</DialogTitle>
          </DialogHeader>
          <Input
            aria-label="New session title"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            autoFocus
          />
          <DialogFooter>
            <Button onClick={() => void handleRenameSave()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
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
            <AlertDialogAction variant="destructive" onClick={() => void handleDeleteConfirm()}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={bulkDeleteOpen} onOpenChange={(open) => !open && setBulkDeleteOpen(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selected.size} session{selected.size === 1 ? "" : "s"}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes each transcript and its markdown export, if any. This can't be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={bulkDeleting} onClick={() => void handleBulkDeleteConfirm()}>
              {bulkDeleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
