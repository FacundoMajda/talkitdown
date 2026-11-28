/*
 * Single source of truth for pricing across modes.
 *
 * Modes:
 *  - "usd": international, prices as published.
 *  - "ars": Argentina mode — prices in pesos. The ARS rate is NOT hardcoded:
 *    it is fetched live from dolarapi.com (free, no key) and cached in
 *    localStorage as a fallback. Change ARS_RATE_NAME to switch the
 *    reference quote (blue / oficial / mep / tarjeta).
 *
 * Mercado Pago: paste your payment links in PLANS[*].mpLink. While a plan
 * has no link, its CTA falls back to mailto.
 */

export type PricingMode = "usd" | "ars";

export type DolarRateName = "blue" | "oficial" | "mep" | "tarjeta";

export const ARS_RATE_NAME: DolarRateName = "blue";

export const DOLAR_API_URL = `https://dolarapi.com/v1/dolares/${ARS_RATE_NAME}`;

export interface ArsRate {
  rate: number;
  updatedAt: string;
}

/** Fetch the live ARS quote from dolarapi.com. Returns null on any failure. */
export async function fetchArsRate(): Promise<ArsRate | null> {
  try {
    const res = await fetch(DOLAR_API_URL, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as { venta?: number; fechaActualizacion?: string };
    const rate = Number(data.venta);
    if (!Number.isFinite(rate) || rate <= 0) return null;
    return { rate, updatedAt: data.fechaActualizacion ?? new Date().toISOString() };
  } catch {
    return null;
  }
}

/** Round UP to the nearest 10 pesos, so the live rate never shows a stale-looking number. */
export function arsFromUsd(usd: number, rate: number): number {
  return Math.ceil((usd * rate) / 10) * 10;
}

export function formatArs(value: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(value);
}

export const PLANS = {
  earlyAdopter: { usd: "$5.99", per: "/mo", mpLink: undefined as string | undefined },
  pro: { usd: "$7.99", per: "/mo", mpLink: undefined as string | undefined },
  teams: { usd: "$10", per: "/seat/mo", mpLink: undefined as string | undefined },
} as const;

/*
 * External stores for useSyncExternalStore: the pricing mode (localStorage +
 * locale detection) and the live ARS rate (localStorage cache + dolarapi).
 * Server snapshot is always the neutral default, so static prerender and
 * hydration agree and the client re-renders with real values afterwards.
 */

type Listener = () => void;

/** Route-level default: the /es landing defaults to Argentina mode. */
let defaultMode: PricingMode = "usd";

export function setPricingDefaultMode(mode: PricingMode): void {
  defaultMode = mode;
}

function readStoredMode(): PricingMode {
  try {
    const stored = window.localStorage.getItem("tid-pricing-mode");
    if (stored === "usd" || stored === "ars") return stored;
  } catch {
    // Storage unavailable: fall through to locale detection.
  }
  try {
    if (navigator.language?.startsWith("es-AR")) return "ars";
  } catch {
    // Navigator unavailable.
  }
  return defaultMode;
}

const modeListeners = new Set<Listener>();
const rateListeners = new Set<Listener>();
let rateCache: number | null = null;
let rateFetchStarted = false;

function emit(listeners: Set<Listener>) {
  for (const listener of listeners) listener();
}

export function subscribeMode(listener: Listener): () => void {
  modeListeners.add(listener);
  return () => modeListeners.delete(listener);
}

export function getModeSnapshot(): PricingMode {
  return readStoredMode();
}

export function getModeServerSnapshot(): PricingMode {
  return "usd";
}

export function setMode(mode: PricingMode): void {
  try {
    window.localStorage.setItem("tid-pricing-mode", mode);
  } catch {
    // Private mode: the toggle still works for this visit.
  }
  emit(modeListeners);
}

async function refreshRate(): Promise<void> {
  try {
    const raw = window.localStorage.getItem("tid-ars-rate");
    if (raw) {
      const cached = JSON.parse(raw) as ArsRate & { ts: number };
      if (Number.isFinite(cached.rate) && Date.now() - cached.ts < 3_600_000) {
        rateCache = cached.rate;
        emit(rateListeners);
      }
    }
  } catch {
    // No cache: the fetch below decides.
  }

  const fresh = await fetchArsRate();
  if (!fresh) return;
  rateCache = fresh.rate;
  try {
    window.localStorage.setItem(
      "tid-ars-rate",
      JSON.stringify({ ...fresh, ts: Date.now() })
    );
  } catch {
    // Storage unavailable: rates just refetch each visit.
  }
  emit(rateListeners);
}

export function subscribeRate(listener: Listener): () => void {
  rateListeners.add(listener);
  if (!rateFetchStarted) {
    rateFetchStarted = true;
    void refreshRate();
  }
  return () => rateListeners.delete(listener);
}

export function getRateSnapshot(): number | null {
  return rateCache;
}

export function getRateServerSnapshot(): number | null {
  return null;
}
