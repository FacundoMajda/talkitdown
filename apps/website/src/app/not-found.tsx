import Link from "next/link";

export default function NotFound() {
  return (
    <div className="relative flex min-h-svh flex-col items-center justify-center overflow-hidden px-6">
      <div className="absolute inset-0 bg-grid-faint" aria-hidden />
      <div className="relative text-center">
        <p className="t-label text-muted-foreground">[ 404 ]</p>
        <h1 className="t-display mt-6 text-[clamp(2rem,6vw,4.5rem)] text-foreground">
          Nothing here. <span className="text-primary">Nothing sent.</span>
        </h1>
        <p className="t-body mx-auto mt-4 max-w-md text-muted-foreground">
          The page you are looking for does not exist — and unlike cloud
          tools, we do not keep logs of what people search for.
        </p>
        <p className="t-body mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          La página que buscás no existe — y a diferencia de las herramientas
          en la nube, no guardamos registro de lo que la gente busca.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex h-11 items-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            talkitdown
          </Link>
          <Link
            href="/es"
            className="inline-flex h-11 items-center rounded-lg border border-border bg-background px-5 text-sm font-medium text-foreground transition-colors hover:border-foreground/30 hover:bg-secondary"
          >
            talkitdown (es)
          </Link>
        </div>
      </div>
    </div>
  );
}
