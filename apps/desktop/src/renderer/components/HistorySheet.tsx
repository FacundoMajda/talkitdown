import { useEffect, useState } from "react";
import { Copy, Download, History as HistoryIcon, Inbox, MoreHorizontal, Trash2, X } from "lucide-react";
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
import type { SessionSummary } from "../../shared/protocol";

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
      toast.success("Exported", { description: path });
    } catch (err) {
      log.error("export failed", err);
      toast.error("Export failed");
    }
  }

  async function handleExportSrt(session: SessionSummary) {
    try {
      const path = await engineService.exportSessionSrt(session.row.id);
      toast.success("Exported as SRT", { description: path });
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

  // ponytail: client-side filter over the already-loaded `history` array --
  // it's a personal transcript log, not a large multi-tenant table, so
  // there's no need for a debounced round-trip through engineService.search
  // just to filter a list that's already in memory. Revisit if history ever
  // grows large enough for this to lag.
  const needle = query.trim().toLowerCase();
  const filtered = needle
    ? history.filter(
        (s) => sessionTitle(s).toLowerCase().includes(needle) || s.preview.toLowerCase().includes(needle),
      )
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
                <Input
                  placeholder="Search sessions"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="h-8 w-56"
                  aria-label="Search sessions"
                />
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
