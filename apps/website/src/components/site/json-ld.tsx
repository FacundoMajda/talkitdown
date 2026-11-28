import { useCopy, type Locale } from "@/lib/i18n";

/*
 * Structured data for search engines and LLM crawlers: a SoftwareApplication
 * with the published offers, the person behind it, and the FAQ as a
 * FAQPage. Pure data — renders a single script tag.
 */
export function JsonLd({ locale }: { locale: Locale }) {
  const copy = useCopy();
  const base = "https://talkitdown.dev";

  const graph = [
    {
      "@type": "SoftwareApplication",
      "@id": `${base}/#app`,
      name: "talkitdown",
      applicationCategory: "MultimediaApplication",
      operatingSystem: "Windows, macOS, Linux",
      url: locale === "es" ? `${base}/es` : base,
      description: copy.meta.description,
      inLanguage: locale,
      author: {
        "@type": "Person",
        name: "Facundo Majda",
        jobTitle: "AI/ML & Automation Engineer",
        address: {
          "@type": "PostalAddress",
          addressLocality: "Formosa",
          addressCountry: "AR",
        },
        url: "https://faqmajda.xyz",
        sameAs: ["https://github.com/FacundoMajda"],
      },
      downloadUrl: "https://github.com/FacundoMajda/talkitdown/releases",
      offers: [
        { "@type": "Offer", name: copy.pricing.tiers.free.name, price: "0", priceCurrency: "USD" },
        { "@type": "Offer", name: copy.pricing.tiers.earlyAdopter.name, price: "5.99", priceCurrency: "USD" },
        { "@type": "Offer", name: copy.pricing.tiers.pro.name, price: "7.99", priceCurrency: "USD" },
        { "@type": "Offer", name: copy.pricing.tiers.teams.name, price: "10", priceCurrency: "USD" },
      ],
    },
    {
      "@type": "FAQPage",
      "@id": `${base}${locale === "es" ? "/es" : ""}#faq`,
      mainEntity: copy.faq.items.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    },
  ];

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@graph": graph }) }}
    />
  );
}
