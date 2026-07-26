import { useEffect, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import * as engineService from "@/services/engine";
import { useEngineStore } from "@/stores/useEngineStore";

/**
 * GAP: no engine command lists audio devices yet (see
 * services/engine.ts's listDevices() comment) — this renders correctly
 * once populated, but today `devices` is always empty and the select
 * stays disabled with a "not yet available" placeholder.
 */
export function DeviceSelector() {
  const devices = useEngineStore((s) => s.devices);
  const setDevices = useEngineStore((s) => s.setDevices);
  const [selected, setSelected] = useState<string | undefined>(undefined);

  useEffect(() => {
    void engineService.listDevices().then(setDevices);
  }, [setDevices]);

  return (
    <Select
      {...(selected !== undefined ? { value: selected } : {})}
      onValueChange={setSelected}
      disabled={devices.length === 0}
    >
      <SelectTrigger className="w-full">
        <SelectValue placeholder={devices.length === 0 ? "Not yet available" : "Select a device"} />
      </SelectTrigger>
      <SelectContent>
        {devices.map((device) => (
          <SelectItem key={device} value={device}>
            {device}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
