import { useState } from "react";
import { Copy, Pencil, Plus, Trash2 } from "lucide-react";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import * as engineService from "@/services/engine";
import type { LlmTemplate } from "../../shared/protocol";

/** The 4 built-in templates with their descriptions. */
const BUILTIN_TEMPLATES: LlmTemplate[] = [
  {
    id: "clean",
    label: "Clean transcript",
    description: "Light cleanup: fix filler words, punctuation, and formatting. Default.",
    output_format: "markdown",
    system_prompt: "You are a transcript editor. Clean up the following transcript...",
    built_in: true,
  },
  {
    id: "meeting",
    label: "Meeting notes",
    description: "Summary + Key decisions + Action items with checkboxes.",
    output_format: "markdown",
    system_prompt: "You are a meeting notes assistant. From the transcript, produce...",
    built_in: true,
  },
  {
    id: "action_items",
    label: "Action items only",
    description: "Bulleted list of action items with optional owner and deadline.",
    output_format: "markdown",
    system_prompt: "Extract action items from the transcript...",
    built_in: true,
  },
  {
    id: "standup",
    label: "Standup notes",
    description: "Yesterday / Today / Blockers per participant.",
    output_format: "markdown",
    system_prompt: "Format this standup transcript into structured notes...",
    built_in: true,
  },
];

interface TemplateFormData {
  id: string;
  label: string;
  description: string;
  output_format: "markdown" | "json";
  system_prompt: string;
  user_instructions: string;
}

const EMPTY_FORM: TemplateFormData = {
  id: "",
  label: "",
  description: "",
  output_format: "markdown",
  system_prompt: "",
  user_instructions: "",
};

interface AITemplatesPanelProps {
  customTemplates: LlmTemplate[];
  onTemplatesChange: (templates: LlmTemplate[]) => void;
}

export function AITemplatesPanel({ customTemplates, onTemplatesChange }: AITemplatesPanelProps) {
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<TemplateFormData | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LlmTemplate | null>(null);
  const [saving, setSaving] = useState(false);

  function openAddDialog() {
    setEditingTemplate({ ...EMPTY_FORM });
    setEditDialogOpen(true);
  }

  function openEditDialog(template: LlmTemplate) {
    setEditingTemplate({
      id: template.id,
      label: template.label,
      description: template.description ?? "",
      output_format: template.output_format,
      system_prompt: template.system_prompt,
      user_instructions: template.user_instructions ?? "",
    });
    setEditDialogOpen(true);
  }

  function openEditCopy(builtin: LlmTemplate) {
    setEditingTemplate({
      id: "",
      label: `${builtin.label} (copy)`,
      description: builtin.description ?? "",
      output_format: builtin.output_format,
      system_prompt: builtin.system_prompt,
      user_instructions: builtin.user_instructions ?? "",
    });
    setEditDialogOpen(true);
  }

  async function saveTemplate() {
    if (!editingTemplate) return;
    if (!editingTemplate.label.trim()) {
      toast.error("Label is required");
      return;
    }
    if (!editingTemplate.system_prompt.trim()) {
      toast.error("System prompt is required");
      return;
    }
    if (editingTemplate.system_prompt.length > 2000) {
      toast.error("System prompt must be 2000 characters or less");
      return;
    }

    setSaving(true);
    try {
      const isNew = !editingTemplate.id;
      const id = editingTemplate.id || `custom_${Date.now()}`;
      const newTemplate: LlmTemplate = {
        id,
        label: editingTemplate.label.trim(),
        description: editingTemplate.description.trim() || undefined,
        output_format: editingTemplate.output_format,
        system_prompt: editingTemplate.system_prompt.trim(),
        user_instructions: editingTemplate.user_instructions.trim() || undefined,
      } as LlmTemplate;

      let updated: LlmTemplate[];
      if (isNew) {
        updated = [...customTemplates, newTemplate];
      } else {
        updated = customTemplates.map((t) => (t.id === id ? newTemplate : t));
      }

      await engineService.setSettings({ llm_templates: updated });
      onTemplatesChange(updated);
      setEditDialogOpen(false);
      toast.success(isNew ? "Template added" : "Template updated");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save template");
    } finally {
      setSaving(false);
    }
  }

  async function deleteTemplate(template: LlmTemplate) {
    try {
      const updated = customTemplates.filter((t) => t.id !== template.id);
      await engineService.setSettings({ llm_templates: updated });
      onTemplatesChange(updated);
      setDeleteTarget(null);
      toast.success("Template deleted");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to delete template");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {/* Built-in templates */}
      {BUILTIN_TEMPLATES.map((t) => (
        <div
          key={t.id}
          className="group flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted/50 transition-colors"
        >
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm">{t.label}</span>
              <Badge variant="outline" className="text-[9px] px-1 py-0 font-normal text-muted-foreground">
                Built-in
              </Badge>
            </div>
            {t.description && (
              <p className="text-xs text-muted-foreground/70 truncate mt-0.5">{t.description}</p>
            )}
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                className="opacity-0 group-hover:opacity-100 transition-opacity"
                onClick={() => openEditCopy(t)}
              >
                <Copy className="h-3 w-3" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="left">Edit copy as custom template</TooltipContent>
          </Tooltip>
        </div>
      ))}

      {/* Custom templates */}
      {customTemplates.length > 0 && (
        <>
          <div className="h-px bg-border/60 my-1" />
          {customTemplates.map((t) => (
            <div
              key={t.id}
              className="group flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted/50 transition-colors"
            >
              <div className="flex-1 min-w-0">
                <span className="text-sm">{t.label}</span>
                {t.description && (
                  <p className="text-xs text-muted-foreground/70 truncate mt-0.5">{t.description}</p>
                )}
              </div>
              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon-xs" onClick={() => openEditDialog(t)}>
                      <Pencil className="h-3 w-3" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="left">Edit</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon-xs" onClick={() => setDeleteTarget(t)}>
                      <Trash2 className="h-3 w-3 text-destructive" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="left">Delete</TooltipContent>
                </Tooltip>
              </div>
            </div>
          ))}
        </>
      )}

      {/* Add button */}
      <Button variant="outline" size="sm" className="w-fit mt-1" onClick={openAddDialog}>
        <Plus className="h-3.5 w-3.5 mr-1" />
        Add template
      </Button>

      {/* Add/Edit dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingTemplate?.id ? "Edit template" : "Add template"}</DialogTitle>
            <DialogDescription>
              Create a custom summarization template with your own instructions.
            </DialogDescription>
          </DialogHeader>
          {editingTemplate && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="template-label">Label *</Label>
                <Input
                  id="template-label"
                  value={editingTemplate.label}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, label: e.target.value })
                  }
                  placeholder="e.g. Weekly report"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="template-description">Description</Label>
                <Input
                  id="template-description"
                  value={editingTemplate.description}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, description: e.target.value })
                  }
                  placeholder="Short description (optional)"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="template-format">Output format</Label>
                <Select
                  value={editingTemplate.output_format}
                  onValueChange={(value: "markdown" | "json") =>
                    setEditingTemplate({ ...editingTemplate, output_format: value })
                  }
                >
                  <SelectTrigger id="template-format">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="markdown">Markdown</SelectItem>
                    <SelectItem value="json">JSON</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="template-prompt">System prompt *</Label>
                <Textarea
                  id="template-prompt"
                  value={editingTemplate.system_prompt}
                  onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                    setEditingTemplate({ ...editingTemplate, system_prompt: e.target.value })
                  }
                  placeholder="Instructions for the LLM..."
                  rows={8}
                  maxLength={2000}
                />
                <p className="text-xs text-muted-foreground text-right">
                  {editingTemplate.system_prompt.length}/2000
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="template-instructions">User instructions</Label>
                <Textarea
                  id="template-instructions"
                  value={editingTemplate.user_instructions}
                  onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                    setEditingTemplate({ ...editingTemplate, user_instructions: e.target.value })
                  }
                  placeholder="Additional context to include (optional)"
                  rows={3}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={saveTemplate} disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete template?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete &quot;{deleteTarget?.label}&quot;. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => deleteTarget && void deleteTemplate(deleteTarget)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
