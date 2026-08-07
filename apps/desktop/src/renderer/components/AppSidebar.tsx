import { useEffect, useState } from "react";
import { Home, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { HistorySheet } from "@/components/HistorySheet";
import { SettingsSheet } from "@/components/SettingsSheet";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
} from "@/components/ui/sidebar";

function ThemeMenuButton() {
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
    <SidebarMenuButton onClick={() => setTheme(isDark ? "light" : "dark")} tooltip={label}>
      {isDark ? <Moon /> : <Sun />}
      <span>{isDark ? "Dark" : "Light"}</span>
    </SidebarMenuButton>
  );
}

/** Granola-style icon rail, built on shadcn's own Sidebar primitives
 * (SidebarProvider + SidebarInset live in App.tsx). "Home" isn't a real
 * route -- the dictation surface is the only screen there is -- it's a
 * static, always-"current" item so the rail still reads as complete nav,
 * not one entry short. History and Settings are still just Sheets over
 * that same content; only their trigger buttons live here. */
export function AppSidebar() {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex h-8 items-center px-2 text-sm font-semibold group-data-[collapsible=icon]:hidden">
          talkitdown
        </div>
      </SidebarHeader>

      <SidebarSeparator />

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton isActive tooltip="Home">
                  <Home />
                  <span>Home</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <HistorySheet />
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SettingsSheet />
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarSeparator />

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <ThemeMenuButton />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
