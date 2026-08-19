import { useEffect, useState } from "react";
import { BookOpen, Copy, ExternalLink, Folder, HardDrive, Info, Keyboard, Mic, Settings as SettingsIcon, Sparkles } from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LLM_PROVIDERS, PRIVACY_BADGES, PRIVACY_NOTES, providerCategory } from "@/lib/llmProviders";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";
import type { EngineSettings, StoragePaths } from "../../shared/protocol";

const log = createLogger("SettingsDialog");

const CATEGORIES = [
  { name: "General", icon: SettingsIcon, description: "App-wide preferences." },
  { name: "Recording", icon: Mic, description: "Input device and how dictation starts and stops." },
  { name: "AI Summaries", icon: Sparkles, description: "Turn a transcript into notes and action items." },
  { name: "Obsidian", icon: BookOpen, description: "Copy exported sessions into a vault." },
  { name: "Storage", icon: HardDrive, description: "Where talkitdown keeps your transcripts, models, and logs." },
] as const;

type Category = (typeof CATEGORIES)[number]["name"];

// Matches engine/settings/config.py's _PUSH_TO_TALK_KEYS exactly.
const PUSH_TO_TALK_KEY_LABELS: { value: EngineSettings["push_to_talk_key"]; label: string }[] = [
  { value: "rctrl", label: "Right Ctrl" },
  { value: "lctrl", label: "Left Ctrl" },
  { value: "ralt", label: "Right Alt" },
  { value: "lalt", label: "Left Alt" },
  { value: "rshift", label: "Right Shift" },
  { value: "lshift", label: "Left Shift" },
  { value: "capslock", label: "Caps Lock" },
];

// Matches engine/settings/config.py's _LANGUAGES exactly. "Auto" resolves to
// Spanish internally (see TranscriptionLanguage in shared/protocol.ts) --
// labeled plainly rather than "Auto (Spanish)" since the model itself has no
// language switch to flip; what this really picks is the number formatting
// convention applied to the transcript afterward.
const LANGUAGE_LABELS: { value: EngineSettings["language"]; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "es", label: "Spanish" },
  { value: "en", label: "English" },
];

// A raw RMS threshold means nothing to most people -- these presets expose
// the same setting as three plain-language choices instead of a bare
// number input. 0.0015 (Less sensitive) is engine/settings/config.py's own
// default as of v0.5.2 -- raised from 0.0005 after beta reports of English
// hallucinations ("I mean no.", "All right.") transcribed from near-silence.
const VAD_SENSITIVITY_PRESETS = [
  { value: 0.0002, label: "Sensitive -- picks up quieter speech" },
  { value: 0.0005, label: "Normal" },
  { value: 0.0015, label: "Less sensitive -- ignores more background noise" },
] as const;

/** A small info icon + tooltip, for a field whose purpose isn't obvious
 * from its label alone -- placeholder text alone doesn't scale to "why
 * does this setting exist" explanations. */
function FieldHint({ children }: { children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Info className="h-3.5 w-3.5 text-muted-foreground" />
      </TooltipTrigger>
      <TooltipContent side="right" className="max-w-64">
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

/** Eyebrow-style section heading, consistent across every category panel. */
function SectionHeading({
  icon: Icon,
  title,
  description,
  badge,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  badge?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-muted-foreground" />
        <h3 className="text-sm font-semibold">{title}</h3>
        {badge}
      </div>
      <p className="text-xs text-muted-foreground/80">{description}</p>
    </div>
  );
}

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
  const [paths, setPaths] = useState<StoragePaths | null>(null);

  useEffect(() => {
    if (!open) return;
    void engineService.getSettings().then((s) => {
      setSettings(s);
      setForm(s);
    });
    void window.talkitdown.getLaunchAtLogin().then(setLaunchAtLogin);
    void engineService.getPaths().then(setPaths).catch((err: unknown) => {
      log.error("getPaths failed", err);
    });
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

  async function handleOpenPath(target: string, isFile: boolean) {
    try {
      // shell.openPath on a file reveals it in its parent folder; on a
      // folder it opens the folder itself. Same IPC either way.
      const error = await engineService.openFolder(target);
      if (error) toast.error(`Couldn't open that ${isFile ? "file" : "folder"}`);
    } catch (err) {
      log.error("open path failed", err, target);
      toast.error(`Couldn't open that ${isFile ? "file" : "folder"}`);
    }
  }

  async function handleCopyPath(target: string) {
    try {
      await navigator.clipboard.writeText(target);
      toast.success("Path copied");
    } catch (err) {
      log.error("copy path failed", err);
      toast.error("Couldn't copy that path");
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
      // transcribe_device_index/mic_device_index are persisted immediately
      // by DeviceSelector's own onChange (same "optimistic, not a form
      // field" pattern as launchAtLogin above) -- omitted here so a stale
      // value captured when the dialog opened can't overwrite a live
      // change made while it was still open.
      const formToSave: Partial<EngineSettings> = { ...form };
      delete formToSave.transcribe_device_index;
      delete formToSave.mic_device_index;
      const updated = await engineService.setSettings(formToSave);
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
                      <SectionHeading
                        icon={SettingsIcon}
                        title="General"
                        description="App-wide preferences -- these apply no matter which window has focus."
                      />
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

                      <Separator />

                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-1.5">
                          <Keyboard className="h-3.5 w-3.5 text-muted-foreground" />
                          <Label className="font-normal">Global hotkey</Label>
                          <FieldHint>Works from anywhere, even while talkitdown isn't focused.</FieldHint>
                        </div>
                        <HotkeyRecorder
                          value={form.toggle_hotkey}
                          onChange={(combo) => setForm({ ...form, toggle_hotkey: combo })}
                        />
                      </div>
                    </div>
                  )}

                  {category === "Recording" && (
                    <div className="flex flex-col gap-4">
                      <SectionHeading
                        icon={Mic}
                        title="Recording"
                        description="Which device to listen on, and how a recording starts and stops."
                      />
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                            Microphone
                          </Label>
                          <FieldHint>
                            Used by Dictate always, and by Transcribe when "Also capture my microphone" below is on.
                            Leave on auto-detect to always use Windows' own default recording device.
                          </FieldHint>
                        </div>
                        <DeviceSelector kind="input" />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                            System audio device
                          </Label>
                          <FieldHint>
                            Used by Transcribe only -- what plays through your speakers (a call, a video). Dictate
                            always uses the microphone above, never this.
                          </FieldHint>
                        </div>
                        <DeviceSelector kind="loopback" />
                      </div>

                      <div className="flex items-center justify-between gap-4">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1.5">
                            <Label htmlFor="transcribe_include_microphone" className="font-normal">
                              Also capture my microphone in Transcribe
                            </Label>
                            {form.transcribe_include_microphone && (
                              <Badge variant="secondary" className="text-[10px]">
                                On
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground/70">
                            Off by default -- Transcribe only hears your speakers. Turn on to also mix in your own
                            voice (e.g. so a meeting transcript includes what you said, not just the other side).
                            Transcribe's own screen has a quick per-session switch for this too, without changing the
                            default here.
                          </p>
                        </div>
                        <Switch
                          id="transcribe_include_microphone"
                          checked={form.transcribe_include_microphone}
                          onCheckedChange={(checked) => setForm({ ...form, transcribe_include_microphone: checked })}
                        />
                      </div>

                      <Separator />

                      <Label className="text-xs text-muted-foreground uppercase tracking-wide">Activation</Label>
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1.5">
                            <Label htmlFor="dictation_push_to_talk" className="font-normal">
                              Hold Right Ctrl to talk, instead of toggling
                            </Label>
                            {form.dictation_activation_mode === "push_to_talk" && (
                              <Badge variant="secondary" className="text-[10px]">
                                Active
                              </Badge>
                            )}
                          </div>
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
                      {form.dictation_activation_mode === "push_to_talk" && (
                        <div className="flex flex-col gap-1.5 pl-0.5">
                          <Label className="text-xs text-muted-foreground uppercase tracking-wide">Hold key</Label>
                          <Select
                            value={form.push_to_talk_key}
                            onValueChange={(value) =>
                              setForm({ ...form, push_to_talk_key: value as EngineSettings["push_to_talk_key"] })
                            }
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {PUSH_TO_TALK_KEY_LABELS.map(({ value, label }) => (
                                <SelectItem key={value} value={value}>
                                  {label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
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

                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <Label className="text-xs text-muted-foreground uppercase tracking-wide">Language</Label>
                          <FieldHint>
                            Controls how numbers are formatted in the transcript (e.g. "1.234.270" for Spanish).
                            Takes effect on the next recording -- no restart needed.
                          </FieldHint>
                        </div>
                        <Select
                          value={form.language}
                          onValueChange={(value) => setForm({ ...form, language: value as EngineSettings["language"] })}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {LANGUAGE_LABELS.map(({ value, label }) => (
                              <SelectItem key={value} value={value}>
                                {label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                            Microphone sensitivity
                          </Label>
                          <FieldHint>
                            How quiet a sound needs to be before it's ignored as silence. More sensitive picks up
                            quieter speech but may also pick up background noise.
                          </FieldHint>
                        </div>
                        <Select
                          value={String(form.vad_energy_threshold)}
                          onValueChange={(value) => setForm({ ...form, vad_energy_threshold: Number(value) })}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {VAD_SENSITIVITY_PRESETS.map((preset) => (
                              <SelectItem key={preset.value} value={String(preset.value)}>
                                {preset.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  {category === "AI Summaries" && (
                    <div className="flex flex-col gap-4">
                      <SectionHeading
                        icon={Sparkles}
                        title="AI Summaries"
                        description="Dictation and transcription are always 100% local -- this is the only feature that can send text anywhere else, and only if you pick a third-party provider below."
                        badge={
                          <Badge variant={PRIVACY_BADGES[providerCategory(form.llm_provider)].variant}>
                            {PRIVACY_BADGES[providerCategory(form.llm_provider)].label}
                          </Badge>
                        }
                      />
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

                      <Separator />

                      <Label className="text-xs text-muted-foreground uppercase tracking-wide">
                        Connection
                      </Label>
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <Label htmlFor="llm_model">Model</Label>
                          <FieldHint>
                            The exact model name the provider expects, e.g. "llama3.2" for Ollama
                            or "gpt-4o-mini" for OpenAI.
                          </FieldHint>
                        </div>
                        <Input
                          id="llm_model"
                          value={form.llm_model}
                          onChange={(e) => setForm({ ...form, llm_model: e.target.value })}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <Label htmlFor="llm_base_url">Base URL</Label>
                          <FieldHint>
                            Leave blank to use the selected provider's default endpoint. Set this
                            to point at a self-hosted or local server instead.
                          </FieldHint>
                        </div>
                        <Input
                          id="llm_base_url"
                          placeholder="http://localhost:11434"
                          value={form.llm_base_url}
                          onChange={(e) => setForm({ ...form, llm_base_url: e.target.value })}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <Label htmlFor="llm_api_key">API key</Label>
                          <FieldHint>Only needed for providers that require authentication.</FieldHint>
                        </div>
                        <Input
                          id="llm_api_key"
                          type="password"
                          placeholder="Only needed for hosted providers"
                          value={form.llm_api_key}
                          onChange={(e) => setForm({ ...form, llm_api_key: e.target.value })}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <Label htmlFor="llm_timeout">Timeout (seconds)</Label>
                          <FieldHint>
                            How long to wait for a response before giving up and returning the
                            transcript unchanged.
                          </FieldHint>
                        </div>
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
                      <SectionHeading
                        icon={BookOpen}
                        title="Obsidian"
                        description="A secondary, best-effort copy alongside talkitdown's own session storage -- never the source of truth."
                        badge={
                          <Badge variant={form.obsidian_enabled ? "secondary" : "outline"} className="text-[10px]">
                            {form.obsidian_enabled ? "Enabled" : "Disabled"}
                          </Badge>
                        }
                      />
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

                      <Separator />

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

                  {category === "Storage" && (
                    <div className="flex flex-col gap-4">
                      <SectionHeading
                        icon={HardDrive}
                        title="Storage"
                        description="Where talkitdown keeps your transcripts, models, config, and logs. Sessions is where the action is -- everything else lives under it."
                      />
                      {paths === null ? (
                        <div className="flex flex-col gap-2">
                          <Skeleton className="h-20 w-full" />
                          <Skeleton className="h-16 w-full" />
                        </div>
                      ) : (
                        <>
                          {/* Primary: sessions folder. One card, one action.
                           * The path is the centerpiece (monospace, full),
                           * the description one line, and the only button is
                           * the one 90% of users came here to click. */}
                          <div className="rounded-lg border border-border/60 bg-card p-4">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <Folder className="h-4 w-4 text-muted-foreground" />
                                  <span className="text-sm font-semibold">Sessions</span>
                                </div>
                                <p className="mt-1 text-xs text-muted-foreground/80">
                                  Transcripts, the search index, and the Markdown / SRT exports.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyPath(paths.sessionsDir)}
                                  className="mt-2 block w-full truncate rounded-sm px-1.5 py-1 text-left font-mono text-[11px] text-muted-foreground/90 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                                  aria-label={`Copy sessions path: ${paths.sessionsDir}`}
                                >
                                  {paths.sessionsDir}
                                </button>
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => void handleOpenPath(paths.sessionsDir, false)}
                                className="shrink-0"
                              >
                                <ExternalLink className="h-3 w-3" />
                                Open
                              </Button>
                            </div>
                          </div>

                          {/* Secondary: everything else, compact. No buttons
                           * per row -- each path is itself a clickable link
                           * that opens the location, and clicking again
                           * (or hover-then-click) copies. Keeps the panel
                           * short and lets the primary card breathe. */}
                          <div>
                            <p className="mb-2 text-[11px] font-medium tracking-wider text-muted-foreground/70 uppercase">
                              Other locations
                            </p>
                            <ul className="flex flex-col gap-0.5">
                              <StorageLink
                                label="App data"
                                path={paths.appDataDir}
                                onOpen={() => void handleOpenPath(paths.appDataDir, false)}
                                onCopy={() => void handleCopyPath(paths.appDataDir)}
                              />
                              <StorageLink
                                label="Models"
                                path={paths.modelsDir}
                                onOpen={() => void handleOpenPath(paths.modelsDir, false)}
                                onCopy={() => void handleCopyPath(paths.modelsDir)}
                              />
                              <StorageLink
                                label="Logs"
                                path={paths.logsDir}
                                onOpen={() => void handleOpenPath(paths.logsDir, false)}
                                onCopy={() => void handleCopyPath(paths.logsDir)}
                              />
                              <StorageLink
                                label="Config"
                                path={paths.configFile}
                                onOpen={() => void engineService.revealInFolder(paths.configFile)}
                                onCopy={() => void handleCopyPath(paths.configFile)}
                              />
                            </ul>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center justify-between border-t p-4">
              <a
                href="https://github.com/facundomajda"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-sm"
                aria-label="Developed by Facundo Majda -- open GitHub profile"
              >
                <span>Developed by Facundo Majda</span>
                <ExternalLink className="h-3 w-3" />
              </a>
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

/** Compact secondary-storage row: one line per location, label on the left,
 * monospace path on the right (click to open in Explorer), tiny copy
 * button on the far right. No card chrome, no per-row "Open" button -- the
 * path itself is the affordance. */
function StorageLink({
  label,
  path,
  onOpen,
  onCopy,
}: {
  label: string;
  path: string;
  onOpen: () => void;
  onCopy: () => void;
}) {
  return (
    <li className="group flex items-center gap-2 rounded-sm px-1.5 py-1 transition-colors hover:bg-muted/40">
      <button
        type="button"
        onClick={onOpen}
        className="shrink-0 text-xs font-medium text-foreground/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring rounded-sm"
        aria-label={`Open ${label} in Explorer`}
      >
        {label}
      </button>
      <button
        type="button"
        onClick={onOpen}
        className="min-w-0 flex-1 truncate rounded-sm px-1 py-0.5 text-left font-mono text-[11px] text-muted-foreground/80 transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        aria-label={`Open ${label} in Explorer: ${path}`}
      >
        {path}
      </button>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={onCopy}
            aria-label={`Copy ${label} path`}
            className="shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
          >
            <Copy className="h-3 w-3" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">Copy path</TooltipContent>
      </Tooltip>
    </li>
  );
}
