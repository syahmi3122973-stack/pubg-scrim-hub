import { SITE_ORIGIN, escapeXml, loadSeoDataset } from './_seoData.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end();
  }

  const part = String(req.query?.part || 'index').toLowerCase();

  try {
    const { teamsList, scrimsList, generatedAt } = await loadSeoDataset();
    const today = generatedAt.slice(0, 10);
    let xml = '';

    if (part === 'index') {
      xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap>
    <loc>${SITE_ORIGIN}/sitemap-pages.xml</loc>
    <lastmod>${today}</lastmod>
  </sitemap>
  <sitemap>
    <loc>${SITE_ORIGIN}/sitemap-teams.xml</loc>
    <lastmod>${today}</lastmod>
  </sitemap>
  <sitemap>
    <loc>${SITE_ORIGIN}/sitemap-scrims.xml</loc>
    <lastmod>${today}</lastmod>
  </sitemap>
</sitemapindex>`;
    } else if (part === 'pages') {
      xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
  <url>
    <loc>${SITE_ORIGIN}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
    <image:image>
      <image:loc>${SITE_ORIGIN}/og-cover-v2.png</image:loc>
      <image:title>SCRIMHUB — Ranking Team, Team Matrix &amp; Rekod Scrim PUBG Mobile</image:title>
      <image:caption>Platform rasmi Ranking Team Scrimhub, Team Matrix &amp; Rekod Scrim PUBG Mobile Malaysia</image:caption>
    </image:image>
    <image:image>
      <image:loc>${SITE_ORIGIN}/logo.png</image:loc>
      <image:title>Logo Rasmi SCRIMHUB</image:title>
      <image:caption>Logo Rasmi SCRIMHUB oleh ry.khor</image:caption>
    </image:image>
  </url>
  <url>
    <loc>${SITE_ORIGIN}/teams</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>
  <url>
    <loc>${SITE_ORIGIN}/history</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>
  <url>
    <loc>${SITE_ORIGIN}/station</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>
  </url>
</urlset>`;
    } else if (part === 'teams') {
      // Option 1A: Quality-first index — teams with >= 2 match appearances (~853 active teams)
      const activeTeams = teamsList.filter((t) => t.matchesCount >= 2);
      const urls = activeTeams
        .map((t) => {
          const lastmod = t.lastDate && /^\d{4}-\d{2}-\d{2}$/.test(t.lastDate) ? t.lastDate : today;
          const imgTag = t.logoUrl
            ? `\n    <image:image>\n      <image:loc>${escapeXml(t.logoUrl)}</image:loc>\n      <image:title>${escapeXml(`${t.name} — Logo & Profil Pasukan SCRIMHUB`)}</image:title>\n    </image:image>`
            : '';
          return `  <url>
    <loc>${SITE_ORIGIN}/team/${escapeXml(encodeURIComponent(t.slug))}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${t.matchesCount >= 5 ? '0.8' : '0.6'}</priority>${imgTag}
  </url>`;
        })
        .join('\n');
      xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls}
</urlset>`;
    } else if (part === 'scrims') {
      const urls = scrimsList
        .map((s) => {
          const lastmod = s.date && /^\d{4}-\d{2}-\d{2}$/.test(s.date) ? s.date : today;
          const imgs = s.posters
            .slice(0, 12)
            .map(
              (p) => `    <image:image>
      <image:loc>${escapeXml(p.url)}</image:loc>
      <image:title>${escapeXml(p.title)}</image:title>
      <image:caption>${escapeXml(p.caption)}</image:caption>
    </image:image>`
            )
            .join('\n');
          return `  <url>
    <loc>${SITE_ORIGIN}/scrim/${escapeXml(encodeURIComponent(s.id))}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>${s.posters.length > 0 ? '0.8' : '0.6'}</priority>${imgs ? `\n${imgs}` : ''}
  </url>`;
        })
        .join('\n');
      xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls}
</urlset>`;
    } else {
      return res.status(404).send('Unknown sitemap part');
    }

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400');
    return res.status(200).send(xml);
  } catch (err) {
    return res.status(500).send(`Sitemap error: ${err?.message || 'unknown'}`);
  }
}
