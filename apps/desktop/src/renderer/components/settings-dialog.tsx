import { useEffect, useState } from "react";
import { BookOpen, Mic, Settings as SettingsIcon, Sparkles } from "lucide-react";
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
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { DeviceSelector } from "@/components/DeviceSelector";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { HotkeyRecorder } from "@/components/HotkeyRecorder";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { LLM_PROVIDERS, PRIVACY_NOTES, providerCategory } from "@/lib/llmProviders";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";
import type { EngineSettings } from "../../shared/protocol";

const log = createLogger("SettingsDialog");

const CATEGORIES = [
  { name: "General", icon: SettingsIcon },
  { name: "Recording", icon: Mic },
  { name: "AI Summaries", icon: Sparkles },
  { name: "Obsidian", icon: BookOpen },
] as const;

type Category = (typeof CATEGORIES)[number]["name"];

/** The only way Settings ever appears -- a sidebar nav item opens this
 * Dialog over the current screen; there is no standalone Settings page.
 * A left rail of categories (shadcn's own "sidebar-13" pattern) replaces
 * what used to be one long scrolling Sheet -- the same fields, just with
 * room to actually navigate instead of one flat list. */
export function SettingsDialog() {
  const setSettings = useEngineStore((s) => s.setSettings);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<Category>("General");
  const [form, setForm] = useState<EngineSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [launchAtLogin, setLaunchAtLogin] = useState<boolean | null>(null);
  const [confirmThirdParty, setConfirmThirdParty] = useState(false);

  useEffect(() => {
    if (!open) return;
    void engineService.getSettings().then((s) => {
      setSettings(s);
      setForm(s);
    });
    void window.talkitdown.getLaunchAtLogin().then(setLaunchAtLogin);
  }, [open, setSettings]);

  async function handleLaunchAtLoginChange(enabled: boolean) {
    setLaunchAtLogin(enabled); // optimistic -- this is a direct OS setting, not a form field to "Save"
    try {
      await window.talkitdown.setLaunchAtLogin(enabled);
    } catch (err) {
      log.error("set launch-at-login failed", err);
      setLaunchAtLogin(!enabled);
      toast.error("Couldn't change that setting");
    }
  }

  async function handlePickVault() {
    try {
      const picked = await window.talkitdown.pickFolder();
      if (picked && form) setForm({ ...form, obsidian_vault_path: picked });
    } catch (err) {
      log.error("pick vault folder failed", err);
      toast.error("Couldn't open the folder picker");
    }
  }

  async function handleOpenVault() {
    if (!form?.obsidian_vault_path) return;
    try {
      const error = await window.talkitdown.openFolder(form.obsidian_vault_path);
      if (error) toast.error("Couldn't open that folder");
    } catch (err) {
      log.error("open vault folder failed", err);
      toast.error("Couldn't open that folder");
    }
  }

  async function handleSave() {
    if (!form) return;
    // A third-party provider is the one way any data ever leaves this
    // device -- dictation/transcription never do, regardless of this
    // setting. Gate it behind an explicit confirmation rather than a save
    // click quietly starting to send transcript text to the internet.
    if (providerCategory(form.llm_provider) === "third-party") {
      setConfirmThirdParty(true);
      return;
    }
    await saveSettings();
  }

  async function saveSettings() {
    if (!form) return;
    setSaving(true);
    try {
      const updated = await engineService.setSettings(form);
      setSettings(updated);
      setOpen(false);
      toast.success("Settings saved");
    } catch (err) {
      log.error("save settings failed", err);
      toast.error("Couldn't save settings. Try again.");
    } finally {
      setSaving(false);
      setConfirmThirdParty(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <SidebarMenuButton tooltip="Settings">
          <SettingsIcon />
          <span>Settings</span>
        </SidebarMenuButton>
      </DialogTrigger>
      <DialogContent className="overflow-hidden p-0 md:max-h-[600px] md:max-w-[750px] lg:max-w-[850px]">
        <DialogTitle className="sr-only">Settings</DialogTitle>
        <DialogDescription className="sr-only">Configure talkitdown.</DialogDescription>
        <SidebarProvider className="items-start">
          <Sidebar collapsible="none" className="hidden md:flex">
            <SidebarContent>
              <SidebarGroup>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {CATEGORIES.map((item) => (
                      <SidebarMenuItem key={item.name}>
                        <SidebarMenuButton isActive={item.name === category} onClick={() => setCategory(item.name)}>
                          <item.icon />
                          <span>{item.name}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            </SidebarContent>
          </Sidebar>
          <main className="flex h-[560px] flex-1 flex-col overflow-hidden">
            <header className="flex h-14 shrink-0 items-center gap-2">
              <div className="flex items-center gap-2 px-4">
                <Breadcrumb>
                  <BreadcrumbList>
                    <BreadcrumbItem className="hidden md:block">Settings</BreadcrumbItem>
                    <BreadcrumbSeparator className="hidden md:block" />
                    <BreadcrumbItem>
                      <BreadcrumbPage>{category}</BreadcrumbPage>
                    </BreadcrumbItem>
                  </BreadcrumbList>
                </Breadcrumb>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto px-4 pb-4">
              {!form ? (
                <div className="flex flex-col gap-4">
                  <Skeleton className="h-5 w-full" />
                  <Skeleton className="h-9 w-full" />
                  <Skeleton className="h-5 w-4/5" />
                </div>
              ) : (
                <>
                  {category === "General" && (
                    <div className="flex flex-col gap-4">
                      {launchAtLogin === null ? (
                        <Skeleton className="h-5 w-full" />
                      ) : (
                        <div className="flex items-center justify-between gap-4">
                          <Label htmlFor="launch_at_login" className="flex-1 font-normal">
                            Launch talkitdown when Windows starts
                          </Label>
                          <Switch
                            id="launch_at_login"
                            checked={launchAtLogin}
                            onCheckedChange={(checked) => void handleLaunchAtLoginChange(checked)}
                          />
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-4">
                        <Label htmlFor="dictation_audio_feedback" className="flex-1 font-normal">
                          Play a sound when recording starts and stops
                        </Label>
                        <Switch
                          id="dictation_audio_feedback"
                          checked={form.dictation_audio_feedback}
                          onCheckedChange={(checked) => setForm({ ...form, dictation_audio_feedback: checked })}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <Label className="flex-1 font-normal">Global hotkey -- starts/stops from anywhere</Label>
                        <HotkeyRecorder
                          value={form.toggle_hotkey}
                          onChange={(combo) => setForm({ ...form, toggle_hotkey: combo })}
                        />
                      </div>
                    </div>
                  )}

                  {category === "Recording" && (
                    <div className="flex flex-col gap-4">
                      <div className="flex flex-col gap-1.5">
                        <Label className="text-xs text-muted-foreground">Input device</Label>
                        <DeviceSelector />
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex flex-col gap-0.5">
                          <Label htmlFor="dictation_push_to_talk" className="font-normal">
                            Hold Right Ctrl to talk, instead of toggling
                          </Label>
                          <p className="text-xs text-muted-foreground/70">
                            Recording starts while held and stops on release. The global hotkey in
                            General still works either way.
                          </p>
                        </div>
                        <Switch
                          id="dictation_push_to_talk"
                          checked={form.dictation_activation_mode === "push_to_talk"}
                          onCheckedChange={(checked) =>
                            setForm({ ...form, dictation_activation_mode: checked ? "push_to_talk" : "toggle" })
                          }
                        />
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex flex-col gap-0.5">
                          <Label htmlFor="dictation_clipboard_only" className="font-normal">
                            Always copy to clipboard instead of typing
                          </Label>
                          <p className="text-xs text-muted-foreground/70">
                            Skips attempting to type directly. Useful if you dictate into elevated
                            windows or terminals, where typing is usually blocked anyway.
                          </p>
                        </div>
                        <Switch
                          id="dictation_clipboard_only"
                          checked={form.dictation_paste_mode === "clipboard_only"}
                          onCheckedChange={(checked) =>
                            setForm({ ...form, dictation_paste_mode: checked ? "clipboard_only" : "auto" })
                          }
                        />
                      </div>
                    </div>
                  )}

                  {category === "AI Summaries" && (
                    <div className="flex flex-col gap-4">
                      <p className="text-xs text-muted-foreground/70">
                        Turns a transcript into notes and action items. Dictation and
                        transcription are always 100% local -- this is the only feature that can
                        send text anywhere else, and only if you pick a third-party provider
                        below.
                      </p>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="llm_provider">Provider</Label>
                        <Select
                          value={form.llm_provider}
                          onValueChange={(value) => setForm({ ...form, llm_provider: value })}
                        >
                          <SelectTrigger id="llm_provider" className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              <SelectLabel>Local</SelectLabel>
                              {LLM_PROVIDERS.filter((p) => p.category === "local").map((p) => (
                                <SelectItem key={p.value} value={p.value}>
                                  {p.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                            <SelectGroup>
                              <SelectLabel>Self-hosted</SelectLabel>
                              {LLM_PROVIDERS.filter((p) => p.category === "custom").map((p) => (
                                <SelectItem key={p.value} value={p.value}>
                                  {p.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                            <SelectGroup>
                              <SelectLabel>Third-party (data leaves your device)</SelectLabel>
                              {LLM_PROVIDERS.filter((p) => p.category === "third-party").map((p) => (
                                <SelectItem key={p.value} value={p.value}>
                                  {p.label}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground/70">
                          {PRIVACY_NOTES[providerCategory(form.llm_provider)]}
                        </p>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="llm_model">Model</Label>
                        <Input
                          id="llm_model"
                          value={form.llm_model}
                          onChange={(e) => setForm({ ...form, llm_model: e.target.value })}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="llm_base_url">Base URL</Label>
                        <Input
                          id="llm_base_url"
                          placeholder="http://localhost:11434"
                          value={form.llm_base_url}
                          onChange={(e) => setForm({ ...form, llm_base_url: e.target.value })}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="llm_api_key">API key</Label>
                        <Input
                          id="llm_api_key"
                          type="password"
                          placeholder="Only needed for hosted providers"
                          value={form.llm_api_key}
                          onChange={(e) => setForm({ ...form, llm_api_key: e.target.value })}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="llm_timeout">Timeout (seconds)</Label>
                        <Input
                          id="llm_timeout"
                          type="number"
                          value={form.llm_timeout}
                          onChange={(e) => setForm({ ...form, llm_timeout: Number(e.target.value) })}
                        />
                      </div>
                    </div>
                  )}

                  {category === "Obsidian" && (
                    <div className="flex flex-col gap-4">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex flex-col gap-0.5">
                          <Label htmlFor="obsidian_enabled" className="font-normal">
                            Export sessions to Obsidian
                          </Label>
                          <p className="text-xs text-muted-foreground/70">
                            Copies every exported session's Markdown into a folder inside your
                            vault.
                          </p>
                        </div>
                        <Switch
                          id="obsidian_enabled"
                          checked={form.obsidian_enabled}
                          onCheckedChange={(checked) => setForm({ ...form, obsidian_enabled: checked })}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="obsidian_vault_path">Vault folder</Label>
                        <div className="flex gap-2">
                          <Input
                            id="obsidian_vault_path"
                            placeholder="Not set"
                            value={form.obsidian_vault_path}
                            onChange={(e) => setForm({ ...form, obsidian_vault_path: e.target.value })}
                          />
                          <Button type="button" variant="outline" onClick={() => void handlePickVault()}>
                            Browse
                          </Button>
                        </div>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="obsidian_output_folder">Output folder</Label>
                        <Input
                          id="obsidian_output_folder"
                          placeholder="Inbox/talkitdown"
                          value={form.obsidian_output_folder}
                          onChange={(e) => setForm({ ...form, obsidian_output_folder: e.target.value })}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="self-start"
                        disabled={!form.obsidian_vault_path}
                        onClick={() => void handleOpenVault()}
                      >
                        Open vault folder
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex justify-end border-t p-4">
              <Button onClick={() => void handleSave()} disabled={!form || saving}>
                {saving ? "Saving" : "Save"}
              </Button>
            </div>
          </main>
        </SidebarProvider>
      </DialogContent>

      <AlertDialog open={confirmThirdParty} onOpenChange={setConfirmThirdParty}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>This sends transcript text over the internet</AlertDialogTitle>
            <AlertDialogDescription>
              Dictation and transcription always run 100% locally on this device -- that never
              changes. Summarizing through {form && LLM_PROVIDERS.find((p) => p.value === form.llm_provider)?.label}{" "}
              sends the transcript text you choose to summarize to their servers for processing.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void saveSettings()} disabled={saving}>
              {saving ? "Saving" : "I understand, save"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
