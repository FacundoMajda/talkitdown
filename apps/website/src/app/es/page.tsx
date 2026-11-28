import type { Metadata } from "next";
import { Landing } from "@/components/site/landing";

export const metadata: Metadata = {
  title: "talkitdown — Dictado y transcripción offline. 100% offline, solo CPU",
  description:
    "Habla o escucha — el texto aparece. Dicta en cualquier campo de texto y transcribe el audio del sistema, todo en tu CPU. 100% offline · Solo CPU · Cero datos recolectados.",
  keywords: [
    "dictado offline",
    "transcripción offline",
    "voz a texto privado",
    "transcripción local",
    "Mercado Pago",
    "alternativa a Otter",
  ],
  openGraph: {
    title: "talkitdown — Tu voz, en ambas direcciones",
    description:
      "Dicta lo que dices. Transcribe lo que escuchas. 100% offline, solo CPU, cero datos recolectados.",
    type: "website",
  },
  alternates: { canonical: "/es", languages: { en: "/", es: "/es" } },
};

export default function HomeEs() {
  return <Landing locale="es" />;
}
