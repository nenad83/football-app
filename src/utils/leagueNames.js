// Shared canonical real-world league titles (Division 1 & Division 2) across eras.

function parseSeasonStartYear(season) {
  if (typeof season === 'number') return season;
  const match = String(season || '').match(/(\d{4})/);
  return match ? parseInt(match[1], 10) : 2000;
}

const D1_TITLE_GETTERS = {
  england: (yr) => (yr < 1992 ? 'First Division' : 'Premier League'),
  italy: () => 'Serie A',
  spain: () => 'La Liga',
  germany: () => 'Bundesliga',
  france: () => 'Ligue 1',
  netherlands: () => 'Eredivisie',
  portugal: () => 'Primeira Liga',
  scotland: () => 'Scottish Premier',
  belgium: (yr) => (yr >= 2009 ? 'Pro League' : 'First Division'),
  sweden: () => 'Allsvenskan',
  denmark: () => 'Superliga',
  russia: () => 'Russian Premier',
  ukraine: () => 'Ukrainian Premier',
  yugoslavia: () => 'Yugoslav First League',
  fr_yugoslavia: (yr) => (yr >= 2003 ? 'First League (SCG)' : 'First League'),
  serbia: () => 'Serbian SuperLiga',
  croatia: () => 'Prva HNL',
  ussr: () => 'Soviet Top League',
  argentina: () => 'Primera División',
  brazil: () => 'Brasileirão Série A',
  colombia: () => 'Categoría Primera A',
  usa: () => 'MLS',
  mexico: () => 'Liga MX'
};

const D2_TITLE_GETTERS = {
  england: (yr) => {
    if (yr < 1992) return 'Second Division';
    if (yr < 2004) return 'First Division';
    return 'Championship';
  },
  italy: () => 'Serie B',
  spain: () => 'Segunda División',
  germany: () => '2. Bundesliga',
  france: (yr) => (yr < 2002 ? 'Division 2' : 'Ligue 2')
};

export function getLeagueTitle(country, season, division = 1) {
  const key = String(country || '').toLowerCase();
  const yr = parseSeasonStartYear(season);
  const div = Number(division) || 1;

  if (div === 2 && D2_TITLE_GETTERS[key]) {
    return D2_TITLE_GETTERS[key](yr);
  }
  if (D1_TITLE_GETTERS[key]) {
    const base = D1_TITLE_GETTERS[key](yr);
    return div === 2 ? `${base} (Div 2)` : base;
  }
  if (!key) return 'League Office';
  const fallbackName = key
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
  return div === 2 ? `${fallbackName} Division 2` : `${fallbackName} League`;
}
