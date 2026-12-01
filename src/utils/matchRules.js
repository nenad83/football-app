/**
 * ==============================================================================
 * HISTORICAL BENCH SIZE & SUBSTITUTION RULES (matchRules.js)
 * ==============================================================================
 * Models authentic historical matchday bench sizes, substitution limits, and
 * stoppage windows across leagues, European cups, and International tournaments
 * (1984 - 2026).
 */

const INTL_CUP_PATTERN = /^(mex|ita|usa|fra|korjap|ger|rsa|bra|rus|qat|world|swe|eng|nld|por|aut|polukr|eur|chi|ecu|uru|bol|par|col|per|ven|arg|chl|cop)\d{2,4}$/i;

function resolveRuleYear(cupId, season) {
  const tryParse = (val) => {
    if (val === undefined || val === null) return null;
    const s = String(val).trim();
    const m4 = s.match(/\b(19\d{2}|20\d{2})\b/);
    if (m4) return parseInt(m4[1], 10);
    const m2 = s.match(/(\d{2})\b/);
    if (m2) {
      const n = parseInt(m2[1], 10);
      return n >= 70 ? 1900 + n : 2000 + n;
    }
    return null;
  };
  return tryParse(season) || tryParse(cupId) || 2001;
}

function isInternationalCup(cupId) {
  if (!cupId) return false;
  const s = String(cupId).trim().toLowerCase();
  return s === 'tournament' || INTL_CUP_PATTERN.test(s);
}

function isContinentalClubCup(cupId) {
  if (!cupId) return false;
  const s = String(cupId).trim().toLowerCase();
  return ['europe', 'cl', 'el', 'uefa', 'uecl', 'clib', 'csud', 'concacaf'].includes(s) ||
    /^(cl|uefa|uecl|clib|csud|concacaf)\d{2}$/i.test(s);
}

/**
 * Returns the maximum number of substitutes allowed on the matchday bench.
 *
 * Historical milestones:
 * - International Cups (WC / Euro / Copa America): Full remaining squad on bench (99).
 * - England: 1988-91 (2), 1992-95 (3), 1996-2007 (5 — incl. 2004/05), 2008-19 (7), 2020+ (9).
 * - Italy (Serie A): <=1994 (5), 1995-2011 (7), 2012-2021 (12), 2022+ (15).
 * - Spain (La Liga): <=1994 (5), 1995-2019 (7), 2020+ (12).
 * - Germany (Bundesliga): <=1994 (5), 1995-2018 (7), 2019+ (9).
 * - Brazil: <=1994 (5), 1995-2012 (7), 2013+ (12).
 * - Argentina / Colombia / Mexico: <=1994 (5), 1995-2019 (7), 2020+ (12).
 * - France / Netherlands / Portugal / Belgium / Scotland / Sweden / Denmark /
 *   Russia / Ukraine / Croatia / Serbia / Yugoslavia / USSR / USA:
 *   <=1994 (5), 1995-2019 (7), 2020+ (9).
 * - UEFA / Continental Club Cups: <=1994 (5), 1995-2019 (7), 2020+ (12).
 *
 * @param {string} cupId - The active league or cup identifier
 * @param {string|number} season - The current season string (e.g. "2004/05", "1995", "90")
 * @param {string} country - The country of the active league (e.g. "england", "italy")
 * @returns {number} Maximum number of substitutes allowed on the bench
 */
export const getSubstituteLimit = (cupId, season, country = '') => {
  const year = resolveRuleYear(cupId, season);
  const c = String(country || '').trim().toLowerCase();

  // International tournaments always put the full non-starting squad on the bench
  if (isInternationalCup(cupId)) {
    return 99;
  }

  // UEFA / Continental club competitions
  if (isContinentalClubCup(cupId)) {
    if (year <= 1994) return 5;
    if (year <= 2019) return 7;
    return 12;
  }

  // England (First Division / Premier League)
  if (c === 'england') {
    if (year <= 1991) return 2;
    if (year <= 1995) return 3;
    if (year <= 2007) return 5; // e.g. 2004/05 EPL: 5 on bench
    if (year <= 2019) return 7;
    return 9; // 2020/21 onwards: 9-man Premier League bench
  }

  // Italy (Serie A)
  if (c === 'italy') {
    if (year <= 1994) return 5;
    if (year <= 2011) return 7;
    if (year <= 2021) return 12; // Serie A 12-man bench from 2012/13
    return 15; // 2022/23 onwards
  }

  // Spain (La Liga)
  if (c === 'spain') {
    if (year <= 1994) return 5;
    if (year <= 2019) return 7;
    return 12;
  }

  // Germany (Bundesliga)
  if (c === 'germany') {
    if (year <= 1994) return 5;
    if (year <= 2018) return 7;
    return 9; // Expanded to 9 in 2019/20
  }

  // Brazil (Brasileirao)
  if (c === 'brazil') {
    if (year <= 1994) return 5;
    if (year <= 2012) return 7;
    return 12; // 12-man bench from 2013
  }

  // Argentina / Colombia / Mexico
  if (c === 'argentina' || c === 'colombia' || c === 'mexico') {
    if (year <= 1994) return 5;
    if (year <= 2019) return 7;
    return 12;
  }

  // All other leagues (France, Netherlands, Portugal, Belgium, Scotland, Sweden,
  // Denmark, Russia, Ukraine, Croatia, Serbia, Yugoslavia, USSR, USA, etc.)
  if (year <= 1994) return 5;
  if (year <= 2019) return 7;
  return 9;
};

/**
 * Returns the maximum number of substitutions allowed per team in a match.
 *
 * Historical milestones:
 * - <= 1993: 2 substitutions universally (FIFA 2-sub era).
 * - 1994: 3 in World Cup 1994 (2+1 GK), 2 in domestic leagues (3 starting 1995/96).
 * - 1995 - 2019: 3 substitutions universally.
 * - 2020 - 2021: 5 substitutions in Europe/Americas/Internationals, EXCEPT England (3).
 * - 2022+: 5 substitutions universally (including Premier League from 2022/23).
 *
 * @param {string} cupId - The active league or cup identifier
 * @param {string|number} season - The current season string
 * @param {string} country - The country of the active league (optional)
 * @returns {number} Maximum substitutions allowed
 */
export const getSubstitutionLimit = (cupId, season, country = '') => {
  const year = resolveRuleYear(cupId, season);
  const c = String(country || '').trim().toLowerCase();

  if (year <= 1993) {
    return 2;
  }
  if (year === 1994) {
    // FIFA World Cup 1994 allowed 2+1 (3); domestic leagues adopted 3 universally in 1995/96
    return isInternationalCup(cupId) ? 3 : 2;
  }
  if (year <= 2019) {
    return 3;
  }
  if (year === 2020 || year === 2021) {
    // Premier League famously stayed at 3 subs in 2020/21 & 2021/22 before adopting 5 in 2022/23
    if (c === 'england' && !isContinentalClubCup(cupId) && !isInternationalCup(cupId)) {
      return 3;
    }
    return 5;
  }
  return 5;
};

/**
 * Returns the maximum number of active-play stoppage windows allowed for substitutions.
 * Limited to 3 stoppage windows whenever the 5-substitution rule is active (halftime doesn't count).
 *
 * @param {string} cupId - The active league or cup identifier
 * @param {string|number} season - The current season string
 * @param {string} country - The country of the active league (optional)
 * @returns {number} Maximum stoppage windows (3 in 5-sub era, 99 otherwise)
 */
export const getStoppageLimit = (cupId, season, country = '') => {
  const maxSubs = getSubstitutionLimit(cupId, season, country);
  return maxSubs >= 5 ? 3 : 99;
};
