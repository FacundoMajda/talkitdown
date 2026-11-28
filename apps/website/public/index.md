# talkitdown — offline dictation & transcription

> Speak or hear — text appears. Dictate into any text field and transcribe system audio, all locally on your CPU. 100% offline · CPU-only · Zero data collected.

Speak or hear — text appears. Dictate into any text field and transcribe system audio, all locally on your CPU. 100% offline · CPU-only · Zero data collected.

## What it does
1. **You speak or play audio** — Talk into your mic or let talkitdown capture your speakers for system audio transcription. Works with any app — meetings, videos, calls, podcasts.
2. **Local transcription on your CPU** — The speech model runs locally on your CPU. No cloud, no upload, no latency. Audio never leaves your computer — private speech to text by design.
3. **Text appears where you need it** — Dictations land in your active text field. Transcripts are saved to your machine. Both work offline, instantly — no internet required.
- No bot joins your calls.talkitdown listens to your machine, not your meeting room.

## Features
- **Cursor dictation** (Dictation): Hit the hotkey, talk, and watch your words land exactly where your cursor is — code editor, email, chat, anywhere.
- **System audio transcription** (Transcription): Whatever your speakers play — a call, a lecture, a podcast — becomes text in real time. No integrations, no bots.
- **Private by architecture** (Privacy): No account, no telemetry, no upload path. The privacy is not a promise; it is how the software is built.
- **Transcript library** (Storage): Every session is saved as markdown on your disk — searchable, exportable, and readable in any editor.
- **Streaming AI summaries** (Pro): Turn transcripts into summaries and action items using your own API key. Your key, your provider, your data.
- **SRT & markdown export** (Export): Export clean subtitles for your videos or markdown notes for your vault — watermark-free on paid plans.

## Use cases
1. **Offline Dictation for Writers & Coders**: Speak your code, emails, or drafts into any text field. talkitdown writes at your cursor — no cloud, no latency. Offline dictation software for when you need to type faster than your fingers can go.
2. **AI Meeting Notes (Paid Plans)**: Transcribe meetings locally, then get AI summaries and action items. No bot joins your call, no upload needed. Meeting notes without the busywork — available on Early Adopter and Pro.
3. **Transcribe Videos & Podcasts Offline**: Play a tutorial, lecture, or podcast. talkitdown transcribes everything your speakers play. Save the transcript locally as markdown. Offline audio transcription without uploading files.
4. **Private Note-Taking**: Record voice notes that get transcribed instantly on your CPU. No data leaves your machine. Private speech to text for sensitive conversations, ideas, or research.

## How talkitdown compares

| Feature | talkitdown | Cloud services | DIY open-source |
| --- | --- | --- | --- |
| 100% offline, CPU-only | Yes | No — requires internet | Depends on setup |
| System audio capture | Yes | No | No |
| No bot joins your call | Yes | Bot joins | N/A |
| Dictation + transcription | Both modes | Usually one or the other | Usually one or the other |
| Keeps original audio on disk | Yes | Depends on service | Depends on setup |
| Privacy — no upload | Yes, by design | No — cloud processing | Yes, if fully local |
| Platforms | Win / Mac / Linux | Web / mobile | Usually one OS |
| Setup time | Install and go | Sign-up + subscription | Config, deps, models |

Cloud services include Otter.ai, Granola, Rev, etc. DIY includes Handy, Whisper-ui, Buzz, etc.

## Privacy
Said.It appears. Heard.It is kept. Yours.Only yours.
- **No upload path**: There is no server to send anything to. The network code that would carry your voice away simply does not exist.
- **Runs on your CPU**: The speech model lives on your disk and runs on your processor. No GPU, no cluster, no queue in someone else's datacenter.
- **No account, no telemetry**: Install it and it works. No sign-up, no analytics beacon, no crash reporter phoning home with your words.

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
1. **Is talkitdown an offline speech to text app?** Yes. Both dictation and transcription run entirely on your machine. The speech model is stored on your disk and runs on your CPU — after installing, talkitdown works with no internet connection at all.
2. **Can I use it for offline dictation in any app?** Yes. Dictation writes wherever your cursor is: your code editor, email client, chat app, browser, office suite — any text field on Windows, macOS, or Linux.
3. **Does it transcribe meetings without joining as a bot?** Yes. talkitdown never joins your calls. It captures the audio your computer already plays and turns it into text locally. No participant appears, no host permissions are needed, and nothing is sent anywhere.
4. **Is my audio uploaded anywhere?** No. There is no upload path in the product. Audio is processed on your CPU and stays on your disk. The AI summary features (paid plans) send only the transcript text to the LLM provider you configure with your own API key — never your audio.
5. **Does it work without a GPU?** Yes. talkitdown is CPU-only by design: a modern machine with 4 GB of RAM is enough. No graphics card, no cloud accelerator, no special hardware.
6. **Can I transcribe YouTube videos and podcasts?** Yes. Play anything on your machine — a tutorial, a lecture, a podcast — and talkitdown transcribes what your speakers play. The transcript is saved locally as markdown.
7. **What platforms does it support?** Windows, macOS, and Linux. One native desktop app, install and go.
8. **How is this different from cloud transcription services?** Cloud services process your audio on their servers, usually require an account and a subscription, and often join your calls as a bot. talkitdown runs on your CPU, needs no account, keeps every byte on your disk, and never joins a call.
9. **Can I keep transcripts on my machine?** That is the only place they live. Every session is saved locally — searchable in the app, readable as markdown in any editor, and exportable when you want to move it yourself.
10. **Is it really free?** Yes. The Free plan includes full dictation and transcription with 7-day transcript history, 100% offline. Paid plans add unlimited history and AI summaries — and the Early Adopter plan locks the lowest price forever.

## Releases
- **v0.5.5** (2026-08-24) LLM Pipeline Stabilization: Security audit pass, three live-API fixes for chat and summarize, transport rewritten on Vercel AI SDK v7.
- **v0.5.4** (2026-08-21) The AI Update: Streaming summaries, meeting templates, bring-your-own-key providers, and a full AI settings tab.
- **v0.5.3** (2026-08-19) UX enhancements: Interface polish across the app — less friction between you and the words.

## Requirements
- GPU: None — CPU-only
- Internet: Not required
- Account: Not required
- Data collected: Zero

## Creator
talkitdown is created by **Facundo Majda**, an AI/ML & Automation Engineer from **Formosa, Argentina**. Contact: hello@talkitdown.dev · GitHub: github.com/FacundoMajda · Portfolio: https://faqmajda.xyz

## Links
- Website (English): https://talkitdown.dev
- Sitio (español): https://talkitdown.dev/es
- GitHub: https://github.com/FacundoMajda/talkitdown
- Releases: https://github.com/FacundoMajda/talkitdown/releases
- Contact: hello@talkitdown.dev
