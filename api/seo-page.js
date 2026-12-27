import {
  SITE_ORIGIN,
  escapeHtml,
  loadSeoDataset,
  safeJsonLd,
  slugifyText,
} from './_seoData.js';

let cachedShell = '';
let cachedShellAt = 0;
const SHELL_TTL_MS = 10 * 60 * 1000;

async function getAppShellHtml() {
  if (cachedShell && Date.now() - cachedShellAt < SHELL_TTL_MS) {
    return cachedShell;
  }
  const res = await fetch(`${SITE_ORIGIN}/index.html`, {
    headers: { 'User-Agent': 'SCRIMHUB-SeoShell/1.0' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch index.html (${res.status})`);
  }
  const html = await res.text();
  cachedShell = html;
  cachedShellAt = Date.now();
  return html;
}

function injectHeadAndRoot(shell, { title, description, canonical, ogImage, robots, viewport, jsonLd, rootHtml }) {
  let out = shell;
  if (viewport) {
    out = out.replace(
      /<meta\s+name="viewport"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="viewport" content="${escapeHtml(viewport)}" />`
    );
  }
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`);
  out = out.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtml(description)}" />`
  );
  if (robots) {
    out = out.replace(
      /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="robots" content="${escapeHtml(robots)}" />`
    );
  }
  out = out.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${escapeHtml(title)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${escapeHtml(description)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:image(?::secure_url)?"\s+content="[^"]*"\s*\/?>/gi,
    (m) => m.replace(/content="[^"]*"/i, `content="${escapeHtml(ogImage)}"`)
  );
  out = out.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`
  );
  if (jsonLd) {
    out = out.replace(
      /<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/i,
      `<script type="application/ld+json">${safeJsonLd(jsonLd)}</script>`
    );
  }
  if (rootHtml) {
    out = out.replace(/<div\s+id="root">\s*<\/div>/i, `<div id="root">${rootHtml}</div>`);
  }
  return out;
}

const WRAP_STYLE =
  'background:#09090b;color:#f4f4f5;font-family:Geist,system-ui,sans-serif;max-width:960px;margin:0 auto;padding:24px;line-height:1.5';
const LINK_STYLE = 'color:#d7ff00;text-decoration:none';

function renderTeamView(team) {
  const canonical = `${SITE_ORIGIN}/team/${encodeURIComponent(team.slug)}`;
  const title = `${team.name} — Ranking #${team.globalRank}, Statistik & Rekod Scrim | SCRIMHUB`;
  const description = `Statistik rasmi ${team.name}${team.tag ? ` (${team.tag})` : ''} di SCRIMHUB: Ranking #${team.globalRank}, ${team.totalPts} Mata, ${team.totalKills} Elims, ${team.totalWwcd} WWCD daripada ${team.matchesCount} perlawanan (${team.eventsCount} scrim).`;
  const firstPoster = team.scrimResults.find((r) => r.posterUrl)?.posterUrl || '';
  const ogImage = firstPoster || team.logoUrl || `${SITE_ORIGIN}/og-cover-v2.png`;

  const rowsHtml = team.scrimResults
    .slice(0, 20)
    .map(
      (r) =>
        `<tr><td><a style="${LINK_STYLE}" href="/scrim/${escapeHtml(encodeURIComponent(r.scrimId))}">${escapeHtml(r.title)}</a></td><td>${escapeHtml(r.date || '-')}</td><td>${escapeHtml(r.map || `M${r.matchNo}`)}</td><td>${r.placement ? `#${r.placement}` : '-'}</td><td>${r.kills}</td><td>${r.wwcd}</td><td>${r.pts}</td></tr>`
    )
    .join('');

  const rivalsHtml = team.rivals
    .map(
      (rv) =>
        `<a style="${LINK_STYLE};margin-right:12px" href="/team/${escapeHtml(encodeURIComponent(rv.slug))}">${escapeHtml(rv.name)}</a>`
    )
    .join('');

  const posterHtml = firstPoster
    ? `<img src="${escapeHtml(firstPoster)}" alt="Keputusan Scrim ${escapeHtml(team.name)} di SCRIMHUB" style="max-width:100%;height:auto;border-radius:12px;margin:16px 0" />`
    : '';

  const rootHtml = `<main style="${WRAP_STYLE}">
  <nav><a style="${LINK_STYLE}" href="/">SCRIMHUB</a> / <a style="${LINK_STYLE}" href="/teams">Team Matrix</a> / ${escapeHtml(team.name)}</nav>
  <h1>${escapeHtml(team.name)}${team.tag ? ` (${escapeHtml(team.tag)})` : ''} — Profil &amp; Ranking Team</h1>
  <p>${escapeHtml(description)}</p>
  <ul>
    <li>Ranking Global SCRIMHUB: #${team.globalRank}</li>
    <li>Jumlah Mata (PTS): ${team.totalPts}</li>
    <li>Eliminations (Elims): ${team.totalKills}</li>
    <li>Chicken Dinner (WWCD): ${team.totalWwcd}</li>
    <li>Purata Mata / Match: ${team.avgPts} (${team.matchesCount} match)</li>
    ${team.bestRank ? `<li>Kedudukan Terbaik: #${team.bestRank}</li>` : ''}
  </ul>
  ${posterHtml}
  <h2>Sejarah Scrim &amp; Keputusan Terkini</h2>
  <table border="0" cellpadding="6" style="width:100%;text-align:left;border-collapse:collapse">
    <thead><tr><th>Scrim</th><th>Tarikh</th><th>Map</th><th>Rank</th><th>Elims</th><th>WWCD</th><th>PTS</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  ${rivalsHtml ? `<h2>Pasukan Pesaing Kerap</h2><p>${rivalsHtml}</p>` : ''}
</main>`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SportsTeam',
        name: team.name,
        alternateName: team.tag || undefined,
        sport: 'Esports — PUBG Mobile',
        url: canonical,
        logo: team.logoUrl || undefined,
        description,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'SCRIMHUB', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'Team Matrix', item: `${SITE_ORIGIN}/teams` },
          { '@type': 'ListItem', position: 3, name: team.name, item: canonical },
        ],
      },
    ],
  };

  return {
    title,
    description,
    canonical,
    ogImage,
    robots: team.matchesCount >= 2 ? 'index, follow, max-image-preview:large' : 'noindex, follow',
    jsonLd,
    rootHtml,
  };
}

function renderScrimView(scrim) {
  const canonical = `${SITE_ORIGIN}/scrim/${encodeURIComponent(scrim.id)}`;
  const topWinner = scrim.topTeams[0]?.name ? ` · Juara: ${scrim.topTeams[0].name}` : '';
  const title = `${scrim.title} (${scrim.date || 'SCRIMHUB'}) — Keputusan & Standings | SCRIMHUB`;
  const description = `Keputusan rasmi & poster standings ${scrim.title}${scrim.tier ? ` (${scrim.tier})` : ''}${scrim.date ? ` pada ${scrim.date}` : ''}${topWinner}. Semak mata, Elims & WWCD di scrim.rykhor.my.`;
  const firstPoster = scrim.posters[0]?.url || '';
  const ogImage = firstPoster || scrim.logoUrl || `${SITE_ORIGIN}/og-cover-v2.png`;

  const rowsHtml = scrim.topTeams
    .map(
      (t, i) =>
        `<tr><td>#${i + 1}</td><td><a style="${LINK_STYLE}" href="/team/${escapeHtml(encodeURIComponent(t.slug))}">${escapeHtml(t.name)}</a></td><td>${t.wwcd}</td><td>${t.kills}</td><td>${t.pts}</td></tr>`
    )
    .join('');

  const postersHtml = scrim.posters
    .map(
      (p) =>
        `<figure style="margin:16px 0"><img src="${escapeHtml(p.url)}" alt="${escapeHtml(p.caption)}" title="${escapeHtml(p.title)}" style="max-width:100%;height:auto;border-radius:12px" /><figcaption>${escapeHtml(p.caption)}</figcaption></figure>`
    )
    .join('');

  const rootHtml = `<main style="${WRAP_STYLE}">
  <nav><a style="${LINK_STYLE}" href="/">SCRIMHUB</a> / <a style="${LINK_STYLE}" href="/history">Rekod Scrim</a> / ${escapeHtml(scrim.title)}</nav>
  <h1>${escapeHtml(scrim.title)}</h1>
  <p>${escapeHtml(description)}</p>
  ${postersHtml}
  <h2>Standings Pasukan</h2>
  <table border="0" cellpadding="6" style="width:100%;text-align:left;border-collapse:collapse">
    <thead><tr><th>Rank</th><th>Pasukan</th><th>WWCD</th><th>Elims</th><th>PTS</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</main>`;

  const graph = [
    {
      '@type': 'SportsEvent',
      name: scrim.title,
      startDate: scrim.date || undefined,
      sport: 'Esports — PUBG Mobile',
      url: canonical,
      description,
      image: firstPoster || undefined,
      organizer: { '@type': 'Organization', name: scrim.hostName || 'SCRIMHUB', url: `${SITE_ORIGIN}/` },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'SCRIMHUB', item: `${SITE_ORIGIN}/` },
        { '@type': 'ListItem', position: 2, name: 'Rekod Scrim', item: `${SITE_ORIGIN}/history` },
        { '@type': 'ListItem', position: 3, name: scrim.title, item: canonical },
      ],
    },
  ];
  for (const p of scrim.posters.slice(0, 6)) {
    graph.push({
      '@type': 'ImageObject',
      url: p.url,
      contentUrl: p.url,
      caption: p.caption,
      name: p.title,
    });
  }

  return {
    title,
    description,
    canonical,
    ogImage,
    robots: 'index, follow, max-image-preview:large',
    jsonLd: { '@context': 'https://schema.org', '@graph': graph },
    rootHtml,
  };
}

function renderTeamsDirectory(teamsList) {
  const canonical = `${SITE_ORIGIN}/teams`;
  const active = teamsList.filter((t) => t.matchesCount >= 2);
  const title = 'Team Matrix & Ranking Team PUBG Mobile Malaysia — SCRIMHUB';
  const description = `Senarai penuh ${active.length}+ pasukan aktif PUBG Mobile Malaysia dalam Team Matrix SCRIMHUB lengkap dengan ranking global, jumlah mata, Elims, WWCD & sejarah scrim.`;
  const items = active
    .slice(0, 120)
    .map(
      (t) =>
        `<li>#${t.globalRank} <a style="${LINK_STYLE}" href="/team/${escapeHtml(encodeURIComponent(t.slug))}">${escapeHtml(t.name)}</a> — ${t.totalPts} PTS · ${t.totalKills} Elims · ${t.totalWwcd} WWCD</li>`
    )
    .join('');
  return {
    title,
    description,
    canonical,
    ogImage: `${SITE_ORIGIN}/og-cover-v2.png`,
    robots: 'index, follow, max-image-preview:large',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: title,
      url: canonical,
      description,
    },
    rootHtml: `<main style="${WRAP_STYLE}"><h1>Team Matrix &amp; Ranking Team SCRIMHUB</h1><p>${escapeHtml(description)}</p><ol>${items}</ol></main>`,
  };
}

function renderScrimsDirectory(scrimsList) {
  const canonical = `${SITE_ORIGIN}/history`;
  const title = 'Rekod Scrim & Keputusan Standings PUBG Mobile — SCRIMHUB';
  const description = `Arkib ${scrimsList.length} sesi scrim & kejohanan PUBG Mobile Malaysia lengkap dengan jadual standings dan poster keputusan rasmi di scrim.rykhor.my.`;
  const items = scrimsList
    .slice(0, 100)
    .map(
      (s) =>
        `<li><a style="${LINK_STYLE}" href="/scrim/${escapeHtml(encodeURIComponent(s.id))}">${escapeHtml(s.title)}</a> — ${escapeHtml(s.date || '')}${s.tier ? ` (${escapeHtml(s.tier)})` : ''}</li>`
    )
    .join('');
  return {
    title,
    description,
    canonical,
    ogImage: `${SITE_ORIGIN}/og-cover-v2.png`,
    robots: 'index, follow, max-image-preview:large',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: title,
      url: canonical,
      description,
    },
    rootHtml: `<main style="${WRAP_STYLE}"><h1>Rekod Scrim &amp; Keputusan SCRIMHUB</h1><p>${escapeHtml(description)}</p><ul>${items}</ul></main>`,
  };
}

function renderStationLanding() {
  const canonical = `${SITE_ORIGIN}/station`;
  const title = 'Overlay Station — Enjin Siaran & AI Live Capture PUBG Mobile | SCRIMHUB';
  const description =
    'ScrimHub Overlay Station: studio siaran OBS, AI ONNX v3 (99.76% val), pengesan Elims ML 16×16, ADB auto-scroll 3×3, Side Ranking PMGC & Top 4 HUD untuk PUBG Mobile.';
  return {
    title,
    description,
    canonical,
    ogImage: `${SITE_ORIGIN}/og-cover-v2.png`,
    robots: 'index, follow, max-image-preview:large',
    viewport: 'width=1200',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'ScrimHub Overlay Station',
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Web, Windows',
      url: canonical,
      description,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'MYR' },
    },
    rootHtml: `<main style="${WRAP_STYLE}"><h1>ScrimHub Overlay Station — Enjin Siaran &amp; AI Live Capture PUBG Mobile</h1><p>${escapeHtml(description)}</p><p><a style="${LINK_STYLE}" href="/overlay-studio">Buka Overlay Studio</a> · <a style="${LINK_STYLE}" href="/">Kembali ke SCRIMHUB</a></p></main>`,
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).end();
  }

  const type = String(req.query?.type || '').toLowerCase();
  const slugParam = String(req.query?.slug || '').trim();
  const idParam = String(req.query?.id || '').trim();

  try {
    const [shell, dataset] = await Promise.all([getAppShellHtml(), loadSeoDataset()]);
    let payload = null;
    let status = 200;

    if (type === 'team') {
      const target = slugifyText(decodeURIComponent(slugParam));
      const team =
        dataset.teamsBySlug.get(target) ||
        dataset.teamsList.find((t) => t.slug.replace(/-/g, '') === target.replace(/-/g, ''));
      if (team) {
        payload = renderTeamView(team);
      } else {
        status = 404;
        payload = {
          title: 'Pasukan Tidak Dijumpai | SCRIMHUB',
          description: 'Profil pasukan ini tidak dijumpai dalam pangkalan data SCRIMHUB.',
          canonical: `${SITE_ORIGIN}/teams`,
          ogImage: `${SITE_ORIGIN}/og-cover-v2.png`,
          robots: 'noindex, follow',
          jsonLd: null,
          rootHtml: `<main style="${WRAP_STYLE}"><h1>Pasukan tidak dijumpai</h1><p><a style="${LINK_STYLE}" href="/teams">Lihat semua pasukan dalam Team Matrix</a></p></main>`,
        };
      }
    } else if (type === 'scrim') {
      const decodedId = decodeURIComponent(idParam);
      const scrim = dataset.scrimsById.get(decodedId);
      if (scrim) {
        payload = renderScrimView(scrim);
      } else {
        status = 404;
        payload = {
          title: 'Scrim Tidak Dijumpai | SCRIMHUB',
          description: 'Rekod scrim ini tidak dijumpai dalam arkib SCRIMHUB.',
          canonical: `${SITE_ORIGIN}/history`,
          ogImage: `${SITE_ORIGIN}/og-cover-v2.png`,
          robots: 'noindex, follow',
          jsonLd: null,
          rootHtml: `<main style="${WRAP_STYLE}"><h1>Rekod scrim tidak dijumpai</h1><p><a style="${LINK_STYLE}" href="/history">Lihat semua rekod scrim</a></p></main>`,
        };
      }
    } else if (type === 'station') {
      payload = renderStationLanding();
    } else if (type === 'teams') {
      payload = renderTeamsDirectory(dataset.teamsList);
    } else if (type === 'history') {
      payload = renderScrimsDirectory(dataset.scrimsList);
    } else {
      status = 404;
      payload = {
        title: 'Halaman Tidak Dijumpai | SCRIMHUB',
        description: 'Kembali ke scrim.rykhor.my.',
        canonical: `${SITE_ORIGIN}/`,
        ogImage: `${SITE_ORIGIN}/og-cover-v2.png`,
        robots: 'noindex, follow',
        jsonLd: null,
        rootHtml: `<main style="${WRAP_STYLE}"><h1>Halaman tidak dijumpai</h1><p><a style="${LINK_STYLE}" href="/">Kembali ke SCRIMHUB</a></p></main>`,
      };
    }

    const html = injectHeadAndRoot(shell, payload);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Cache-Control',
      status === 200
        ? 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400'
        : 'public, max-age=60, s-maxage=300'
    );
    return res.status(status).send(html);
  } catch (err) {
    // Graceful fallback: never crash real visitors if Supabase temporarily stalls
    try {
      const shell = await getAppShellHtml();
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      return res.status(200).send(shell);
    } catch {
      return res.status(502).send(`SEO render error: ${err?.message || 'unknown'}`);
    }
  }
}
