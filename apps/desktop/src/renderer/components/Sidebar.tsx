import { DeviceSelector } from "@/components/DeviceSelector";
import { SessionHistory } from "@/components/SessionHistory";
import { Separator } from "@/components/ui/separator";

export function Sidebar() {
  return (
    <aside className="flex w-72 shrink-0 flex-col gap-4 border-r p-4">
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">Input device</span>
        <DeviceSelector />
      </div>
      <Separator />
      <div className="min-h-0 flex-1">
        <SessionHistory />
      </div>
    </aside>
  );
}
