# talkitdown — offline dictation & transcription

> Speak or hear — text appears. Dictate into any text field and transcribe system audio, all locally on your CPU. 100% offline · CPU-only · Zero data collected.

Speak or hear — text appears. Dictate into any text field and transcribe system audio, all locally on your CPU. 100% offline · CPU-only · Zero data collected.

## What it does
1. **You speak or play audio** — Talk into your mic or let talkitdown capture your speakers. Works with any app — meetings, videos, calls, podcasts.
2. **Local transcription on your CPU** — The speech model runs locally on your CPU. No cloud round-trip, no upload. Audio never leaves your computer.
3. **Text appears where you need it** — Dictations land in your active text field. Transcripts are saved to your machine. Both work offline, in real time.
- No bot joins your calls.talkitdown listens to your machine, not your meeting room.

## Product
- **Dictation**: Talk into your mic and your words land at the cursor, in any app — editors, email, chat, browsers.
- **Transcription**: Whatever your speakers play — calls, lectures, podcasts — becomes text in real time. No integrations, no bots.
- **Transcript library**: Sessions are saved as markdown on your disk: searchable in the app, exportable as SRT or clean markdown.
- **AI summaries & action items**: Turn transcripts into summaries and tasks — using your own API key with the provider you choose.

### Where the processing happens
- **Dictation**: Local (CPU)
- **System audio transcription**: Local (CPU)
- **Transcript storage**: Local (disk)
- **AI summaries & action items**: Configurable provider (BYOK)
Core transcription and storage never touch the network. AI features are opt-in: they send transcript text — never audio — to the provider you configure with your own key.

## Use cases
1. **Writing & coding**: Dictate code, emails and drafts straight into your editor.
2. **Meetings**: Transcribe meetings locally, then generate AI summaries — optionally.
3. **Videos & podcasts**: Turn anything your computer plays into searchable transcripts.
4. **Voice notes**: Capture ideas and keep them as markdown files you own.

## How talkitdown compares

| Capability | talkitdown | Cloud services (Otter.ai, Granola) | Local open-source (Handy, Buzz) |
| --- | --- | --- | --- |
| Runs fully offline | Yes | No | Yes |
| Dictation into any app | Yes | No | Varies by product |
| System audio transcription | Yes | Varies by product | Varies by product |
| No bot joins your calls | Yes | Varies by product | Yes |
| What is kept on disk | Transcripts (md/SRT) | Varies by product | Varies by product |
| Setup | Install and go | Sign-up + subscription | Config, deps, models |

Varies by product = the category mixes tools with different behavior. Cloud: Otter.ai, Granola, Rev, etc. Local: Handy, Buzz, etc.

## Privacy
Said.It appears. Heard.It is kept. Yours.Only yours.
- **No audio upload**: There is no server to send your voice to. Core dictation and transcription never touch the network — the upload path does not exist.
- **Runs on your CPU**: The speech model lives on your disk and runs on your processor. No GPU, no cluster, no queue in someone else's datacenter.
- **Transcripts, not recordings**: What gets saved on disk is the transcript — markdown and SRT you own and can move anywhere. No account, no telemetry, no analytics beacon.

## Pricing

### Free — $0/mo
Enough to see if it fits your day.
- Full dictation and transcription
- 7-day transcript history
- 100% offline

### Early Adopter — $5.99/mo
Lock in the lowest price. Shape what comes next.
- Unlimited dictation and transcription
- Unlimited transcript history
- AI meeting summaries
- AI action items
- Watermark-free export
- Price locked in forever

### Pro — $7.99/mo
For anyone who talks more than they type.
- Unlimited dictation and transcription
- Unlimited transcript history
- AI meeting summaries
- AI action items
- Watermark-free export

### Teams — $10/seat/mo
For teams that live in meetings.
- Everything in Pro, per seat
- AI meeting summaries
- Centralized billing, per-seat privacy
- Priority support

### Enterprise — Talk to us/mo
For companies that need it locked down.
- SSO and admin controls
- Custom deployment
- Dedicated support

Argentina mode: prices in pesos at the live dollar rate (dolarapi.com), paid via Mercado Pago. This file lists the reference USD prices.

## FAQ
1. **Is talkitdown an offline speech to text app?** Yes. Dictation and transcription run entirely on your machine: the speech model lives on your disk and runs on your CPU, with no internet connection after install.
2. **Can I use it for offline dictation in any app?** Yes. Dictation writes wherever your cursor is: code editor, email, chat, browser — any text field on Windows, macOS, or Linux.
3. **Does it transcribe meetings without joining as a bot?** Yes. talkitdown captures the audio your computer already plays and transcribes it locally. No participant appears and no host permissions are needed.
4. **Is my audio uploaded anywhere?** No — there is no audio upload path. AI summaries (paid plans) are the only optional network feature: they send transcript text, never audio, to the provider you configure with your own API key.
5. **Does it work without a GPU?** Yes. talkitdown is CPU-only by design: a modern machine is enough. No graphics card, no cloud accelerator.
6. **Can I transcribe YouTube videos and podcasts?** Yes. Play anything on your machine and talkitdown transcribes what your speakers play, saving the transcript locally as markdown.
7. **What platforms does it support?** Windows, macOS, and Linux. One native desktop app, install and go.
8. **How is this different from cloud transcription services?** Cloud services process your audio on their servers, require an account, and often join calls as a bot. talkitdown runs on your CPU, needs no account, keeps transcripts on your disk, and never joins a call.

## Releases
- **v0.6.0** (2026-11-28) The Rust Engine Release: The engine is now a single native Rust binary: no Python in the runtime, WASAPI capture, zero-loss transcription queue, SQLite sessions with FTS5, and a model download manager.
- **v0.5.5** (2026-08-24) LLM Pipeline Stabilization: Security audit pass, three live-API fixes for chat and summarize, transport rewritten on Vercel AI SDK v7.
- **v0.5.4** (2026-08-21) The AI Update: Streaming summaries, meeting templates, bring-your-own-key providers, and a full AI settings tab.

## Requirements
- GPU: None — CPU-only
- Internet: Not required for core features
- Account: Not required
- Data collected: Zero

AI summaries are the only optional feature that uses the network: they send transcript text — never audio — to the LLM provider you configure with your own API key.

## Creator
talkitdown is created by **Facundo Majda**, an AI/ML & Automation Engineer from **Formosa, Argentina**. Contact: hello@talkitdown.dev · GitHub: github.com/FacundoMajda · Portfolio: https://faqmajda.xyz

## Links
- Website (English): https://talkitdown.dev
- Sitio (español): https://talkitdown.dev/es
- GitHub: https://github.com/FacundoMajda/talkitdown
- Releases: https://github.com/FacundoMajda/talkitdown/releases
- Contact: hello@talkitdown.dev
