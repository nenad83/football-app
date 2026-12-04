/**
 * seasonCalendarEngine.js
 *
 * Event-Driven Real Calendar Engine for Football Manager-style career flow.
 * Layers real YYYY-MM-DD match dates onto the existing `calendar[]` array using
 * 3 regional templates (European Aug-May, Calendar-Year Mar-Nov, Apertura/Clausura)
 * and era-authentic matchday distributions:
 *  - Classic Era (< 2012): Weekend matches on Saturday (~68%) & Sunday (~32%)
 *  - Modern Era (>= 2012): Friday (~10%), Saturday (~50%), Sunday (~30%), Monday (~10%)
 *  - European Cups: CL/Libertadores on Tue/Wed; UEFA/Europa/UECL/Sudamericana on Thu
 *  - Pre-Match Press Conference = matchDate - 1 day (e.g. Saturday for a Sunday match)
 *  - Post-Match Press Conference = matchDate + 1 day (e.g. Monday for a Sunday match)
 */

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const CALENDAR_YEAR_COUNTRIES = new Set([
  'brazil', 'sweden', 'usa', 'mls', 'ussr', 'norway', 'finland', 'ireland', 'japan', 'china'
]);

const APERTURA_CLAUSURA_COUNTRIES = new Set([
  'argentina', 'colombia', 'mexico'
]);

const WINTER_BREAK_COUNTRIES = new Set([
  'germany', 'france', 'netherlands', 'belgium', 'austria', 'switzerland', 'russia', 'ukraine', 'yugoslavia', 'croatia', 'serbia'
]);

function hashString(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

export function parseIsoDate(isoStr) {
  if (!isoStr || typeof isoStr !== 'string') return new Date(Date.UTC(2004, 7, 14));
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(Date.UTC(y || 2004, (m || 8) - 1, d || 14));
}

export function toIsoDate(dateObj) {
  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysIso(isoStr, days) {
  const dt = parseIsoDate(isoStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return toIsoDate(dt);
}

export function diffDaysIso(isoA, isoB) {
  const a = parseIsoDate(isoA);
  const b = parseIsoDate(isoB);
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

export function getDayOfWeekIndex(isoStr) {
  return parseIsoDate(isoStr).getUTCDay(); // 0=Sun, 1=Mon, ..., 5=Fri, 6=Sat
}

export function formatCalendarDate(isoStr, includeYear = true) {
  if (!isoStr) return '';
  const dt = parseIsoDate(isoStr);
  const dow = DAY_SHORT[dt.getUTCDay()];
  const day = dt.getUTCDate();
  const mon = MONTH_SHORT[dt.getUTCMonth()];
  const yr = dt.getUTCFullYear();
  return includeYear ? `${dow} ${day} ${mon} ${yr}` : `${dow} ${day} ${mon}`;
}

export function formatShortCalendarDate(isoStr) {
  if (!isoStr) return '';
  const dt = parseIsoDate(isoStr);
  return `${DAY_SHORT[dt.getUTCDay()]} ${dt.getUTCDate()} ${MONTH_SHORT[dt.getUTCMonth()]}`;
}

/**
 * Finds the nearest date >= minIso matching targetDayOfWeek (0=Sun..6=Sat).
 */
function alignToWeekday(baseIso, targetDow, minIso = null) {
  const dt = parseIsoDate(baseIso);
  const currDow = dt.getUTCDay();
  let delta = targetDow - currDow;
  // Prefer snapping to the same weekend (Fri/Sat/Sun/Mon around Saturday)
  if (delta < -2) delta += 7;
  if (delta > 4) delta -= 7;
  dt.setUTCDate(dt.getUTCDate() + delta);
  let candidate = toIsoDate(dt);

  if (minIso) {
    while (candidate < minIso) {
      candidate = addDaysIso(candidate, 7);
    }
  }
  return candidate;
}

/**
 * Picks an era-authentic weekend/league weekday (0=Sun, 1=Mon, 5=Fri, 6=Sat).
 */
function pickLeagueMatchWeekday(seedKey, isModernEra) {
  const r = hashString(seedKey);
  if (isModernEra) {
    // New Era (>= 2012): Fri 10%, Sat 50%, Sun 30%, Mon 10%
    if (r < 0.10) return 5; // Friday night
    if (r < 0.60) return 6; // Saturday
    if (r < 0.90) return 0; // Sunday
    return 1;               // Monday night
  }
  // Classic Era (< 2012): Sat 68%, Sun 32%
  return r < 0.68 ? 6 : 0;
}

/**
 * Picks European / Continental midweek day:
 * - CL / Libertadores / CONCACAF: Tuesday (2) or Wednesday (3)
 * - UEFA / Europa / UECL / Sudamericana: Thursday (4)
 */
function pickContinentalWeekday(europeanCup, seedKey) {
  const c = String(europeanCup || '').toLowerCase();
  if (c === 'uefa' || c === 'uecl' || c === 'csud' || c === 'europa') {
    return 4; // Thursday
  }
  return hashString(seedKey) < 0.5 ? 2 : 3; // Tuesday or Wednesday
}

/**
 * Detects season start year & regional schedule window.
 */
function getSeasonWindow(season = '2004/05', country = 'england', region = 'europe') {
  const seasonStr = String(season || '2004/05');
  const yearMatch = seasonStr.match(/\d{4}/);
  const startYear = yearMatch ? parseInt(yearMatch[0], 10) : 2004;
  const isSplitSeason = seasonStr.includes('/');
  const c = String(country || '').toLowerCase();

  const isCalendarYear =
    !isSplitSeason ||
    CALENDAR_YEAR_COUNTRIES.has(c) ||
    (region === 'north_america' && c !== 'mexico');

  if (isCalendarYear) {
    return {
      template: 'calendar_year',
      startYear,
      startIso: `${startYear}-03-08`,
      endIso: `${startYear}-11-28`,
      hasWinterBreak: false,
      isModernEra: startYear >= 2012
    };
  }

  if (APERTURA_CLAUSURA_COUNTRIES.has(c)) {
    return {
      template: 'apertura_clausura',
      startYear,
      startIso: `${startYear}-08-09`,
      endIso: `${startYear + 1}-05-24`,
      hasWinterBreak: true, // Mid-Dec to late-Jan inter-torneo break
      breakStart: `${startYear}-12-16`,
      breakEnd: `${startYear + 1}-01-24`,
      isModernEra: startYear >= 2012
    };
  }

  const hasWinterBreak = WINTER_BREAK_COUNTRIES.has(c);
  return {
    template: 'european',
    startYear,
    startIso: `${startYear}-08-14`,
    endIso: `${startYear + 1}-05-22`,
    hasWinterBreak,
    breakStart: hasWinterBreak ? `${startYear}-12-22` : null,
    breakEnd: hasWinterBreak ? `${startYear + 1}-01-12` : null,
    isModernEra: startYear >= 2012
  };
}

/**
 * Assigns real YYYY-MM-DD dates (`matchDate`, `preMatchDate`, `postMatchDate`, `dayOfWeek`)
 * to every event in a season's `calendar[]` array without mutating the original entries.
 */
export function assignDatesToSeasonCalendar({
  calendar = [],
  season = '2004/05',
  country = 'england',
  region = 'europe',
  europeanCup = null
}) {
  if (!Array.isArray(calendar) || calendar.length === 0) return [];

  const win = getSeasonWindow(season, country, region);
  const totalDays = Math.max(120, diffDaysIso(win.startIso, win.endIso));

  // Count primary weekend anchors (league + domestic cup) to space them smoothly across the season
  const weekendEventsCount = Math.max(
    1,
    calendar.filter(e => e && e.type !== 'europe' && e.type !== 'europe_qualifier').length
  );

  let lastAssignedIso = null;
  let lastWeekendIso = null;
  let lastWasThursdayEuro = false;
  let weekendIdx = 0;

  return calendar.map((ev, idx) => {
    if (!ev) return ev;
    const seed = `${season}_${country}_${idx}_${ev.type}_${ev.index || ev.matchday || ev.stage || ''}`;
    const isEuro = ev.type === 'europe' || ev.type === 'europe_qualifier';
    const isDomCup = ev.type === 'domestic_cup' || ev.isDomesticCup;
    const isPlayoff = ev.type === 'league_playoff' || ev.isLeaguePlayoff;

    let matchDate;
    const minAllowedIso = lastAssignedIso ? addDaysIso(lastAssignedIso, 3) : win.startIso;

    if (isEuro) {
      // Continental match slots cleanly into midweek (Tue/Wed or Thu) after the previous fixture
      const targetDow = pickContinentalWeekday(europeanCup, seed);
      const baseIso = lastAssignedIso ? addDaysIso(lastAssignedIso, 3) : win.startIso;
      matchDate = alignToWeekday(baseIso, targetDow, minAllowedIso);
      lastWasThursdayEuro = getDayOfWeekIndex(matchDate) === 4;
    } else {
      // League or Domestic Cup match spaced smoothly across the season window
      const progress = weekendEventsCount > 1 ? weekendIdx / (weekendEventsCount - 1) : 0;
      const targetDaysOffset = Math.round(progress * totalDays);
      let idealIso = addDaysIso(win.startIso, targetDaysOffset);

      // Push past winter break if the league observes one
      if (win.hasWinterBreak && win.breakStart && win.breakEnd && idealIso >= win.breakStart && idealIso < win.breakEnd) {
        idealIso = win.breakEnd;
      }

      if (idealIso < minAllowedIso) {
        idealIso = minAllowedIso;
      }

      // Snap to era-authentic weekend/league weekday (Sat/Sun classic; Fri/Sat/Sun/Mon modern).
      // Only use a midweek Wednesday league slot when genuinely compressed (< 5 days since last weekend match)
      // and NOT right after a midweek European match!
      const daysSinceLastWeekend = lastWeekendIso ? diffDaysIso(lastWeekendIso, idealIso) : 7;
      let targetDow;
      if (isDomCup || isPlayoff) {
        targetDow = hashString(seed) < 0.65 ? 6 : 0; // Sat or Sun cup/playoff tie
      } else if (lastWasThursdayEuro) {
        // Real football rule: Thursday UEFA/Europa League teams play Sunday (or Monday in modern era)!
        targetDow = (win.isModernEra && hashString(seed) < 0.25) ? 1 : 0;
      } else if (!lastAssignedIso || daysSinceLastWeekend >= 5 || (lastWeekendIso && lastAssignedIso !== lastWeekendIso)) {
        targetDow = pickLeagueMatchWeekday(seed, win.isModernEra);
      } else {
        targetDow = 3; // Genuine compressed midweek Wednesday league round
      }

      matchDate = alignToWeekday(idealIso, targetDow, minAllowedIso);
      lastWeekendIso = matchDate;
      lastWasThursdayEuro = false;
      weekendIdx += 1;
    }

    // Never allow a match to jump backwards or sit fewer than 3 days after previous match
    if (lastAssignedIso && diffDaysIso(lastAssignedIso, matchDate) < 3) {
      matchDate = addDaysIso(lastAssignedIso, 3);
      if (!isEuro) lastWeekendIso = matchDate;
    }

    lastAssignedIso = matchDate;
    const preMatchDate = addDaysIso(matchDate, -1);
    const postMatchDate = addDaysIso(matchDate, 1);
    const dayOfWeek = DAY_SHORT[getDayOfWeekIndex(matchDate)];

    return {
      ...ev,
      matchDate,
      preMatchDate,
      postMatchDate,
      dayOfWeek
    };
  });
}

/**
 * Checks if a calendar date falls inside an active European/regional transfer window.
 */
export function getTransferWindowStatus(isoDate, country = 'england', region = 'europe') {
  if (!isoDate) return { open: true, label: 'OPEN' };
  const dt = parseIsoDate(isoDate);
  const month = dt.getUTCMonth() + 1; // 1..12
  const c = String(country || '').toLowerCase();

  if (CALENDAR_YEAR_COUNTRIES.has(c) || (region === 'north_america' && c !== 'mexico')) {
    if (month <= 3) return { open: true, label: 'PRE-SEASON WINDOW' };
    if (month === 7 || month === 8) return { open: true, label: 'MID-SEASON WINDOW' };
    return { open: false, label: 'WINDOW CLOSED' };
  }

  if (month === 7 || month === 8) return { open: true, label: 'SUMMER WINDOW' };
  if (month === 1) return { open: true, label: 'JANUARY WINDOW' };
  return { open: false, label: 'WINDOW CLOSED' };
}

/**
 * Computes the live calendar display state for LeagueDashboard based on
 * `calendar`, `calendarIndex`, and `calendarPhase` ('season_launch' | 'post_match' | 'pre_match' | 'matchday').
 */
export function resolveActiveCalendarView(leagueState) {
  if (!leagueState) return null;
  const cal = Array.isArray(leagueState.calendar) ? leagueState.calendar : [];
  const calIdx = leagueState.calendarIndex || 0;
  const isSeasonOver = cal.length > 0 ? calIdx >= cal.length : false;
  const phase = leagueState.calendarPhase || (calIdx === 0 ? 'season_launch' : 'pre_match');

  const currEv = cal[calIdx] || null;
  const prevEv = calIdx > 0 ? cal[calIdx - 1] : null;

  let activeIso = null;
  let phaseLabel = 'MATCHDAY';
  let phaseColor = '#00ff64';
  let phaseIcon = '⚽';

  if (isSeasonOver) {
    activeIso = prevEv?.postMatchDate || prevEv?.matchDate || `${(leagueState.season || '2004').slice(0, 4)}-05-25`;
    phaseLabel = 'END OF SEASON';
    phaseColor = '#ffd700';
    phaseIcon = '🏆';
  } else if (phase === 'season_launch' && currEv?.matchDate) {
    activeIso = addDaysIso(currEv.matchDate, -4);
    phaseLabel = 'SEASON LAUNCH';
    phaseColor = '#38bdf8';
    phaseIcon = '🎙️';
  } else if (phase === 'post_match' && prevEv?.postMatchDate) {
    activeIso = prevEv.postMatchDate;
    phaseLabel = 'POST-MATCH DAY';
    phaseColor = '#ff9800';
    phaseIcon = '🎙️';
  } else if (phase === 'pre_match' && currEv?.preMatchDate) {
    activeIso = currEv.preMatchDate;
    phaseLabel = 'PRE-MATCH DAY';
    phaseColor = '#00e5ff';
    phaseIcon = '🧠';
  } else if (currEv?.matchDate) {
    activeIso = currEv.matchDate;
    phaseLabel = 'MATCHDAY';
    phaseColor = '#00ff64';
    phaseIcon = '⚽';
  }

  const nextMatchIso = currEv?.matchDate || null;
  const daysUntilMatch = (activeIso && nextMatchIso) ? Math.max(0, diffDaysIso(activeIso, nextMatchIso)) : 0;
  const transferWin = getTransferWindowStatus(activeIso, leagueState.country, leagueState.region);

  const upcomingEvents = cal.slice(calIdx, calIdx + 4).map((ev, offset) => ({
    ...ev,
    calOffset: offset,
    formattedDate: formatShortCalendarDate(ev.matchDate)
  }));

  return {
    activeIso,
    formattedDate: formatCalendarDate(activeIso, true),
    shortDate: formatShortCalendarDate(activeIso),
    phase,
    phaseLabel,
    phaseColor,
    phaseIcon,
    nextMatchIso,
    nextMatchFormatted: formatShortCalendarDate(nextMatchIso),
    nextMatchDayOfWeek: currEv?.dayOfWeek || '',
    daysUntilMatch,
    transferWindow: transferWin,
    upcomingEvents,
    isSeasonOver
  };
}
