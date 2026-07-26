// A tiny stand-in for `python -m engine`, speaking the same newline-delimited
// JSON stdio protocol, used only by engine.test.ts. Lets that test exercise
// EngineProcess's real spawn/parse/buffer/send logic without needing the
// real Python engine on the machine running the JS test suite.
import readline from "node:readline";

const rl = readline.createInterface({ input: process.stdin });

rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  const msg = JSON.parse(trimmed);

  if (msg.cmd === "start_transcription") {
    process.stdout.write(JSON.stringify({ event: "AudioStarted", data: {} }) + "\n");
  }
  if (msg.cmd === "stop_transcription") {
    process.stdout.write(JSON.stringify({ event: "RecordingStopped", data: {} }) + "\n");
  }
  if (msg.id !== undefined) {
    process.stdout.write(JSON.stringify({ id: msg.id, result: { echoedCmd: msg.cmd } }) + "\n");
  }
});
