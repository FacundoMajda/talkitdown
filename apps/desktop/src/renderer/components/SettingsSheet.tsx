import { useEffect, useState } from "react";
import { Settings } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DeviceSelector } from "@/components/DeviceSelector";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";
import type { EngineSettings } from "../../shared/protocol";

const log = createLogger("SettingsSheet");

/** The only way Settings ever appears -- gear icon slides this Sheet over the
 * current screen; there is no standalone Settings page. Device selection
 * lives here too: it's a setting, not a main-view control. */
export function SettingsSheet() {
  const setSettings = useEngineStore((s) => s.setSettings);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<EngineSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [launchAtLogin, setLaunchAtLogin] = useState<boolean | null>(null);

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

  async function handleSave() {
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
    }
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Settings"
              className="opacity-40 transition-opacity hover:opacity-100"
            >
              <Settings className="h-4 w-4" />
            </Button>
          </SheetTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">Settings</TooltipContent>
      </Tooltip>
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
          <p className="text-xs text-muted-foreground">
            Ctrl+Shift+Space toggles dictation from anywhere
          </p>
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
                Turns a transcript into notes and action items. Runs against the local or
                self-hosted model configured below.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="llm_provider">Provider</Label>
              <Input
                id="llm_provider"
                value={form.llm_provider}
                onChange={(e) => setForm({ ...form, llm_provider: e.target.value })}
              />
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

        <SheetFooter className="p-0">
          <Button onClick={() => void handleSave()} disabled={!form || saving}>
            {saving ? "Saving" : "Save"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
