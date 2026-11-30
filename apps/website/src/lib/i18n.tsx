"use client";

import * as React from "react";

export type Locale = "en" | "es";

const en = {
  meta: {
    title: "talkitdown — Offline dictation & transcription. 100% offline, CPU-only",
    description:
      "Speak or hear — text appears. Dictate into any text field and transcribe system audio, all locally on your CPU. 100% offline · CPU-only · Zero data collected.",
  },
  announcement: {
    claims: "100% offline · CPU-only · Zero data collected",
  },
  nav: {
    links: [
      { href: "#product", label: "Product" },
      { href: "#how", label: "How it works" },
      { href: "#privacy", label: "Privacy" },
      { href: "#pricing", label: "Pricing" },
      { href: "#faq", label: "FAQ" },
    ],
    download: "Download",
  },
  hero: {
    kicker: "100% OFFLINE · CPU-ONLY · WINDOWS / MAC / LINUX",
    titleA: "Your voice assistant, ",
    titleB: "privacy first.",
    signature: "Your voice, both ways.",
    body:
      "Dictate into any app, transcribe what your speakers play, keep everything on your disk — on your CPU by default.",
    boundary: "No audio ever leaves your machine. There are no servers.",
    tags: ["Dictation", "System audio transcription", "Local processing"],
    ctaWin: "Download for Windows",
    secondary: "macOS · Linux · GitHub",
    installLabel: "or one command:",
    install:
      "irm https://github.com/FacundoMajda/talkitdown/releases/latest/download/get-app.ps1 | iex",
    installNote: "The app updates itself.",
    stat0: "0",
    stat0Label: "bytes of audio uploaded",
  },
  metrics: [
    { value: "0 bytes", label: "of audio uploaded — ever" },
    { value: "CPU-only", label: "no GPU required" },
    { value: "3 platforms", label: "Windows · Mac · Linux" },
  ],
  demo: {
    header: "[ See it in action ]",
    title: "One voice layer. Three ways to work.",
    subtitle: "Your voice and the audio around you, turned into something you can use.",
    privacyStrip: "LOCAL · CPU-ONLY · 0 BYTES UPLOADED",
    listen: {
      cap: "01 · Transcription",
      title: "Listen to anything.",
      sub: "Turn any audio playing on your computer into searchable text.",
      tags: ["Podcasts", "Videos", "Lectures", "Interviews"],
      video: "/demos/listen.webm",
      mock: {
        source: "browser — podcast episode",
        capture: "capturing system audio",
        lines: [
          { time: "00:03", text: "Welcome back to the show — today we dig into local-first tools." },
          { time: "00:11", text: "The whole point is that your data stays with you." },
          { time: "00:18", text: "And that is exactly what this engine does." },
        ],
        done: "saved to transcripts/podcast.md",
      },
    },
    speak: {
      cap: "02 · Dictation",
      title: "Speak to your computer.",
      sub: "Dictate prompts, code, messages and instructions directly into any application.",
      tags: ["IDE", "Terminal", "Email", "Documents"],
      video: "/demos/speak.webm",
      mock: {
        source: "main.rs — tid-editor",
        capture: "hotkey: Alt+Space",
        lines: [{ time: "", text: "the parser handles empty tags now — ship it" }],
        done: "inserted at cursor",
      },
    },
    stay: {
      cap: "03 · Transcription + AI",
      title: "Stay in the conversation.",
      sub: "Transcribe meetings locally and turn conversations into notes and action items.",
      tags: ["Zoom", "Meet", "Teams", "Meeting notes"],
      aiBadge: "AI features · Paid plans",
      video: "/demos/stay.webm",
      mock: {
        source: "weekly-sync — meeting",
        capture: "capturing system audio",
        lines: [
          { time: "00:03", text: "So the plan for Friday: demo the beta, then pricing." },
          { time: "00:11", text: "The transcript stays on my machine, right?" },
        ],
        summaryTitle: "Meeting notes",
        summary: [
          "Friday: beta demo, then pricing review.",
          "Action: share the transcript with the team.",
        ],
        done: "notes generated from the conversation",
      },
    },
  },
  social: {
    header: "[ Why talkitdown ]",
    title: "Privacy-first voice copilot.",
    meta: "open source · MIT",
    stars: "Stars",
    downloads: "Downloads",
    forks: "Forks",
    starLink: "Star on GitHub",
    items: [
      { title: "Privacy-first by default", body: "Core transcription and storage never touch the network. There are no servers to trust." },
      { title: "Open source, MIT", body: "Public code you can read and audit — a real alternative to subscription cloud tools." },
      { title: "Works with any app", body: "Dictate wherever your cursor is; transcribe whatever your speakers play. No integrations, no bots." },
      { title: "AI notes, your rules", body: "Summaries and action items with your own API key and provider. Opt-in only." },
      { title: "Real-time text", body: "Words become text as they are spoken — no cloud round-trip." },
      { title: "Transcripts that stay yours", body: "A local markdown library, searchable and exportable as SRT. Your files, your machine." },
    ],
  },
  product: {
    header: "[ Product ]",
    meta: "two modes · one engine",
    title: "Two modes. Everything local until you say otherwise.",
    core: "CORE",
    support: "SUPPORT",
    pro: "PRO",
    items: [
      { title: "Dictation", body: "Talk into your mic and your words land at the cursor, in any app — editors, email, chat, browsers." },
      { title: "Transcription", body: "Whatever your speakers play — calls, lectures, podcasts — becomes text in real time. No integrations, no bots." },
      { title: "Transcript library", body: "Sessions are saved as markdown on your disk: searchable in the app, exportable as SRT or clean markdown." },
      { title: "AI summaries & action items", body: "Turn transcripts into summaries and tasks — using your own API key with the provider you choose." },
    ],
    processingTitle: "Where the processing happens",
    processingCols: ["Capability", "Processing"],
    processing: [
      { capability: "Dictation", processing: "Local (CPU)" },
      { capability: "System audio transcription", processing: "Local (CPU)" },
      { capability: "Transcript storage", processing: "Local (disk)" },
      { capability: "AI summaries & action items", processing: "Configurable provider (BYOK)" },
    ],
    processingNote:
      "Core transcription and storage never touch the network. AI features are opt-in: they send transcript text — never audio — to the provider you configure with your own key.",
  },
  how: {
    header: "[ How it works ]",
    meta: "three steps · zero configuration",
    title: "Install, pick a hotkey, talk.",
    steps: [
      {
        title: "You speak or play audio",
        body: "Talk into your mic or let talkitdown capture your speakers. Works with any app — meetings, videos, calls, podcasts.",
      },
      {
        title: "Local transcription on your CPU",
        body: "The speech model runs locally on your CPU. No cloud round-trip, no upload. Audio never leaves your computer.",
      },
      {
        title: "Text appears where you need it",
        body: "Dictations land in your active text field. Transcripts are saved to your machine. Both work offline, in real time.",
      },
    ],
    noBot: "No bot joins your calls.",
    noBotBody: " talkitdown listens to your machine, not your meeting room.",
  },
  privacy: {
    header: "[ Privacy & architecture ]",
    meta: "privacy by architecture",
    lines: [
      { a: "Said. ", b: "It appears." },
      { a: "Heard. ", b: "It is kept." },
      { a: "Yours. ", b: "Only yours." },
    ],
    pillars: [
      {
        title: "No audio upload",
        body: "There is no server to send your voice to. Core dictation and transcription never touch the network — the upload path does not exist.",
      },
      {
        title: "Runs on your CPU",
        body: "The speech model lives on your disk and runs on your processor. No GPU, no cluster, no queue in someone else's datacenter.",
      },
      {
        title: "Transcripts, not recordings",
        body: "What gets saved on disk is the transcript — markdown and SRT you own and can move anywhere. No account, no telemetry, no analytics beacon.",
      },
    ],
    reqTitle: "System requirements",
    req: [
      ["GPU", "None — CPU-only"],
      ["Internet", "Not required for core features"],
      ["Account", "Not required"],
      ["Data collected", "Zero"],
    ],
    byok:
      "AI summaries are the only optional feature that uses the network: they send transcript text — never audio — to the LLM provider you configure with your own API key.",
  },
  useCases: {
    header: "[ Use cases ]",
    meta: "one engine · four ways",
    title: "From shipping code to keeping a journal.",
    items: [
      { title: "Writing & coding", body: "Dictate code, emails and drafts straight into your editor." },
      { title: "Meetings", body: "Transcribe meetings locally, then generate AI summaries — optionally." },
      { title: "Videos & podcasts", body: "Turn anything your computer plays into searchable transcripts." },
      { title: "Voice notes", body: "Capture ideas and keep them as markdown files you own." },
    ],
  },
  compare: {
    header: "[ Compare ]",
    meta: "honest differences, not marketing",
    title: "How talkitdown compares.",
    colFeature: "Capability",
    colTid: "talkitdown",
    colCloud: "Cloud services (Otter.ai, Granola)",
    colLocal: "Local open-source (Handy, Buzz)",
    footnote:
      "Varies by product = the category mixes tools with different behavior. Cloud: Otter.ai, Granola, Rev, etc. Local: Handy, Buzz, etc.",
    rows: [
      { feature: "Runs fully offline", tid: "Yes", cloud: "No", local: "Yes" },
      { feature: "Dictation into any app", tid: "Yes", cloud: "No", local: "Varies by product" },
      { feature: "System audio transcription", tid: "Yes", cloud: "Varies by product", local: "Varies by product" },
      { feature: "No bot joins your calls", tid: "Yes", cloud: "Varies by product", local: "Yes" },
      { feature: "What is kept on disk", tid: "Transcripts (md/SRT)", cloud: "Varies by product", local: "Varies by product" },
      { feature: "Setup", tid: "Install and go", cloud: "Sign-up + subscription", local: "Config, deps, models" },
    ],
  },
  pricing: {
    header: "[ Pricing ]",
    title: "Start free. Upgrade when the voice outgrows the keyboard.",
    available: "Available now",
    coming: "Coming soon",
    monthly: "Monthly",
    yearly: "Yearly",
    noteUsd: "Prices in USD, billed monthly.",
    noteYearly: "Yearly billing pays the same monthly rate in one annual payment.",
    noteArs: "Precios en pesos · Pagás con Mercado Pago.",
    noteArsPending: "Precios en pesos · cotizándose…",
    mpTag: "Mercado Pago",
    mpPending: "Actualizando cotización…",
    mpCta: "Pagar con Mercado Pago",
    slotsLead: "Early Adopter — 50 spots",
    slots: " — lock in the lowest price forever and help shape the product directly.",
    tiers: {
      free: { name: "Free", tagline: "Enough to see if it fits your day.", features: ["Full dictation and transcription", "7-day transcript history", "100% offline"], cta: "Download free" },
      earlyAdopter: { name: "Early Adopter", tagline: "Lock in the lowest price. Shape what comes next.", features: ["Unlimited dictation and transcription", "Unlimited transcript history", "AI meeting summaries", "AI action items", "Watermark-free export", "Price locked in forever"], cta: "Join the 50" },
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
      { q: "Is talkitdown an offline speech to text app?", a: "Yes. Dictation and transcription run entirely on your machine: the speech model lives on your disk and runs on your CPU, with no internet connection after install." },
      { q: "Can I use it for offline dictation in any app?", a: "Yes. Dictation writes wherever your cursor is: code editor, email, chat, browser — any text field on Windows, macOS, or Linux." },
      { q: "Does it transcribe meetings without joining as a bot?", a: "Yes. talkitdown captures the audio your computer already plays and transcribes it locally. No participant appears and no host permissions are needed." },
      { q: "Is my audio uploaded anywhere?", a: "No — there is no audio upload path. AI summaries (paid plans) are the only optional network feature: they send transcript text, never audio, to the provider you configure with your own API key." },
      { q: "Does it work without a GPU?", a: "Yes. talkitdown is CPU-only by design: a modern machine is enough. No graphics card, no cloud accelerator." },
      { q: "Can I transcribe YouTube videos and podcasts?", a: "Yes. Play anything on your machine and talkitdown transcribes what your speakers play, saving the transcript locally as markdown." },
      { q: "What platforms does it support?", a: "Windows, macOS, and Linux. One native desktop app, install and go." },
      { q: "How is this different from cloud transcription services?", a: "Cloud services process your audio on their servers, require an account, and often join calls as a bot. talkitdown runs on your CPU, needs no account, keeps transcripts on your disk, and never joins a call." },
    ],
  },
  updates: {
    header: "[ Changelog ]",
    all: "All releases",
    title: "Shipped, not promised.",
    items: [
      { version: "v0.6.0", date: "2026-11-28", title: "The Rust Engine Release", summary: "The engine is now a single native Rust binary: no Python in the runtime, WASAPI capture, zero-loss transcription queue, SQLite sessions with FTS5, and a model download manager." },
      { version: "v0.5.5", date: "2026-08-24", title: "LLM Pipeline Stabilization", summary: "Security audit pass, three live-API fixes for chat and summarize, transport rewritten on Vercel AI SDK v7." },
      { version: "v0.5.4", date: "2026-08-21", title: "The AI Update", summary: "Streaming summaries, meeting templates, bring-your-own-key providers, and a full AI settings tab." },
    ],
  },
  footer: {
    tagline: "Your voice, both ways. Speak or hear — text appears. Dictation and transcription that never leave your machine.",
    columns: [
      { title: "Product", links: ["Download", "Product", "Pricing", "How it works"] },
      { title: "Use cases", links: ["Writing & coding", "Meetings", "Videos & podcasts", "Voice notes"] },
      { title: "Resources", links: ["Compare", "FAQ", "Privacy", "GitHub"] },
      { title: "Company", links: ["Changelog", "Contact"] },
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
  },
  nav: {
    links: [
      { href: "#product", label: "Producto" },
      { href: "#how", label: "Cómo funciona" },
      { href: "#privacy", label: "Privacidad" },
      { href: "#pricing", label: "Precios" },
      { href: "#faq", label: "Preguntas" },
    ],
    download: "Descargar",
  },
  hero: {
    kicker: "100% OFFLINE · SOLO CPU · WINDOWS / MAC / LINUX",
    titleA: "Tu asistente de voz con ",
    titleB: "privacidad primero.",
    signature: "Your voice, both ways.",
    body:
      "Dictá en cualquier app, transcribí lo que suenan tus parlantes y guardalo en tu disco — en tu CPU por defecto.",
    boundary: "Ningún audio sale de tu máquina. No hay servidores.",
    tags: ["Dictado", "Transcripción de audio del sistema", "Procesamiento local"],
    ctaWin: "Descargar para Windows",
    secondary: "macOS · Linux · GitHub",
    installLabel: "o un comando:",
    install:
      "irm https://github.com/FacundoMajda/talkitdown/releases/latest/download/get-app.ps1 | iex",
    installNote: "La app se actualiza sola.",
    stat0: "0",
    stat0Label: "bytes de audio subidos",
  },
  metrics: [
    { value: "0 bytes", label: "de audio subidos — siempre" },
    { value: "Solo CPU", label: "sin GPU" },
    { value: "3 plataformas", label: "Windows · Mac · Linux" },
  ],
  demo: {
    header: "[ Miralo en acción ]",
    title: "Una capa de voz. Tres formas de trabajar.",
    subtitle: "Tu voz y el audio alrededor, convertidos en algo que podés usar.",
    privacyStrip: "LOCAL · SOLO CPU · 0 BYTES SUBIDOS",
    listen: {
      cap: "01 · Transcripción",
      title: "Escuchá cualquier cosa.",
      sub: "Convertí cualquier audio que suene en tu computadora en texto buscable.",
      tags: ["Podcasts", "Videos", "Clases", "Entrevistas"],
      video: "/demos/listen.webm",
      mock: {
        source: "navegador — episodio de podcast",
        capture: "capturando audio del sistema",
        lines: [
          { time: "00:03", text: "Bienvenidos de vuelta — hoy hablamos de herramientas local-first." },
          { time: "00:11", text: "La gracia es que tus datos quedan con vos." },
          { time: "00:18", text: "Y eso es exactamente lo que hace este motor." },
        ],
        done: "guardado en transcripts/podcast.md",
      },
    },
    speak: {
      cap: "02 · Dictado",
      title: "Hablale a tu computadora.",
      sub: "Dictá prompts, código, mensajes e instrucciones directo en cualquier aplicación.",
      tags: ["IDE", "Terminal", "Email", "Documentos"],
      video: "/demos/speak.webm",
      mock: {
        source: "main.rs — tid-editor",
        capture: "hotkey: Alt+Space",
        lines: [{ time: "", text: "el parser maneja tags vacíos ya — shipping" }],
        done: "insertado en el cursor",
      },
    },
    stay: {
      cap: "03 · Transcripción + IA",
      title: "Quedate en la conversación.",
      sub: "Transcribí reuniones localmente y convertí la conversación en notas y tareas.",
      tags: ["Zoom", "Meet", "Teams", "Notas de reunión"],
      aiBadge: "IA · Planes pagos",
      video: "/demos/stay.webm",
      mock: {
        source: "weekly-sync — reunión",
        capture: "capturando audio del sistema",
        lines: [
          { time: "00:03", text: "El plan para el viernes: demo del beta, después precios." },
          { time: "00:11", text: "La transcripción queda en mi máquina, ¿no?" },
        ],
        summaryTitle: "Notas de la reunión",
        summary: [
          "Viernes: demo del beta, después revisión de precios.",
          "Acción: compartir la transcripción con el equipo.",
        ],
        done: "notas generadas de la conversación",
      },
    },
  },
  social: {
    header: "[ Por qué talkitdown ]",
    title: "Copiloto de voz con privacidad primero.",
    meta: "open source · MIT",
    stars: "Estrellas",
    downloads: "Descargas",
    forks: "Forks",
    starLink: "Dale una estrella",
    items: [
      { title: "Privacidad primero", body: "La transcripción y el almacenamiento base nunca tocan la red. No hay servidores en los que confiar." },
      { title: "Open source, MIT", body: "Código público que podés leer y auditar — una alternativa real a las herramientas en la nube por suscripción." },
      { title: "Funciona con cualquier app", body: "Dictá donde esté tu cursor; transcribí lo que suenen tus parlantes. Sin integraciones, sin bots." },
      { title: "Notas con IA, a tu manera", body: "Resúmenes y tareas con tu propia API key y proveedor. Solo si vos lo activás." },
      { title: "Texto en tiempo real", body: "Las palabras se convierten en texto mientras se hablan — sin ida y vuelta a la nube." },
      { title: "Transcripciones que quedan", body: "Una biblioteca markdown local, buscable y exportable como SRT. Tus archivos, tu máquina." },
    ],
  },
  product: {
    header: "[ Producto ]",
    meta: "dos modos · un motor",
    title: "Dos modos. Todo local, salvo que decidas lo contrario.",
    core: "NÚCLEO",
    support: "SOPORTE",
    pro: "PRO",
    items: [
      { title: "Dictado", body: "Hablás por el micrófono y tus palabras aparecen en el cursor, en cualquier app — editores, email, chat, navegadores." },
      { title: "Transcripción", body: "Lo que suenan tus parlantes — llamadas, clases, podcasts — se convierte en texto en tiempo real. Sin integraciones, sin bots." },
      { title: "Biblioteca de transcripciones", body: "Las sesiones se guardan como markdown en tu disco: buscables en la app, exportables como SRT o markdown limpio." },
      { title: "Resúmenes e IA", body: "Convertí transcripciones en resúmenes y tareas — con tu propia API key y el proveedor que elijas." },
    ],
    processingTitle: "Dónde ocurre el procesamiento",
    processingCols: ["Funcionalidad", "Procesamiento"],
    processing: [
      { capability: "Dictado", processing: "Local (CPU)" },
      { capability: "Transcripción de audio del sistema", processing: "Local (CPU)" },
      { capability: "Almacenamiento de transcripciones", processing: "Local (disco)" },
      { capability: "Resúmenes e IA", processing: "Proveedor configurable (BYOK)" },
    ],
    processingNote:
      "La transcripción y el almacenamiento nunca tocan la red. La IA es opt-in: envía el texto de la transcripción — nunca el audio — al proveedor que configures con tu propia clave.",
  },
  how: {
    header: "[ Cómo funciona ]",
    meta: "tres pasos · cero configuración",
    title: "Instalá, elegí una tecla, hablá.",
    steps: [
      {
        title: "Hablás o reproducís audio",
        body: "Habla por tu micrófono o dejá que talkitdown capture tus parlantes. Funciona con cualquier app — reuniones, videos, llamadas, podcasts.",
      },
      {
        title: "Transcripción local en tu CPU",
        body: "El modelo de voz corre localmente en tu CPU. Sin ida y vuelta a la nube, sin subidas. El audio nunca sale de tu computadora.",
      },
      {
        title: "El texto aparece donde lo necesitás",
        body: "Los dictados llegan al campo de texto activo. Las transcripciones se guardan en tu máquina. Las dos cosas funcionan offline, en tiempo real.",
      },
    ],
    noBot: "Ningún bot entra a tus llamadas.",
    noBotBody: " talkitdown escucha tu máquina, no tu sala de reuniones.",
  },
  privacy: {
    header: "[ Privacidad y arquitectura ]",
    meta: "privacidad por arquitectura",
    lines: [
      { a: "Dicho. ", b: "Aparece." },
      { a: "Escuchado. ", b: "Se guarda." },
      { a: "Tuyo. ", b: "Solo tuyo." },
    ],
    pillars: [
      {
        title: "Sin subida de audio",
        body: "No hay servidor adónde enviar tu voz. El dictado y la transcripción nunca tocan la red — la ruta de subida no existe.",
      },
      {
        title: "Corre en tu CPU",
        body: "El modelo de voz vive en tu disco y corre en tu procesador. Sin GPU, sin clúster, sin cola en el datacenter de otro.",
      },
      {
        title: "Transcripciones, no grabaciones",
        body: "Lo que se guarda en disco es la transcripción — markdown y SRT que son tuyos y podés mover a donde quieras. Sin cuenta, sin telemetría, sin analítica.",
      },
    ],
    reqTitle: "Requisitos del sistema",
    req: [
      ["GPU", "Ninguna — solo CPU"],
      ["Internet", "No se necesita para las funciones base"],
      ["Cuenta", "No se necesita"],
      ["Datos recolectados", "Cero"],
    ],
    byok:
      "Los resúmenes con IA son la única función opcional que usa la red: envían el texto de la transcripción — nunca el audio — al proveedor de LLM que configures con tu propia API key.",
  },
  useCases: {
    header: "[ Casos de uso ]",
    meta: "un motor · cuatro usos",
    title: "Desde enviar código hasta llevar un diario.",
    items: [
      { title: "Escritura y código", body: "Dictá código, emails y borradores directo en tu editor." },
      { title: "Reuniones", body: "Transcribí reuniones localmente y generá resúmenes con IA — opcional." },
      { title: "Videos y podcasts", body: "Convertí lo que suena en tu computadora en transcripciones buscables." },
      { title: "Notas de voz", body: "Capturá ideas y guardalas como archivos markdown que son tuyos." },
    ],
  },
  compare: {
    header: "[ Comparar ]",
    meta: "diferencias honestas, no marketing",
    title: "Cómo se compara talkitdown.",
    colFeature: "Capacidad",
    colTid: "talkitdown",
    colCloud: "Servicios en la nube (Otter.ai, Granola)",
    colLocal: "Open-source local (Handy, Buzz)",
    footnote:
      "Varía según el producto = la categoría mezcla herramientas con comportamientos distintos. Nube: Otter.ai, Granola, Rev, etc. Local: Handy, Buzz, etc.",
    rows: [
      { feature: "Corre 100% offline", tid: "Sí", cloud: "No", local: "Sí" },
      { feature: "Dictado en cualquier app", tid: "Sí", cloud: "No", local: "Varía según el producto" },
      { feature: "Transcripción de audio del sistema", tid: "Sí", cloud: "Varía según el producto", local: "Varía según el producto" },
      { feature: "Ningún bot entra a tus llamadas", tid: "Sí", cloud: "Varía según el producto", local: "Sí" },
      { feature: "Qué queda en el disco", tid: "Transcripciones (md/SRT)", cloud: "Varía según el producto", local: "Varía según el producto" },
      { feature: "Puesta en marcha", tid: "Instalás y usás", cloud: "Registro + suscripción", local: "Config, dependencias, modelos" },
    ],
  },
  pricing: {
    header: "[ Precios ]",
    title: "Empezá gratis. Mejorá cuando la voz le gane al teclado.",
    available: "Disponible ahora",
    coming: "Próximamente",
    monthly: "Mensual",
    yearly: "Anual",
    noteUsd: "Precios en USD, facturación mensual.",
    noteYearly: "La facturación anual paga la misma tarifa mensual en un solo pago anual.",
    noteArs: "Precios en pesos · Pagás con Mercado Pago.",
    noteArsPending: "Precios en pesos · cotizándose…",
    mpTag: "Mercado Pago",
    mpPending: "Actualizando cotización…",
    mpCta: "Pagar con Mercado Pago",
    slotsLead: "Early Adopter — 50 lugares",
    slots: " — congelá el precio más bajo para siempre y ayudá a moldear el producto.",
    tiers: {
      free: { name: "Free", tagline: "Suficiente para saber si entra en tu día.", features: ["Dictado y transcripción completos", "Historial de transcripciones de 7 días", "100% offline"], cta: "Descargar gratis" },
      earlyAdopter: { name: "Early Adopter", tagline: "Congela el precio más bajo. Moldea lo que viene.", features: ["Dictado y transcripción ilimitados", "Historial de transcripciones ilimitado", "Resúmenes de reuniones con IA", "Tareas accionables con IA", "Exportación sin marca de agua", "Precio congelado para siempre"], cta: "Sumate a los 50" },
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
      { q: "¿talkitdown es una app de voz a texto offline?", a: "Sí. El dictado y la transcripción corren 100% en tu máquina: el modelo de voz vive en tu disco y corre en tu CPU, sin conexión a internet después de instalar." },
      { q: "¿Puedo usar el dictado offline en cualquier app?", a: "Sí. El dictado escribe donde esté tu cursor: editor de código, email, chat, navegador — cualquier campo de texto en Windows, macOS o Linux." },
      { q: "¿Transcribe reuniones sin entrar como bot?", a: "Sí. talkitdown captura el audio que tu computadora ya reproduce y lo transcribe localmente. No aparece ningún participante y no se necesitan permisos del anfitrión." },
      { q: "¿Mi audio se sube a algún lado?", a: "No — no existe ruta de subida de audio. Los resúmenes con IA (planes pagos) son la única función opcional que usa la red: envían el texto de la transcripción, nunca el audio, al proveedor que configures con tu propia API key." },
      { q: "¿Funciona sin GPU?", a: "Sí. talkitdown es solo CPU por diseño: una máquina moderna alcanza. Sin placa de video, sin acelerador en la nube." },
      { q: "¿Puedo transcribir videos de YouTube y podcasts?", a: "Sí. Reproducí lo que quieras en tu máquina y talkitdown transcribe lo que suenan tus parlantes, guardando la transcripción localmente como markdown." },
      { q: "¿Qué plataformas soporta?", a: "Windows, macOS y Linux. Una app de escritorio nativa: instalás y usás." },
      { q: "¿En qué se diferencia de los servicios de transcripción en la nube?", a: "Los servicios en la nube procesan tu audio en sus servidores, piden cuenta y a menudo entran a tus llamadas como bot. talkitdown corre en tu CPU, no necesita cuenta, guarda las transcripciones en tu disco y nunca entra a una llamada." },
    ],
  },
  updates: {
    header: "[ Cambios ]",
    all: "Ver todas las versiones",
    title: "Hecho, no prometido.",
    items: [
      { version: "v0.6.0", date: "2026-11-28", title: "The Rust Engine Release", summary: "El motor ahora es un binario nativo en Rust: sin Python en el runtime, captura WASAPI, cola de transcripción sin pérdidas, sesiones en SQLite con FTS5 y gestor de descarga de modelos." },
      { version: "v0.5.5", date: "2026-08-24", title: "LLM Pipeline Stabilization", summary: "Pasada de auditoría de seguridad, tres fixes de API en vivo para chat y resúmenes, transporte reescrito sobre Vercel AI SDK v7." },
      { version: "v0.5.4", date: "2026-08-21", title: "The AI Update", summary: "Resúmenes en streaming, plantillas de reuniones, proveedores bring-your-own-key y una pestaña completa de configuración de IA." },
    ],
  },
  footer: {
    tagline: "Tu voz, en ambas direcciones. Hablá o escuchá — el texto aparece. Dictado y transcripción que nunca salen de tu máquina.",
    columns: [
      { title: "Producto", links: ["Descargar", "Producto", "Precios", "Cómo funciona"] },
      { title: "Casos de uso", links: ["Escritura y código", "Reuniones", "Videos y podcasts", "Notas de voz"] },
      { title: "Recursos", links: ["Comparar", "Preguntas", "Privacidad", "GitHub"] },
      { title: "Empresa", links: ["Cambios", "Contacto"] },
    ],
    rights: "© 2026 talkitdown. Nada sale de esta máquina.",
  },
};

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
