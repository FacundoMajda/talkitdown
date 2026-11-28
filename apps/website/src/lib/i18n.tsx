"use client";

import * as React from "react";

/*
 * Locale-aware copy for the landing. One dictionary per locale, keyed by
 * section. The provider is set once by the <Landing> tree for the route
 * ("/" -> en, "/es" -> es); sections consume strings via useCopy().
 */

export type Locale = "en" | "es";

const en = {
  meta: {
    title: "talkitdown — Offline dictation & transcription. 100% offline, CPU-only",
    description:
      "Speak or hear — text appears. Dictate into any text field and transcribe system audio, all locally on your CPU. 100% offline · CPU-only · Zero data collected.",
  },
  announcement: {
    claims: "100% offline · CPU-only · Zero data collected",
    more: "Why it matters",
  },
  nav: {
    links: [
      { href: "#features", label: "Features" },
      { href: "#how", label: "How it works" },
      { href: "#use-cases", label: "Use cases" },
      { href: "#compare", label: "Compare" },
      { href: "#pricing", label: "Pricing" },
      { href: "#faq", label: "FAQ" },
    ],
    download: "Download",
  },
  hero: {
    pill: "v0.5.5 · Win / Mac / Linux",
    titleA: "Your voice, ",
    titleB: "both ways",
    kicker: "Dictate what you say. Transcribe what you hear.",
    bodyA: "Text appears at your cursor, from your mic or your speakers — ",
    bodyB: "100% offline, CPU-only",
    bodyC: ". Audio never leaves this machine.",
    ctaWin: "Download for Windows",
    ctaOther: "Mac / Linux",
    stat0: "0",
    stat0Label: "bytes uploaded — ever",
  },
  stats: [
    { value: "0 bytes", label: "uploaded — ever", detail: "No server exists to send your voice to." },
    { value: "CPU-only", label: "no GPU required", detail: "Runs on the machine you already have." },
    { value: "On-disk", label: "transcripts stay local", detail: "Plain markdown files you own." },
    { value: "3 platforms", label: "Windows · Mac · Linux", detail: "One native app, install and go." },
  ],
  works: {
    header: "[ Two modes, any app ]",
    meta: "dictation + transcription",
    appsLabel: "Dictation — writes into any app",
    sourcesLabel: "Transcription — hears anything your speakers play",
    apps: [
      { name: "VS Code", icon: "/icons/vscode.svg", color: true },
      { name: "Slack", icon: "/icons/slack.svg", color: true },
      { name: "Gmail", icon: "/icons/gmail.svg" },
      { name: "Notion", icon: "/icons/notion.svg" },
      { name: "Obsidian", icon: "/icons/obsidian.svg" },
      { name: "Chrome", icon: "/icons/chrome.svg" },
      { name: "Discord", icon: "/icons/discord.svg" },
      { name: "Figma", icon: "/icons/figma.svg" },
      { name: "Linear", icon: "/icons/linear.svg" },
      { name: "WhatsApp", icon: "/icons/whatsapp.svg" },
      { name: "Cursor", icon: "/icons/cursor.svg" },
      { name: "Docs", icon: "/icons/gdocs.svg" },
      { name: "Terminal", lucide: true },
    ],
    sources: [
      { name: "Zoom", icon: "/icons/zoom.svg" },
      { name: "Google Meet", icon: "/icons/meet.svg" },
      { name: "YouTube", icon: "/icons/youtube.svg" },
      { name: "Spotify", icon: "/icons/spotify.svg" },
      { name: "Webex", icon: "/icons/webex.svg" },
      { name: "Twitch", icon: "/icons/twitch.svg" },
      { name: "Discord", icon: "/icons/discord.svg" },
      { name: "Lectures", lucide: true },
      { name: "Podcasts", lucide: true },
    ],
  },
  how: {
    header: "[ How it works ]",
    meta: "three steps · zero configuration",
    title: "Install, pick a hotkey, talk.",
    steps: [
      {
        title: "You speak or play audio",
        body: "Talk into your mic or let talkitdown capture your speakers for system audio transcription. Works with any app — meetings, videos, calls, podcasts.",
      },
      {
        title: "Local transcription on your CPU",
        body: "The speech model runs locally on your CPU. No cloud, no upload, no latency. Audio never leaves your computer — private speech to text by design.",
      },
      {
        title: "Text appears where you need it",
        body: "Dictations land in your active text field. Transcripts are saved to your machine. Both work offline, instantly — no internet required.",
      },
    ],
    noBot: "No bot joins your calls.",
    noBotBody: " talkitdown listens to your machine, not your meeting room.",
  },
  features: {
    header: "[ Features ]",
    meta: "two modes · one promise",
    title: "Everything a voice engine should be.",
    items: [
      { title: "Cursor dictation", badge: "Dictation", body: "Hit the hotkey, talk, and watch your words land exactly where your cursor is — code editor, email, chat, anywhere." },
      { title: "System audio transcription", badge: "Transcription", body: "Whatever your speakers play — a call, a lecture, a podcast — becomes text in real time. No integrations, no bots." },
      { title: "Private by architecture", badge: "Privacy", body: "No account, no telemetry, no upload path. The privacy is not a promise; it is how the software is built." },
      { title: "Transcript library", badge: "Storage", body: "Every session is saved as markdown on your disk — searchable, exportable, and readable in any editor." },
      { title: "Streaming AI summaries", badge: "Pro", body: "Turn transcripts into summaries and action items using your own API key. Your key, your provider, your data." },
      { title: "SRT & markdown export", badge: "Export", body: "Export clean subtitles for your videos or markdown notes for your vault — watermark-free on paid plans." },
    ],
  },
  useCases: {
    header: "[ Use cases ]",
    meta: "one engine · four ways",
    title: "From shipping code to keeping a journal.",
    items: [
      { title: "Offline Dictation for Writers & Coders", body: "Speak your code, emails, or drafts into any text field. talkitdown writes at your cursor — no cloud, no latency. Offline dictation software for when you need to type faster than your fingers can go." },
      { title: "AI Meeting Notes (Paid Plans)", body: "Transcribe meetings locally, then get AI summaries and action items. No bot joins your call, no upload needed. Meeting notes without the busywork — available on Early Adopter and Pro." },
      { title: "Transcribe Videos & Podcasts Offline", body: "Play a tutorial, lecture, or podcast. talkitdown transcribes everything your speakers play. Save the transcript locally as markdown. Offline audio transcription without uploading files." },
      { title: "Private Note-Taking", body: "Record voice notes that get transcribed instantly on your CPU. No data leaves your machine. Private speech to text for sensitive conversations, ideas, or research." },
    ],
  },
  compare: {
    header: "[ Compare ]",
    meta: "vs cloud · vs diy",
    title: "How talkitdown compares.",
    colFeature: "Feature",
    colTid: "talkitdown",
    colCloud: "Cloud services",
    colDiy: "DIY open-source",
    footnote: "Cloud services include Otter.ai, Granola, Rev, etc. DIY includes Handy, Whisper-ui, Buzz, etc.",
    rows: [
      { feature: "100% offline, CPU-only", tid: "Yes", cloud: "No — requires internet", diy: "Depends on setup" },
      { feature: "System audio capture", tid: "Yes", cloud: "No", diy: "No" },
      { feature: "No bot joins your call", tid: "Yes", cloud: "Bot joins", diy: "N/A" },
      { feature: "Dictation + transcription", tid: "Both modes", cloud: "Usually one or the other", diy: "Usually one or the other" },
      { feature: "Keeps original audio on disk", tid: "Yes", cloud: "Depends on service", diy: "Depends on setup" },
      { feature: "Privacy — no upload", tid: "Yes, by design", cloud: "No — cloud processing", diy: "Yes, if fully local" },
      { feature: "Platforms", tid: "Win / Mac / Linux", cloud: "Web / mobile", diy: "Usually one OS" },
      { feature: "Setup time", tid: "Install and go", cloud: "Sign-up + subscription", diy: "Config, deps, models" },
    ],
  },
  privacy: {
    header: "[ Nothing leaves this machine ]",
    meta: "privacy by architecture",
    lines: [
      { a: "Said. ", b: "It appears." },
      { a: "Heard. ", b: "It is kept." },
      { a: "Yours. ", b: "Only yours." },
    ],
    pillars: [
      { title: "No upload path", body: "There is no server to send anything to. The network code that would carry your voice away simply does not exist." },
      { title: "Runs on your CPU", body: "The speech model lives on your disk and runs on your processor. No GPU, no cluster, no queue in someone else's datacenter." },
      { title: "No account, no telemetry", body: "Install it and it works. No sign-up, no analytics beacon, no crash reporter phoning home with your words." },
    ],
  },
  pricing: {
    header: "[ Pricing ]",
    title: "Start free. Upgrade when the voice outgrows the keyboard.",
    monthly: "Monthly",
    yearly: "Yearly",
    noteUsd: "Prices in USD, billed monthly.",
    noteYearly: "Yearly billing pays the same monthly rate in one annual payment.",
    noteArs: (rateName: string) =>
      `De un argentino, para argentinos — precios preferenciales, redondeados en pesos. Cotización dólar ${rateName} de hoy · Pagás con Mercado Pago.`,
    noteArsPending: "Precios en pesos · cotizándose…",
    mpTag: "Mercado Pago",
    mpPending: "Actualizando cotización…",
    mpCta: "Pagar con Mercado Pago",
    footer: "No credit card required to start.",
    slots: " Early Adopter slots left — lock in the lowest price forever and shape the product directly.",
    tiers: {
      free: { name: "Free", tagline: "Enough to see if it fits your day.", features: ["Full dictation and transcription", "7-day transcript history", "100% offline"], cta: "Download free" },
      earlyAdopter: { name: "Early Adopter", tagline: "Lock in the lowest price. Shape what comes next.", features: ["Unlimited dictation and transcription", "Unlimited transcript history", "AI meeting summaries", "AI action items", "Watermark-free export", "Price locked in forever"], cta: "Join the 150" },
      pro: { name: "Pro", tagline: "For anyone who talks more than they type.", features: ["Unlimited dictation and transcription", "Unlimited transcript history", "AI meeting summaries", "AI action items", "Watermark-free export"], cta: "Get Pro" },
      teams: { name: "Teams", tagline: "For teams that live in meetings.", features: ["Everything in Pro, per seat", "AI meeting summaries", "Centralized billing, per-seat privacy", "Priority support"], cta: "Contact us" },
      enterprise: { name: "Enterprise", tagline: "For companies that need it locked down.", features: ["SSO and admin controls", "Custom deployment", "Dedicated support"], cta: "Talk to us" },
    },
  },
  faq: {
    header: "[ FAQ ]",
    meta: "offline speech to text",
    title: "Everything about private, local dictation and transcription.",
    items: [
      { q: "Is talkitdown an offline speech to text app?", a: "Yes. Both dictation and transcription run entirely on your machine. The speech model is stored on your disk and runs on your CPU — after installing, talkitdown works with no internet connection at all." },
      { q: "Can I use it for offline dictation in any app?", a: "Yes. Dictation writes wherever your cursor is: your code editor, email client, chat app, browser, office suite — any text field on Windows, macOS, or Linux." },
      { q: "Does it transcribe meetings without joining as a bot?", a: "Yes. talkitdown never joins your calls. It captures the audio your computer already plays and turns it into text locally. No participant appears, no host permissions are needed, and nothing is sent anywhere." },
      { q: "Is my audio uploaded anywhere?", a: "No. There is no upload path in the product. Audio is processed on your CPU and stays on your disk. The AI summary features (paid plans) send only the transcript text to the LLM provider you configure with your own API key — never your audio." },
      { q: "Does it work without a GPU?", a: "Yes. talkitdown is CPU-only by design: a modern machine with 4 GB of RAM is enough. No graphics card, no cloud accelerator, no special hardware." },
      { q: "Can I transcribe YouTube videos and podcasts?", a: "Yes. Play anything on your machine — a tutorial, a lecture, a podcast — and talkitdown transcribes what your speakers play. The transcript is saved locally as markdown." },
      { q: "What platforms does it support?", a: "Windows, macOS, and Linux. One native desktop app, install and go." },
      { q: "How is this different from cloud transcription services?", a: "Cloud services process your audio on their servers, usually require an account and a subscription, and often join your calls as a bot. talkitdown runs on your CPU, needs no account, keeps every byte on your disk, and never joins a call." },
      { q: "Can I keep transcripts on my machine?", a: "That is the only place they live. Every session is saved locally — searchable in the app, readable as markdown in any editor, and exportable when you want to move it yourself." },
      { q: "Is it really free?", a: "Yes. The Free plan includes full dictation and transcription with 7-day transcript history, 100% offline. Paid plans add unlimited history and AI summaries — and the Early Adopter plan locks the lowest price forever." },
    ],
  },
  updates: {
    header: "[ Changelog ]",
    all: "All releases",
    title: "Shipped, not promised.",
    items: [
      { version: "v0.5.5", date: "2026-08-24", title: "LLM Pipeline Stabilization", summary: "Security audit pass, three live-API fixes for chat and summarize, transport rewritten on Vercel AI SDK v7." },
      { version: "v0.5.4", date: "2026-08-21", title: "The AI Update", summary: "Streaming summaries, meeting templates, bring-your-own-key providers, and a full AI settings tab." },
      { version: "v0.5.3", date: "2026-08-19", title: "UX enhancements", summary: "Interface polish across the app — less friction between you and the words." },
    ],
  },
  cta: {
    header: "[ Install ]",
    meta: "nothing leaves this machine",
    titleA: "Install now. ",
    titleB: "Talk.",
    titleC: " It appears.",
    body: "One download, no account, no credit card. Dictation and transcription that answer only to you.",
    win: "Download for Windows",
    other: "macOS / Linux",
    source: "Source",
    reqTitle: "System requirements",
    req: [
      ["GPU", "None — CPU-only"],
      ["Internet", "Not required"],
      ["Account", "Not required"],
      ["Data collected", "Zero"],
    ],
  },
  footer: {
    tagline: "Your voice, both ways. Speak or hear — text appears. Dictation and transcription that never leave your machine.",
    columns: [
      { title: "Product", links: ["Download", "Features", "Pricing", "How it works"] },
      { title: "Use cases", links: ["Writers & coders", "Meeting notes", "Videos & podcasts", "Private notes"] },
      { title: "Resources", links: ["Compare", "FAQ", "Privacy", "GitHub"] },
      { title: "Company", links: ["About", "Contact"] },
    ],
    rights: "© 2026 talkitdown. Nothing leaves this machine.",
  },
};

const es: typeof en = {
  meta: {
    title: "talkitdown — Dictado y transcripción offline. 100% offline, solo CPU",
    description:
      "Habla o escucha — el texto aparece. Dicta en cualquier campo de texto y transcribe el audio del sistema, todo en tu CPU. 100% offline · Solo CPU · Cero datos recolectados.",
  },
  announcement: {
    claims: "100% offline · Solo CPU · Cero datos recolectados",
    more: "Por qué importa",
  },
  nav: {
    links: [
      { href: "#features", label: "Funciones" },
      { href: "#how", label: "Cómo funciona" },
      { href: "#use-cases", label: "Casos de uso" },
      { href: "#compare", label: "Comparar" },
      { href: "#pricing", label: "Precios" },
      { href: "#faq", label: "Preguntas" },
    ],
    download: "Descargar",
  },
  hero: {
    pill: "v0.5.5 · Win / Mac / Linux",
    titleA: "Tu voz, ",
    titleB: "en ambas direcciones",
    kicker: "Dicta lo que dices. Transcribe lo que escuchas.",
    bodyA: "El texto aparece en tu cursor, desde tu micrófono o tus parlantes — ",
    bodyB: "100% offline, solo CPU",
    bodyC: ". El audio nunca sale de esta máquina.",
    ctaWin: "Descargar para Windows",
    ctaOther: "Mac / Linux",
    stat0: "0",
    stat0Label: "bytes subidos — siempre",
  },
  stats: [
    { value: "0 bytes", label: "subidos — siempre", detail: "No existe un servidor adónde enviar tu voz." },
    { value: "Solo CPU", label: "sin GPU", detail: "Funciona en la máquina que ya tenés." },
    { value: "En disco", label: "tus transcripciones quedan locales", detail: "Archivos markdown planos, tuyos." },
    { value: "3 plataformas", label: "Windows · Mac · Linux", detail: "Una app nativa, instalás y listo." },
  ],
  works: {
    header: "[ Dos modos, cualquier app ]",
    meta: "dictado + transcripción",
    appsLabel: "Dictado — escribe en cualquier app",
    sourcesLabel: "Transcripción — escucha lo que suena en tus parlantes",
    apps: en.works.apps,
    sources: en.works.sources,
  },
  how: {
    header: "[ Cómo funciona ]",
    meta: "tres pasos · cero configuración",
    title: "Instalá, elegí una tecla, hablá.",
    steps: [
      {
        title: "Hablás o reproducís audio",
        body: "Habla por tu micrófono o dejá que talkitdown capture tus parlantes para transcribir el audio del sistema. Funciona con cualquier app — reuniones, videos, llamadas, podcasts.",
      },
      {
        title: "Transcripción local en tu CPU",
        body: "El modelo de voz corre localmente en tu CPU. Sin nube, sin subidas, sin latencia. El audio nunca sale de tu computadora — voz a texto privado por diseño.",
      },
      {
        title: "El texto aparece donde lo necesitás",
        body: "Los dictados llegan al campo de texto activo. Las transcripciones se guardan en tu máquina. Las dos cosas funcionan offline, al instante — sin internet.",
      },
    ],
    noBot: "Ningún bot entra a tus llamadas.",
    noBotBody: " talkitdown escucha tu máquina, no tu sala de reuniones.",
  },
  features: {
    header: "[ Funciones ]",
    meta: "dos modos · una promesa",
    title: "Todo lo que un motor de voz debería ser.",
    items: [
      { title: "Dictado al cursor", badge: "Dictado", body: "Tocás la tecla, hablás, y tus palabras aparecen justo donde está tu cursor — editor de código, email, chat, donde sea." },
      { title: "Transcripción de audio del sistema", badge: "Transcripción", body: "Lo que suenan tus parlantes — una llamada, una clase, un podcast — se convierte en texto en tiempo real. Sin integraciones, sin bots." },
      { title: "Privado por arquitectura", badge: "Privacidad", body: "Sin cuenta, sin telemetría, sin ruta de subida. La privacidad no es una promesa; es cómo está construido el software." },
      { title: "Biblioteca de transcripciones", badge: "Almacenamiento", body: "Cada sesión se guarda como markdown en tu disco — buscable, exportable y legible en cualquier editor." },
      { title: "Resúmenes con IA en streaming", badge: "Pro", body: "Convertí transcripciones en resúmenes y tareas usando tu propia API key. Tu clave, tu proveedor, tus datos." },
      { title: "Exportación SRT y markdown", badge: "Exportar", body: "Exportá subtítulos limpios para tus videos o notas markdown para tu vault — sin marca de agua en los planes pagos." },
    ],
  },
  useCases: {
    header: "[ Casos de uso ]",
    meta: "un motor · cuatro usos",
    title: "Desde enviar código hasta llevar un diario.",
    items: [
      { title: "Dictado offline para escritores y devs", body: "Dictá tu código, emails o borradores en cualquier campo de texto. talkitdown escribe en tu cursor — sin nube, sin latencia. Dictado offline para cuando necesitás escribir más rápido de lo que te mueven los dedos." },
      { title: "Notas de reuniones con IA (planes pagos)", body: "Transcribí reuniones localmente y obtené resúmenes con IA y tareas accionables. Ningún bot entra a tu llamada, nada se sube. Notas de reuniones sin trabajo tedioso — disponible en Early Adopter y Pro." },
      { title: "Transcribí videos y podcasts offline", body: "Reproducí un tutorial, una clase o un podcast. talkitdown transcribe todo lo que suenan tus parlantes. Guardá la transcripción localmente como markdown. Transcripción de audio offline sin subir archivos." },
      { title: "Notas privadas", body: "Grabá notas de voz que se transcriben al instante en tu CPU. Ningún dato sale de tu máquina. Voz a texto privado para conversaciones sensibles, ideas o investigación." },
    ],
  },
  compare: {
    header: "[ Comparar ]",
    meta: "vs nube · vs diy",
    title: "Cómo se compara talkitdown.",
    colFeature: "Característica",
    colTid: "talkitdown",
    colCloud: "Servicios en la nube",
    colDiy: "Open-source DIY",
    footnote: "Los servicios en la nube incluyen Otter.ai, Granola, Rev, etc. DIY incluye Handy, Whisper-ui, Buzz, etc.",
    rows: [
      { feature: "100% offline, solo CPU", tid: "Sí", cloud: "No — requiere internet", diy: "Depende de la configuración" },
      { feature: "Captura de audio del sistema", tid: "Sí", cloud: "No", diy: "No" },
      { feature: "Ningún bot entra a tu llamada", tid: "Sí", cloud: "Un bot se une", diy: "N/D" },
      { feature: "Dictado + transcripción", tid: "Ambos modos", cloud: "Generalmente solo uno", diy: "Generalmente solo uno" },
      { feature: "Guarda el audio original en disco", tid: "Sí", cloud: "Depende del servicio", diy: "Depende de la configuración" },
      { feature: "Privacidad — sin subidas", tid: "Sí, por diseño", cloud: "No — procesa en la nube", diy: "Sí, si es totalmente local" },
      { feature: "Plataformas", tid: "Win / Mac / Linux", cloud: "Web / móvil", diy: "Generalmente un solo SO" },
      { feature: "Tiempo de puesta en marcha", tid: "Instalás y usás", cloud: "Registro + suscripción", diy: "Config, dependencias, modelos" },
    ],
  },
  privacy: {
    header: "[ Nada sale de esta máquina ]",
    meta: "privacidad por arquitectura",
    lines: [
      { a: "Dicho. ", b: "Aparece." },
      { a: "Escuchado. ", b: "Se guarda." },
      { a: "Tuyo. ", b: "Solo tuyo." },
    ],
    pillars: [
      { title: "Sin ruta de subida", body: "No hay servidor adónde enviar nada. El código de red que llevaría tu voz afuera simplemente no existe." },
      { title: "Corre en tu CPU", body: "El modelo de voz vive en tu disco y corre en tu procesador. Sin GPU, sin clúster, sin cola en el datacenter de otro." },
      { title: "Sin cuenta, sin telemetría", body: "Instalás y funciona. Sin registro, sin baliza de analítica, sin reporte de errores que se va con tus palabras." },
    ],
  },
  pricing: {
    header: "[ Precios ]",
    title: "Empezá gratis. Mejorá cuando la voz le gane al teclado.",
    monthly: "Mensual",
    yearly: "Anual",
    noteUsd: "Precios en USD, facturación mensual.",
    noteYearly: "La facturación anual paga la misma tarifa mensual en un solo pago anual.",
    noteArs: (rateName: string) =>
      `De un argentino, para argentinos — precios preferenciales, redondeados en pesos. Cotización dólar ${rateName} de hoy · Pagás con Mercado Pago.`,
    noteArsPending: "Precios en pesos · cotizándose…",
    mpTag: "Mercado Pago",
    mpPending: "Actualizando cotización…",
    mpCta: "Pagar con Mercado Pago",
    footer: "No se necesita tarjeta de crédito para empezar.",
    slots: " lugares de Early Adopter disponibles — congela el precio más bajo para siempre y moldea el producto directamente.",
    tiers: {
      free: { name: "Free", tagline: "Suficiente para saber si entra en tu día.", features: ["Dictado y transcripción completos", "Historial de transcripciones de 7 días", "100% offline"], cta: "Descargar gratis" },
      earlyAdopter: { name: "Early Adopter", tagline: "Congela el precio más bajo. Moldea lo que viene.", features: ["Dictado y transcripción ilimitados", "Historial de transcripciones ilimitado", "Resúmenes de reuniones con IA", "Tareas accionables con IA", "Exportación sin marca de agua", "Precio congelado para siempre"], cta: "Únete a los 150" },
      pro: { name: "Pro", tagline: "Para los que hablan más de lo que tipean.", features: ["Dictado y transcripción ilimitados", "Historial de transcripciones ilimitado", "Resúmenes de reuniones con IA", "Tareas accionables con IA", "Exportación sin marca de agua"], cta: "Obtener Pro" },
      teams: { name: "Teams", tagline: "Para equipos que viven en reuniones.", features: ["Todo lo de Pro, por puesto", "Resúmenes de reuniones con IA", "Facturación centralizada, privacidad por puesto", "Soporte prioritario"], cta: "Contactanos" },
      enterprise: { name: "Enterprise", tagline: "Para empresas que necesitan todo bajo llave.", features: ["SSO y controles de administrador", "Despliegue personalizado", "Soporte dedicado"], cta: "Hablanos" },
    },
  },
  faq: {
    header: "[ Preguntas ]",
    meta: "voz a texto offline",
    title: "Todo sobre el dictado y la transcripción privados y locales.",
    items: [
      { q: "¿talkitdown es una app de voz a texto offline?", a: "Sí. El dictado y la transcripción corren 100% en tu máquina. El modelo de voz vive en tu disco y corre en tu CPU — después de instalar, talkitdown funciona sin conexión a internet." },
      { q: "¿Puedo usar el dictado offline en cualquier app?", a: "Sí. El dictado escribe donde esté tu cursor: editor de código, cliente de email, chat, navegador, suite de oficina — cualquier campo de texto en Windows, macOS o Linux." },
      { q: "¿Transcribe reuniones sin entrar como bot?", a: "Sí. talkitdown nunca entra a tus llamadas. Captura el audio que tu computadora ya reproduce y lo convierte en texto localmente. No aparece ningún participante, no se necesitan permisos del anfitrión y no se envía nada a ningún lado." },
      { q: "¿Mi audio se sube a algún lado?", a: "No. No existe ruta de subida en el producto. El audio se procesa en tu CPU y queda en tu disco. Las funciones de resumen con IA (planes pagos) envían solo el texto de la transcripción al proveedor de LLM que configures con tu propia API key — nunca tu audio." },
      { q: "¿Funciona sin GPU?", a: "Sí. talkitdown es solo CPU por diseño: una máquina moderna con 4 GB de RAM alcanza. Sin placa de video, sin acelerador en la nube, sin hardware especial." },
      { q: "¿Puedo transcribir videos de YouTube y podcasts?", a: "Sí. Reproducí lo que quieras en tu máquina — un tutorial, una clase, un podcast — y talkitdown transcribe lo que suenan tus parlantes. La transcripción se guarda localmente como markdown." },
      { q: "¿Qué plataformas soporta?", a: "Windows, macOS y Linux. Una app de escritorio nativa: instalás y usás." },
      { q: "¿En qué se diferencia de los servicios de transcripción en la nube?", a: "Los servicios en la nube procesan tu audio en sus servidores, suelen pedir cuenta y suscripción, y a menudo entran a tus llamadas como bot. talkitdown corre en tu CPU, no necesita cuenta, guarda cada byte en tu disco y nunca entra a una llamada." },
      { q: "¿Puedo conservar las transcripciones en mi máquina?", a: "Ese es el único lugar donde viven. Cada sesión se guarda localmente — buscable en la app, legible como markdown en cualquier editor y exportable cuando quieras moverla vos." },
      { q: "¿De verdad es gratis?", a: "Sí. El plan Free incluye dictado y transcripción completos con historial de 7 días, 100% offline. Los planes pagos suman historial ilimitado y resúmenes con IA — y Early Adopter congela el precio más bajo para siempre." },
    ],
  },
  updates: {
    header: "[ Cambios ]",
    all: "Ver todas las versiones",
    title: "Hecho, no prometido.",
    items: [
      { version: "v0.5.5", date: "2026-08-24", title: "LLM Pipeline Stabilization", summary: "Pasada de auditoría de seguridad, tres fixes de API en vivo para chat y resúmenes, transporte reescrito sobre Vercel AI SDK v7." },
      { version: "v0.5.4", date: "2026-08-21", title: "The AI Update", summary: "Resúmenes en streaming, plantillas de reuniones, proveedores bring-your-own-key y una pestaña completa de configuración de IA." },
      { version: "v0.5.3", date: "2026-08-19", title: "UX enhancements", summary: "Pulido de interfaz en toda la app — menos fricción entre vos y las palabras." },
    ],
  },
  cta: {
    header: "[ Instalación ]",
    meta: "nada sale de esta máquina",
    titleA: "Instalá ahora. ",
    titleB: "Hablá.",
    titleC: " Aparece.",
    body: "Una descarga, sin cuenta, sin tarjeta. Dictado y transcripción que solo responden ante vos.",
    win: "Descargar para Windows",
    other: "macOS / Linux",
    source: "Código fuente",
    reqTitle: "Requisitos del sistema",
    req: [
      ["GPU", "Ninguna — solo CPU"],
      ["Internet", "No se necesita"],
      ["Cuenta", "No se necesita"],
      ["Datos recolectados", "Cero"],
    ],
  },
  footer: {
    tagline: "Tu voz, en ambas direcciones. Hablá o escuchá — el texto aparece. Dictado y transcripción que nunca salen de tu máquina.",
    columns: [
      { title: "Producto", links: ["Descargar", "Funciones", "Precios", "Cómo funciona"] },
      { title: "Casos de uso", links: ["Escritores y devs", "Notas de reuniones", "Videos y podcasts", "Notas privadas"] },
      { title: "Recursos", links: ["Comparar", "Preguntas", "Privacidad", "GitHub"] },
      { title: "Empresa", links: ["Acerca de", "Contacto"] },
    ],
    rights: "© 2026 talkitdown. Nada sale de esta máquina.",
  },
};

/** Raw dictionaries, exported for build-time SEO generation (llms.txt, md mirrors). */
export const COPY = { en, es };

const DICT = COPY;

interface LocaleContextValue {
  locale: Locale;
}

const LocaleContext = React.createContext<LocaleContextValue>({
  locale: "en",
});

export function LocaleProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: React.ReactNode;
}) {
  return (
    <LocaleContext.Provider value={{ locale }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale(): Locale {
  return React.useContext(LocaleContext).locale;
}

export function useCopy() {
  return DICT[React.useContext(LocaleContext).locale];
}

export function useLangEffect(): void {
  const locale = useLocale();
  React.useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
}
