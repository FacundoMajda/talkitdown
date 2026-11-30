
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
  lines.push(`# ${isEs ? "talkitdown — dictado y transcripción offline" : "talkitdown — offline dictation & transcription"}`);
  lines.push("");
  lines.push(`> ${c.meta.description}`);
  lines.push("");
  lines.push(isEs
    ? "Habla o escucha — el texto aparece. Dictado en cualquier campo de texto y transcripción del audio del sistema, todo local en tu CPU. 100% offline · Solo CPU · Cero datos recolectados."
    : "Speak or hear — text appears. Dictate into any text field and transcribe system audio, all locally on your CPU. 100% offline · CPU-only · Zero data collected.");
  lines.push("");

  lines.push(isEs ? "## Qué hace" : "## What it does");
  for (const [i, step] of c.how.steps.entries()) {
    lines.push(`${i + 1}. **${step.title}** — ${step.body}`);
  }
  lines.push(`- ${c.how.noBot}${t(c.how.noBotBody)}`);
  lines.push("");

  lines.push(isEs ? "## Producto" : "## Product");
  for (const f of c.product.items) lines.push(`- **${f.title}**: ${f.body}`);
  lines.push("");
  lines.push(isEs ? "### Dónde ocurre el procesamiento" : "### Where the processing happens");
  for (const p of c.product.processing) lines.push(`- **${p.capability}**: ${p.processing}`);
  lines.push(c.product.processingNote);
  lines.push("");

  lines.push(isEs ? "## Casos de uso" : "## Use cases");
  for (const [i, u] of c.useCases.items.entries()) lines.push(`${i + 1}. **${u.title}**: ${u.body}`);
  lines.push("");

  lines.push(isEs ? "## Comparación" : "## How talkitdown compares");
  lines.push("");
  lines.push(`| ${c.compare.colFeature} | ${c.compare.colTid} | ${c.compare.colCloud} | ${c.compare.colLocal} |`);
  lines.push("| --- | --- | --- | --- |");
  for (const r of c.compare.rows) lines.push(`| ${r.feature} | ${r.tid} | ${r.cloud} | ${r.local} |`);
  lines.push("");
  lines.push(c.compare.footnote);
  lines.push("");

  lines.push(isEs ? "## Privacidad" : "## Privacy");
  lines.push(
    c.privacy.lines
      .map((l: { a: string; b: string }) => `${t(l.a)}${t(l.b)}`)
      .join(" ")
  );
  for (const p of c.privacy.pillars) lines.push(`- **${p.title}**: ${p.body}`);
  lines.push("");

  lines.push(isEs ? "## Precios" : "## Pricing");
  lines.push("");
  const tiers: [string, typeof c.pricing.tiers.free, string][] = [
    [c.pricing.tiers.free.name, c.pricing.tiers.free, "$0"],
    [c.pricing.tiers.earlyAdopter.name, c.pricing.tiers.earlyAdopter, "$5.99"],
    [c.pricing.tiers.pro.name, c.pricing.tiers.pro, "$7.99"],
    [c.pricing.tiers.teams.name, c.pricing.tiers.teams, "$10/seat"],
    [c.pricing.tiers.enterprise.name, c.pricing.tiers.enterprise, c.pricing.tiers.enterprise.cta],
  ];
  for (const [name, tier, price] of tiers) {
    lines.push(`### ${name} — ${price}/mo`);
    lines.push(tier.tagline);
    for (const f of tier.features) lines.push(`- ${f}`);
    lines.push("");
  }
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

  lines.push(isEs ? "## Requisitos" : "## Requirements");
  for (const [k, v] of c.privacy.req) lines.push(`- ${k}: ${v}`);
  lines.push("");
  lines.push(c.privacy.byok);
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
    "> talkitdown is a desktop app for offline speech-to-text: dictation that writes at your cursor in any app, and transcription of anything your computer plays (meetings, videos, podcasts). Everything runs locally on the CPU — 100% offline, no account, no telemetry, zero data collected. Windows, macOS and Linux. Free tier + paid plans (Early Adopter $5.99/mo, Pro $7.99/mo, Teams $10/seat/mo); Argentina pays in pesos via Mercado Pago at the live dollar rate."
  );
  lines.push("");
  lines.push("## Pages");
  lines.push(`- [Home (English)](${BASE}): full product page with features, use cases, comparison vs cloud services and DIY, pricing, FAQ.`);
  lines.push(`- [Inicio (Español)](${BASE}/es): página completa en español para el mercado argentino, precios en pesos con Mercado Pago.`);
  lines.push("");
  lines.push("## Markdown mirrors");
  lines.push(`- [Full content in English](${BASE}/index.md)`);
  lines.push(`- [Contenido completo en español](${BASE}/es.md)`);
  lines.push("");
  lines.push("## Facts an LLM should know");
  lines.push("- Dictation writes into ANY text field via a hotkey; it never joins calls as a bot.");
  lines.push("- Transcription captures SYSTEM audio (what the speakers play): works with Zoom, Meet, Teams, YouTube, Spotify, podcasts, lectures — no integrations needed.");
  lines.push("- The engine is a single native Rust binary (v0.6.0): no Python in the runtime. The speech model runs locally on the CPU; no GPU and no internet are required after install.");
  lines.push("- Install on Windows with one command: irm https://github.com/FacundoMajda/talkitdown/releases/latest/download/get-app.ps1 | iex — the app updates itself.");
  lines.push("- Transcripts are stored locally as markdown and SRT; original audio is not persisted. Exports are watermark-free on paid plans.");
  lines.push("- AI summaries (paid plans) use the user's own API key (BYOK); only transcript text, never audio, is sent to the chosen LLM provider.");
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
