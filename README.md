# talkitdown

> Your voice, both ways. Dictate what you say. Transcribe what you hear.

Text appears at your cursor — from your microphone or your speakers.
100% offline, CPU-only. Audio never leaves this machine.

![Version](https://img.shields.io/badge/version-0.6.0-blue)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Offline](https://img.shields.io/badge/inference-offline-brightgreen)
![CPU](https://img.shields.io/badge/runtime-CPU%20only-orange)
![Model](https://img.shields.io/badge/model-Parakeet--TDT%200.6B-success)

| | |
|---|---|
| **0 bytes uploaded — ever** | No server exists to send your voice to. |
| **CPU-only** | No GPU required. Runs on the machine you already have. |
| **On-disk transcripts** | Plain markdown files you own. |
| **3 platforms** | Windows · macOS · Linux. One native app, install and go. |

## Two modes, any app

**Dictation** — writes into any app: VS Code, Slack, Gmail, Notion, Obsidian, Chrome, Discord, Figma, Linear, WhatsApp, Cursor, Docs, Terminal.

**Transcription** — hears anything your speakers play: Zoom, Google Meet, YouTube, Spotify, Webex, Twitch, lectures, podcasts.

No bot joins your calls. talkitdown listens to your machine, not your meeting room.

## How it works

Three steps, zero configuration.

1. **You speak or play audio.** Talk into your mic or let talkitdown capture your speakers. Works with any app — meetings, videos, calls, podcasts.
2. **Local transcription on your CPU.** The speech model runs locally. No cloud, no upload, no latency. Audio never leaves your computer.
3. **Text appears where you need it.** Dictations land in your active text field. Transcripts are saved to your machine.

## Features

- **Cursor dictation.** Hit the hotkey, talk, and watch your words land exactly where your cursor is.
- **System audio transcription.** Whatever your speakers play becomes text in real time. No integrations, no bots.
- **Private by architecture.** No account, no telemetry, no upload path. The privacy is how the software is built.
- **Transcript library.** Every session is saved as markdown on your disk — searchable, exportable, readable in any editor.
- **Streaming AI summaries.** Turn transcripts into summaries and action items using your own API key. Your key, your provider, your data.
- **SRT and markdown export.** Clean subtitles for your videos, notes for your vault.

## Use cases

1. **Offline dictation for writers and coders.** Speak your code, emails, or drafts into any text field — no cloud, no latency.
2. **AI meeting notes.** Transcribe meetings locally, then get AI summaries and action items. No bot joins the call.
3. **Transcribe videos and podcasts offline.** Play a tutorial, lecture, or podcast; keep the transcript as markdown.
4. **Private note-taking.** Voice notes transcribed instantly on your CPU. Nothing leaves your machine.

## How it compares

| | talkitdown | Cloud services | DIY open-source |
|---|---|---|---|
| 100% offline, CPU-only | Yes | No — requires internet | Depends on setup |
| System audio capture | Yes | No | No |
| No bot joins your call | Yes | Bot joins | N/A |
| Dictation + transcription | Both modes | Usually one | Usually one |
| Keeps original audio on disk | Yes | Depends on service | Depends on setup |
| Privacy — no upload | Yes, by design | No — cloud processing | Yes, if fully local |
| Platforms | Windows / macOS / Linux | Web / mobile | Usually one OS |
| Setup time | Install and go | Sign-up + subscription | Config, deps, models |

Cloud services include Otter.ai, Granola, Rev, and similar. DIY includes Handy, Whisper-ui, Buzz, and similar.

## Privacy by architecture

- **No upload path.** There is no server to send anything to.
- **Runs on your CPU.** The speech model lives on your disk and runs on your processor.
- **No account, no telemetry.** Install it and it works.

## Install

| | |
|---|---|
| GPU | None — CPU-only |
| Account | Not required |
| Data collected | Zero |

One command. No account, no credit card, no browser:

```powershell
irm https://github.com/FacundoMajda/talkitdown/releases/latest/download/get-app.ps1 | iex
```

Or download the installer directly from the [latest release](https://github.com/FacundoMajda/talkitdown/releases/latest). The app updates itself — new versions arrive automatically. See the [changelog](CHANGELOG.md) for release notes.

### Building from source

The engine is a native Rust binary; Python is not required.

```sh
# Engine (Rust toolchain)
cargo build --release --manifest-path engine-rs/Cargo.toml -p tid-engine

# Desktop app (Node)
npm install
npm run dev
```

## License

MIT — see [LICENSE](LICENSE.md).
