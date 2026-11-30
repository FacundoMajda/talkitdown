import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { COPY, type Locale } from "../src/lib/i18n";

const BASE = "https://talkitdown.dev";
const OUT = join(process.cwd(), "public");

mkdirSync(OUT, { recursive: true });

function mdFor(locale: Locale): string {
  const c = COPY[locale];
  const isEs = locale === "es";
  const t = (s: string) => s.trim();

  const lines: string[] = [];
  lines.push(`# ${isEs ? "talkitdown — la capa de voz para tu computadora" : "talkitdown — the voice layer for your desktop"}`);
  lines.push("");
  lines.push(`> ${c.meta.description}`);
  lines.push("");
  lines.push(isEs
    ? "Tu computadora tiene voz ahora. Hablá en cualquier app y tus palabras se convierten en texto; reproducí cualquier audio y se convierte en texto buscable. Todo local en tu CPU, sin nube para las funciones core."
    : "Your computer has a voice now. Speak into any app and your words become text; play any audio and it becomes searchable text. All local on your CPU, no cloud for core features.");
  lines.push("");

  lines.push(isEs ? "## Dos direcciones" : "## Two directions");
  lines.push(`- **${t(c.directions.speak.dir)} — ${c.directions.speak.name}**: ${c.directions.speak.body} (${c.directions.speak.tags.join(", ")})`);
  lines.push(`- **${t(c.directions.listen.dir)} — ${c.directions.listen.name}**: ${c.directions.listen.body} (${c.directions.listen.tags.join(", ")})`);
  lines.push("");

  lines.push(isEs ? "## Experiencias" : "## Experiences");
  const exps = [
    { cap: c.demo.listen.cap, title: c.demo.listen.title, sub: c.demo.listen.sub, tags: c.demo.listen.tags },
    { cap: c.demo.speak.cap, title: c.demo.speak.title, sub: c.demo.speak.sub, tags: c.demo.speak.tags },
    { cap: c.demo.stay.cap, title: c.demo.stay.title, sub: c.demo.stay.sub, tags: c.demo.stay.tags },
  ];
  for (const e of exps) {
    lines.push(`### ${e.cap} — ${e.title}`);
    lines.push(e.sub);
    lines.push(`Tags: ${e.tags.join(" · ")}`);
    lines.push("");
  }
  lines.push(c.demo.privacyStrip);
  lines.push("");

  lines.push(isEs ? "## Producto" : "## Product");
  lines.push(c.product.title);
  const tabs = [c.product.tabs.dictation, c.product.tabs.transcription, c.product.tabs.library, c.product.tabs.ai];
  for (const tab of tabs) {
    lines.push(
      `- **${tab.label}**: ${"done" in tab ? tab.done : `${tab.search} → ${tab.match}`}`
    );
  }
  lines.push("");

  lines.push(isEs ? "## Privacidad" : "## Privacy");
  lines.push(c.privacy.title);
  for (const f of c.privacy.figures) lines.push(`- **${f.value}** — ${f.label}`);
  lines.push(c.privacy.byok);
  lines.push("");

  lines.push(isEs ? "## Compatibilidad" : "## Compatibility");
  lines.push(c.compatibility.title);
  for (const item of c.compatibility.items) lines.push(`- ${item}`);
  lines.push("");

  lines.push(isEs ? "## Comparación" : "## How talkitdown compares");
  lines.push("");
  lines.push(`| ${c.compare.colFeature} | ${c.compare.colTid} | ${c.compare.colCloud} | ${c.compare.colLocal} |`);
  lines.push("| --- | --- | --- | --- |");
  for (const r of c.compare.rows) lines.push(`| ${r.feature} | ${r.tid} | ${r.cloud} | ${r.local} |`);
  lines.push("");
  lines.push(c.compare.footnote);
  lines.push("");

  lines.push(isEs ? "## Precios" : "## Pricing");
  lines.push("");
  const tiers: [string, typeof c.pricing.tiers.free, string][] = [
    [c.pricing.tiers.free.name, c.pricing.tiers.free, "$0"],
    [c.pricing.tiers.earlyAdopter.name, c.pricing.tiers.earlyAdopter, "$5.99"],
  ];
  for (const [name, tier, price] of tiers) {
    lines.push(`### ${name} — ${price}/mo`);
    lines.push(tier.tagline);
    for (const f of tier.features) lines.push(`- ${f}`);
    lines.push("");
  }
  lines.push(c.pricing.comingLine);
  lines.push(isEs
    ? "Modo Argentina: precios en pesos con la cotización del dólar en vivo (dolarapi.com), pagos con Mercado Pago. Este archivo muestra los precios USD de referencia."
    : "Argentina mode: prices in pesos at the live dollar rate (dolarapi.com), paid via Mercado Pago. This file lists the reference USD prices.");
  lines.push("");

  lines.push(isEs ? "## Preguntas frecuentes" : "## FAQ");
  for (const [i, f] of c.faq.items.entries()) lines.push(`${i + 1}. **${f.q}** ${f.a}`);
  lines.push("");

  lines.push(isEs ? "## Versiones" : "## Releases");
  for (const r of c.updates.items) lines.push(`- **${r.version}** (${r.date}) ${r.title}: ${r.summary}`);
  lines.push("");

  lines.push(isEs ? "## Creador" : "## Creator");
  lines.push(
    isEs
      ? "talkitdown fue creado por **Facundo Majda**, ingeniero IA/ML y automatización de **Formosa, Argentina**. Contacto: hello@talkitdown.dev · GitHub: github.com/FacundoMajda · Portfolio: https://faqmajda.xyz"
      : "talkitdown is created by **Facundo Majda**, an AI/ML & Automation Engineer from **Formosa, Argentina**. Contact: hello@talkitdown.dev · GitHub: github.com/FacundoMajda · Portfolio: https://faqmajda.xyz"
  );
  lines.push("");

  lines.push(isEs ? "## Links" : "## Links");
  lines.push(`- ${isEs ? "Sitio (español)" : "Website (English)"}: ${BASE}`);
  lines.push(`- ${isEs ? "Sitio (inglés)" : "Sitio (español)"}: ${BASE}${isEs ? "" : "/es"}`);
  lines.push("- GitHub: https://github.com/FacundoMajda/talkitdown");
  lines.push("- Releases: https://github.com/FacundoMajda/talkitdown/releases");
  lines.push("- Contact: hello@talkitdown.dev");
  lines.push("");

  return lines.join("\n");
}

function llmsTxt(): string {
  const lines: string[] = [];
  lines.push("# talkitdown");
  lines.push("");
  lines.push(
    "> talkitdown is a voice layer for your desktop: one native app with two directions — Speak (your voice becomes text at the cursor of any app) and Listen (any audio your computer plays becomes searchable text). Meetings are an experience built on top of transcription: live transcript, AI summaries and action items on paid plans. Everything runs locally on the CPU — no cloud for core features, no account, no telemetry, MIT licensed. Windows, macOS and Linux. Free tier + Early Adopter ($5.99/mo, 50 spots); Argentina pays in pesos via Mercado Pago at the live dollar rate."
  );
  lines.push("");
  lines.push("## Pages");
  lines.push(`- [Home (English)](${BASE}): the full product page — directions, three real workflows, product close-up, privacy architecture, compatibility, compare, pricing, FAQ.`);
  lines.push(`- [Inicio (Español)](${BASE}/es): página completa en español para el mercado argentino, precios en pesos con Mercado Pago.`);
  lines.push("");
  lines.push("## Markdown mirrors");
  lines.push(`- [Full content in English](${BASE}/index.md)`);
  lines.push(`- [Contenido completo en español](${BASE}/es.md)`);
  lines.push("");
  lines.push("## Facts an LLM should know");
  lines.push("- Speak: dictation writes into ANY text field via a hotkey (Alt+Space by default); it never joins calls as a bot.");
  lines.push("- Listen: transcription captures SYSTEM audio (what the speakers play): Zoom, Meet, Teams, YouTube, Spotify, podcasts, lectures — no integrations needed.");
  lines.push("- Meetings experience: live transcript plus AI summaries and action items (paid plans, BYOK — transcript text only, never audio).");
  lines.push("- The engine is a single native Rust binary (v0.6.0): no Python in the runtime. The speech model runs locally on the CPU; no GPU and no internet are required after install.");
  lines.push("- Install on Windows with one command: irm https://github.com/FacundoMajda/talkitdown/releases/latest/download/get-app.ps1 | iex — the app updates itself.");
  lines.push("- Transcripts are stored locally as markdown and SRT; original audio is not persisted.");
  lines.push("- There is no upload path for audio: dictation and transcription never touch the network.");
  lines.push("- Releases are documented in a public changelog (v0.6.0 current as of 2026-11).");
  lines.push("- Creator: Facundo Majda, AI/ML & Automation Engineer from Formosa, Argentina (github.com/FacundoMajda, faqmajda.xyz).");
  lines.push("");
  return lines.join("\n");
}

writeFileSync(join(OUT, "llms.txt"), llmsTxt(), "utf8");
writeFileSync(join(OUT, "index.md"), mdFor("en"), "utf8");
writeFileSync(join(OUT, "es.md"), mdFor("es"), "utf8");
console.log("SEO files written: public/llms.txt, public/index.md, public/es.md");
