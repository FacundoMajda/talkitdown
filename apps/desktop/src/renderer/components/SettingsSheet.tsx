import { useEffect, useState } from "react";
import { ChevronRight, Settings } from "lucide-react";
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
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DeviceSelector } from "@/components/DeviceSelector";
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
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import { Switch } from "@/components/ui/switch";
import { LLM_PROVIDERS, PRIVACY_NOTES, providerCategory } from "@/lib/llmProviders";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";
import type { EngineSettings } from "../../shared/protocol";

const log = createLogger("SettingsSheet");

/** The only way Settings ever appears -- a sidebar nav item slides this Sheet
 * over the current screen; there is no standalone Settings page. Device
 * selection lives here too: it's a setting, not a main-view control. */
export function SettingsSheet() {
  const setSettings = useEngineStore((s) => s.setSettings);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<EngineSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [launchAtLogin, setLaunchAtLogin] = useState<boolean | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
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
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <SidebarMenuButton tooltip="Settings">
          <Settings />
          <span>Settings</span>
        </SidebarMenuButton>
      </SheetTrigger>
      <SheetContent className="flex flex-col gap-6 overflow-y-auto p-6">
        <SheetHeader className="p-0">
          <SheetTitle>Settings</SheetTitle>
        </SheetHeader>

        <div className="flex flex-col gap-2">
          <Label className="text-xs text-muted-foreground">General</Label>
          {launchAtLogin === null ? (
            // Mirrors the AI-summaries section below: don't assert "off" while
            // getLaunchAtLogin() is still resolving, or the switch flashes the
            // wrong state before flipping to its real value.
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
          {form && (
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
          )}
          <div className="flex items-center justify-between gap-4">
            <Label className="flex-1 font-normal">Global hotkey -- starts/stops from anywhere</Label>
            {form ? (
              <HotkeyRecorder
                value={form.toggle_hotkey}
                onChange={(combo) => setForm({ ...form, toggle_hotkey: combo })}
              />
            ) : (
              <Skeleton className="h-8 w-32" />
            )}
          </div>
        </div>

        <Separator />

        <div className="flex flex-col gap-2">
          <Label className="text-xs text-muted-foreground">Input device</Label>
          <DeviceSelector />
        </div>

        {!form && (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-9 w-full" />
          </div>
        )}

        {form && <Separator />}

        {form && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-0.5">
              <Label className="text-xs text-muted-foreground">AI summaries</Label>
              <p className="text-xs text-muted-foreground/70">
                Turns a transcript into notes and action items. Dictation and transcription are
                always 100% local -- this is the only feature that can send text anywhere else,
                and only if you pick a third-party provider below.
              </p>
            </div>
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
              <p className="text-xs text-muted-foreground/70">{PRIVACY_NOTES[providerCategory(form.llm_provider)]}</p>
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

        {form && <Separator />}

        {form && (
          <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
              >
                <ChevronRight
                  className={`h-3.5 w-3.5 transition-transform ${advancedOpen ? "rotate-90" : ""}`}
                />
                Advanced
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="flex flex-col gap-3 pt-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex flex-col gap-0.5">
                  <Label htmlFor="dictation_push_to_talk" className="font-normal">
                    Hold Right Ctrl to talk, instead of toggling
                  </Label>
                  <p className="text-xs text-muted-foreground/70">
                    Recording starts while held and stops on release. The global hotkey above
                    still works either way.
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

              <Separator />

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

              <Separator />

              <div className="flex items-center justify-between gap-4">
                <div className="flex flex-col gap-0.5">
                  <Label htmlFor="obsidian_enabled" className="font-normal">
                    Export sessions to Obsidian
                  </Label>
                  <p className="text-xs text-muted-foreground/70">
                    Copies every exported session's Markdown into a folder inside your vault.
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
            </CollapsibleContent>
          </Collapsible>
        )}

        <SheetFooter className="p-0">
          <Button onClick={() => void handleSave()} disabled={!form || saving}>
            {saving ? "Saving" : "Save"}
          </Button>
        </SheetFooter>
      </SheetContent>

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
    </Sheet>
  );
}
