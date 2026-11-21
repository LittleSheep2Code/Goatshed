import type { Post } from "~/types/post";
import { PUBLISHERS, PUBLISHER_META } from "~/constants/publishers";
import { getPostIdentifier } from "~/utils/post";
import { snFetch } from "~~/server/utils/sn-api";

const SITE_URL = "https://littlesheep.me";
const PUBLIC_PUBLISHERS = PUBLISHERS.filter((name) => !PUBLISHER_META[name].locked);

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

interface SitemapEntry {
  loc: string;
  lastmod?: string;
  changefreq?: string;
  priority?: string;
}

export default defineEventHandler(async (event) => {
  const pubParam = PUBLIC_PUBLISHERS.join(",");

  const [articles, moments] = await Promise.all([
    snFetch<Post[]>(
      event,
      `/sphere/posts?pub=${encodeURIComponent(pubParam)}&type=1&take=100&offset=0&replies=false&orderDesc=true`,
    ).catch(() => [] as Post[]),
    snFetch<Post[]>(
      event,
      `/sphere/posts?pub=${encodeURIComponent(pubParam)}&type=0&take=100&offset=0&replies=false&orderDesc=true`,
    ).catch(() => [] as Post[]),
  ]);

  const entries: SitemapEntry[] = [
    { loc: `${SITE_URL}/`, changefreq: "daily", priority: "1.0" },
    { loc: `${SITE_URL}/posts`, changefreq: "daily", priority: "0.9" },
    { loc: `${SITE_URL}/moments`, changefreq: "daily", priority: "0.8" },
    { loc: `${SITE_URL}/about`, changefreq: "weekly", priority: "0.8" },
    { loc: `${SITE_URL}/store`, changefreq: "monthly", priority: "0.5" },
    { loc: `${SITE_URL}/donate`, changefreq: "monthly", priority: "0.5" },
  ];

  for (const pub of PUBLIC_PUBLISHERS) {
    entries.push(
      { loc: `${SITE_URL}/posts/${pub}`, changefreq: "daily", priority: "0.8" },
      {
        loc: `${SITE_URL}/posts/${pub}/collections`,
        changefreq: "weekly",
        priority: "0.7",
      },
      {
        loc: `${SITE_URL}/moments/${pub}`,
        changefreq: "daily",
        priority: "0.7",
      },
    );
  }

  for (const post of articles) {
    if (!post?.id) continue;
    const rawDate = post.updatedAt || post.publishedAt || post.createdAt;
    entries.push({
      loc: `${SITE_URL}/posts/${getPostIdentifier(post)}`,
      lastmod: rawDate ? new Date(rawDate).toISOString() : undefined,
      changefreq: "monthly",
      priority: "0.8",
    });
  }

  for (const moment of moments) {
    if (!moment?.id) continue;
    const rawDate = moment.updatedAt || moment.publishedAt || moment.createdAt;
    entries.push({
      loc: `${SITE_URL}/moments/${getPostIdentifier(moment)}`,
      lastmod: rawDate ? new Date(rawDate).toISOString() : undefined,
      changefreq: "monthly",
      priority: "0.6",
    });
  }

  const urls = entries
    .map((entry) => {
      let xml = `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>`;
      if (entry.lastmod) xml += `\n    <lastmod>${entry.lastmod}</lastmod>`;
      if (entry.changefreq)
        xml += `\n    <changefreq>${entry.changefreq}</changefreq>`;
      if (entry.priority) xml += `\n    <priority>${entry.priority}</priority>`;
      xml += `\n  </url>`;
      return xml;
    })
    .join("\n");

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;

  event.node.res.setHeader("Content-Type", "application/xml; charset=utf-8");
  event.node.res.setHeader(
    "Cache-Control",
    "public, max-age=3600, s-maxage=3600",
  );

  return sitemap;
});
