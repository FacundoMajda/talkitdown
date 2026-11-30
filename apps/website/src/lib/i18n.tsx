"use client";

import * as React from "react";

export type Locale = "en" | "es";

const en = {
  meta: {
    title: "talkitdown — the voice layer for your desktop",
    description:
      "Your computer has a voice now. Dictate into any app, turn any audio into text, work with conversations — all locally on your CPU. No cloud for core features.",
  },
  announcement: {
    claims: "Local voice processing · CPU only · Open source (MIT)",
  },
  nav: {
    links: [
      { href: "#product", label: "Product" },
      { href: "#experiences", label: "Experiences" },
      { href: "#privacy", label: "Privacy" },
      { href: "#pricing", label: "Pricing" },
      { href: "#faq", label: "FAQ" },
    ],
    download: "Download",
  },
  hero: {
    kicker: "LOCAL VOICE PROCESSING · CPU ONLY",
    title: "Your computer has a voice now.",
    sub: "Speak into any app. Turn any audio into text.",
    body:
      "Dictate, transcribe and work with conversations. No cloud required for core features.",
    osWin: "Windows",
    osMac: "macOS",
    osLinux: "Linux",
    chips: {
      uploads: "0 audio uploads",
      cpu: "CPU-only",
      openSource: "Open source",
    },
    downloadCta: "Download talkitdown",
    downloadNote: "Free · Open source · No account required",
    installLabel: "or one command:",
    install:
      "irm https://github.com/FacundoMajda/talkitdown/releases/latest/download/get-app.ps1 | iex",
    installNote: "The app updates itself.",
  },
  directions: {
    header: "[ Two directions ]",
    meta: "one app · two ways your voice matters",
    title: "Your voice goes both ways.",
    speak: {
      dir: "VOICE → TEXT",
      name: "Speak",
      body: "You talk and your words appear at the cursor of any application.",
      tags: ["Prompts", "Code", "Messages", "Documents"],
    },
    listen: {
      dir: "AUDIO → TEXT",
      name: "Listen",
      body: "Your computer plays audio and talkitdown turns it into text.",
      tags: ["Podcasts", "Videos", "Calls", "Meetings"],
    },
  },
  demo: {
    header: "[ See it in action ]",
    title: "Your voice. Your desktop. Your workflow.",
    subtitle: "Three real ways to work with audio and voice.",
    privacyStrip: "LOCAL · CPU-ONLY · 0 BYTES UPLOADED",
    listen: {
      cap: "01 · LISTEN",
      title: "From audio to searchable text.",
      sub: "A podcast, a call or a video. No need to upload files to a transcription service.",
      tags: ["Podcast", "YouTube", "Calls", "Lectures"],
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
      cap: "02 · SPEAK",
      title: "Write at the speed of thought.",
      sub: "Dictate a complex prompt, an instruction for an agent or a document right where you need it.",
      tags: ["AI agents", "Terminal", "IDE", "Writing"],
      video: "/demos/speak.webm",
      mock: {
        source: "main.rs — tid-editor",
        capture: "hotkey: Alt+Space",
        lines: [{ time: "", text: "the parser handles empty tags now — ship it" }],
        done: "inserted at cursor",
      },
    },
    stay: {
      cap: "03 · MEETINGS",
      title: "Be present. Keep everything.",
      sub: "Keep following the conversation while it is transcribed. Generate summaries and actions when you need them.",
      tags: ["Live transcript", "AI summaries", "Action items"],
      aiBadge: "AI · Paid plans",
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
  product: {
    header: "[ Product ]",
    meta: "one app · four components",
    title: "The app, up close.",
    tabs: {
      dictation: {
        label: "Dictation",
        source: "main.rs — tid-editor",
        capture: "hotkey: Alt+Space",
        lines: [{ time: "", text: "the parser handles empty tags now — ship it" }],
        done: "inserted at cursor",
      },
      transcription: {
        label: "Transcription",
        source: "browser — podcast episode",
        capture: "capturing system audio",
        lines: [
          { time: "00:03", text: "Welcome back to the show — today we dig into local-first tools." },
          { time: "00:11", text: "The whole point is that your data stays with you." },
        ],
        done: "saved to transcripts/podcast.md",
      },
      library: {
        label: "Transcript library",
        search: "search: pricing",
        match: "weekly-sync.md — [00:14] then pricing…",
        files: [
          "weekly-sync.md — 6 min",
          "interview-ceo.md — 41 min",
          "podcast-ep12.md — 58 min",
        ],
      },
      ai: {
        label: "AI tools",
        source: "weekly-sync — summary",
        badge: "BYOK · opt-in",
        summaryTitle: "Meeting notes",
        summary: [
          "Friday: beta demo, then pricing review.",
          "Action: share the transcript with the team.",
        ],
        done: "generated from the transcript — your key, your provider",
      },
    },
  },
  privacy: {
    kicker: "LOCAL BY DEFAULT",
    title: "Your audio stays on your machine.",
    body:
      "Core processing needs no servers, no accounts and no GPU.",
    figures: [
      { value: "0", label: "audio sent" },
      { value: "CPU", label: "local processing" },
      { value: "Local", label: "storage" },
      { value: "MIT", label: "open source license" },
    ],
    byok:
      "One important distinction: core features work offline. Summaries, chat and other LLM features can use an external provider configured by you. In that case transcript text is sent — never audio.",
  },
  compatibility: {
    title: "Works where you work.",
    items: [
      "Windows · macOS · Linux.",
      "Any application with a text field, for dictation.",
      "System audio capture, for transcription.",
      "Zoom, Teams, Meet, Webex and others as audio sources — not native integrations.",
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
    title: "Start free. Lock the Early Adopter price while it lasts.",
    available: "Available now",
    coming: "Coming soon",
    comingLine: "Pro · Teams · Enterprise — defined and announced when they ship.",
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
      free: { name: "Free", tagline: "Core features, real limits.", features: ["Full dictation and transcription", "7-day transcript history", "100% offline"], cta: "Download free" },
      earlyAdopter: { name: "Early Adopter", tagline: "Lock in the lowest price. Shape what comes next.", features: ["Unlimited dictation and transcription", "Unlimited transcript history", "AI meeting summaries", "AI action items", "Watermark-free export", "Price locked in forever"], cta: "Join the 50" },
    },
  },
  faq: {
    header: "[ FAQ ]",
    meta: "offline speech to text",
    title: "Questions, answered.",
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
    tagline: "Less typing. More thinking. Open source voice tools for your desktop.",
    columns: [
      { title: "Product", links: ["Download", "Product", "Pricing", "FAQ"] },
      { title: "Experiences", links: ["Listen", "Speak", "Meetings", "Compare"] },
      { title: "Resources", links: ["Privacy", "Changelog", "GitHub", "Contact"] },
    ],
    rights: "© 2026 talkitdown. Nothing leaves this machine.",
  },
};

const es: typeof en = {
  meta: {
    title: "talkitdown — la capa de voz para tu computadora",
    description:
      "Tu computadora tiene voz ahora. Dictá en cualquier app, convertí cualquier audio en texto, trabajá con conversaciones — todo local en tu CPU. Sin nube para las funciones core.",
  },
  announcement: {
    claims: "Procesamiento de voz local · Solo CPU · Open source (MIT)",
  },
  nav: {
    links: [
      { href: "#product", label: "Producto" },
      { href: "#experiences", label: "Experiencias" },
      { href: "#privacy", label: "Privacidad" },
      { href: "#pricing", label: "Precios" },
      { href: "#faq", label: "Preguntas" },
    ],
    download: "Descargar",
  },
  hero: {
    kicker: "PROCESAMIENTO DE VOZ LOCAL · SOLO CPU",
    title: "Tu computadora tiene voz ahora.",
    sub: "Hablá en cualquier app. Convertí cualquier audio en texto.",
    body:
      "Dictá, transcribí y trabajá con conversaciones. Sin nube para las funciones core.",
    osWin: "Windows",
    osMac: "macOS",
    osLinux: "Linux",
    chips: {
      uploads: "0 audios subidos",
      cpu: "Solo CPU",
      openSource: "Open source",
    },
    downloadCta: "Descargar talkitdown",
    downloadNote: "Gratis · Open source · Sin cuenta",
    installLabel: "o un comando:",
    install:
      "irm https://github.com/FacundoMajda/talkitdown/releases/latest/download/get-app.ps1 | iex",
    installNote: "La app se actualiza sola.",
  },
  directions: {
    header: "[ Dos direcciones ]",
    meta: "una app · dos formas en las que tu voz importa",
    title: "Tu voz va para los dos lados.",
    speak: {
      dir: "VOZ → TEXTO",
      name: "Speak",
      body: "Hablás y tus palabras aparecen en el cursor de cualquier aplicación.",
      tags: ["Prompts", "Código", "Mensajes", "Documentos"],
    },
    listen: {
      dir: "AUDIO → TEXTO",
      name: "Listen",
      body: "Tu computadora reproduce audio y talkitdown lo convierte en texto.",
      tags: ["Podcasts", "Videos", "Llamadas", "Reuniones"],
    },
  },
  demo: {
    header: "[ Miralo en acción ]",
    title: "Tu voz. Tu escritorio. Tu flujo de trabajo.",
    subtitle: "Tres formas reales de trabajar con audio y voz.",
    privacyStrip: "LOCAL · SOLO CPU · 0 BYTES SUBIDOS",
    listen: {
      cap: "01 · LISTEN",
      title: "De audio a texto buscable.",
      sub: "Un podcast, una llamada o un video. No necesitás copiar archivos a un servicio de transcripción.",
      tags: ["Podcast", "YouTube", "Llamadas", "Clases"],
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
      cap: "02 · SPEAK",
      title: "Escribí a la velocidad del pensamiento.",
      sub: "Dictá un prompt complejo, una instrucción para un agente o un documento justo donde lo necesitás.",
      tags: ["Agentes IA", "Terminal", "IDE", "Escritura"],
      video: "/demos/speak.webm",
      mock: {
        source: "main.rs — tid-editor",
        capture: "hotkey: Alt+Space",
        lines: [{ time: "", text: "el parser maneja tags vacíos ya — shipping" }],
        done: "insertado en el cursor",
      },
    },
    stay: {
      cap: "03 · MEETINGS",
      title: "Está presente. Guardá todo.",
      sub: "Seguí la conversación mientras se transcribe. Generá resúmenes y acciones cuando los necesites.",
      tags: ["Transcripción en vivo", "Resúmenes IA", "Action items"],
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
  product: {
    header: "[ Producto ]",
    meta: "una app · cuatro componentes",
    title: "La app, de cerca.",
    tabs: {
      dictation: {
        label: "Dictado",
        source: "main.rs — tid-editor",
        capture: "hotkey: Alt+Space",
        lines: [{ time: "", text: "el parser maneja tags vacíos ya — shipping" }],
        done: "insertado en el cursor",
      },
      transcription: {
        label: "Transcripción",
        source: "navegador — episodio de podcast",
        capture: "capturando audio del sistema",
        lines: [
          { time: "00:03", text: "Bienvenidos de vuelta — hoy hablamos de herramientas local-first." },
          { time: "00:11", text: "La gracia es que tus datos quedan con vos." },
        ],
        done: "guardado en transcripts/podcast.md",
      },
      library: {
        label: "Biblioteca",
        search: "buscar: precios",
        match: "weekly-sync.md — [00:14] después precios…",
        files: [
          "weekly-sync.md — 6 min",
          "interview-ceo.md — 41 min",
          "podcast-ep12.md — 58 min",
        ],
      },
      ai: {
        label: "IA",
        source: "weekly-sync — resumen",
        badge: "BYOK · opt-in",
        summaryTitle: "Notas de la reunión",
        summary: [
          "Viernes: demo del beta, después revisión de precios.",
          "Acción: compartir la transcripción con el equipo.",
        ],
        done: "generado de la transcripción — tu clave, tu proveedor",
      },
    },
  },
  privacy: {
    kicker: "LOCAL POR DEFECTO",
    title: "Tu audio queda en tu máquina.",
    body:
      "El procesamiento principal no necesita servidores, cuentas ni GPU.",
    figures: [
      { value: "0", label: "audio enviado" },
      { value: "CPU", label: "procesamiento local" },
      { value: "Local", label: "almacenamiento" },
      { value: "MIT", label: "licencia open source" },
    ],
    byok:
      "Una distinción importante: las funciones core funcionan offline. Los resúmenes, el chat y las demás funciones LLM pueden usar un proveedor externo configurado por vos. En ese caso se envía texto de la transcripción — nunca audio.",
  },
  compatibility: {
    title: "Funciona donde trabajás.",
    items: [
      "Windows · macOS · Linux.",
      "Cualquier aplicación con campo de texto, para dictar.",
      "Captura de audio del sistema, para transcribir.",
      "Zoom, Teams, Meet, Webex y otras como fuentes de audio — no necesariamente integraciones nativas.",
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
    title: "Empezá gratis. Congelá el precio Early Adopter mientras dure.",
    available: "Disponible ahora",
    coming: "Próximamente",
    comingLine: "Pro · Teams · Enterprise — definidos y anunciados cuando salgan.",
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
      free: { name: "Free", tagline: "Funciones core, límites reales.", features: ["Dictado y transcripción completos", "Historial de transcripciones de 7 días", "100% offline"], cta: "Descargar gratis" },
      earlyAdopter: { name: "Early Adopter", tagline: "Congela el precio más bajo. Moldea lo que viene.", features: ["Dictado y transcripción ilimitados", "Historial de transcripciones ilimitado", "Resúmenes de reuniones con IA", "Tareas accionables con IA", "Exportación sin marca de agua", "Precio congelado para siempre"], cta: "Sumate a los 50" },
    },
  },
  faq: {
    header: "[ Preguntas ]",
    meta: "voz a texto offline",
    title: "Preguntas, respondidas.",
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
    tagline: "Menos tipeo. Más pensamiento. Herramientas de voz open source para tu escritorio.",
    columns: [
      { title: "Producto", links: ["Descargar", "Producto", "Precios", "Preguntas"] },
      { title: "Experiencias", links: ["Listen", "Speak", "Meetings", "Comparar"] },
      { title: "Recursos", links: ["Privacidad", "Cambios", "GitHub", "Contacto"] },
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
