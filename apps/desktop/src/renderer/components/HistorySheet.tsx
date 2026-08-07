import { useEffect, useState } from "react";
import { Copy, History as HistoryIcon, MoreHorizontal, Trash2, X } from "lucide-react";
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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SessionRow } from "@/components/SessionRow";
import { SessionViewer } from "@/components/SessionViewer";
import { groupByDay, transcriptToMarkdown } from "@/lib/sessionDisplay";
import { refreshHistory } from "@/lib/history";
import { cn } from "@/lib/utils";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";
import type { SessionSummary } from "../../shared/protocol";

const log = createLogger("HistorySheet");

interface HistorySheetProps {
  /** Rendered as a sidebar nav item (icon + label) -- set when the sidebar
   * itself is collapsed to an icon rail, so this collapses to icon-only too. */
  collapsed?: boolean;
}

/** The only way past sessions ever appear -- a sidebar nav item slides this
 * Sheet over the current screen; there is no standalone History page.
 * Same day-grouped list and hover-only row actions HistoryPage had, just
 * relocated from a permanent tab into an overlay you open and close. */
export function HistorySheet({ collapsed = false }: HistorySheetProps) {
  const history = useEngineStore((s) => s.history);
  const [open, setOpen] = useState(false);
  const [openedSession, setOpenedSession] = useState<SessionSummary | null>(null);
  const [renameTarget, setRenameTarget] = useState<SessionSummary | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SessionSummary | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  useEffect(() => {
    if (open) void refreshHistory();
  }, [open]);

  // Selection is a per-visit thing, not state worth preserving across opens.
  useEffect(() => {
    if (!open) setSelected(new Set());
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

  const groups = groupByDay(history);
  const allSelected = history.length > 0 && selected.size === history.length;

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label="Session history"
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                  collapsed && "justify-center px-0",
                )}
              >
                <HistoryIcon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">History</span>}
              </button>
            </SheetTrigger>
          </TooltipTrigger>
          <TooltipContent side="right">History</TooltipContent>
        </Tooltip>
        <SheetContent className="flex flex-col gap-4 p-6">
          <SheetHeader className="p-0">
            <SheetTitle>Sessions</SheetTitle>
          </SheetHeader>

          {selected.size > 0 && (
            <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2">
              <div className="flex items-center gap-3">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={() => setSelected(allSelected ? new Set() : new Set(history.map((s) => s.row.id)))}
                  aria-label={allSelected ? "Deselect all" : "Select all"}
                />
                <span className="text-sm font-medium">
                  {selected.size} selected
                  {!allSelected && (
                    <button
                      type="button"
                      className="ml-2 text-xs font-normal text-muted-foreground underline-offset-2 hover:underline"
                      onClick={() => setSelected(new Set(history.map((s) => s.row.id)))}
                    >
                      Select all {history.length}
                    </button>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <Button variant="destructive" size="sm" onClick={() => setBulkDeleteOpen(true)}>
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </Button>
                <Button variant="ghost" size="icon-xs" aria-label="Clear selection" onClick={() => setSelected(new Set())}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}

          <ScrollArea className="flex-1">
            <div className="flex flex-col pr-2">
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
                        onOpen={() => setOpenedSession(session)}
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
                              <DropdownMenuItem onSelect={() => void handleExport(session)}>
                                Export
                              </DropdownMenuItem>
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
              {groups.length === 0 && (
                <div className="flex h-full min-h-[50vh] items-center justify-center">
                  <p className="text-sm text-muted-foreground">Nothing yet.</p>
                </div>
              )}
            </div>
          </ScrollArea>
        </SheetContent>
      </Sheet>

      <SessionViewer session={openedSession} onClose={() => setOpenedSession(null)} />

      <Dialog open={renameTarget !== null} onOpenChange={(open) => !open && setRenameTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Rename session</DialogTitle>
          </DialogHeader>
          <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} autoFocus />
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
