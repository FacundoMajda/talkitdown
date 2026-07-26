import { SettingsDialog } from "@/components/SettingsDialog";
import { StatusIndicator } from "@/components/StatusIndicator";

export function TitleBar() {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b px-4">
      <span className="text-sm font-semibold">talkitdown</span>
      <div className="flex items-center gap-3">
        <StatusIndicator />
        <SettingsDialog />
      </div>
    </header>
  );
}
