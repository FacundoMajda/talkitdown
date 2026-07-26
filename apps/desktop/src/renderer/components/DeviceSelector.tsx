import { useEffect } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";

const AUTO_DETECT = "auto";

/** Picks the WASAPI loopback device passed as `device` to start_dictation/
 * start_transcription. Selection lives in the store (selectedDeviceIndex)
 * so RecordingButton can read it when it actually starts capture. */
export function DeviceSelector() {
  const devices = useEngineStore((s) => s.devices);
  const setDevices = useEngineStore((s) => s.setDevices);
  const selectedDeviceIndex = useEngineStore((s) => s.selectedDeviceIndex);
  const setSelectedDeviceIndex = useEngineStore((s) => s.setSelectedDeviceIndex);

  useEffect(() => {
    void engineService.listDevices().then(setDevices);
  }, [setDevices]);

  return (
    <Select
      value={selectedDeviceIndex === null ? AUTO_DETECT : String(selectedDeviceIndex)}
      onValueChange={(value) => setSelectedDeviceIndex(value === AUTO_DETECT ? null : Number(value))}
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
