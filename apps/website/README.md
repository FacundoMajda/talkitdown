# talkitdown — website

Landing de talkitdown. Next.js 16 (App Router, static export) + Tailwind v4 + shadcn/ui.

## Rutas e idioma

- `/` — inglés (international, precios USD)
- `/es` — español (mercado argentino, precios ARS + Mercado Pago por defecto)

Todo el copy vive en `src/lib/i18n.tsx` (diccionarios `en` / `es`, contexto `useCopy`).
El switcher EN/ES está en el navbar; hreflang declarado en ambas pages.

## Precios y Mercado Pago

`src/lib/pricing.ts` es la única fuente de verdad:

- `PLANS[*].mpLink` — pegá acá tus links de pago de Mercado Pago (Early Adopter, Pro, Teams). Mientras estén vacíos, los CTAs caen a un mail pre-cargado.
- Modo ARS: cotización en VIVO desde `dolarapi.com` (referencia `blue`, configurable en `ARS_RATE_NAME`), cacheada en localStorage 1 hora, redondeada al múltiplo de 500.
- El modo lo elige el visitante (toggle USD/ARS), con autodetección: browsers `es-AR` y la ruta `/es` arrancan en ARS.

## Deploy

1. Este proyecto es la fuente (`talkitdown/apps/website`). El repo que Vercel deploya es `FacundoMajda/tid-landing` (git-connected, auto-deploy en push a `main`).
2. Para publicar cambios: sincronizá `src/` + `package.json` + configs al repo `tid-landing`, `npm run build` ahí para verificar, commit + push.
3. `npm run build` genera export estático en `out/`.

## Verificación

```bash
npm run build        # static export, tiene que estar verde
npx tsc --noEmit
npx eslint src
```

## SEO

- `npm run seo` regenera `public/llms.txt`, `public/index.md` y `public/es.md` desde los diccionarios de `src/lib/i18n.tsx` — correrlo después de cualquier cambio de copy y commitear los outputs.
- `robots.txt` / `sitemap.xml` / `manifest.webmanifest` se generan solos en el build (`src/app/*.ts`, `force-static`).
- JSON-LD (SoftwareApplication + FAQPage + autor) viaja con cada ruta desde `src/components/site/json-ld.tsx`.
- OG image: `public/og.png` (canonical domain: talkitdown.dev).
