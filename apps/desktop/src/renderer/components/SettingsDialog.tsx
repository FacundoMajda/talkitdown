import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";
import type { EngineSettings } from "../../shared/protocol";

const log = createLogger("SettingsDialog");

export function SettingsDialog() {
  const setSettings = useEngineStore((s) => s.setSettings);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<EngineSettings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    void engineService.getSettings().then((s) => {
      setSettings(s);
      setForm(s);
    });
  }, [open, setSettings]);

  async function handleSave() {
    if (!form) return;
    setSaving(true);
    try {
      const updated = await engineService.setSettings(form);
      setSettings(updated);
      setOpen(false);
    } catch (err) {
      log.error("save settings failed", err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Settings
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>LLM settings</DialogTitle>
        </DialogHeader>
        {form && (
          <div className="flex flex-col gap-3">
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
                value={form.llm_base_url}
                onChange={(e) => setForm({ ...form, llm_base_url: e.target.value })}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="llm_api_key">API key</Label>
              <Input
                id="llm_api_key"
                type="password"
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
        <DialogFooter>
          <Button onClick={() => void handleSave()} disabled={!form || saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
