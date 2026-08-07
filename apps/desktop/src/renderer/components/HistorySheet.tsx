import { useEffect, useState } from "react";
import { Copy, History as HistoryIcon, MoreHorizontal } from "lucide-react";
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
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";
import type { SessionSummary } from "../../shared/protocol";

const log = createLogger("HistorySheet");

/** The only way past sessions ever appear -- a quiet corner icon slides this
 * Sheet over the current screen; there is no standalone History page.
 * Same day-grouped list and hover-only row actions HistoryPage had, just
 * relocated from a permanent tab into an overlay you open and close. */
export function HistorySheet() {
  const history = useEngineStore((s) => s.history);
  const [open, setOpen] = useState(false);
  const [openedSession, setOpenedSession] = useState<SessionSummary | null>(null);
  const [renameTarget, setRenameTarget] = useState<SessionSummary | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SessionSummary | null>(null);

  useEffect(() => {
    if (open) void refreshHistory();
  }, [open]);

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

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Session history"
                className="opacity-40 transition-opacity hover:opacity-100"
              >
                <HistoryIcon className="h-4 w-4" />
              </Button>
            </SheetTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">History</TooltipContent>
        </Tooltip>
        <SheetContent className="flex flex-col gap-4 p-6">
          <SheetHeader className="p-0">
            <SheetTitle>Sessions</SheetTitle>
          </SheetHeader>

          <ScrollArea className="flex-1">
            <div className="flex flex-col pr-2">
              {groups.map((group, i) => (
                <div key={group.label} className="flex flex-col">
                  {i > 0 && <Separator className="my-4" />}
                  <h3 className="pb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    {group.label}
                  </h3>
                  <div className="flex flex-col divide-y divide-border/60">
                    {group.sessions.map((session) => (
                      <SessionRow
                        key={session.row.id}
                        session={session}
                        onOpen={() => setOpenedSession(session)}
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
    </>
  );
}
