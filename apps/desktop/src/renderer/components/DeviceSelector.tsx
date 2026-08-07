import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";
import type { EngineSettings } from "../../shared/protocol";

const log = createLogger("DeviceSelector");

const AUTO_DETECT = "auto";

interface DeviceSelectorProps {
  /** "loopback": WASAPI system-audio devices, Transcribe only (persisted as
   * transcribe_device_index). "input": real microphones -- Dictate always,
   * Transcribe when transcribe_include_microphone is on (persisted as
   * mic_device_index, one setting for one concept regardless of which
   * feature is asking). Two different device lists, so this branches
   * rather than being generalized further. */
  kind: "loopback" | "input";
}

/** Picks the capture device passed as `device`/`mic_device` to
 * start_transcription/start_dictation. Selection lives in the store so
 * RecordingButton can read it when it actually starts capture. */
export function DeviceSelector({ kind }: DeviceSelectorProps) {
  const devices = useEngineStore((s) => (kind === "loopback" ? s.devices : s.inputDevices));
  const setDevices = useEngineStore((s) => (kind === "loopback" ? s.setDevices : s.setInputDevices));
  const selectedIndex = useEngineStore((s) => (kind === "loopback" ? s.selectedDeviceIndex : s.selectedMicDeviceIndex));
  const setSelectedIndex = useEngineStore((s) =>
    kind === "loopback" ? s.setSelectedDeviceIndex : s.setSelectedMicDeviceIndex,
  );
  const settingsKey: keyof EngineSettings = kind === "loopback" ? "transcribe_device_index" : "mic_device_index";
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const list = kind === "loopback" ? engineService.listDevices() : engineService.listInputDevices();
    void list
      .then(setDevices)
      .catch((err: unknown) => {
        log.error(`list ${kind} devices failed`, err);
        toast.error("Couldn't load audio devices");
      })
      .finally(() => setLoading(false));
  }, [kind, setDevices]);

  if (loading) return <Skeleton className="h-9 w-full" />;

  return (
    <Select
      value={selectedIndex === null ? AUTO_DETECT : String(selectedIndex)}
      onValueChange={(value) => {
        const index = value === AUTO_DETECT ? null : Number(value);
        setSelectedIndex(index);
        // Persisted so the choice survives a restart -- previously this only
        // ever lived in the in-memory store and silently reset to
        // auto-detect on every launch. Fire-and-forget, same as every other
        // Settings field's save.
        engineService.setSettings({ [settingsKey]: index }).catch((err: unknown) => {
          log.error(`failed to persist ${settingsKey}`, err);
        });
      }}
    >
      <SelectTrigger className="w-full">
        <SelectValue placeholder="Select a device" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={AUTO_DETECT}>Auto-detect</SelectItem>
        {devices.map((device) => (
          <SelectItem key={device.index} value={String(device.index)}>
            {device.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
