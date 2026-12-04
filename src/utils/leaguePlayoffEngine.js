// src/utils/leaguePlayoffEngine.js
// Unified Era-Aware Domestic Playoffs / Knockout Engine
// Supports:
//  - USA (MLS, 1996-2026): 8 -> 10 -> 12 -> 14 -> 16 teams across historical eras + Supporters' Shield
//  - Mexico (Liga MX, 1988-2026): Liguilla (1988-95 single season 8-team; 1996-2019 Ap/Cl 8-team; 2020-26 Ap/Cl 10-team Play-In)
//  - Argentina (Primera División, 2025-2026): 16-team Apertura & Clausura single-leg Playoffs
//  - Brazil (Brasileirão Série A, 1988-2002): 8-team Mata-Mata Playoffs (2003+ pure points league)

export const PLAYOFF_STAGE_NAMES = {
  play_in: 'Play-In Round',
  wild_card: 'Wild Card Round',
  knockout_round: 'Knockout Round',
  round_1: 'Round 1',
  round_of_16: 'Round of 16',
  quarter_finals: 'Quarter-Finals',
  semi_finals: 'Semi-Finals',
  final: 'Championship Final'
};

export function parseSeasonStartYear(season) {
  if (typeof season === 'number') return season;
  const m = String(season || '').match(/(\d{4})/);
  return m ? parseInt(m[1], 10) : 2000;
}

/**
 * Determines whether a league/season runs split Apertura & Clausura tournaments.
 * Historically Mexico switched from a long season to short tournaments (Invierno/Verano -> Ap/Cl) in 1996.
 */
export function isAperturaClausuraSeason(country, season) {
  const c = String(country || '').toLowerCase();
  const yr = parseSeasonStartYear(season);
  if (c === 'argentina' || c === 'colombia') return true;
  if (c === 'mexico') return yr >= 1996;
  return false;
}

/**
 * Returns the era-accurate playoff configuration for a given country/season/team count,
 * or null if that country/season decides its champion purely by league table.
 */
export function getLeaguePlayoffConfig(country, season, teamsCount = 20) {
  const c = String(country || '').toLowerCase();
  const yr = parseSeasonStartYear(season);
  const count = Math.max(4, Number(teamsCount) || 20);

  if (c === 'usa') {
    let qualifiersCount = 8;
    let byeCount = 0;
    let stages = ['quarter_finals', 'semi_finals', 'final'];
    let eraLabel = '1996–2010 (8-Team MLS Cup Playoffs)';

    if (yr >= 2023 && count >= 16) {
      qualifiersCount = 16;
      byeCount = 0;
      stages = ['round_of_16', 'quarter_finals', 'semi_finals', 'final'];
      eraLabel = '2023–2026 (16-Team MLS Cup Playoffs)';
    } else if (yr >= 2019 && count >= 14) {
      qualifiersCount = 14;
      byeCount = 2;
      stages = ['round_1', 'quarter_finals', 'semi_finals', 'final'];
      eraLabel = '2019–2022 (14-Team Playoffs, Top 2 Bye)';
    } else if (yr >= 2015 && count >= 12) {
      qualifiersCount = 12;
      byeCount = 4;
      stages = ['knockout_round', 'quarter_finals', 'semi_finals', 'final'];
      eraLabel = '2015–2018 (12-Team Playoffs, Top 4 Bye)';
    } else if (yr >= 2011 && count >= 10) {
      qualifiersCount = 10;
      byeCount = 6;
      stages = ['wild_card', 'quarter_finals', 'semi_finals', 'final'];
      eraLabel = '2011–2014 (10-Team Playoffs, Wild Card)';
    } else {
      qualifiersCount = Math.min(8, count >= 8 ? 8 : 4);
      byeCount = 0;
      stages = qualifiersCount === 8
        ? ['quarter_finals', 'semi_finals', 'final']
        : ['semi_finals', 'final'];
    }

    return {
      enabled: true,
      country: 'usa',
      startYear: yr,
      mode: 'end_of_season',
      name: 'MLS Cup Playoffs',
      shortName: 'MLS PLAYOFFS',
      trophyLabel: 'MLS Cup',
      regularSeasonAward: "Supporters' Shield",
      qualifiersCount,
      byeCount,
      stages,
      eraLabel
    };
  }

  if (c === 'mexico') {
    const isShortTournaments = yr >= 1996;
    const isPlayInEra = yr >= 2020 && count >= 10;
    const qualifiersCount = isPlayInEra ? 10 : Math.min(8, count >= 8 ? 8 : 4);
    const byeCount = isPlayInEra ? 6 : 0;
    const stages = isPlayInEra
      ? ['play_in', 'quarter_finals', 'semi_finals', 'final']
      : (qualifiersCount === 8
        ? ['quarter_finals', 'semi_finals', 'final']
        : ['semi_finals', 'final']);

    return {
      enabled: true,
      country: 'mexico',
      startYear: yr,
      mode: isShortTournaments ? 'apertura_clausura' : 'end_of_season',
      name: isPlayInEra ? 'Liguilla (Play-In)' : 'Liguilla',
      shortName: 'LIGUILLA',
      trophyLabel: isShortTournaments ? 'Liga MX Liguilla' : 'Liga MX Championship',
      regularSeasonAward: null,
      qualifiersCount,
      byeCount,
      stages,
      eraLabel: !isShortTournaments
        ? '1988–1995 (8-Team Season Liguilla)'
        : (isPlayInEra
          ? '2020–2026 (Apertura & Clausura Play-In + Liguilla)'
          : '1996–2019 (8-Team Apertura & Clausura Liguilla)')
    };
  }

  if (c === 'argentina' && yr >= 2025) {
    const qualifiersCount = count >= 16 ? 16 : 8;
    const stages = qualifiersCount === 16
      ? ['round_of_16', 'quarter_finals', 'semi_finals', 'final']
      : ['quarter_finals', 'semi_finals', 'final'];

    return {
      enabled: true,
      country: 'argentina',
      startYear: yr,
      mode: 'apertura_clausura',
      name: 'Torneo Playoffs',
      shortName: 'PLAYOFFS',
      trophyLabel: 'Torneo Primera División',
      regularSeasonAward: null,
      qualifiersCount,
      byeCount: 0,
      stages,
      eraLabel: '2025–2026 (16-Team Apertura & Clausura Playoffs)'
    };
  }

  if (c === 'brazil' && yr <= 2002) {
    const qualifiersCount = count >= 8 ? 8 : 4;
    const stages = qualifiersCount === 8
      ? ['quarter_finals', 'semi_finals', 'final']
      : ['semi_finals', 'final'];

    return {
      enabled: true,
      country: 'brazil',
      startYear: yr,
      mode: 'end_of_season',
      name: 'Brasileirão Mata-Mata',
      shortName: 'MATA-MATA',
      trophyLabel: 'Brasileirão Title',
      regularSeasonAward: null,
      qualifiersCount,
      byeCount: 0,
      stages,
      eraLabel: '1988–2002 (8-Team Mata-Mata Playoffs)'
    };
  }

  return null;
}

function createEmptyBracket(phase, config) {
  const phaseTitle =
    phase === 'apertura'
      ? `Apertura ${config.name}`
      : phase === 'clausura'
        ? `Clausura ${config.name}`
        : config.name;

  return {
    phase,
    title: phaseTitle,
    status: 'pending', // 'pending' | 'active' | 'completed'
    stages: [...config.stages],
    currentStageIndex: 0,
    stage: config.stages[0],
    qualifiersCount: config.qualifiersCount,
    byeCount: config.byeCount || 0,
    seededTeams: [], // [{ idnum, name, seed, primaryColor, secondaryColor, attack, midfield, defense }]
    byeTeamIds: [],
    knockoutState: {},
    isCompleted: false,
    winnerId: null,
    winnerName: null,
    regularSeasonLeaderId: null,
    regularSeasonLeaderName: null
  };
}

/**
 * Initializes the container stored on `leagueState.leaguePlayoffState`.
 * Returns null if this league/season has no playoffs.
 */
export function createLeaguePlayoffState(country, season, teamsCount = 20) {
  const config = getLeaguePlayoffConfig(country, season, teamsCount);
  if (!config) return null;

  const brackets =
    config.mode === 'apertura_clausura'
      ? {
          apertura: createEmptyBracket('apertura', config),
          clausura: createEmptyBracket('clausura', config)
        }
      : {
          season: createEmptyBracket('season', config)
        };

  return {
    ...config,
    brackets
  };
}

/**
 * Inserts `league_playoff` stage events into a season's `calendar[]` array.
 * - For `apertura_clausura`: inserts Apertura stages right after league round `halfRounds`,
 *   and appends Clausura stages at the end of the calendar.
 * - For `end_of_season`: appends playoff stages at the end of the calendar.
 */
export function insertLeaguePlayoffsIntoCalendar(calendar = [], playoffState = null, halfRounds = 0) {
  if (!Array.isArray(calendar) || !playoffState || !playoffState.enabled) {
    return calendar;
  }

  // Strip any existing league_playoff events first to keep insertion idempotent
  const nextCal = calendar.filter((e) => e && e.type !== 'league_playoff' && !e.isLeaguePlayoff);

  if (playoffState.mode === 'apertura_clausura') {
    const aperturaEvents = playoffState.stages.map((stage) => ({
      type: 'league_playoff',
      phase: 'apertura',
      stage,
      isLeaguePlayoff: true
    }));

    const clausuraEvents = playoffState.stages.map((stage) => ({
      type: 'league_playoff',
      phase: 'clausura',
      stage,
      isLeaguePlayoff: true
    }));

    // Locate the calendar index immediately after the final Apertura league round
    let insertAt = -1;
    if (halfRounds > 0) {
      for (let i = 0; i < nextCal.length; i += 1) {
        if (nextCal[i].type === 'league' && nextCal[i].index === halfRounds) {
          insertAt = i + 1;
          break;
        }
      }
    }
    if (insertAt === -1) {
      insertAt = Math.max(1, Math.floor(nextCal.length / 2));
    }

    nextCal.splice(insertAt, 0, ...aperturaEvents);
    nextCal.push(...clausuraEvents);
    return nextCal;
  }

  const seasonEvents = playoffState.stages.map((stage) => ({
    type: 'league_playoff',
    phase: 'season',
    stage,
    isLeaguePlayoff: true
  }));

  nextCal.push(...seasonEvents);
  return nextCal;
}

/**
 * Pairs an array of seeded team objects (sorted by seed asc) into highest-vs-lowest matchups.
 * Higher seed always hosts (home advantage).
 */
function buildSeededMatchups(teamsSortedBySeed, stage, phase, stageLabel) {
  const list = [...teamsSortedBySeed].sort((a, b) => a.seed - b.seed);
  const matches = [];
  const half = Math.floor(list.length / 2);

  for (let i = 0; i < half; i += 1) {
    const highSeed = list[i];
    const lowSeed = list[list.length - 1 - i];
    matches.push({
      id: `po_${phase}_${stage}_${i}`,
      phase,
      stage,
      stageName: stageLabel,
      homeId: highSeed.idnum,
      awayId: lowSeed.idnum,
      homeSeed: highSeed.seed,
      awaySeed: lowSeed.seed,
      homeName: highSeed.name,
      awayName: lowSeed.name,
      played: false,
      homeScore: 0,
      awayScore: 0,
      penaltyHomeScore: null,
      penaltyAwayScore: null,
      winnerId: null
    });
  }

  return matches;
}

export function getPlayoffStageDisplayName(stage, phase = 'season', playoffState = null) {
  const base = PLAYOFF_STAGE_NAMES[stage] || String(stage || 'Playoff').replace(/_/g, ' ');
  if (stage === 'final') {
    if (playoffState?.country === 'usa') return 'MLS Cup Final';
    if (playoffState?.country === 'mexico') {
      if (phase === 'apertura') return 'Apertura Liguilla Final';
      if (phase === 'clausura') return 'Clausura Liguilla Final';
      return 'Liguilla Final';
    }
    if (playoffState?.country === 'argentina') {
      if (phase === 'apertura') return 'Apertura Final';
      if (phase === 'clausura') return 'Clausura Final';
    }
    if (playoffState?.country === 'brazil') return 'Brasileirão Final';
  }
  return base;
}

/**
 * Seeds a pending playoff bracket from the completed standings table.
 * Returns a new bracket object with stage 0 matches generated.
 */
export function seedLeaguePlayoffBracket(playoffState, phase, sortedStandings = []) {
  if (!playoffState || !playoffState.brackets?.[phase]) return null;
  const bracket = playoffState.brackets[phase];
  if (bracket.status !== 'pending') return bracket;

  const qCount = Math.min(bracket.qualifiersCount || 8, sortedStandings.length);
  const qualifiers = sortedStandings.slice(0, qCount).map((t, idx) => ({
    idnum: t.idnum,
    name: t.name,
    seed: idx + 1,
    primaryColor: t.primaryColor,
    secondaryColor: t.secondaryColor,
    attack: t.attack,
    midfield: t.midfield,
    defense: t.defense
  }));

  const byeCount = Math.min(bracket.byeCount || 0, Math.max(0, qualifiers.length - 2));
  const byeTeams = qualifiers.slice(0, byeCount);
  const openingRoundTeams = qualifiers.slice(byeCount);

  const firstStage = bracket.stages[0];
  const stageLabel = getPlayoffStageDisplayName(firstStage, phase, playoffState);
  const initialMatches = buildSeededMatchups(openingRoundTeams, firstStage, phase, stageLabel);

  const leader = qualifiers[0] || null;

  return {
    ...bracket,
    status: 'active',
    currentStageIndex: 0,
    stage: firstStage,
    seededTeams: qualifiers,
    byeTeamIds: byeTeams.map((t) => t.idnum),
    regularSeasonLeaderId: leader ? leader.idnum : null,
    regularSeasonLeaderName: leader ? leader.name : null,
    knockoutState: {
      [firstStage]: initialMatches
    },
    isCompleted: false,
    winnerId: null,
    winnerName: null
  };
}

/**
 * Resolves the winner ID of a completed single-leg playoff match.
 */
export function getPlayoffMatchWinnerId(match) {
  if (!match || !match.played) return null;
  if (match.winnerId !== undefined && match.winnerId !== null) return match.winnerId;
  const totalHome = (match.homeScore || 0) + (match.penaltyHomeScore || 0);
  const totalAway = (match.awayScore || 0) + (match.penaltyAwayScore || 0);
  return totalHome >= totalAway ? match.homeId : match.awayId;
}

/**
 * Advances a playoff bracket to the next stage once all matches in the current stage are played.
 * Handles Play-In/Wild-Card/Round 1 byes seamlessly and re-seeds every round (highest seed vs lowest seed).
 */
export function advanceLeaguePlayoffBracket(playoffState, phase) {
  if (!playoffState || !playoffState.brackets?.[phase]) return playoffState;
  const bracket = playoffState.brackets[phase];
  if (!bracket || bracket.status !== 'active' || bracket.isCompleted) return playoffState;

  const currentStage = bracket.stages[bracket.currentStageIndex];
  const currentMatches = bracket.knockoutState?.[currentStage] || [];
  if (currentMatches.length === 0 || !currentMatches.every((m) => m.played)) {
    return playoffState;
  }

  const winnerIds = currentMatches.map((m) => getPlayoffMatchWinnerId(m)).filter((id) => id !== null);

  // Completed the Championship Final!
  if (currentStage === 'final' || bracket.currentStageIndex >= bracket.stages.length - 1) {
    const champId = winnerIds[0] ?? null;
    const champTeam = bracket.seededTeams.find((t) => t.idnum === champId);
    const completedBracket = {
      ...bracket,
      status: 'completed',
      isCompleted: true,
      winnerId: champId,
      winnerName: champTeam ? champTeam.name : 'Playoff Champion'
    };
    return {
      ...playoffState,
      brackets: {
        ...playoffState.brackets,
        [phase]: completedBracket
      }
    };
  }

  // Build next stage participants:
  // If advancing out of stage 0 and there were bye teams (10/12/14-team brackets), merge bye teams + stage 0 winners.
  const seedMap = new Map(bracket.seededTeams.map((t) => [t.idnum, t]));
  const nextParticipantIds =
    bracket.currentStageIndex === 0 && Array.isArray(bracket.byeTeamIds) && bracket.byeTeamIds.length > 0
      ? [...bracket.byeTeamIds, ...winnerIds]
      : [...winnerIds];

  const nextParticipants = nextParticipantIds
    .map((id) => seedMap.get(id))
    .filter(Boolean)
    .sort((a, b) => a.seed - b.seed);

  const nextStageIndex = bracket.currentStageIndex + 1;
  const nextStage = bracket.stages[nextStageIndex];
  const nextStageLabel = getPlayoffStageDisplayName(nextStage, phase, playoffState);
  const nextMatches = buildSeededMatchups(nextParticipants, nextStage, phase, nextStageLabel);

  const updatedBracket = {
    ...bracket,
    currentStageIndex: nextStageIndex,
    stage: nextStage,
    knockoutState: {
      ...bracket.knockoutState,
      [nextStage]: nextMatches
    }
  };

  return {
    ...playoffState,
    brackets: {
      ...playoffState.brackets,
      [phase]: updatedBracket
    }
  };
}

/**
 * Determines the player's current status for a given playoff bracket & stage:
 * - 'playing'    : player has an unplayed match in `stage`
 * - 'bye'        : player qualified with a bye for stage 0
 * - 'eliminated' : player qualified, played, and was knocked out earlier
 * - 'not_qualified' : player finished outside the playoff cutoff
 * - 'pending'    : bracket not seeded yet
 */
export function getPlayerPlayoffStatus(bracket, stage, playerTeamId) {
  if (!bracket || bracket.status === 'pending') return { status: 'pending', match: null };
  const stageMatches = bracket.knockoutState?.[stage] || [];
  const activeMatch = stageMatches.find(
    (m) => !m.played && (m.homeId === playerTeamId || m.awayId === playerTeamId)
  );
  if (activeMatch) {
    return { status: 'playing', match: activeMatch };
  }

  const isSeeded = (bracket.seededTeams || []).some((t) => t.idnum === playerTeamId);
  if (!isSeeded) {
    return { status: 'not_qualified', match: null };
  }

  // Check if player has a Round 0 bye
  if (
    stage === bracket.stages[0] &&
    Array.isArray(bracket.byeTeamIds) &&
    bracket.byeTeamIds.includes(playerTeamId)
  ) {
    return { status: 'bye', match: null };
  }

  // Check if already eliminated in any played stage
  const wasEliminated = Object.values(bracket.knockoutState || {}).some(
    (arr) =>
      Array.isArray(arr) &&
      arr.some((m) => {
        if (!m.played || (m.homeId !== playerTeamId && m.awayId !== playerTeamId)) return false;
        return getPlayoffMatchWinnerId(m) !== playerTeamId;
      })
  );

  if (wasEliminated) {
    return { status: 'eliminated', match: null };
  }

  return { status: 'idle', match: null };
}
