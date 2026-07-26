import { RecordingButton } from "@/components/RecordingButton";
import { TranscriptPanel } from "@/components/TranscriptPanel";

export function HomePage() {
  return (
    <>
      <RecordingButton />
      <div className="min-h-0 flex-1">
        <TranscriptPanel />
      </div>
    </>
  );
}
