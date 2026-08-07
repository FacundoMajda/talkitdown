import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";
import { createLogger } from "../../shared/logger";

const log = createLogger("DeviceSelector");

const AUTO_DETECT = "auto";

/** Picks the WASAPI loopback (system audio) device passed as `device` to
 * start_transcription -- Transcribe only. Dictate is always mic-only and
 * ignores this entirely (see EngineAPI.start_dictation). Selection lives in
 * the store (selectedDeviceIndex) so RecordingButton can read it when it
 * actually starts capture. */
export function DeviceSelector() {
  const devices = useEngineStore((s) => s.devices);
  const setDevices = useEngineStore((s) => s.setDevices);
  const selectedDeviceIndex = useEngineStore((s) => s.selectedDeviceIndex);
  const setSelectedDeviceIndex = useEngineStore((s) => s.setSelectedDeviceIndex);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void engineService
      .listDevices()
      .then(setDevices)
      .catch((err: unknown) => {
        log.error("list devices failed", err);
        toast.error("Couldn't load audio devices");
      })
      .finally(() => setLoading(false));
  }, [setDevices]);

  if (loading) return <Skeleton className="h-9 w-full" />;

  return (
    <Select
      value={selectedDeviceIndex === null ? AUTO_DETECT : String(selectedDeviceIndex)}
      onValueChange={(value) => {
        const index = value === AUTO_DETECT ? null : Number(value);
        setSelectedDeviceIndex(index);
        // Persisted so the choice survives a restart -- previously this only
        // ever lived in the in-memory store and silently reset to
        // auto-detect on every launch. Fire-and-forget, same as every other
        // Settings field's save.
        engineService.setSettings({ transcribe_device_index: index }).catch((err: unknown) => {
          log.error("failed to persist transcribe_device_index", err);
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
