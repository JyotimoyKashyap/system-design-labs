import type { APIRoute } from 'astro';
import radarData from '../../data/radar.json';

interface RadarPick {
  id: string;
  title: string;
  source: string;
  sourceType: string;
  url: string;
  publishedAt: string;
  section: string;
  summary: string;
  takeaways: string[];
  tags: string[];
  readTimeMinutes?: number;
  hnScore?: number | null;
  hnCommentsUrl?: string | null;
}

interface RadarEdition {
  editionNumber: number;
  date: string;
  publishedAt: string;
  editorNote: string;
  picks: RadarPick[];
}

function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toRfc2822(iso: string): string {
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? new Date().toUTCString() : parsed.toUTCString();
}

export const GET: APIRoute = ({ site }) => {
  const baseUrl = (site ? site.toString() : 'https://jyotimoykashyap.me').replace(/\/+$/, '');
  const radarUrl = `${baseUrl}/radar`;
  const feedUrl = `${baseUrl}/radar/rss.xml`;
  const editions = (radarData.editions || []) as RadarEdition[];

  const lastBuildDate = toRfc2822(
    radarData.lastUpdated || editions[0]?.publishedAt || new Date().toISOString()
  );

  const itemsXml = editions
    .flatMap((edition) =>
      (edition.picks || []).map((pick) => {
        const issueLabel = `No. ${String(edition.editionNumber).padStart(3, '0')}`;
        const takeawayHtml =
          pick.takeaways && pick.takeaways.length > 0
            ? `<ul>${pick.takeaways.map((t) => `<li>${escapeXml(t)}</li>`).join('')}</ul>`
            : '';
        const hnMeta =
          pick.hnCommentsUrl && pick.hnScore != null
            ? `<p><a href="${escapeXml(pick.hnCommentsUrl)}">HN Discussion (${pick.hnScore} pts)</a></p>`
            : '';
        const descriptionHtml = `<p>${escapeXml(pick.summary)}</p>${takeawayHtml}<p><em>${escapeXml(pick.source)} · ${escapeXml(issueLabel)} (${escapeXml(edition.date)})</em></p>${hnMeta}`;

        const categories = Array.from(new Set([pick.section, ...(pick.tags || [])]))
          .filter(Boolean)
          .map((cat) => `      <category>${escapeXml(cat)}</category>`)
          .join('\n');

        return [
          '    <item>',
          `      <title>${escapeXml(pick.title)}</title>`,
          `      <link>${escapeXml(pick.url)}</link>`,
          `      <guid isPermaLink="true">${escapeXml(pick.url)}</guid>`,
          `      <pubDate>${toRfc2822(pick.publishedAt || edition.publishedAt)}</pubDate>`,
          `      <description>${escapeXml(descriptionHtml)}</description>`,
          categories,
          '    </item>',
        ]
          .filter(Boolean)
          .join('\n');
      })
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(radarData.title || 'The Systems Dispatch')}</title>
    <link>${escapeXml(radarUrl)}</link>
    <description>${escapeXml('Daily broadsheet of high-signal distributed systems write-ups, production postmortems, database internals, and backend architecture news.')}</description>
    <language>en-us</language>
    <lastBuildDate>${lastBuildDate}</lastBuildDate>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
