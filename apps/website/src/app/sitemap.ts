import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const BASE = "https://talkitdown.dev";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: BASE,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 1,
      alternates: {
        languages: { en: BASE, es: `${BASE}/es` },
      },
    },
    {
      url: `${BASE}/es`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.9,
      alternates: {
        languages: { en: BASE, es: `${BASE}/es` },
      },
    },
  ];
}
