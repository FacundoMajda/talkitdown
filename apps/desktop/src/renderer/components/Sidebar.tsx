import { useEffect, useState } from "react";
import { Home, Moon, PanelLeftClose, PanelLeftOpen, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { HistorySheet } from "@/components/HistorySheet";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { SettingsSheet } from "@/components/SettingsSheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

function ThemeToggle({ collapsed }: { collapsed: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  // resolvedTheme is undefined until next-themes reads localStorage on
  // mount -- rendering a guess in that gap would just flash the wrong icon
  // for a frame, so this waits the one render it takes to settle.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  const isDark = resolvedTheme === "dark";
  const label = isDark ? "Switch to light theme" : "Switch to dark theme";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => setTheme(isDark ? "light" : "dark")}
          aria-label={label}
          className={cn(
            "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
            collapsed && "justify-center px-0",
          )}
        >
          {isDark ? <Moon className="h-4 w-4 shrink-0" /> : <Sun className="h-4 w-4 shrink-0" />}
          {!collapsed && <span className="truncate">{isDark ? "Dark" : "Light"}</span>}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

/** Granola-style icon rail: narrow, collapsible, everything the app has to
 * navigate to (just History and Settings today) lives here instead of
 * floating corner icons over the content. "Home" isn't a real route -- the
 * dictation surface is the only screen there is -- it's a static, always-
 * "current" item so the rail still reads as complete nav, not one entry
 * short. */
export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  return (
    <div
      className={cn(
        "flex h-full shrink-0 flex-col border-r border-border/60 bg-muted/20 transition-[width] duration-200",
        collapsed ? "w-14" : "w-56",
      )}
    >
      <div className={cn("flex items-center gap-2 p-3", collapsed ? "justify-center" : "justify-between")}>
        {!collapsed && <span className="truncate pl-1 text-sm font-semibold">talkitdown</span>}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onToggle}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right" className="flex items-center gap-1.5">
            {collapsed ? "Expand sidebar" : "Collapse sidebar"}
            <KbdGroup>
              <Kbd>Ctrl</Kbd>
              <Kbd>B</Kbd>
            </KbdGroup>
          </TooltipContent>
        </Tooltip>
      </div>

      <Separator className="mx-3 w-auto" />

      <nav className="flex flex-col gap-0.5 px-2 pt-2">
        <div
          className={cn(
            "flex items-center gap-2.5 rounded-md bg-accent px-2.5 py-1.5 text-sm font-medium text-foreground",
            collapsed && "justify-center px-0",
          )}
        >
          <Home className="h-4 w-4 shrink-0" />
          {!collapsed && <span className="truncate">Home</span>}
        </div>
        <HistorySheet collapsed={collapsed} />
        <SettingsSheet collapsed={collapsed} />
      </nav>

      <div className="flex-1" />

      <Separator className="mx-3 w-auto" />

      <div className="px-2 py-2">
        <ThemeToggle collapsed={collapsed} />
      </div>
    </div>
  );
}
