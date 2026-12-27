import { getCanonicalTeamKey } from '../src/utils/teamAlias.js';

export const SITE_ORIGIN = 'https://scrim.rykhor.my';
const SUPABASE_URL =
  process.env.VITE_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  'https://wfktlfhxqebvbwrjgmox.supabase.co';
const SUPABASE_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  'sb_publishable_mFQtmU1SN-adbcwzvCv0KQ__f-kmmGW';

const PLACEHOLDER_RE = /^(?:team|slot)\s*\d+$/i;
const DRIVE_ID_RE = /[?&]id=([a-zA-Z0-9_-]{15,60})|\/file\/d\/([a-zA-Z0-9_-]{15,60})/;

let cachedData = null;
let cachedAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

export function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function slugifyText(raw) {
  return String(raw ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function slugifyTeam(rawName) {
  const key = getCanonicalTeamKey(rawName) || String(rawName ?? '');
  return slugifyText(key) || slugifyText(rawName);
}

export function extractDriveFileId(url) {
  const m = String(url ?? '').match(DRIVE_ID_RE);
  return m ? (m[1] || m[2] || '') : '';
}

export function buildPosterProxyUrl(rawUrl, scrimTitle = 'scrim-result', scrimDate = '') {
  const cleanUrl = String(rawUrl ?? '').trim();
  if (!cleanUrl) return '';
  const driveId = extractDriveFileId(cleanUrl);
  if (driveId) {
    const label = slugifyText([scrimTitle, scrimDate].filter(Boolean).join(' ')) || 'result';
    return `${SITE_ORIGIN}/poster/${label}--${driveId}.jpg`;
  }
  return /^https:\/\//i.test(cleanUrl) ? cleanUrl : '';
}

export function safeJsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

async function fetchTable(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`Supabase REST ${res.status} on ${path}`);
  }
  return res.json();
}

export async function loadSeoDataset() {
  if (cachedData && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedData;
  }

  const [teamsRows, scrimsRows] = await Promise.all([
    fetchTable('teams?select=name,tag,logo_url&limit=2000'),
    fetchTable(
      'scrims?select=id,title,tier,date,event_type,event_category,host_name,logo_url,total_matches,matches&order=date.desc.nullslast&limit=1000'
    ),
  ]);

  const logoByKey = new Map();
  const tagByKey = new Map();
  for (const t of Array.isArray(teamsRows) ? teamsRows : []) {
    const name = String(t?.name || '').trim();
    if (!name) continue;
    const cKey = getCanonicalTeamKey(name) || name.toLowerCase();
    if (t.logo_url && /^https:\/\//i.test(t.logo_url)) logoByKey.set(cKey, t.logo_url);
    if (t.tag) tagByKey.set(cKey, String(t.tag).trim());
  }

  const teamsMap = new Map();
  const scrimsList = [];
  const scrimsById = new Map();

  for (const s of Array.isArray(scrimsRows) ? scrimsRows : []) {
    const sid = String(s?.id || '').trim();
    if (!sid) continue;
    const title = String(s?.title || sid).trim();
    const date = String(s?.date || '').trim();
    const tier = String(s?.tier || '').trim();
    const eventType = String(s?.event_type || 'Scrim').trim();
    const hostName = String(s?.host_name || 'SCRIMHUB').trim();
    const rawMatches = Array.isArray(s?.matches) ? s.matches : [];

    const scrimEntry = {
      id: sid,
      title,
      date,
      tier,
      eventType,
      hostName,
      logoUrl: s?.logo_url && /^https:\/\//i.test(s.logo_url) ? s.logo_url : '',
      matchCount: Number(s?.total_matches) || rawMatches.length || 1,
      matches: [],
      posters: [],
      topTeams: [],
    };

    const scrimTeamTotals = new Map();

    for (const m of rawMatches) {
      const matchNo = Number(m?.matchNo) || scrimEntry.matches.length + 1;
      const mapName = String(m?.map || '').trim();
      const rawPoster = String(m?.ocrPosterUrl || '').trim();
      const proxyPoster = buildPosterProxyUrl(rawPoster, `${title} ${mapName || `m${matchNo}`}`, date);
      const rawResults = Array.isArray(m?.results) ? m.results : [];

      if (proxyPoster) {
        scrimEntry.posters.push({
          matchNo,
          map: mapName,
          url: proxyPoster,
          driveId: extractDriveFileId(rawPoster),
          title: `${title}${mapName ? ` — ${mapName}` : ''} | Result SCRIMHUB`,
          caption: `Keputusan rasmi ${title} (${date || 'SCRIMHUB'})${mapName ? ` · ${mapName}` : ''} di scrim.rykhor.my`,
        });
      }

      const cleanRows = [];
      const participants = [];
      for (const r of rawResults) {
        const rawName = String(r?.teamName || r?.team || r?.name || '').trim();
        if (!rawName || PLACEHOLDER_RE.test(rawName)) continue;
        const cKey = getCanonicalTeamKey(rawName) || rawName.toLowerCase();
        const slug = slugifyText(cKey);
        if (!slug) continue;

        const pts = Number(r?.totalPts ?? r?.points) || 0;
        const kills = Number(r?.kills) || 0;
        const wwcd = Number(r?.wwcd) || 0;
        const placement = Number(r?.placement) || null;
        const tag = String(r?.tag || tagByKey.get(cKey) || '').trim();

        cleanRows.push({ name: rawName, slug, tag, placement, kills, wwcd, pts });
        participants.push({ name: rawName, slug });

        if (!teamsMap.has(slug)) {
          teamsMap.set(slug, {
            slug,
            canonicalKey: cKey,
            name: rawName,
            tag,
            logoUrl: logoByKey.get(cKey) || '',
            totalPts: 0,
            totalKills: 0,
            totalWwcd: 0,
            matchesCount: 0,
            eventsSet: new Set(),
            bestRank: null,
            lastDate: '',
            scrimResults: [],
            rivalsMap: new Map(),
          });
        }
        const t = teamsMap.get(slug);
        if (!t.logoUrl && logoByKey.get(cKey)) t.logoUrl = logoByKey.get(cKey);
        if (!t.tag && tag) t.tag = tag;
        // Prefer longer/cleaner uppercase display name when encountered
        if (rawName.length > t.name.length && t.name === t.name.toLowerCase()) {
          t.name = rawName;
        }
        t.totalPts += pts;
        t.totalKills += kills;
        t.totalWwcd += wwcd;
        t.matchesCount += 1;
        t.eventsSet.add(sid);
        if (placement && placement >= 1 && (t.bestRank === null || placement < t.bestRank)) {
          t.bestRank = placement;
        }
        if (date && date > t.lastDate) t.lastDate = date;
        t.scrimResults.push({
          scrimId: sid,
          title,
          date,
          tier,
          map: mapName,
          matchNo,
          placement,
          kills,
          wwcd,
          pts,
          posterUrl: proxyPoster,
        });

        const curAgg = scrimTeamTotals.get(slug) || { name: rawName, slug, tag, pts: 0, kills: 0, wwcd: 0, placement };
        curAgg.pts += pts;
        curAgg.kills += kills;
        curAgg.wwcd += wwcd;
        if (placement && (!curAgg.placement || placement < curAgg.placement)) curAgg.placement = placement;
        scrimTeamTotals.set(slug, curAgg);
      }

      // Connect top rival links (for Googlebot internal linking)
      const topRivals = participants.slice(0, 8);
      for (const p of topRivals) {
        const teamObj = teamsMap.get(p.slug);
        if (!teamObj) continue;
        for (const other of topRivals) {
          if (other.slug === p.slug) continue;
          const prev = teamObj.rivalsMap.get(other.slug) || { name: other.name, slug: other.slug, count: 0 };
          prev.count += 1;
          teamObj.rivalsMap.set(other.slug, prev);
        }
      }

      cleanRows.sort((a, b) => (a.placement || 999) - (b.placement || 999) || b.pts - a.pts);
      scrimEntry.matches.push({
        matchNo,
        map: mapName,
        posterUrl: proxyPoster,
        results: cleanRows,
      });
    }

    scrimEntry.topTeams = Array.from(scrimTeamTotals.values())
      .sort((a, b) => b.pts - a.pts || b.wwcd - a.wwcd || b.kills - a.kills)
      .slice(0, 24);
    scrimsList.push(scrimEntry);
    scrimsById.set(sid, scrimEntry);
  }

  // Finalize team rankings & sorted recent results
  const teamsList = Array.from(teamsMap.values()).map((t) => ({
    slug: t.slug,
    canonicalKey: t.canonicalKey,
    name: t.name,
    tag: t.tag,
    logoUrl: t.logoUrl,
    totalPts: t.totalPts,
    totalKills: t.totalKills,
    totalWwcd: t.totalWwcd,
    matchesCount: t.matchesCount,
    eventsCount: t.eventsSet.size,
    bestRank: t.bestRank,
    avgPts: t.matchesCount > 0 ? Number((t.totalPts / t.matchesCount).toFixed(1)) : 0,
    lastDate: t.lastDate,
    scrimResults: t.scrimResults
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.matchNo - a.matchNo)
      .slice(0, 30),
    rivals: Array.from(t.rivalsMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
  }));

  teamsList.sort((a, b) => b.totalPts - a.totalPts || b.totalWwcd - a.totalWwcd || b.totalKills - a.totalKills);
  teamsList.forEach((t, idx) => {
    t.globalRank = idx + 1;
  });

  const teamsBySlug = new Map(teamsList.map((t) => [t.slug, t]));

  cachedData = {
    generatedAt: new Date().toISOString(),
    teamsList,
    teamsBySlug,
    scrimsList,
    scrimsById,
  };
  cachedAt = Date.now();
  return cachedData;
}
