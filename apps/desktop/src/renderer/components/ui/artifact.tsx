"use client";

/**
 * Artifact — container for AI-generated content bound to a session.
 * Shows a header with title, description, and action buttons (copy,
 * download, regenerate, etc.) over a scrollable content area.
 */
import { Copy, Download, RefreshCw, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface ArtifactProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
}

export function Artifact({ className, children, ...props }: ArtifactProps) {
  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-lg border border-border/60 bg-background shadow-sm",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface ArtifactHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
}

export function ArtifactHeader({ className, children, ...props }: ArtifactHeaderProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2 border-b border-border/40 px-3 py-2",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export interface ArtifactTitleProps extends React.HTMLAttributes<HTMLParagraphElement> {
  children?: ReactNode;
}

export function ArtifactTitle({ className, children, ...props }: ArtifactTitleProps) {
  return (
    <p className={cn("text-sm font-medium truncate", className)} {...props}>
      {children}
    </p>
  );
}

export interface ArtifactDescriptionProps extends React.HTMLAttributes<HTMLParagraphElement> {
  children?: ReactNode;
}

export function ArtifactDescription({ className, children, ...props }: ArtifactDescriptionProps) {
  return (
    <p className={cn("text-xs text-muted-foreground truncate", className)} {...props}>
      {children}
    </p>
  );
}

export interface ArtifactActionsProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
}

export function ArtifactActions({ className, children, ...props }: ArtifactActionsProps) {
  return (
    <div className={cn("flex items-center gap-1", className)} {...props}>
      {children}
    </div>
  );
}

export interface ArtifactActionProps extends React.ComponentProps<typeof Button> {
  tooltip?: string;
  label?: string;
  icon?: LucideIcon;
}

export function ArtifactAction({
  tooltip,
  label,
  icon: Icon,
  children,
  ...props
}: ArtifactActionProps) {
  const button = (
    <Button variant="ghost" size="icon-xs" {...props}>
      {Icon && <Icon className="h-3.5 w-3.5" />}
      {label && <span className="text-xs">{label}</span>}
      {children}
    </Button>
  );

  if (tooltip) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{button}</TooltipTrigger>
        <TooltipContent side="bottom">{tooltip}</TooltipContent>
      </Tooltip>
    );
  }
  return button;
}

export interface ArtifactCloseProps extends React.ComponentProps<typeof Button> {}

export function ArtifactClose(props: ArtifactCloseProps) {
  return <ArtifactAction icon={X} tooltip="Close" {...props} />;
}

export interface ArtifactContentProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: ReactNode;
}

export function ArtifactContent({ className, children, ...props }: ArtifactContentProps) {
  return (
    <div className={cn("flex-1 overflow-y-auto px-3 py-2", className)} {...props}>
      {children}
    </div>
  );
}

/** Shorthand for the common copy/download/regenerate action set. */
export function ArtifactDefaultActions({
  onCopy,
  onDownload,
  onRegenerate,
}: {
  onCopy?: () => void;
  onDownload?: () => void;
  onRegenerate?: () => void;
}) {
  return (
    <ArtifactActions>
      {onCopy && <ArtifactAction icon={Copy} tooltip="Copy" onClick={onCopy} />}
      {onDownload && <ArtifactAction icon={Download} tooltip="Download" onClick={onDownload} />}
      {onRegenerate && (
        <ArtifactAction icon={RefreshCw} tooltip="Regenerate" onClick={onRegenerate} />
      )}
    </ArtifactActions>
  );
}
