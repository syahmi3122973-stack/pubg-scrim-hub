// Offline crisp vector country flags (viewBox 24x16) shared by Sheets UI & Canvas 2D Side Ranking.
// Avoids Windows Segoe UI Emoji rendering regional indicator flags as plain "MY"/"ID" letters.

const FLAG_SVG_BODY = {
  MAS: `<rect width="24" height="16" fill="#fff"/><path d="M0 0h24v1.15H0zm0 2.3h24v1.15H0zm0 2.3h24v1.15H0zm0 2.3h24v1.15H0zm0 2.3h24v1.15H0zm0 2.3h24v1.15H0zm0 2.3h24v1.15H0z" fill="#CC0001"/><rect width="12" height="8.05" fill="#010066"/><circle cx="4.8" cy="4" r="2.55" fill="#FFCC00"/><circle cx="5.65" cy="4" r="2.05" fill="#010066"/><circle cx="8.3" cy="4" r="1.45" fill="#FFCC00"/>`,
  INA: `<rect width="24" height="8" fill="#CE1126"/><rect y="8" width="24" height="8" fill="#fff"/>`,
  THA: `<rect width="24" height="16" fill="#A51931"/><rect y="2.67" width="24" height="10.66" fill="#F4F5F8"/><rect y="5.33" width="24" height="5.34" fill="#2D2A4A"/>`,
  SGP: `<rect width="24" height="8" fill="#EF3340"/><rect y="8" width="24" height="8" fill="#fff"/><circle cx="5.2" cy="4" r="2.4" fill="#fff"/><circle cx="6.2" cy="4" r="2" fill="#EF3340"/><g fill="#fff"><circle cx="7.4" cy="2.6" r=".42"/><circle cx="8.6" cy="3.5" r=".42"/><circle cx="8.15" cy="4.95" r=".42"/><circle cx="6.65" cy="4.95" r=".42"/><circle cx="6.2" cy="3.5" r=".42"/></g>`,
  PHL: `<rect width="24" height="8" fill="#0038A8"/><rect y="8" width="24" height="8" fill="#CE1126"/><polygon points="0,0 11,8 0,16" fill="#fff"/><circle cx="3.8" cy="8" r="1.65" fill="#FCD116"/><circle cx="1.3" cy="2.2" r=".55" fill="#FCD116"/><circle cx="1.3" cy="13.8" r=".55" fill="#FCD116"/><circle cx="8.7" cy="8" r=".55" fill="#FCD116"/>`,
  VIE: `<rect width="24" height="16" fill="#DA251D"/><polygon points="12,3.4 13.3,7.3 17.4,7.3 14.1,9.7 15.3,13.6 12,11.2 8.7,13.6 9.9,9.7 6.6,7.3 10.7,7.3" fill="#FF0"/>`,
  CAM: `<rect width="24" height="16" fill="#032EA1"/><rect y="4" width="24" height="8" fill="#E00025"/><path d="M7.5 11v-1.2h1.1V8.1l.8-.7.8.7v1.1h.8V7.4l1-1.3 1 1.3v1.8h.8V8.1l.8-.7.8.7v1.7h1.1V11z" fill="#fff"/>`,
  BRU: `<rect width="24" height="16" fill="#F7E017"/><polygon points="0,3.2 24,10.2 24,13 0,6" fill="#fff"/><polygon points="0,6 24,13 24,15.6 0,8.6" fill="#111"/><circle cx="12" cy="8.2" r="2.7" fill="#CF1126"/>`,
  MYA: `<rect width="24" height="5.33" fill="#FECB00"/><rect y="5.33" width="24" height="5.34" fill="#34B233"/><rect y="10.67" width="24" height="5.33" fill="#EA2839"/><polygon points="12,3.6 13.1,7 16.7,7 13.8,9.1 14.9,12.5 12,10.4 9.1,12.5 10.2,9.1 7.3,7 10.9,7" fill="#fff"/>`,
  LAO: `<rect width="24" height="16" fill="#CE1126"/><rect y="4" width="24" height="8" fill="#002868"/><circle cx="12" cy="8" r="2.8" fill="#fff"/>`,
  TUR: `<rect width="24" height="16" fill="#E30A17"/><circle cx="9.6" cy="8" r="4" fill="#fff"/><circle cx="10.7" cy="8" r="3.2" fill="#E30A17"/><polygon points="15.3,8 16.3,8.35 15.7,7.5 16.3,6.65 15.3,7 14.8,6.1 14.8,7.15 13.8,7.5 14.8,7.85 14.8,8.9" fill="#fff" transform="translate(-0.2 0.5) scale(1.05)"/>`,
  UZB: `<rect width="24" height="5" fill="#1EB53A"/><rect width="24" height="5" fill="#0099B5"/><rect y="5" width="24" height="6" fill="#fff"/><rect y="5" width="24" height="0.7" fill="#CE1126"/><rect y="10.3" width="24" height="0.7" fill="#CE1126"/><rect y="11" width="24" height="5" fill="#1EB53A"/><circle cx="4.2" cy="2.5" r="1.45" fill="#fff"/><circle cx="4.75" cy="2.5" r="1.15" fill="#0099B5"/>`,
  KAZ: `<rect width="24" height="16" fill="#00AFCA"/><rect x="1.6" width="1.4" height="16" fill="#FEC50C" opacity=".9"/><circle cx="12.5" cy="7.8" r="2.8" fill="#FEC50C"/>`,
  CHN: `<rect width="24" height="16" fill="#DE2910"/><polygon points="4.8,2.2 5.6,4.5 8,4.5 6.1,5.9 6.8,8.2 4.8,6.8 2.8,8.2 3.5,5.9 1.6,4.5 4,4.5" fill="#FFDE00"/><g fill="#FFDE00"><circle cx="9.2" cy="2.1" r=".55"/><circle cx="10.7" cy="3.6" r=".55"/><circle cx="10.7" cy="5.7" r=".55"/><circle cx="9.2" cy="7.2" r=".55"/></g>`,
  KOR: `<rect width="24" height="16" fill="#fff"/><path d="M12 4.5a3.5 3.5 0 0 1 0 7z" fill="#CD2E3A"/><path d="M12 4.5a3.5 3.5 0 0 0 0 7z" fill="#0047A0"/><circle cx="12" cy="6.25" r="1.75" fill="#CD2E3A"/><circle cx="12" cy="9.75" r="1.75" fill="#0047A0"/><g fill="#111"><rect x="4.2" y="2.8" width="2.8" height=".65" transform="rotate(-33 5.6 3.1)"/><rect x="17" y="2.8" width="2.8" height=".65" transform="rotate(33 18.4 3.1)"/><rect x="4.2" y="12.4" width="2.8" height=".65" transform="rotate(33 5.6 12.7)"/><rect x="17" y="12.4" width="2.8" height=".65" transform="rotate(-33 18.4 12.7)"/></g>`,
  JPN: `<rect width="24" height="16" fill="#fff"/><circle cx="12" cy="8" r="4.5" fill="#BC002D"/>`,
  IND: `<rect width="24" height="5.33" fill="#FF9933"/><rect y="5.33" width="24" height="5.34" fill="#fff"/><rect y="10.67" width="24" height="5.33" fill="#138808"/><circle cx="12" cy="8" r="2.05" fill="none" stroke="#000080" stroke-width=".65"/>`,
  PAK: `<rect width="24" height="16" fill="#01411C"/><rect width="6.2" height="16" fill="#fff"/><circle cx="15" cy="8" r="3.9" fill="#fff"/><circle cx="16.1" cy="7.2" r="3.2" fill="#01411C"/><polygon points="17.8,5.6 18.3,6.9 19.6,6.9 18.5,7.7 18.9,8.9 17.8,8.1 16.7,8.9 17.1,7.7 16,6.9 17.3,6.9" fill="#fff"/>`,
  UAE: `<rect width="24" height="5.33" fill="#00732F"/><rect y="5.33" width="24" height="5.34" fill="#fff"/><rect y="10.67" width="24" height="5.33" fill="#000"/><rect width="6.2" height="16" fill="#FF0000"/>`,
  KSA: `<rect width="24" height="16" fill="#006C35"/><rect x="6" y="6.1" width="12" height="2" rx=".7" fill="#fff"/><rect x="7.5" y="9.8" width="9" height=".95" fill="#fff"/>`,
  BRA: `<rect width="24" height="16" fill="#009739"/><polygon points="12,2.1 21.4,8 12,13.9 2.6,8" fill="#FEDD00"/><circle cx="12" cy="8" r="3.4" fill="#012169"/><path d="M8.9 7.6c2.1-.6 4.4-.2 6.2 1" fill="none" stroke="#fff" stroke-width=".8"/>`,
  RUS: `<rect width="24" height="5.33" fill="#fff"/><rect y="5.33" width="24" height="5.34" fill="#0039A6"/><rect y="10.67" width="24" height="5.33" fill="#D52B1E"/>`,
  UKR: `<rect width="24" height="8" fill="#0057B7"/><rect y="8" width="24" height="8" fill="#FFD700"/>`,
  USA: `<rect width="24" height="16" fill="#fff"/><path d="M0 0h24v1.23H0zm0 2.46h24v1.23H0zm0 2.46h24v1.23H0zm0 2.46h24v1.23H0zm0 2.46h24v1.23H0zm0 2.46h24v1.23H0zm0 2.47h24V16H0z" fill="#B22234"/><rect width="10.5" height="8.6" fill="#3C3B6E"/><g fill="#fff"><circle cx="2" cy="2" r=".55"/><circle cx="4.6" cy="2" r=".55"/><circle cx="7.2" cy="2" r=".55"/><circle cx="3.3" cy="4.3" r=".55"/><circle cx="5.9" cy="4.3" r=".55"/><circle cx="8.5" cy="4.3" r=".55"/><circle cx="2" cy="6.6" r=".55"/><circle cx="4.6" cy="6.6" r=".55"/><circle cx="7.2" cy="6.6" r=".55"/></g>`,
  MGL: `<rect width="24" height="16" fill="#C4272F"/><rect x="8" width="8" height="16" fill="#015197"/><circle cx="4" cy="7.5" r="1.45" fill="#F9CF02"/><rect x="2.9" y="9.4" width="2.2" height="3.2" fill="#F9CF02"/>`,
  NEP: `<rect width="24" height="16" fill="#003893"/><polygon points="2,1.2 14,7.8 7,7.8 15,14.8 2,14.8" fill="#DC143C"/><circle cx="5.4" cy="11.6" r="1.4" fill="#fff"/><circle cx="5.4" cy="5.8" r="1.05" fill="#fff"/>`,
  BAN: `<rect width="24" height="16" fill="#006A4E"/><circle cx="10.5" cy="8" r="4.1" fill="#F42A41"/>`,
  TPE: `<rect width="24" height="16" fill="#FE0000"/><rect width="12" height="8" fill="#000095"/><circle cx="6" cy="4" r="2.1" fill="#fff"/>`,
  HKG: `<rect width="24" height="16" fill="#DE2910"/><g fill="#fff"><circle cx="12" cy="5.5" r="1.45"/><circle cx="14.4" cy="7.2" r="1.45"/><circle cx="13.5" cy="10" r="1.45"/><circle cx="10.5" cy="10" r="1.45"/><circle cx="9.6" cy="7.2" r="1.45"/></g><circle cx="12" cy="8" r=".75" fill="#DE2910"/>`,
  MEX: `<rect width="8" height="16" fill="#006847"/><rect x="8" width="8" height="16" fill="#fff"/><rect x="16" width="8" height="16" fill="#CE1126"/><circle cx="12" cy="8" r="1.8" fill="#8B5A2B"/>`,
  EU: `<rect width="24" height="16" fill="#003399"/><g fill="#FFCC00"><circle cx="12" cy="3.5" r=".6"/><circle cx="15.2" cy="4.8" r=".6"/><circle cx="16.5" cy="8" r=".6"/><circle cx="15.2" cy="11.2" r=".6"/><circle cx="12" cy="12.5" r=".6"/><circle cx="8.8" cy="11.2" r=".6"/><circle cx="7.5" cy="8" r=".6"/><circle cx="8.8" cy="4.8" r=".6"/></g>`,
  INT: `<rect width="24" height="16" fill="#0F172A"/><circle cx="12" cy="8" r="5" fill="none" stroke="#38BDF8" stroke-width="1"/><ellipse cx="12" cy="8" rx="2.3" ry="5" fill="none" stroke="#38BDF8" stroke-width=".9"/><line x1="7" y1="8" x2="17" y2="8" stroke="#38BDF8" stroke-width=".9"/>`,
};

export const COUNTRY_FLAG_PRESETS = [
  { code: 'MAS', flag: '🇲🇾', label: 'Malaysia' },
  { code: 'INA', flag: '🇮🇩', label: 'Indonesia' },
  { code: 'THA', flag: '🇹🇭', label: 'Thailand' },
  { code: 'SGP', flag: '🇸🇬', label: 'Singapore' },
  { code: 'PHL', flag: '🇵🇭', label: 'Philippines' },
  { code: 'VIE', flag: '🇻🇳', label: 'Vietnam' },
  { code: 'CAM', flag: '🇰🇭', label: 'Cambodia' },
  { code: 'BRU', flag: '🇧🇳', label: 'Brunei' },
  { code: 'MYA', flag: '🇲🇲', label: 'Myanmar' },
  { code: 'LAO', flag: '🇱🇦', label: 'Laos' },
  { code: 'TUR', flag: '🇹🇷', label: 'Turkey' },
  { code: 'UZB', flag: '🇺🇿', label: 'Uzbekistan' },
  { code: 'KAZ', flag: '🇰🇿', label: 'Kazakhstan' },
  { code: 'CHN', flag: '🇨🇳', label: 'China' },
  { code: 'KOR', flag: '🇰🇷', label: 'South Korea' },
  { code: 'JPN', flag: '🇯🇵', label: 'Japan' },
  { code: 'IND', flag: '🇮🇳', label: 'India' },
  { code: 'PAK', flag: '🇵🇰', label: 'Pakistan' },
  { code: 'UAE', flag: '🇦🇪', label: 'UAE' },
  { code: 'KSA', flag: '🇸🇦', label: 'Saudi Arabia' },
  { code: 'BRA', flag: '🇧🇷', label: 'Brazil' },
  { code: 'RUS', flag: '🇷🇺', label: 'Russia' },
  { code: 'UKR', flag: '🇺🇦', label: 'Ukraine' },
  { code: 'USA', flag: '🇺🇸', label: 'USA' },
  { code: 'MGL', flag: '🇲🇳', label: 'Mongolia' },
  { code: 'NEP', flag: '🇳🇵', label: 'Nepal' },
  { code: 'BAN', flag: '🇧🇩', label: 'Bangladesh' },
  { code: 'TPE', flag: '🇹🇼', label: 'Chinese Taipei' },
  { code: 'HKG', flag: '🇭🇰', label: 'Hong Kong' },
  { code: 'MEX', flag: '🇲🇽', label: 'Mexico' },
  { code: 'EU', flag: '🇪🇺', label: 'Europe' },
  { code: 'INT', flag: '🌍', label: 'International' },
];

const dataUrlCache = new Map();

export function getCountryFlagDataUrl(code = '', emoji = '') {
  const cleanCode = String(code || '').trim().toUpperCase();
  const resolvedCode =
    FLAG_SVG_BODY[cleanCode]
      ? cleanCode
      : COUNTRY_FLAG_PRESETS.find((p) => p.flag === String(emoji || '').trim())?.code || '';
  if (!resolvedCode || !FLAG_SVG_BODY[resolvedCode]) return '';
  const cached = dataUrlCache.get(resolvedCode);
  if (cached) return cached;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="16" viewBox="0 0 24 16" shape-rendering="geometricPrecision">${FLAG_SVG_BODY[resolvedCode]}</svg>`;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  dataUrlCache.set(resolvedCode, url);
  return url;
}
