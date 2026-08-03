import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface EditableTitleProps {
  value: string;
  placeholder: string;
  onSave: (title: string) => void | Promise<void>;
  className?: string;
}

/** Click-to-rename text: quiet plain text until clicked, then a borderless
 * input in its place. Enter or blur saves; Escape cancels. Shared by past
 * sessions (SessionViewer) and the live recording header -- renaming a
 * session was already possible via History's "..." menu, this just puts it
 * one click away wherever a title is already shown. */
export function EditableTitle({ value, placeholder, onSave, className }: EditableTitleProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  function commit() {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== value) void onSave(trimmed);
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            setDraft(value);
            setEditing(false);
          }
        }}
        autoFocus
        className={cn(
          "w-full rounded-sm border-none bg-transparent p-0 outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      className={cn(
        "-mx-1 truncate rounded-sm px-1 text-left transition-colors hover:bg-foreground/5 active:scale-[0.99]",
        className,
      )}
    >
      {value || placeholder}
    </button>
  );
}
