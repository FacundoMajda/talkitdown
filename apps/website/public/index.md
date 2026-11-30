# talkitdown — the voice layer for your desktop

> Your computer has a voice now. Dictate into any app, turn any audio into text, work with conversations — all locally on your CPU. No cloud for core features.

Your computer has a voice now. Speak into any app and your words become text; play any audio and it becomes searchable text. All local on your CPU, no cloud for core features.

## Two directions
- **VOICE → TEXT — Speak**: You talk and your words appear at the cursor of any application. (Prompts, Code, Messages, Documents)
- **AUDIO → TEXT — Listen**: Your computer plays audio and talkitdown turns it into text. (Podcasts, Videos, Calls, Meetings)

## Experiences
### 01 · LISTEN — From audio to searchable text.
A podcast, a call or a video. No need to upload files to a transcription service.
Tags: Podcast · YouTube · Calls · Lectures

### 02 · SPEAK — Write at the speed of thought.
Dictate a complex prompt, an instruction for an agent or a document right where you need it.
Tags: AI agents · Terminal · IDE · Writing

### 03 · MEETINGS — Be present. Keep everything.
Keep following the conversation while it is transcribed. Generate summaries and actions when you need them.
Tags: Live transcript · AI summaries · Action items

LOCAL · CPU-ONLY · 0 BYTES UPLOADED

## Product
The app, up close.
- **Dictation**: inserted at cursor
- **Transcription**: saved to transcripts/podcast.md
- **Transcript library**: search: pricing → weekly-sync.md — [00:14] then pricing…
- **AI tools**: generated from the transcript — your key, your provider

## Privacy
Your audio stays on your machine.
- **0** — audio sent
- **CPU** — local processing
- **Local** — storage
- **MIT** — open source license
One important distinction: core features work offline. Summaries, chat and other LLM features can use an external provider configured by you. In that case transcript text is sent — never audio.

## Compatibility
Works where you work.
- Windows · macOS · Linux.
- Any application with a text field, for dictation.
- System audio capture, for transcription.
- Zoom, Teams, Meet, Webex and others as audio sources — not native integrations.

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

## Pricing

### Free — $0/mo
Core features, real limits.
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

Pro · Teams · Enterprise — defined and announced when they ship.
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

## Creator
talkitdown is created by **Facundo Majda**, an AI/ML & Automation Engineer from **Formosa, Argentina**. Contact: hello@talkitdown.dev · GitHub: github.com/FacundoMajda · Portfolio: https://faqmajda.xyz

## Links
- Website (English): https://talkitdown.dev
- Sitio (español): https://talkitdown.dev/es
- GitHub: https://github.com/FacundoMajda/talkitdown
- Releases: https://github.com/FacundoMajda/talkitdown/releases
- Contact: hello@talkitdown.dev
