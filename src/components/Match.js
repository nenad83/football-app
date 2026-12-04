import React, { useEffect, useState, useCallback, useRef, useMemo } from "react";
import '../assets/styles/Match.css';
import { useNavigate, useLocation } from 'react-router-dom';
import { clRules } from '../data/cl/clRules';
import { uefaRules } from '../data/uefa/uefaRules';
import { ueclRules } from '../data/uecl/ueclRules';
import { clibRules } from '../data/clib/clibRules';
import { csudRules } from '../data/csud/csudRules';
import { concacafRules } from '../data/concacaf/concacafRules';
import { getModifiedStat as computeModifiedStat, adjustCPUTactic as runCPUTacticAdjustment, TacticsPanel } from './MatchTactics';
import PlayerInfoModal, { PlayerInfoButton } from './PlayerInfoModal';
import PlayerRoleInstructionsModal from './PlayerRoleInstructionsModal';
import TeamInstructionsModal from './TeamInstructionsModal';
import { getSubstitutionLimit, getStoppageLimit } from '../utils/matchRules';
import { recordLiveUserMatchToProfile } from '../utils/managerProgression';
import { advanceLeaguePlayoffBracket, getPlayoffStageDisplayName } from '../utils/leaguePlayoffEngine';
import { resolveMatchVenue } from '../data/neutralVenues';
import NationFlag from './NationFlag';
import { getSavedFormation, getCPUFormation, updateTeamStatsInStorage, getFormationSlots, getIdealSlotPosition, getPositionPenalty, generateDefaultLineup, getSavedCaptain, resolveValidCaptain } from './FormationTactics';
import { getPrebuiltRoster, getTeamDetails, getTeamDetailsSync, calculateMatchAttendance } from '../data/rosters/rosterRegistry';
import { getCPUMatchLineupAndStats } from '../utils/cpuSquadManager';
import {
  calculateTeamTacticalStats,
  getRoleMetadata,
  getNextRoleForSlot,
  getInstructionMetadata,
  getSavedPlayerInstructions,
  savePlayerInstructions,
  DEFAULT_TEAM_TACTICS,
  getSavedTeamTactics,
  saveTeamTactics,
  getSavedPenaltyTakers,
  resolveValidPenaltyTakers,
  summarizeActiveRoles,
  normalizeMentality
} from '../utils/tacticalRoleEngine';
import {
  getMidfieldWinCommentary,
  getMidfieldDrawCommentary,
  getAttackSuccessCommentary,
  getAttackFailCommentary,
  getGoalCommentary,
  getSaveCommentary,
  getPenaltyGoalCommentary,
  getPenaltyMissCommentary,
  getFoulWarningCommentary,
  getYellowCardCommentary,
  getSecondYellowRedCommentary,
  getDirectRedCardCommentary
} from './MatchCommentary';
import { initializeKnockouts } from "../utils/tournamentRules";
import { advanceDomesticCup, CUP_STAGE_NAMES } from "../utils/domesticCupGenerator";
import { recordMatchEventsInStats } from "../utils/awardsManager";
import {
  buildEuropeanCupSetup,
  insertEuropeanEventsIntoCalendar,
  resolveTwoLegTie
} from "../utils/europeanQualifierHelper";
import {
  appendAndPruneNews,
  generateDomesticCupMatchNews,
  generateContinentalCupMatchNews,
  generatePlayoffFinalNews,
  generateTournamentOutcomeNews,
  getContinentalCompetitionLabel
} from "../utils/newsGenerator";
import {
  setEngineMode,
  rollMidfield,
  rollAttackDef,
  rollShotOnGoal,
  getGoalkeeperSaveModifier,
  rollPenalty,
  resolveFoulCheck,
  advanceMatchClock,
  formatMatchClock,
  simulateFixture as simulateFixtureEngine,
  ENGINE_MODE_D10,
  ENGINE_MODE_CLASSIC_D6,
  ENGINE_MODE_ZONES_12
} from '../utils/matchEngine';
import {
  simulateZone12Possession,
  resolveZone12PenaltyKick,
  resolveZone12CornerKick,
  resolveZone12FreeKick,
  ACTIVE_ROLL_SYSTEM,
  ROLL_SYSTEM_D12_2SKILL
} from '../utils/zone12MatchEngine';
import { createCPUMatchMemory, observeZone12Step2, updateCPUTacticalAI } from '../utils/cpuTacticalAI';
import Zone12MatchView from './Zone12MatchView';

const MATCH_REFEREES = [
  'Pierluigi Collina',
  'Graham Poll',
  'Mike Riley',
  'Howard Webb',
  'Uriah Rennie',
  'Steve Bennett',
  'Mark Halsey',
  'Dermot Gallagher',
  'David Elleray',
  'Paul Durkin'
];

const STRICT_REFEREES = new Set(['Pierluigi Collina', 'Graham Poll', 'Mike Riley', 'Steve Bennett']);

function getContrastText(hexColor, fallback = '#ffffff') {
  if (!hexColor || typeof hexColor !== 'string' || !hexColor.startsWith('#') || hexColor.length < 7) {
    return fallback;
  }
  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 155 ? '#06131c' : '#ffffff';
}

// Inline premium vector Team Flag component
const TeamFlag = ({ primaryColor, secondaryColor, size = 120 }) => {
  const isSolid = !secondaryColor || primaryColor === secondaryColor;
  const flagHeight = Math.round(size * 0.65);

  return (
    <svg
      width={size}
      height={flagHeight}
      viewBox="0 0 100 65"
      className="team-flag"
      style={{
        borderRadius: '6px',
        overflow: 'hidden',
        border: '1.5px solid rgba(255, 255, 255, 0.15)',
        boxShadow: '0 4px 8px rgba(0,0,0,0.3)',
        filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.25))',
        display: 'inline-block',
        verticalAlign: 'middle'
      }}
    >
      {isSolid ? (
        <rect width="100" height="65" fill={primaryColor} />
      ) : (
        <>
          <rect x="0" width="50" height="65" fill={primaryColor} />
          <rect x="50" width="50" height="65" fill={secondaryColor} />
        </>
      )}
    </svg>
  );
};

// Unified Match Simulation Helper
const simulateFixture = (h, a) => {
  return simulateFixtureEngine(h, a);
};

const updateFanConfidence = (currentConfidence, playerTeam, opponentTeam, playerGoals, opponentGoals) => {
  const pRating = playerTeam ? (playerTeam.attack + playerTeam.midfield + playerTeam.defense) / 3 : 3.0;
  const oRating = opponentTeam ? (opponentTeam.attack + opponentTeam.midfield + opponentTeam.defense) / 3 : 3.0;
  const is10 = (pRating > 5 || oRating > 5);
  const factor = is10 ? 0.5 : 1.0;

  let change = 0;
  if (playerGoals > opponentGoals) {
    change = 6 + Math.round((oRating - pRating) * 4.5 * factor);
    change = Math.max(3, change);
  } else if (playerGoals < opponentGoals) {
    change = -6 + Math.round((oRating - pRating) * 4.5 * factor);
    change = Math.min(-3, change);
  } else {
    change = -2 + Math.round((oRating - pRating) * 5 * factor);
    change = Math.max(-8, Math.min(8, change));
  }

  const startingConf = currentConfidence !== undefined ? currentConfidence : 50;
  return Math.max(0, Math.min(100, startingConf + change));
};


// Post-match player condition depletion (fatigue), recovery, injury, and disciplinary updates
export const updatePlayerConditionsAndInjuries = (
  teamName,
  season,
  isTournamentMode,
  didPlayMatch = true,
  minutesPlayedMap = null,
  matchCardsForTeam = null,
  options = {}
) => {
  const rosterKey = `retro_roster_${teamName}_${season}`;
  const lineupKey = `retro_lineup_${teamName}_${season}`;

  const cachedRoster = localStorage.getItem(rosterKey);
  const cachedLineup = localStorage.getItem(lineupKey);

  if (!cachedRoster) return;

  try {
    let roster = JSON.parse(cachedRoster);
    let lineup = cachedLineup ? JSON.parse(cachedLineup) : {};

    // 1. Establish set of player names in starting lineup
    const startingNames = didPlayMatch
      ? new Set(Object.values(lineup).filter(Boolean).map(p => p.name))
      : new Set();

    const injuryAlerts = [];
    const suspensionAlerts = [];

    // 2. Loop through all roster players
    roster = roster.map(p => {
      let cond = p.condition !== undefined ? p.condition : 100;
      let injuryMatches = p.injuryMatchesLeft !== undefined ? p.injuryMatchesLeft : 0;
      let injury = p.injury || null;

      let yellowCards = p.yellowCards !== undefined ? p.yellowCards : 0;
      let redCards = p.redCards !== undefined ? p.redCards : 0;
      let suspensionMatchesLeft = p.suspensionMatchesLeft !== undefined ? p.suspensionMatchesLeft : 0;
      let suspensionReason = p.suspensionReason || null;

      // Step 1: Serve any pre-existing suspension FIRST (before applying new cards from this match)
      const wasSuspended = didPlayMatch && suspensionMatchesLeft > 0;
      if (wasSuspended) {
        suspensionMatchesLeft -= 1;
        if (suspensionMatchesLeft === 0) {
          suspensionReason = null;
        }
      }

      // Handle recovery of injured players
      if (injuryMatches > 0) {
        injuryMatches -= 1;
        if (injuryMatches === 0) {
          injury = null;
        }
        // Recover condition while injured (like bench players)
        const recoveryRate = p.age < 24
          ? 25 + Math.floor(Math.random() * 10)
          : (p.age < 30 ? 20 + Math.floor(Math.random() * 8) : 12 + Math.floor(Math.random() * 6));
        cond = Math.min(100, cond + recoveryRate);
      } else {
        // Player is healthy
        let playedMins = 0;
        let hasPlayed = false;

        if (!wasSuspended) {
          if (minutesPlayedMap) {
            if (minutesPlayedMap[p.name] !== undefined) {
              playedMins = minutesPlayedMap[p.name];
              hasPlayed = playedMins > 0;
            }
          } else {
            hasPlayed = startingNames.has(p.name);
            playedMins = hasPlayed ? 90 : 0;
          }
        }

        // Calculate potential full-match fatigue drop
        let fullFatigueDrop = 0;
        if (p.position === "GK") {
          fullFatigueDrop = p.age >= 30
            ? 1 + Math.floor(Math.random() * 3)
            : 1 + Math.floor(Math.random() * 2);
        } else {
          fullFatigueDrop = p.age >= 30
            ? 6 + Math.floor(Math.random() * 4)
            : (p.age < 24 ? 3 + Math.floor(Math.random() * 3) : 4 + Math.floor(Math.random() * 4));
        }

        const recoveryRate = p.age < 24
          ? 25 + Math.floor(Math.random() * 10)
          : (p.age < 30 ? 20 + Math.floor(Math.random() * 8) : 12 + Math.floor(Math.random() * 6));

        if (minutesPlayedMap && !wasSuspended) {
          // Manual match: turn-by-turn condition depletion was already applied.
          // We only add proportional recovery for the minutes they rested.
          const maxMins = Math.max(90, ...Object.values(minutesPlayedMap));
          const restRatio = Math.max(0, 1.0 - (playedMins / maxMins));
          const recovery = Math.round(recoveryRate * restRatio);
          cond = Math.min(100, cond + recovery);
        } else {
          // Simulated match or suspended rest: apply proportional fatigue and recovery
          const maxMins = 90;
          const playRatio = Math.min(1.0, playedMins / maxMins);
          const restRatio = 1.0 - playRatio;

          const fatigue = Math.round(fullFatigueDrop * playRatio);
          const recovery = Math.round(recoveryRate * restRatio);

          cond = Math.max(0, Math.min(100, cond - fatigue + recovery));
        }

        // 1. Check for sudden match incident (impact injury) regardless of condition
        let impactInjuryChance = 0.015; // 1.5% chance per 90 mins played
        const maxMins = minutesPlayedMap ? Math.max(90, ...Object.values(minutesPlayedMap)) : 90;
        const playRatio = Math.min(1.0, playedMins / maxMins);
        impactInjuryChance = impactInjuryChance * playRatio;

        let gotImpactInjury = false;
        if (hasPlayed && Math.random() < impactInjuryChance) {
          gotImpactInjury = true;
        }

        // 2. Check for fatigue injury if condition is <= 60%
        let gotFatigueInjury = false;
        if (!gotImpactInjury && hasPlayed && cond <= 60) {
          let injuryChance = 0.15; // default for 50-60%
          if (cond < 40) {
            injuryChance = 0.45;
          } else if (cond < 50) {
            injuryChance = 0.25;
          }
          injuryChance = injuryChance * playRatio;
          if (Math.random() < injuryChance) {
            gotFatigueInjury = true;
          }
        }

        if (gotImpactInjury || gotFatigueInjury) {
          const injuries = [
            { name: "Bruised Ribs", duration: 1 + Math.floor(Math.random() * 2) },
            { name: "Twisted Ankle", duration: 2 + Math.floor(Math.random() * 2) },
            { name: "Pulled Hamstring", duration: 3 + Math.floor(Math.random() * 2) },
            { name: "Knee Sprain", duration: 5 + Math.floor(Math.random() * 2) }
          ];
          const selectedInjury = injuries[Math.floor(Math.random() * injuries.length)];
          injury = selectedInjury.name;
          injuryMatches = selectedInjury.duration;

          const cause = gotImpactInjury ? "in a hard tackle" : "due to fatigue";
          injuryAlerts.push(`🤕 ${p.name} (${p.position}, Age ${p.age}) suffered a ${injury} ${cause} (Out for ${injuryMatches} matches)`);
        }
      }

      // Step 2: Apply new match cards AFTER serving prior bans
      if (Array.isArray(matchCardsForTeam) && matchCardsForTeam.length > 0) {
        const pCards = matchCardsForTeam.filter(c => c && c.playerName === p.name);
        if (pCards.length > 0) {
          const gotDirectRed = pCards.some(c => c.type === 'red');
          const gotSecondYellow = pCards.some(c => c.type === 'second_yellow');
          const singleYellows = pCards.filter(c => c.type === 'yellow').length;

          if (gotDirectRed) {
            redCards += 1;
            yellowCards += singleYellows;
            suspensionMatchesLeft = Math.max(suspensionMatchesLeft, 2);
            suspensionReason = 'Direct Red Card';
            suspensionAlerts.push(`🟥 ${p.name} (${p.position}) suspended for 2 matches (Direct Red Card)`);
          } else if (gotSecondYellow) {
            redCards += 1;
            suspensionMatchesLeft = Math.max(suspensionMatchesLeft, 1);
            suspensionReason = 'Red Card (2 Yellows)';
            suspensionAlerts.push(`🟨🟥 ${p.name} (${p.position}) suspended for 1 match (Red Card - 2 Yellows)`);
          } else if (singleYellows > 0) {
            const prevY = yellowCards;
            yellowCards += singleYellows;
            const banInterval = isTournamentMode ? 2 : 5;
            if (Math.floor(yellowCards / banInterval) > Math.floor(prevY / banInterval)) {
              suspensionMatchesLeft = Math.max(suspensionMatchesLeft, 1);
              suspensionReason = `${yellowCards} Yellow Cards`;
              suspensionAlerts.push(`🟨 ${p.name} (${p.position}) suspended for 1 match (${yellowCards} Yellow Cards accumulation)`);
            }
          }
        }
      }

      return {
        ...p,
        condition: cond,
        injuryMatchesLeft: injuryMatches,
        injury: injury,
        yellowCards,
        redCards,
        suspensionMatchesLeft,
        suspensionReason
      };
    });

    // 3. Sync condition/injury/suspension fields in the lineup without auto-removing players
    const newLineup = { ...lineup };
    let lineupChanged = false;
    Object.keys(newLineup).forEach(slotId => {
      const assigned = newLineup[slotId];
      if (assigned) {
        const rosterPlayer = roster.find(rp => rp.name === assigned.name);
        if (rosterPlayer) {
          newLineup[slotId] = {
            ...assigned,
            condition: rosterPlayer.condition,
            injuryMatchesLeft: rosterPlayer.injuryMatchesLeft,
            injury: rosterPlayer.injury,
            yellowCards: rosterPlayer.yellowCards,
            redCards: rosterPlayer.redCards,
            suspensionMatchesLeft: rosterPlayer.suspensionMatchesLeft,
            suspensionReason: rosterPlayer.suspensionReason
          };
          lineupChanged = true;
        }
      }
    });

    // 4. Save back to localStorage
    localStorage.setItem(rosterKey, JSON.stringify(roster));
    if (lineupChanged) {
      localStorage.setItem(lineupKey, JSON.stringify(newLineup));
    }

    // 5. Notify the user if there are any injuries or suspensions
    if (!options?.suppressAlerts) {
      if (injuryAlerts.length > 0 && suspensionAlerts.length > 0) {
        alert(
          `⚠️ MEDICAL & DISCIPLINARY REPORT:\n\n` +
          `MEDICAL UPDATES:\n${injuryAlerts.join("\n")}\n\n` +
          `📋 DISCIPLINARY REPORT - SUSPENSIONS:\n${suspensionAlerts.join("\n")}`
        );
      } else if (injuryAlerts.length > 0) {
        alert(`⚠️ MEDICAL REPORT - INJURY UPDATES:\n\n${injuryAlerts.join("\n")}`);
      } else if (suspensionAlerts.length > 0) {
        alert(`📋 DISCIPLINARY REPORT - SUSPENSIONS:\n\n${suspensionAlerts.join("\n")}`);
      }
    }

  } catch (err) {
    console.error("Error updating player conditions/injuries in Match.js", err);
  }
};

export default function Match() {
  const url = window.location.search;
  const urlsplit = url.split(/[?,&]/);
  const cup = urlsplit[1];
  const teamone = urlsplit[2];
  const teamtwo = urlsplit[3];

  const navigate = useNavigate();
  const location = useLocation();
  const startingTactics = location.state || {};

  // Dynamic parameters mapping (Friendly vs League vs Tournament vs Europe)
  const isLeague = cup === "league";
  const isTournament = cup === "tournament";
  const isEurope = cup === "europe";
  let leagueState = null;
  let tournamentState = null;
  let teamid = null;
  let teamonename = null;
  let teamtwoname = null;
  let playerTeamId = null;
  let isLeg2 = false;
  let leg1HomeScore = 0;
  let leg1AwayScore = 0;

  if (isLeague || isEurope) {
    const raw = localStorage.getItem("retro_league_career");
    if (raw) {
      leagueState = JSON.parse(raw);
      // Sync stats of domestic teams in the European Cup with their updated domestic stats
      if (leagueState.teams && leagueState.europeanCupState && leagueState.europeanCupState.teams) {
        let changed = false;
        leagueState.europeanCupState.teams.forEach(euroTeam => {
          const domesticTeam = leagueState.teams.find(t => t.name === euroTeam.name);
          if (domesticTeam) {
            if (euroTeam.attack !== domesticTeam.attack ||
              euroTeam.midfield !== domesticTeam.midfield ||
              euroTeam.defense !== domesticTeam.defense) {
              euroTeam.attack = domesticTeam.attack;
              euroTeam.midfield = domesticTeam.midfield;
              euroTeam.defense = domesticTeam.defense;
              changed = true;
            }
          }
        });
        if (changed) {
          localStorage.setItem("retro_league_career", JSON.stringify(leagueState));
        }
      }
    }
  }

  if (isLeague && leagueState) {
    teamid = {};
    leagueState.teams.forEach(t => { teamid[t.idnum] = t; });
    playerTeamId = leagueState.playerTeamId;

    const currentEvent = leagueState.calendar ? leagueState.calendar[leagueState.calendarIndex] : null;
    if (currentEvent && (currentEvent.type === "league_playoff" || currentEvent.isLeaguePlayoff) && leagueState.leaguePlayoffState?.enabled) {
      const poPhase = currentEvent.phase || "season";
      const poBracket = leagueState.leaguePlayoffState.brackets?.[poPhase];
      const stageMatches = poBracket?.knockoutState?.[currentEvent.stage] || [];
      const userPoMatch = stageMatches.find(m => !m.played && (m.homeId === leagueState.playerTeamId || m.awayId === leagueState.playerTeamId))
        || stageMatches.find(m => m.homeId === leagueState.playerTeamId || m.awayId === leagueState.playerTeamId);
      if (userPoMatch) {
        teamonename = userPoMatch.homeId;
        teamtwoname = userPoMatch.awayId;
      }
    } else if (currentEvent && (currentEvent.type === "domestic_cup" || currentEvent.isDomesticCup) && leagueState.domesticCupState) {
      const domCup = leagueState.domesticCupState;
      if (domCup.participatingTeams) {
        domCup.participatingTeams.forEach(t => { teamid[t.idnum] = t; });
      }
      const stageMatches = domCup.knockoutState ? (domCup.knockoutState[currentEvent.stage] || []) : [];
      const userCupMatch = stageMatches.find(m => m.homeId === leagueState.playerTeamId || m.awayId === leagueState.playerTeamId);
      if (userCupMatch) {
        teamonename = userCupMatch.homeId;
        teamtwoname = userCupMatch.awayId;
      } else {
        const currentFixture = leagueState.fixtures[leagueState.currentRound - 1]?.find(
          f => f.homeId === leagueState.playerTeamId || f.awayId === leagueState.playerTeamId
        );
        if (currentFixture) {
          teamonename = currentFixture.homeId;
          teamtwoname = currentFixture.awayId;
        }
      }
    } else if (currentEvent && currentEvent.type === "europe_qualifier" && leagueState.europeanQualifierState) {
      const qualState = leagueState.europeanQualifierState;
      if (qualState.opponent) {
        teamid[qualState.opponent.idnum] = qualState.opponent;
      }
      if (currentEvent.leg === 1) {
        teamonename = qualState.leg1HomeId;
        teamtwoname = qualState.leg1AwayId;
      } else {
        teamonename = qualState.leg2HomeId;
        teamtwoname = qualState.leg2AwayId;
        isLeg2 = true;
        leg1HomeScore = qualState.leg1HomeScore;
        leg1AwayScore = qualState.leg1AwayScore;
      }
    } else {
      const currentFixture = leagueState.fixtures[leagueState.currentRound - 1]?.find(
        f => f.homeId === leagueState.playerTeamId || f.awayId === leagueState.playerTeamId
      );
      if (currentFixture) {
        teamonename = currentFixture.homeId;
        teamtwoname = currentFixture.awayId;
      }
    }
  } else if (isEurope && leagueState) {
    teamid = {};
    leagueState.europeanCupState.teams.forEach(t => { teamid[t.idnum] = t; });

    const currentEvent = leagueState.calendar[leagueState.calendarIndex];
    const cupState = leagueState.europeanCupState;
    const pId = cupState.europeanPlayerTeamId;
    playerTeamId = pId;

    const toCamelCase = (str) => str.replace(/_([a-z0-9])/g, (g) => g[1].toUpperCase());
    const seasonShort = leagueState.season.split("/")[0];
    const activeClRules = leagueState.region === "south_america"
      ? clibRules
      : (leagueState.region === "north_america" ? concacafRules : clRules);
    const activeUefaRules = leagueState.region === "south_america" ? csudRules : uefaRules;
    const rules = leagueState.europeanCup === "cl" ? activeClRules[seasonShort] : (leagueState.europeanCup === "uefa" ? activeUefaRules[seasonShort] : ueclRules[seasonShort]);
    const hasGroupStage = rules && (
      (rules.format === "group_then_knockout" && currentEvent.stage === "group_stage") ||
      (rules.format === "league_then_knockout" && currentEvent.stage === "league_stage")
    );

    if (hasGroupStage) {
      const fixture = cupState.fixtures[currentEvent.matchday - 1].find(f => f.homeId === pId || f.awayId === pId);
      teamonename = fixture.homeId;
      teamtwoname = fixture.awayId;
    } else {
      const kStateKey = toCamelCase(currentEvent.stage) + (currentEvent.stage !== "final" ? "Leg" + currentEvent.matchday : "");
      const match = cupState.knockoutState[kStateKey].find(f => f.homeId === pId || f.awayId === pId);
      teamonename = match.homeId;
      teamtwoname = match.awayId;
    }

    if (!hasGroupStage && currentEvent.stage !== "final" && currentEvent.matchday === 2) {
      isLeg2 = true;
      const kStateKeyLeg1 = toCamelCase(currentEvent.stage) + "Leg1";
      const m1 = cupState.knockoutState[kStateKeyLeg1]?.find(f => f.homeId === pId || f.awayId === pId);
      if (m1) {
        leg1HomeScore = m1.homeScore;
        leg1AwayScore = m1.awayScore;
      }
    }
  } else if (isTournament) {
    const raw = localStorage.getItem("retro_tournament_state");
    tournamentState = JSON.parse(raw);
    teamid = {};
    tournamentState.teams.forEach(t => { teamid[t.idnum] = t; });
    playerTeamId = tournamentState.playerTeamId;

    if (tournamentState.stage === "groups") {
      const currentFixture = tournamentState.fixtures[tournamentState.currentRound - 1].find(
        f => f.homeId === tournamentState.playerTeamId || f.awayId === tournamentState.playerTeamId
      );
      teamonename = currentFixture.homeId;
      teamtwoname = currentFixture.awayId;
    } else if (tournamentState.stage === "finalGroup") {
      const currentFixture = tournamentState.knockoutState.finalGroup[tournamentState.currentRound - 1].find(
        f => f.homeId === tournamentState.playerTeamId || f.awayId === tournamentState.playerTeamId
      );
      teamonename = currentFixture.homeId;
      teamtwoname = currentFixture.awayId;
    } else {
      const currentFixture = tournamentState.knockoutState[tournamentState.stage].find(
        f => (f.homeId === tournamentState.playerTeamId || f.awayId === tournamentState.playerTeamId) && !f.played
      );
      teamonename = currentFixture.homeId;
      teamtwoname = currentFixture.awayId;
    }
  } else {
    const getCupSubdir = (cupId) => {
      if (["mex86", "ita90", "usa94", "korjap02", "ger06", "rsa10", "bra14", "rus18", "qat22", "world26"].includes(cupId)) return "wc";
      if (["fra84", "ger88", "swe92", "eng96", "nld00", "por04", "aut08", "polukr12", "fra16", "eur20", "eur24"].includes(cupId)) return "ec";
      if (["ecu93", "chi91", "bra89", "bol97", "par99", "col01", "per04", "ven07", "arg11", "chl15", "usa16", "bra19", "bra21", "cop24"].includes(cupId)) return "cam";
      return "";
    };
    const subdir = getCupSubdir(cup);
    teamid = require('../data/cups/' + subdir + '/' + cup + '.json');
    teamonename = teamone.slice(6);
    teamtwoname = teamtwo.slice(6);
  }

  const isHomeDisabled = playerTeamId !== null && teamonename !== playerTeamId;
  const isAwayDisabled = playerTeamId !== null && teamtwoname !== playerTeamId;

  const [time, setTime] = useState(0);
  const [stoppageMinutes, setStoppageMinutes] = useState(0);
  const [stoppageAddedTotal, setStoppageAddedTotal] = useState(0);
  const [halfPhase, setHalfPhase] = useState('FIRST_HALF');
  const clockStateRef = useRef({ time: 0, stoppageMinutes: 0, stoppageAddedTotal: 0, halfPhase: 'FIRST_HALF' });
  const prevHalfPhaseRef = useRef('FIRST_HALF');
  const syncMatchClock = useCallback((nextClock) => {
    const clean = {
      time: nextClock.time,
      stoppageMinutes: nextClock.stoppageMinutes || 0,
      stoppageAddedTotal: nextClock.stoppageAddedTotal || 0,
      halfPhase: nextClock.halfPhase || 'FIRST_HALF'
    };
    clockStateRef.current = clean;
    setTime(clean.time);
    setStoppageMinutes(clean.stoppageMinutes);
    setStoppageAddedTotal(clean.stoppageAddedTotal);
    setHalfPhase(clean.halfPhase);
    return clean;
  }, []);
  const [isGameOver, setIsGameOver] = useState(false);

  const [playMode] = useState("auto");
  const [isPlaying, setIsPlaying] = useState(false);
  const [simSpeed, setSimSpeed] = useState(2200);
  const [engineMode, setEngineModeState] = useState(ENGINE_MODE_ZONES_12);
  const [lastZone12Result, setLastZone12Result] = useState(null);

  const toggleEngineMode = useCallback(() => {
    const nextMode = engineMode === ENGINE_MODE_D10
      ? ENGINE_MODE_ZONES_12
      : (engineMode === ENGINE_MODE_ZONES_12 ? ENGINE_MODE_CLASSIC_D6 : ENGINE_MODE_D10);
    setEngineMode(nextMode);
    setEngineModeState(nextMode);
  }, [engineMode]);

  // Tactical choices: balanced, attack, defense
  const [homeTactic, setHomeTactic] = useState(() => {
    if (startingTactics.homeTactic !== undefined) {
      return normalizeMentality(startingTactics.homeTactic);
    }
    if (teamonename === playerTeamId && teamid?.[teamonename]?.name) {
      const s = leagueState?.season || '1995';
      return getSavedTeamTactics(teamid[teamonename].name, s).mentality;
    }
    if (teamid && teamonename && teamtwoname) {
      const team = teamid[teamonename];
      const opp = teamid[teamtwoname];
      if (team && opp) {
        const is10 = (team.attack > 5 || opp.attack > 5);
        const threshold = is10 ? 9 : 3;
        const diff = (team.attack + team.midfield + team.defense) - (opp.attack + opp.midfield + opp.defense);
        if (diff <= -threshold) return "defense";
        if (diff >= threshold) return "attack";
      }
    }
    return "balanced";
  });
  const [awayTactic, setAwayTactic] = useState(() => {
    if (startingTactics.awayTactic !== undefined) {
      return normalizeMentality(startingTactics.awayTactic);
    }
    if (teamtwoname === playerTeamId && teamid?.[teamtwoname]?.name) {
      const s = leagueState?.season || '1995';
      return getSavedTeamTactics(teamid[teamtwoname].name, s).mentality;
    }
    if (teamid && teamonename && teamtwoname) {
      const team = teamid[teamtwoname];
      const opp = teamid[teamonename];
      if (team && opp) {
        const is10 = (team.attack > 5 || opp.attack > 5);
        const threshold = is10 ? 9 : 3;
        const diff = (team.attack + team.midfield + team.defense) - (opp.attack + opp.midfield + opp.defense);
        if (diff <= -threshold) return "defense";
        if (diff >= threshold) return "attack";
      }
    }
    return "balanced";
  });

  const [homeCounter, setHomeCounter] = useState(() => {
    return startingTactics.homeCounter !== undefined ? startingTactics.homeCounter : false;
  });
  const [awayCounter, setAwayCounter] = useState(() => {
    return startingTactics.awayCounter !== undefined ? startingTactics.awayCounter : false;
  });
  const [homePressing, setHomePressing] = useState(() => {
    return startingTactics.homePressing !== undefined ? startingTactics.homePressing : false;
  });
  const [awayPressing, setAwayPressing] = useState(() => {
    return startingTactics.awayPressing !== undefined ? startingTactics.awayPressing : false;
  });
  const [homePressingDuration, setHomePressingDuration] = useState(0);
  const [awayPressingDuration, setAwayPressingDuration] = useState(0);

  const [homeSubs, setHomeSubs] = useState(0);
  const [awaySubs, setAwaySubs] = useState(0);
  const [homeStoppagesUsed, setHomeStoppagesUsed] = useState(0);
  const [awayStoppagesUsed, setAwayStoppagesUsed] = useState(0);
  const [subsBeforeModalOpen, setSubsBeforeModalOpen] = useState(0);

  const [showSubModal, setShowSubModal] = useState(false);
  const [squad, setSquad] = useState([]);
  const [lineup, setLineup] = useState({});
  const [playerRoles, setPlayerRoles] = useState({});
  const [playerInstructions, setPlayerInstructions] = useState(() => getSavedPlayerInstructions('', ''));
  const [roleModalTarget, setRoleModalTarget] = useState(null);
  const [savedStartingRoles, setSavedStartingRoles] = useState({});
  const [selectedRosterPlayer, setSelectedRosterPlayer] = useState(null);
  const [draggedPlayer, setDraggedPlayer] = useState(null);
  const [dragOverSlotId, setDragOverSlotId] = useState(null);
  const [playerMinutes, setPlayerMinutes] = useState({});
  const [savedStartingLineup, setSavedStartingLineup] = useState(null);
  const [selectedBenchNames, setSelectedBenchNames] = useState([]);
  const [cpuStats, setCpuStats] = useState({});
  const [cpuLineups, setCpuLineups] = useState({});
  const [cpuBenches, setCpuBenches] = useState({});
  const [cpuRoles, setCpuRoles] = useState({});
  const [cpuInstructions, setCpuInstructions] = useState({});
  const [captainName, setCaptainName] = useState("");
  const [teamInstructions, setTeamInstructions] = useState({ ...DEFAULT_TEAM_TACTICS });
  const [showTeamInstructionsModal, setShowTeamInstructionsModal] = useState(false);
  const [showOpponentModal, setShowOpponentModal] = useState(null);
  const [infoPlayer, setInfoPlayer] = useState(null);
  const [matchCards, setMatchCards] = useState([]);
  const [matchGoals, setMatchGoals] = useState([]);
  const [matchInjuries, setMatchInjuries] = useState([]);
  const [centerTab, setCenterTab] = useState('match'); // 'match' | 'commentary' | 'stats'

  const matchCardsRef = useRef([]);
  const lineupRef = useRef(lineup);
  const teamInstructionsRef = useRef(teamInstructions);
  const cpuLineupsRef = useRef(cpuLineups);
  const cpuRolesRef = useRef(cpuRoles);
  const cpuInstructionsRef = useRef(cpuInstructions);
  const cpuTeamTacticsRef = useRef({});
  const cpuAiMemoryRef = useRef({});
  const homeTacticRef = useRef(homeTactic);
  const awayTacticRef = useRef(awayTactic);
  const zone12PendingRef = useRef(null);
  const zone12NextAttackerRef = useRef(null);
  const zone12RecycleRef = useRef(null);
  const zone12KickoffPendingRef = useRef(null);
  const d10KickoffSideRef = useRef(null);
  const captainRef = useRef(captainName);
  const matchGoalEventsRef = useRef([]);

  useEffect(() => {
    lineupRef.current = lineup;
  }, [lineup]);

  useEffect(() => {
    teamInstructionsRef.current = teamInstructions;
  }, [teamInstructions]);

  useEffect(() => {
    cpuRolesRef.current = cpuRoles;
  }, [cpuRoles]);

  useEffect(() => {
    cpuInstructionsRef.current = cpuInstructions;
  }, [cpuInstructions]);

  useEffect(() => {
    homeTacticRef.current = homeTactic;
  }, [homeTactic]);

  useEffect(() => {
    awayTacticRef.current = awayTactic;
  }, [awayTactic]);

  useEffect(() => {
    captainRef.current = captainName;
  }, [captainName]);

  useEffect(() => {
    cpuLineupsRef.current = cpuLineups;
  }, [cpuLineups]);

  const getPlayerTeamNameAndSeason = useCallback(() => {
    let teamName = "";
    let season = "1995";

    if (isLeague || isEurope) {
      const raw = localStorage.getItem("retro_league_career");
      if (raw) {
        const parsed = JSON.parse(raw);
        const playerTeam = parsed.teams?.find(t => t.idnum === parsed.playerTeamId);
        if (playerTeam) teamName = playerTeam.name;
        season = parsed.season || "1995";
      }
    } else if (isTournament) {
      const raw = localStorage.getItem("retro_tournament_state");
      if (raw) {
        const parsed = JSON.parse(raw);
        const playerTeam = parsed.teams?.find(t => t.idnum === parsed.playerTeamId);
        if (playerTeam) teamName = playerTeam.name;
        season = parsed.cupId ? (parsed.cupId.match(/\d+/) ? parsed.cupId.match(/\d+/)[0] : "1995") : "1995";
      }
    }
    return { teamName, season };
  }, [isLeague, isEurope, isTournament]);

  useEffect(() => {
    let isMounted = true;
    const { teamName, season } = getPlayerTeamNameAndSeason();
    if (teamName) {
      const rosterKey = `retro_roster_${teamName}_${season}`;
      const lineupKey = `retro_lineup_${teamName}_${season}`;
      const rolesKey = `retro_roles_${teamName}_${season}`;
      const cachedRoster = localStorage.getItem(rosterKey);
      const cachedLineup = localStorage.getItem(lineupKey);
      const cachedRoles = localStorage.getItem(rolesKey);

      let loadedSquad = cachedRoster ? JSON.parse(cachedRoster) : [];
      let loadedLineup = cachedLineup ? JSON.parse(cachedLineup) : {};
      const isStale1To5 = loadedSquad.length > 0 && (
        !loadedSquad.some(p => Number(p.rating) > 5) &&
        !loadedSquad.some(p => p.wage !== undefined)
      );
      const isStaleCupFallback = Boolean(
        isTournament &&
        loadedSquad.length > 0 &&
        !loadedSquad.some(p => p.isHistorical && p.currentAbility)
      );
      if (isStale1To5 || isStaleCupFallback) {
        loadedSquad = [];
        loadedLineup = {};
      }
      let loadedRoles = {};
      if (cachedRoles) {
        try {
          loadedRoles = JSON.parse(cachedRoles) || {};
        } catch (e) {
          loadedRoles = {};
        }
      }

      const initializeMatchSquad = async () => {
        if (loadedSquad.length === 0) {
          const prebuilt = await getPrebuiltRoster(teamName, season);
          if (prebuilt && prebuilt.length >= 11) {
            loadedSquad = prebuilt;
            localStorage.setItem(rosterKey, JSON.stringify(loadedSquad));
          }
        }

        if (loadedSquad.length >= 11 && Object.keys(loadedLineup).length === 0) {
          loadedLineup = generateDefaultLineup(loadedSquad, getSavedFormation());
          localStorage.setItem(lineupKey, JSON.stringify(loadedLineup));
          updateTeamStatsInStorage(loadedLineup, getSavedFormation(), loadedRoles);
        }

        const currentRound = leagueState ? leagueState.currentRound : 1;
        if (currentRound === 1 && loadedSquad.length > 0) {
          let updated = false;
          loadedSquad = loadedSquad.map(p => {
            if (
              p.condition !== 100 ||
              p.injuryMatchesLeft !== 0 ||
              p.injury !== null ||
              (p.yellowCards || 0) !== 0 ||
              (p.redCards || 0) !== 0 ||
              (p.suspensionMatchesLeft || 0) !== 0 ||
              (p.suspensionReason || null) !== null
            ) {
              updated = true;
            }
            return {
              ...p,
              condition: 100,
              injuryMatchesLeft: 0,
              injury: null,
              yellowCards: 0,
              redCards: 0,
              suspensionMatchesLeft: 0,
              suspensionReason: null
            };
          });
          if (updated) {
            localStorage.setItem(rosterKey, JSON.stringify(loadedSquad));

            // Also sync the lineup
            Object.keys(loadedLineup).forEach(slotId => {
              const player = loadedLineup[slotId];
              if (player) {
                const rosterPlayer = loadedSquad.find(p => p.name === player.name);
                if (rosterPlayer) {
                  loadedLineup[slotId] = rosterPlayer;
                }
              }
            });
            localStorage.setItem(lineupKey, JSON.stringify(loadedLineup));
          }
        }

        if (!isMounted) return;

        lineupRef.current = loadedLineup;
        setSquad(loadedSquad);
        setLineup(loadedLineup);
        setPlayerRoles(loadedRoles);
        setPlayerInstructions(getSavedPlayerInstructions(teamName, season));
        const loadedTeamTactics = getSavedTeamTactics(teamName, season);
        const liveStartMentality = (teamonename === playerTeamId ? homeTacticRef.current : awayTacticRef.current) || loadedTeamTactics.mentality;
        const syncedTeamTactics = { ...loadedTeamTactics, mentality: liveStartMentality };
        teamInstructionsRef.current = syncedTeamTactics;
        setTeamInstructions(syncedTeamTactics);
        setSavedStartingLineup(JSON.parse(JSON.stringify(loadedLineup)));
        setSavedStartingRoles(JSON.parse(JSON.stringify(loadedRoles)));
        const initialCaptain = resolveValidCaptain(loadedLineup, getSavedCaptain(teamName, season));
        captainRef.current = initialCaptain;
        setCaptainName(initialCaptain);

        // Load selected bench names
        const benchKey = `retro_bench_${teamName}_${season}`;
        const cachedBench = localStorage.getItem(benchKey);
        let loadedBench = cachedBench ? JSON.parse(cachedBench) : [];
        if (loadedBench.length === 0 && loadedSquad.length > 0) {
          const startingNames = new Set(Object.values(loadedLineup).filter(Boolean).map(p => p.name));
          loadedBench = loadedSquad.filter(p => !startingNames.has(p.name)).slice(0, 7).map(p => p.name);
          localStorage.setItem(benchKey, JSON.stringify(loadedBench));
        }
        setSelectedBenchNames(loadedBench);

        // Initialize minutes tracker for all squad players
        const initialMinutes = {};
        loadedSquad.forEach(p => {
          const isStarting = Object.values(loadedLineup).some(lp => lp && lp.name === p.name);
          initialMinutes[p.name] = {
            name: p.name,
            started: isStarting,
            enteredAt: isStarting ? 0 : null,
            exitedAt: null,
            minutesPlayed: 0
          };
        });
        setPlayerMinutes(initialMinutes);
      };

      initializeMatchSquad();
    }
    return () => { isMounted = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLeague, isEurope, isTournament, getPlayerTeamNameAndSeason]);

  const getPositionColor = (pos) => {
    if (!pos) return '#aaa';
    const p = pos.toUpperCase();
    if (p === 'GK') return '#ffd700';
    if (['DL', 'DC', 'DR', 'DMC'].includes(p)) return '#00e5ff';
    if (['MC', 'MR', 'ML', 'AMC'].includes(p)) return '#00ff64';
    return '#ff4500';
  };

  const getLastName = (fullName) => {
    if (!fullName) return "";
    const parts = fullName.trim().split(/\s+/);
    return parts[parts.length - 1];
  };

  const isPlayerHome = teamonename === playerTeamId;

  const handleSelectMatchCaptain = (nextName) => {
    if (!nextName || nextName === captainRef.current) return;
    captainRef.current = nextName;
    setCaptainName(nextName);
    if (time > 0) {
      logEvent(`©️ ${nextName} takes over the captain's armband!`, "normal");
    }
  };

  const reassignCaptainIfRemoved = (updatedLineup, removedPlayerName, causeText) => {
    if (!removedPlayerName || removedPlayerName !== captainRef.current) return null;
    const nextCaptain = resolveValidCaptain(updatedLineup, '');
    captainRef.current = nextCaptain;
    setCaptainName(nextCaptain);
    if (nextCaptain) {
      logEvent(`©️ Captain ${removedPlayerName} (${causeText}) — the armband passes to ${nextCaptain}!`, "normal");
    }
    return nextCaptain;
  };

  const handleTogglePlayerRole = (slotId, nextRole, player, slot) => {
    let resolvedSlot = slot;
    let resolvedPlayer = player || (lineup ? lineup[slotId] : null);
    if (!resolvedSlot) {
      const foundSlot = getFormationSlots(getSavedFormation()).find(s => s.id === slotId);
      if (foundSlot) {
        resolvedSlot = {
          ...foundSlot,
          idealPos: getIdealSlotPosition(foundSlot.role, foundSlot.x, foundSlot.y)
        };
      }
    }
    const currentRole = playerRoles[slotId] || 'normal';
    const resolvedNextRole = nextRole || (resolvedSlot ? getNextRoleForSlot(resolvedSlot, resolvedPlayer, currentRole) : 'normal');
    const nextRoles = { ...playerRoles, [slotId]: resolvedNextRole };
    setPlayerRoles(nextRoles);
    const { teamName, season } = getPlayerTeamNameAndSeason();
    if (teamName) {
      localStorage.setItem(`retro_roles_${teamName}_${season}`, JSON.stringify(nextRoles));
      updateTeamStatsInStorage(lineup, getSavedFormation(), nextRoles);
    }
    if (resolvedPlayer && resolvedSlot && time > 0) {
      const meta = getRoleMetadata(resolvedSlot, resolvedPlayer, resolvedNextRole);
      logEvent(`⚙️ Tactical duty: ${resolvedPlayer.name} (${resolvedSlot.idealPos || resolvedPlayer.position}) switched to ${meta.label}`, "normal", "neutral", { skipBanner: true });
    }
  };

  const handleChangePlayerInstruction = (slotId, nextInstruction, player, slot) => {
    let resolvedSlot = slot;
    let resolvedPlayer = player || (lineup ? lineup[slotId] : null);
    if (!resolvedSlot) {
      const foundSlot = getFormationSlots(getSavedFormation()).find(s => s.id === slotId);
      if (foundSlot) {
        resolvedSlot = {
          ...foundSlot,
          idealPos: getIdealSlotPosition(foundSlot.role, foundSlot.x, foundSlot.y)
        };
      }
    }
    const nextInstructions = { ...playerInstructions, [slotId]: nextInstruction };
    setPlayerInstructions(nextInstructions);
    const { teamName, season } = getPlayerTeamNameAndSeason();
    savePlayerInstructions(teamName, season, nextInstructions);
    if (resolvedPlayer && resolvedSlot && time > 0) {
      const roleId = playerRoles[slotId] || 'normal';
      const instrMeta = getInstructionMetadata(resolvedSlot, resolvedPlayer, roleId, nextInstruction);
      logEvent(`🎯 Instruction: ${resolvedPlayer.name} (${resolvedSlot.idealPos || resolvedPlayer.position}) set to ${instrMeta.label}`, "normal", "neutral", { skipBanner: true });
    }
  };

  const executeSwap = (playerFromBench, targetSlotId, playerToBench) => {
    const activePlayerTeamKey = isPlayerHome ? teamonename : teamtwoname;
    if (playerFromBench && playerFromBench.injuryMatchesLeft > 0) {
      alert(`${playerFromBench.name} is injured and cannot play! (${playerFromBench.injuryMatchesLeft} matches remaining)`);
      return;
    }
    if (playerFromBench && playerFromBench.suspensionMatchesLeft > 0) {
      alert(`${playerFromBench.name} is suspended and cannot play! (${playerFromBench.suspensionMatchesLeft} matches remaining)`);
      return;
    }
    const isAlreadySentOff = playerFromBench && matchCardsRef.current.some(
      c => c.teamKey === activePlayerTeamKey && c.playerName === playerFromBench.name && (c.type === 'red' || c.type === 'second_yellow')
    );
    if (isAlreadySentOff) {
      alert(`${playerFromBench.name} has been sent off and cannot return to the field!`);
      return;
    }
    if (playerFromBench && playerMinutes[playerFromBench.name] && playerMinutes[playerFromBench.name].exitedAt !== null) {
      alert(`${playerFromBench.name} has already been substituted out and cannot return to the field!`);
      return;
    }

    const { teamName, season } = getPlayerTeamNameAndSeason();

    const startingNames = new Set(Object.values(lineup).filter(Boolean).map(p => p.name));
    const isSub = playerFromBench && !startingNames.has(playerFromBench.name);
    const isPreKickoffChange = time === 0;

    if (isSub && !isPreKickoffChange) {
      const playerRedCount = matchCardsRef.current.filter(
        c => c.teamKey === activePlayerTeamKey && (c.type === 'red' || c.type === 'second_yellow')
      ).length;
      const maxAllowedOnPitch = Math.max(0, 11 - playerRedCount);
      const currentOnPitch = Object.values(lineup).filter(Boolean).length;
      if (!playerToBench && currentOnPitch >= maxAllowedOnPitch) {
        alert(`You are down to ${maxAllowedOnPitch} men due to red card(s)! Substitute an active player on the pitch or drag an existing player into this slot instead.`);
        return;
      }

      const activeRuleCupId = isEurope ? 'europe' : (isTournament ? (tournamentState?.cupId || 'tournament') : (isLeague ? 'league' : cup));
      const activeRuleCountry = leagueState?.country || '';
      const currentSubs = isPlayerHome ? homeSubs : awaySubs;
      const maxSubs = getSubstitutionLimit(activeRuleCupId, season, activeRuleCountry);
      if (currentSubs >= maxSubs) {
        alert(`You have already used all ${maxSubs} substitutions!`);
        return;
      }

      const maxStoppages = getStoppageLimit(activeRuleCupId, season, activeRuleCountry);
      const currentStoppages = isPlayerHome ? homeStoppagesUsed : awayStoppagesUsed;
      if (halfPhase !== 'HALFTIME' && time !== 0 && currentStoppages >= maxStoppages) {
        alert(`You cannot make any more substitutions during active play as you have used all ${maxStoppages} stoppage windows!`);
        return;
      }
    }

    const newLineup = { ...lineup };
    let originSlotId = null;
    Object.keys(newLineup).forEach(k => {
      if (newLineup[k] && newLineup[k].name === playerFromBench.name) {
        originSlotId = k;
      }
    });

    if (originSlotId) {
      const existingInTarget = newLineup[targetSlotId];
      newLineup[originSlotId] = existingInTarget || null;
    }

    newLineup[targetSlotId] = playerFromBench;
    lineupRef.current = newLineup;
    setLineup(newLineup);

    if (teamName) {
      localStorage.setItem(`retro_lineup_${teamName}_${season}`, JSON.stringify(newLineup));
      updateTeamStatsInStorage(newLineup, getSavedFormation());
    }

    if (isSub && isPreKickoffChange) {
      // Pre-kickoff (0') lineup adjustment: do not consume a match sub and keep starting XI / bench synced
      setSavedStartingLineup(JSON.parse(JSON.stringify(newLineup)));
      if (selectedBenchNames && selectedBenchNames.length > 0) {
        const updatedBench = selectedBenchNames.filter(n => n !== playerFromBench.name);
        if (playerToBench && !updatedBench.includes(playerToBench.name)) {
          updatedBench.push(playerToBench.name);
        }
        setSelectedBenchNames(updatedBench);
        if (teamName) {
          localStorage.setItem(`retro_bench_${teamName}_${season}`, JSON.stringify(updatedBench));
        }
      }
      if (playerToBench) {
        reassignCaptainIfRemoved(newLineup, playerToBench.name, "replaced before kickoff");
      }
      setPlayerMinutes(prev => {
        const next = { ...prev };
        if (playerToBench && next[playerToBench.name]) {
          next[playerToBench.name] = {
            ...next[playerToBench.name],
            started: false,
            enteredAt: null,
            exitedAt: null,
            minutesPlayed: 0
          };
        }
        if (playerFromBench && next[playerFromBench.name]) {
          next[playerFromBench.name] = {
            ...next[playerFromBench.name],
            started: true,
            enteredAt: 0,
            exitedAt: null,
            minutesPlayed: 0
          };
        }
        return next;
      });
    } else if (isSub) {
      if (isPlayerHome) {
        setHomeSubs(prev => prev + 1);
        logEvent(`🔄 Sub: ${playerFromBench.name} comes on for ${playerToBench ? playerToBench.name : "empty slot"}!`, "normal");
      } else {
        setAwaySubs(prev => prev + 1);
        logEvent(`🔄 Sub: ${playerFromBench.name} comes on for ${playerToBench ? playerToBench.name : "empty slot"}!`, "normal");
      }

      if (playerToBench) {
        reassignCaptainIfRemoved(newLineup, playerToBench.name, "substituted");
      }

      setPlayerMinutes(prev => {
        const next = { ...prev };
        if (playerToBench && next[playerToBench.name]) {
          const entryTime = next[playerToBench.name].enteredAt !== null ? next[playerToBench.name].enteredAt : 0;
          next[playerToBench.name] = {
            ...next[playerToBench.name],
            exitedAt: time,
            minutesPlayed: next[playerToBench.name].minutesPlayed + (time - entryTime),
            enteredAt: null
          };
        }
        if (playerFromBench && next[playerFromBench.name]) {
          next[playerFromBench.name] = {
            ...next[playerFromBench.name],
            enteredAt: time,
            exitedAt: null
          };
        }
        return next;
      });
    } else if (time > 0) {
      logEvent(`⚙️ Tactical realignment: ${playerFromBench.name} moved to ${targetSlotId.replace('-', ' ').toUpperCase()}`, "normal", "neutral", { skipBanner: true });
    }
  };

  const removePlayerFromField = (slotId, player) => {
    const { teamName, season } = getPlayerTeamNameAndSeason();
    const newLineup = { ...lineup };
    newLineup[slotId] = null;
    lineupRef.current = newLineup;
    setLineup(newLineup);

    if (teamName) {
      localStorage.setItem(`retro_lineup_${teamName}_${season}`, JSON.stringify(newLineup));
      updateTeamStatsInStorage(newLineup, getSavedFormation());
    }

    setPlayerMinutes(prev => {
      const next = { ...prev };
      if (player && next[player.name]) {
        const entryTime = next[player.name].enteredAt !== null ? next[player.name].enteredAt : 0;
        next[player.name] = {
          ...next[player.name],
          exitedAt: time,
          minutesPlayed: next[player.name].minutesPlayed + (time - entryTime),
          enteredAt: null
        };
      }
      return next;
    });

    logEvent(`🤕 ${player.name} leaves the field! The team is now playing with ${Object.values(newLineup).filter(Boolean).length} players.`, "normal");
    if (player) {
      reassignCaptainIfRemoved(newLineup, player.name, "forced off injured");
    }
  };

  const handleCloseSubModal = () => {
    // Check if there are any injured players still in the starting lineup
    const injuredOnPitch = Object.values(lineup).filter(Boolean).filter(lp => lp.injuryMatchesLeft > 0);
    if (injuredOnPitch.length > 0) {
      alert(`You must substitute or remove injured players from the starting lineup before continuing! Injured: ${injuredOnPitch.map(p => p.name).join(', ')}`);
      return;
    }

    // Check if any substitutions were made and update stoppages count
    const subsAfter = isPlayerHome ? homeSubs : awaySubs;
    const subsUsed = subsAfter - subsBeforeModalOpen;
    if (subsUsed > 0 && halfPhase !== 'HALFTIME' && time !== 0) {
      if (isPlayerHome) {
        setHomeStoppagesUsed(prev => prev + 1);
      } else {
        setAwayStoppagesUsed(prev => prev + 1);
      }
    }

    setShowSubModal(false);
  };

  const handleHomeTacticChange = (newTactic) => {
    if (newTactic === homeTactic) return;
    setHomeTactic(newTactic);
    if (!isHomeDisabled && teamonename === playerTeamId) {
      setTeamInstructions(prev => ({ ...prev, mentality: newTactic }));
    }
    if (time > 0) {
      logEvent(`${teamid[teamonename].name} shifts mentality to ${newTactic.replace('_', ' ').toUpperCase()}!`, "normal");
    }
  };

  const handleAwayTacticChange = (newTactic) => {
    if (newTactic === awayTactic) return;
    setAwayTactic(newTactic);
    if (!isAwayDisabled && teamtwoname === playerTeamId) {
      setTeamInstructions(prev => ({ ...prev, mentality: newTactic }));
    }
    if (time > 0) {
      logEvent(`${teamid[teamtwoname].name} shifts mentality to ${newTactic.replace('_', ' ').toUpperCase()}!`, "normal");
    }
  };

  const handleUpdateMatchTeamInstructions = (patch) => {
    const { teamName, season } = getPlayerTeamNameAndSeason();
    const next = saveTeamTactics(teamName, season, { ...teamInstructionsRef.current, ...patch });
    teamInstructionsRef.current = next;
    setTeamInstructions(next);
    if (patch && patch.mentality) {
      if (!isHomeDisabled && teamonename === playerTeamId) {
        handleHomeTacticChange(next.mentality);
      } else if (!isAwayDisabled && teamtwoname === playerTeamId) {
        handleAwayTacticChange(next.mentality);
      }
    }
  };

  const matchTeamInstructionsSummary = `${teamInstructions.attackingFocus === 'left' ? '⬅ LEFT' : (teamInstructions.attackingFocus === 'right' ? 'RIGHT ➡' : (teamInstructions.attackingFocus === 'center' ? '🎯 CTR' : (teamInstructions.attackingFocus === 'both_flanks' ? '↔ FLANKS' : '🎲 MIXED')))} • ${teamInstructions.passing === 'long' ? 'LONG' : 'SHORT'}`;

  const handleCPUTacticChangeHome = (newTactic) => {
    if (newTactic === homeTactic) return;
    setHomeTactic(newTactic);
    if (time > 0) {
      logEvent(`${teamid[teamonename].name} changes mentality to ${newTactic.replace('_', ' ').toUpperCase()}!`, "normal");
    }
  };

  const handleCPUTacticChangeAway = (newTactic) => {
    if (newTactic === awayTactic) return;
    setAwayTactic(newTactic);
    if (time > 0) {
      logEvent(`${teamid[teamtwoname].name} changes mentality to ${newTactic.replace('_', ' ').toUpperCase()}!`, "normal");
    }
  };

  const [rollone, setrollOne] = useState(0);
  const [rolltwo, setRollTwo] = useState(0);
  const [zone12DuelBreakdown, setZone12DuelBreakdown] = useState({ home: null, away: null });

  const isD12RollActive = ACTIVE_ROLL_SYSTEM === ROLL_SYSTEM_D12_2SKILL;

  const updateZone12RollDisplay = (step, attSide) => {
    if (!step) return;
    const isHomeAtt = attSide === 'home';
    const isD12 = Boolean(step.d12Breakdown || step.rollSystem === ROLL_SYSTEM_D12_2SKILL);
    const isTie = isD12 && step.diff === 0;
    const attInfo = {
      player: step.attacker,
      pos: step.attackerPos,
      skillName: step.attackerSkillName,
      skill: step.attackerSkill,
      bonus: step.attackerBonus || 0,
      die: step.attackerDie,
      total: step.attackerTotal,
      phase: step.phase,
      zone: step.zone,
      diff: step.diff,
      requiredDiff: step.requiredDiff,
      isD12,
      d12Checks: step.d12Breakdown?.att || null,
      isTie,
      isWinner: Boolean(step.success),
      outcomeText: isD12
        ? (step.success
          ? `WIN (${step.attackerTotal} vs ${step.defenderTotal})`
          : (step.holdPossession || isTie
            ? (step.holdPossession ? `TIE • RECYCLE 🔄 (${step.attackerTotal} vs ${step.defenderTotal})` : `TIE • STOPPED (${step.attackerTotal} vs ${step.defenderTotal})`)
            : (step.counterTriggered ? `LOST • COUNTER ⚡ (${step.attackerTotal} vs ${step.defenderTotal})` : `LOST (${step.attackerTotal} vs ${step.defenderTotal})`)))
        : (step.success
          ? `WIN (${step.diff >= 0 ? `+${step.diff}` : step.diff} ≥ +${step.requiredDiff})`
          : (step.counterTriggered ? 'LOST • COUNTER ⚡' : `STOPPED (${step.diff >= 0 ? `+${step.diff}` : step.diff} < +${step.requiredDiff})`))
    };
    const defInfo = {
      player: step.defender,
      pos: step.defenderPos,
      skillName: step.defenderSkillName,
      skill: step.defenderSkill,
      bonus: step.defenderBonus || 0,
      die: step.defenderDie,
      total: step.defenderTotal,
      phase: step.phase,
      zone: step.zone,
      diff: step.diff,
      requiredDiff: step.requiredDiff,
      isD12,
      d12Checks: step.d12Breakdown?.def || null,
      isTie,
      isWinner: !step.success && !step.holdPossession,
      outcomeText: isD12
        ? (step.success
          ? `BEATEN (${step.defenderTotal} vs ${step.attackerTotal})`
          : (step.holdPossession
            ? `TIE • HELD (${step.defenderTotal} vs ${step.attackerTotal})`
            : (step.counterTriggered ? `COUNTER WIN ⚡ (${step.defenderTotal} vs ${step.attackerTotal})` : `DEFENDED ✓ (${step.defenderTotal} vs ${step.attackerTotal})`)))
        : (!step.success
          ? (step.counterTriggered ? 'COUNTER WIN ⚡' : 'DEFENDED ✓')
          : 'BEATEN')
    };
    setrollOne(isHomeAtt ? step.attackerTotal : step.defenderTotal);
    setRollTwo(isHomeAtt ? step.defenderTotal : step.attackerTotal);
    setZone12DuelBreakdown({
      home: isHomeAtt ? attInfo : defInfo,
      away: isHomeAtt ? defInfo : attInfo
    });
  };

  const renderZone12BreakdownCard = (info) => {
    if (engineMode !== ENGINE_MODE_ZONES_12 || !info) return null;
    const outcomeColor = info.isWinner
      ? '#00ff64'
      : (info.isTie ? '#00e5ff' : '#ff7b72');
    return (
      <div style={{
        marginTop: '6px',
        padding: '6px 8px',
        borderRadius: '6px',
        background: 'rgba(0, 0, 0, 0.42)',
        border: `1px solid ${info.isWinner ? 'rgba(0, 255, 100, 0.35)' : (info.isTie ? 'rgba(0, 229, 255, 0.3)' : 'rgba(255, 255, 255, 0.1)')}`,
        width: '100%',
        boxSizing: 'border-box',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        gap: '3px'
      }}>
        <div style={{ fontSize: '7.5px', fontFamily: 'Orbitron', color: '#ffd700', fontWeight: 'bold', letterSpacing: '0.4px' }}>
          {info.phase}{info.zone ? ` • ${info.zone.toUpperCase()}` : ''}
        </div>
        <div style={{ fontSize: '10px', fontWeight: 'bold', color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {info.player} <span style={{ color: '#94a3b8', fontSize: '9px' }}>({info.pos})</span>
        </div>
        {info.isD12 && Array.isArray(info.d12Checks) ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '9.5px', color: '#cbd5e1' }}>
            {info.d12Checks.map((chk, idx) => (
              <div
                key={`${chk.name}_${idx}`}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '1px 6px',
                  borderRadius: '4px',
                  background: chk.hit ? 'rgba(0, 255, 100, 0.10)' : 'rgba(255, 80, 80, 0.10)',
                  border: `1px solid ${chk.hit ? 'rgba(0, 255, 100, 0.25)' : 'rgba(255, 80, 80, 0.22)'}`
                }}
              >
                <span style={{ color: '#94a3b8', fontSize: '8.5px', fontFamily: 'Orbitron' }}>{chk.name}</span>
                <span>
                  d12:<strong style={{ color: '#fff' }}>{chk.roll}</strong>
                  <span style={{ color: '#64748b' }}> ≤ </span>
                  <strong style={{ color: '#00e5ff' }}>{chk.target}</strong>{' '}
                  <strong style={{ color: chk.hit ? '#00ff64' : '#ff6b6b' }}>{chk.hit ? '✓' : '✗'}</strong>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ fontSize: '9.5px', color: '#cbd5e1' }}>
            d10:<strong style={{ color: '#fff' }}>{info.die}</strong> + {info.skillName}:<strong style={{ color: '#00e5ff' }}>{info.skill}</strong>
            {info.bonus !== 0 && (
              <strong style={{ color: info.bonus > 0 ? '#00ff64' : '#ff6b6b' }}>
                {info.bonus > 0 ? ` +${info.bonus}` : ` ${info.bonus}`}
              </strong>
            )}
            {' = '}<strong style={{ color: '#ffd700' }}>{info.total}</strong>
          </div>
        )}
        <div style={{
          fontSize: '8px',
          fontFamily: 'Orbitron',
          fontWeight: 'bold',
          color: outcomeColor,
          marginTop: '1px'
        }}>
          {info.outcomeText}
        </div>
      </div>
    );
  };

  const [scorehome, setScoreHome] = useState(0);
  const [scoreaway, setScoreAway] = useState(0);

  // RPG states
  const [hasHomeChance, setHasHomeChance] = useState(false);
  const [hasAwayChance, setHasAwayChance] = useState(false);
  const [hasHomeScoreChance, setHasHomeScoreChance] = useState(false);
  const [hasAwayScoreChance, setHasAwayScoreChance] = useState(false);
  const [pendingSetPiece, setPendingSetPiece] = useState(null);

  const [showGoalFlash, setShowGoalFlash] = useState(false);
  const [goalSubtitle, setGoalSubtitle] = useState("");
  const [scoringTeamColors, setScoringTeamColors] = useState({ primary: "#ffd700", secondary: "#ffffff" });

  const triggerGoalFlash = (scoringTeam) => {
    // playSoundFile(goalAudioRef); // Commented out for now
    const GOAL_SUBTITLES = [
      "WHAT A STRIKE!",
      "SENSATIONAL SHOT!",
      "THE CROWD GOES WILD!",
      "UNSTOPPABLE FINISH!",
      "MAGIC MOMENT!",
      "AN ABSOLUTE BEAUTY!",
      "INTO THE BACK OF THE NET!",
      "PURE GENIUS!",
      "THEY'VE DONE IT!"
    ];
    const randomSub = GOAL_SUBTITLES[Math.floor(Math.random() * GOAL_SUBTITLES.length)];
    setGoalSubtitle(randomSub);

    if (scoringTeam) {
      setScoringTeamColors({
        primary: scoringTeam.primaryColor || "#ffd700",
        secondary: scoringTeam.secondaryColor || "#ffffff"
      });
    } else {
      setScoringTeamColors({ primary: "#ffd700", secondary: "#ffffff" });
    }

    setShowGoalFlash(true);
    setTimeout(() => {
      setShowGoalFlash(false);
    }, 3200);
  };

  // Penalty shootouts states
  const [isPenaltyShootout, setIsPenaltyShootout] = useState(false);
  const [homepenalty, setHomePenalty] = useState(0);
  const [awaypenalty, setAwayPenalty] = useState(0);
  const [penaltyFirstShooter, setPenaltyFirstShooter] = useState(null);
  const [penaltyTurn, setPenaltyTurn] = useState(null);
  const [penaltyHomeShots, setPenaltyHomeShots] = useState(0);
  const [penaltyAwayShots, setPenaltyAwayShots] = useState(0);
  const [penaltyWinner, setPenaltyWinner] = useState(null);
  const [isPenaltyCPUProcessing, setIsPenaltyCPUProcessing] = useState(false);

  const [referee] = useState(() => MATCH_REFEREES[Math.floor(Math.random() * MATCH_REFEREES.length)]);
  const isStrictReferee = STRICT_REFEREES.has(referee);

  const homeCards = useMemo(() => matchCards.filter(c => c.teamKey === teamonename), [matchCards, teamonename]);
  const awayCards = useMemo(() => matchCards.filter(c => c.teamKey === teamtwoname), [matchCards, teamtwoname]);
  const homeYellowCount = useMemo(() => homeCards.filter(c => c.type === 'yellow' || c.type === 'second_yellow').length, [homeCards]);
  const homeRedCount = useMemo(() => homeCards.filter(c => c.type === 'red' || c.type === 'second_yellow').length, [homeCards]);
  const awayYellowCount = useMemo(() => awayCards.filter(c => c.type === 'yellow' || c.type === 'second_yellow').length, [awayCards]);
  const awayRedCount = useMemo(() => awayCards.filter(c => c.type === 'red' || c.type === 'second_yellow').length, [awayCards]);

  const getPlayerMatchCardStatus = useCallback((teamKey, playerName) => {
    const pCards = matchCards.filter(c => c.teamKey === teamKey && c.playerName === playerName);
    const yellows = pCards.filter(c => c.type === 'yellow').length;
    const redCard = pCards.find(c => c.type === 'red' || c.type === 'second_yellow');
    return {
      yellows: yellows + (redCard?.type === 'second_yellow' ? 1 : 0),
      isSentOff: Boolean(redCard),
      redType: redCard ? redCard.type : null
    };
  }, [matchCards]);

  // Event feed chronicle & CM 01/02 Live Banner
  const [chronicle, setChronicle] = useState([
    {
      time: 0,
      text: `Match starting: ${teamid[teamonename]?.name || 'Home'} vs ${teamid[teamtwoname]?.name || 'Away'}`,
      type: 'normal',
      side: 'neutral'
    }
  ]);
  const [liveBanner, setLiveBanner] = useState({
    time: 0,
    text: `⚽ Match starting: ${teamid[teamonename]?.name || 'Home'} vs ${teamid[teamtwoname]?.name || 'Away'}`,
    type: 'normal',
    side: 'neutral'
  });

  // Visual ball position
  const [ballPosition, setBallPosition] = useState('center');

  // CM 01/02 Sound effects playback
  const playCMSound = useCallback((soundFile) => {
    if (!soundFile) return;
    try {
      const normalized = soundFile.toLowerCase();
      const audio = new Audio(`/sounds/cm/${normalized}`);
      audio.volume = 0.65;
      audio.play().catch(() => { });
    } catch (e) {
      // browser audio policy
    }
  }, []);

  const logEvent = useCallback((payload, type = 'normal', side = 'neutral', options = {}) => {
    let text = payload;
    let sound = null;
    let eventSide = side;

    if (payload && typeof payload === 'object') {
      text = payload.text || String(payload);
      sound = payload.sound || null;
      // Only fallback to payload.side if the caller didn't specify an explicit home/away side
      if ((!side || side === 'neutral') && payload.side && (payload.side === 'home' || payload.side === 'away')) {
        eventSide = payload.side;
      }
    }

    if (sound) {
      playCMSound(sound);
    }

    const activeClockLbl = options?.clockLabel || formatMatchClock(clockStateRef.current.time, clockStateRef.current.stoppageMinutes);
    const newEvent = { time: activeClockLbl, text: String(text), type, side: eventSide };
    setChronicle(prev => [newEvent, ...prev]);
    if (!options?.skipBanner) {
      setLiveBanner(newEvent);
    }
  }, [playCMSound]);

  const getTeamLineup = useCallback((teamKey) => {
    if (teamKey === null || teamKey === undefined) return null;
    if (teamKey === playerTeamId) {
      return (lineup && Object.keys(lineup).length > 0) ? lineup : null;
    }
    if (cpuLineups && cpuLineups[teamKey] && Object.keys(cpuLineups[teamKey]).length > 0) {
      return cpuLineups[teamKey];
    }
    if (teamKey === teamonename && !isHomeDisabled && lineup && Object.keys(lineup).length > 0) {
      return lineup;
    }
    if (teamKey === teamtwoname && !isAwayDisabled && lineup && Object.keys(lineup).length > 0) {
      return lineup;
    }
    return null;
  }, [playerTeamId, lineup, cpuLineups, teamonename, teamtwoname, isHomeDisabled, isAwayDisabled]);

  const getCommentaryBarStyle = () => {
    if (!liveBanner) {
      return { background: '#092131', color: '#ffdd44', borderColor: '#00a2a2' };
    }
    if (liveBanner.type === 'goal') {
      return {
        background: '#cc0000',
        color: '#ffffff',
        borderColor: '#ffd700'
      };
    }
    if (liveBanner.type === 'yellow-card') {
      return {
        background: '#b8860b',
        color: '#ffffff',
        borderColor: '#ffd700'
      };
    }
    if (liveBanner.type === 'red-card') {
      return {
        background: '#b3001b',
        color: '#ffffff',
        borderColor: '#ff4d6d'
      };
    }
    if (liveBanner.type === 'foul') {
      return {
        background: '#4a2b00',
        color: '#ffe8cc',
        borderColor: '#ff9800'
      };
    }
    if (liveBanner.side === 'home' && teamid[teamonename]?.primaryColor) {
      const bg = teamid[teamonename].primaryColor;
      return {
        background: bg,
        color: getContrastText(bg),
        borderColor: teamid[teamonename].secondaryColor || '#ffffff'
      };
    }
    if (liveBanner.side === 'away' && teamid[teamtwoname]?.primaryColor) {
      const bg = teamid[teamtwoname].primaryColor;
      return {
        background: bg,
        color: getContrastText(bg),
        borderColor: teamid[teamtwoname].secondaryColor || '#ffffff'
      };
    }
    return {
      background: '#092131',
      color: '#e0f0f5',
      borderColor: '#00a2a2'
    };
  };

  // Persistent refs for audio elements to prevent recreation on re-renders
  const crowdAudioRef = useRef(null);
  const kickAudioRef = useRef(null);
  const whistleAudioRef = useRef(null);
  const finalWhistleAudioRef = useRef(null);
  // const goalAudioRef = useRef(null); // Commented out for now

  // Transition tracking refs for whistles
  const prevTimeRef = useRef(0);
  const prevIsGameOverRef = useRef(false);
  const prevIsPenaltyShootoutRef = useRef(false);

  // Initialize audio files on mount and cleanup on unmount
  useEffect(() => {
    crowdAudioRef.current = new Audio('/sounds/crowd.mp3');
    crowdAudioRef.current.loop = true;
    crowdAudioRef.current.volume = 0.2; // Ambient background crowd volume

    kickAudioRef.current = new Audio('/sounds/ball-kick.mp3');
    kickAudioRef.current.volume = 0.5;

    whistleAudioRef.current = new Audio('/sounds/whistle.mp3');
    whistleAudioRef.current.volume = 0.6;

    finalWhistleAudioRef.current = new Audio('/sounds/final_whistle.mp3');
    finalWhistleAudioRef.current.volume = 0.6;

    // goalAudioRef.current = new Audio('/sounds/goal.mp3'); // Commented out for now
    // goalAudioRef.current.volume = 0.6;

    return () => {
      if (crowdAudioRef.current) {
        crowdAudioRef.current.pause();
        crowdAudioRef.current = null;
      }
      if (kickAudioRef.current) {
        kickAudioRef.current.pause();
        kickAudioRef.current = null;
      }
      if (whistleAudioRef.current) {
        whistleAudioRef.current.pause();
        whistleAudioRef.current = null;
      }
      if (finalWhistleAudioRef.current) {
        finalWhistleAudioRef.current.pause();
        finalWhistleAudioRef.current = null;
      }
      // if (goalAudioRef.current) {
      //   goalAudioRef.current.pause();
      //   goalAudioRef.current = null;
      // }
    };
  }, []);

  // Helper to play sound with error handling for autoplay restrictions
  const playSoundFile = (audioRef) => {
    if (audioRef && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(err => {
        console.log("Audio playback blocked by browser/user interaction policies:", err);
      });
    }
  };

  // Play ball-kick.mp3 whenever ballPosition changes during active play
  useEffect(() => {
    if (time > 0 && !isGameOver && !isPenaltyShootout) {
      playSoundFile(kickAudioRef);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ballPosition]);

  // Play crowd.mp3 in the background when simulation is running/active
  const shouldPlayCrowd = !isGameOver && !isPenaltyShootout && (playMode === "manual" ? true : isPlaying);
  useEffect(() => {
    if (!crowdAudioRef.current) return;
    if (shouldPlayCrowd) {
      crowdAudioRef.current.play().catch(err => {
        console.log("Crowd audio playback failed:", err);
      });
    } else {
      crowdAudioRef.current.pause();
    }
  }, [shouldPlayCrowd]);

  // Manage referee whistle sounds on key match transitions
  useEffect(() => {
    if (prevHalfPhaseRef.current === 'SECOND_HALF' && halfPhase === 'EXTRA_TIME') {
      playSoundFile(whistleAudioRef);
    }

    if (prevHalfPhaseRef.current === 'FIRST_HALF' && halfPhase === 'HALFTIME') {
      playSoundFile(finalWhistleAudioRef);
    } else if (prevHalfPhaseRef.current === 'SECOND_HALF' && halfPhase === 'FULLTIME') {
      playSoundFile(finalWhistleAudioRef);
    } else if (prevTimeRef.current < 120 && time === 120) {
      playSoundFile(finalWhistleAudioRef);
    }

    if (!prevIsGameOverRef.current && isGameOver && isPenaltyShootout) {
      playSoundFile(finalWhistleAudioRef);
    }

    prevTimeRef.current = time;
    prevHalfPhaseRef.current = halfPhase;
    prevIsGameOverRef.current = isGameOver;
    prevIsPenaltyShootoutRef.current = isPenaltyShootout;
  }, [time, halfPhase, isGameOver, isPenaltyShootout]);

  const renderKit = (team) => {
    if (!team) return <div className="empty-kit-slot">?</div>;
    if (team.primaryColor) {
      return <TeamFlag primaryColor={team.primaryColor} secondaryColor={team.secondaryColor} size={120} />;
    }
    try {
      return <img className='kitimage' src={require('../assets/images/kits/' + team.kit)} alt={`${team.name} kit`} />;
    } catch (e) {
      return <div className="empty-kit-slot">👕</div>;
    }
  };

  const year = (() => {
    if (leagueState && leagueState.season) {
      const yearStr = leagueState.season.split("/")[0];
      const yr = parseInt(yearStr);
      if (!isNaN(yr)) return yr;
    }
    if (tournamentState && tournamentState.cupId) {
      const cupId = tournamentState.cupId;
      const match = cupId.match(/\d+/);
      if (match) {
        const yr = parseInt(match[0]);
        return yr < 50 ? 2000 + yr : 1900 + yr;
      }
    }
    if (cup) {
      const match = cup.match(/\d+/);
      if (match) {
        const yr = parseInt(match[0]);
        return yr < 50 ? 2000 + yr : 1900 + yr;
      }
    }
    return 1995; // default fallback
  })();

  const playerFormation = getSavedFormation();

  const homeFormation = (playerTeamId !== null && teamonename === playerTeamId)
    ? playerFormation
    : getCPUFormation(teamid[teamonename], teamid[teamtwoname], year);

  const awayFormation = (playerTeamId !== null && teamtwoname === playerTeamId)
    ? playerFormation
    : getCPUFormation(teamid[teamtwoname], teamid[teamonename], year);

  const [homeDetails, setHomeDetails] = useState(() => getTeamDetailsSync(teamid?.[teamonename]?.name, year));
  const [awayDetails, setAwayDetails] = useState(() => getTeamDetailsSync(teamid?.[teamtwoname]?.name, year));

  useEffect(() => {
    let isMounted = true;
    const loadDetails = async () => {
      try {
        if (teamid?.[teamonename]?.name) {
          const hDet = await getTeamDetails(teamid[teamonename].name, year);
          if (isMounted && hDet) setHomeDetails(hDet);
        }
        if (teamid?.[teamtwoname]?.name) {
          const aDet = await getTeamDetails(teamid[teamtwoname].name, year);
          if (isMounted && aDet) setAwayDetails(aDet);
        }
      } catch (err) {
        console.warn("Failed to load team details in Match:", err);
      }
    };
    loadDetails();
    return () => { isMounted = false; };
  }, [teamid, teamonename, teamtwoname, year]);

  const isHomePlayer = playerTeamId !== null && teamonename === playerTeamId;
  const isAwayPlayer = playerTeamId !== null && teamtwoname === playerTeamId;

  const getPlayerCustomManager = () => {
    try {
      const profRaw = localStorage.getItem("retro_manager_profile");
      if (profRaw) {
        const p = JSON.parse(profRaw);
        if (p?.name && p.name.trim()) return p.name.trim();
      }
    } catch (e) { }
    if (leagueState?.managerName && leagueState.managerName.trim()) {
      return leagueState.managerName.trim();
    }
    if (tournamentState?.managerName && tournamentState.managerName.trim()) {
      return tournamentState.managerName.trim();
    }
    return "";
  };

  const getPlayerCustomNationality = () => {
    try {
      const profRaw = localStorage.getItem("retro_manager_profile");
      if (profRaw) {
        const p = JSON.parse(profRaw);
        if (p?.nationality && p.nationality.trim()) return p.nationality.trim();
      }
    } catch (e) { }
    return leagueState?.managerNationality || tournamentState?.managerNationality || "";
  };

  const customManager = getPlayerCustomManager();
  const customNationality = getPlayerCustomNationality();

  const homeManagerName = isHomePlayer
    ? (customManager || homeDetails?.manager?.name || "")
    : (homeDetails?.manager?.name || "");

  const awayManagerName = isAwayPlayer
    ? (customManager || awayDetails?.manager?.name || "")
    : (awayDetails?.manager?.name || "");

  const homeManagerNationality = isHomePlayer
    ? (customNationality || homeDetails?.manager?.nationality || "")
    : (homeDetails?.manager?.nationality || "");

  const awayManagerNationality = isAwayPlayer
    ? (customNationality || awayDetails?.manager?.nationality || "")
    : (awayDetails?.manager?.nationality || "");

  const venueInfo = resolveMatchVenue({
    isLeague,
    isEurope,
    isTournament,
    leagueState,
    tournamentState,
    homeTeamName: teamid?.[teamonename]?.name,
    awayTeamName: teamid?.[teamtwoname]?.name,
    homeStadium: homeDetails?.stadium
  });
  const stadiumName = venueInfo.name
    ? (venueInfo.city ? `${venueInfo.name}, ${venueInfo.city}` : venueInfo.name)
    : "";
  const stadiumCapacity = venueInfo.capacity || 0;

  const attendanceInfo = useMemo(() => {
    if (!stadiumCapacity || !teamid?.[teamonename] || !teamid?.[teamtwoname]) return null;
    const seed = `${teamid[teamonename].name}_${teamid[teamtwoname].name}_${year}`;
    if (venueInfo.badgeLabel) {
      // Iconic neutral finals & international tournament fixtures draw near-capacity crowds (93%-100%)
      let hash = 0;
      for (let i = 0; i < seed.length; i += 1) {
        hash = ((hash << 5) - hash + seed.charCodeAt(i)) | 0;
      }
      const pct = 93 + (Math.abs(hash) % 8); // 93..100%
      return {
        attendance: Math.round((stadiumCapacity * pct) / 100),
        percent: pct
      };
    }
    return calculateMatchAttendance(teamid[teamonename], teamid[teamtwoname], stadiumCapacity, seed);
  }, [stadiumCapacity, teamid, teamonename, teamtwoname, year, venueInfo.badgeLabel]);

  const getBaseStat = (teamKey, statType) => {
    const isHome = teamKey === teamonename;
    const formation = isHome ? homeFormation : awayFormation;

    // If this is the player's team and we have a lineup, compute base stat using saved starting roles & balanced mentality
    if (playerTeamId !== null && teamKey === playerTeamId && lineup && Object.keys(lineup).filter(k => lineup[k]).length >= 7) {
      const startingRoles = (savedStartingRoles && Object.keys(savedStartingRoles).length > 0) ? savedStartingRoles : playerRoles;
      const baseCalc = calculateTeamTacticalStats(lineup, formation, startingRoles, 'balanced');
      return baseCalc[statType] !== undefined ? baseCalc[statType] : 3;
    }

    // If CPU team has an active lineup, compute base stat (normal roles, balanced mentality)
    if (cpuLineups && cpuLineups[teamKey] && Object.keys(cpuLineups[teamKey]).filter(k => cpuLineups[teamKey][k]).length >= 7) {
      const baseCalc = calculateTeamTacticalStats(cpuLineups[teamKey], formation, {}, 'balanced');
      return baseCalc[statType] !== undefined ? baseCalc[statType] : 3;
    }

    if (cpuStats && cpuStats[teamKey] && cpuStats[teamKey][statType] !== undefined) {
      return cpuStats[teamKey][statType];
    }
    if (teamid && teamid[teamKey] && teamid[teamKey][statType] !== undefined) {
      return teamid[teamKey][statType];
    }
    return 3;
  };

  const getModifiedStat = (teamKey, statType) => {
    const baseValue = getBaseStat(teamKey, statType);
    const isHome = teamKey === teamonename;
    const tactic = isHome ? homeTactic : awayTactic;
    const counter = isHome ? homeCounter : awayCounter;
    const pressing = isHome ? homePressing : awayPressing;
    const oppPressing = isHome ? awayPressing : homePressing;
    const pressingDuration = isHome ? homePressingDuration : awayPressingDuration;
    const formation = isHome ? homeFormation : awayFormation;

    const isPlayerSide = playerTeamId !== null && teamKey === playerTeamId;
    const activeLineup = isPlayerSide ? lineup : (cpuLineups ? cpuLineups[teamKey] : null);
    const activeRoles = isPlayerSide ? playerRoles : (cpuRoles && cpuRoles[teamKey] ? cpuRoles[teamKey] : {});

    return computeModifiedStat(
      baseValue,
      statType,
      tactic,
      counter,
      pressing,
      oppPressing,
      pressingDuration,
      formation,
      null,
      activeLineup,
      activeRoles
    );
  };

  const getActiveRolesForTeam = (teamKey) => {
    if (playerTeamId !== null && teamKey === playerTeamId) return playerRoles || {};
    if (teamKey === teamonename && !isHomeDisabled && !cpuLineupsRef.current[teamonename]) return playerRoles || {};
    if (teamKey === teamtwoname && !isAwayDisabled && !cpuLineupsRef.current[teamtwoname]) return playerRoles || {};
    return (cpuRoles && cpuRoles[teamKey]) ? cpuRoles[teamKey] : {};
  };

  const getCpuAiMemory = (teamKey) => {
    if (!teamKey) return null;
    if (!cpuAiMemoryRef.current[teamKey]) {
      cpuAiMemoryRef.current[teamKey] = createCPUMatchMemory();
    }
    return cpuAiMemoryRef.current[teamKey];
  };

  const getActiveInstructionsForTeam = (teamKey) => {
    if (playerTeamId !== null && teamKey === playerTeamId) return playerInstructions || {};
    if (teamKey === teamonename && !isHomeDisabled && !cpuLineupsRef.current[teamonename]) return playerInstructions || {};
    if (teamKey === teamtwoname && !isAwayDisabled && !cpuLineupsRef.current[teamtwoname]) return playerInstructions || {};
    return cpuInstructionsRef.current[teamKey] || cpuInstructions[teamKey] || {};
  };

  const extractMatchScorersAndAssists = () => {
    const events = matchGoalEventsRef.current || [];
    const scorers = events.map(e => e.scorer).filter(Boolean).sort((a, b) => a.minute - b.minute);
    const assists = events.map(e => e.assister).filter(Boolean).sort((a, b) => a.minute - b.minute);
    return { scorers, assists };
  };

  // Load CPU authentic starting lineups, rotation, tactical roles, and dynamic strength ratings
  useEffect(() => {
    let isMounted = true;
    const loadCPUSquads = async () => {
      if (!teamid) return;
      const newStats = {};
      const newLineups = {};
      const newBenches = {};
      const newRoles = {};
      const currentCalEvent = leagueState?.calendar ? leagueState.calendar[leagueState.calendarIndex] : null;
      const isDomCup = isLeague && currentCalEvent && (currentCalEvent.type === "domestic_cup" || currentCalEvent.isDomesticCup);
      const isLeaguePlayoff = isLeague && currentCalEvent && (currentCalEvent.type === "league_playoff" || currentCalEvent.isLeaguePlayoff);
      const isCupMatch = Boolean(cup || isEurope || isDomCup || isLeaguePlayoff || isTournament || (!isLeague && !isEurope));

      // Home team if CPU
      if (teamonename !== null && teamonename !== playerTeamId && teamid[teamonename]) {
        const hTeam = teamid[teamonename];
        const oppTeam = teamid[teamtwoname];
        const res = await getCPUMatchLineupAndStats(
          hTeam.name,
          hTeam,
          year,
          homeFormation,
          isCupMatch,
          oppTeam,
          true,
          teamtwoname === playerTeamId ? lineup : null,
          awayFormation
        );
        if (res && res.stats) {
          newStats[teamonename] = res.baseStats || res.stats;
          newLineups[teamonename] = res.lineup;
          newBenches[teamonename] = res.bench;
          newRoles[teamonename] = res.roles || {};
          if (isMounted && res.mentality) {
            homeTacticRef.current = res.mentality;
            setHomeTactic(res.mentality);
          }
        }
      }

      // Away team if CPU
      if (teamtwoname !== null && teamtwoname !== playerTeamId && teamid[teamtwoname]) {
        const aTeam = teamid[teamtwoname];
        const oppTeam = teamid[teamonename];
        const res = await getCPUMatchLineupAndStats(
          aTeam.name,
          aTeam,
          year,
          awayFormation,
          isCupMatch,
          oppTeam,
          false,
          teamonename === playerTeamId ? lineup : null,
          homeFormation
        );
        if (res && res.stats) {
          newStats[teamtwoname] = res.baseStats || res.stats;
          newLineups[teamtwoname] = res.lineup;
          newBenches[teamtwoname] = res.bench;
          newRoles[teamtwoname] = res.roles || {};
          if (isMounted && res.mentality) {
            awayTacticRef.current = res.mentality;
            setAwayTactic(res.mentality);
          }
        }
      }

      if (isMounted) {
        cpuLineupsRef.current = newLineups;
        cpuRolesRef.current = newRoles;
        const initInstructions = {};
        const initTeamTactics = {};

        if (newLineups[teamonename] && teamid[teamonename]) {
          const memH = createCPUMatchMemory();
          cpuAiMemoryRef.current[teamonename] = memH;
          const aiH = updateCPUTacticalAI({
            memory: memH,
            teamName: teamid[teamonename].name,
            lineup: newLineups[teamonename],
            formationKey: homeFormation,
            roles: newRoles[teamonename] || {},
            posture: homeTacticRef.current === 'defense' ? 'defensive' : (homeTacticRef.current === 'attack' ? 'attacking' : 'balanced'),
            tier: 0,
            isHomeSide: true,
            oppMentality: awayTacticRef.current,
            currentMatchTime: 0,
            isStrictReferee,
            matchCards: matchCardsRef.current,
            teamKey: teamonename
          });
          initInstructions[teamonename] = aiH.instructions;
          initTeamTactics[teamonename] = aiH.teamTactics;
          setHomeCounter(Boolean(aiH.teamTactics.counterAttack));
        }

        if (newLineups[teamtwoname] && teamid[teamtwoname]) {
          const memA = createCPUMatchMemory();
          cpuAiMemoryRef.current[teamtwoname] = memA;
          const aiA = updateCPUTacticalAI({
            memory: memA,
            teamName: teamid[teamtwoname].name,
            lineup: newLineups[teamtwoname],
            formationKey: awayFormation,
            roles: newRoles[teamtwoname] || {},
            posture: awayTacticRef.current === 'defense' ? 'defensive' : (awayTacticRef.current === 'attack' ? 'attacking' : 'balanced'),
            tier: 0,
            isHomeSide: false,
            oppMentality: homeTacticRef.current,
            currentMatchTime: 0,
            isStrictReferee,
            matchCards: matchCardsRef.current,
            teamKey: teamtwoname
          });
          initInstructions[teamtwoname] = aiA.instructions;
          initTeamTactics[teamtwoname] = aiA.teamTactics;
          setAwayCounter(Boolean(aiA.teamTactics.counterAttack));
        }

        cpuInstructionsRef.current = { ...cpuInstructionsRef.current, ...initInstructions };
        cpuTeamTacticsRef.current = { ...cpuTeamTacticsRef.current, ...initTeamTactics };
        setCpuInstructions(prev => ({ ...prev, ...initInstructions }));
        setCpuStats(newStats);
        setCpuLineups(newLineups);
        setCpuBenches(newBenches);
        setCpuRoles(newRoles);
      }
    };

    loadCPUSquads();
    return () => { isMounted = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamonename, teamtwoname, playerTeamId, year, homeFormation, awayFormation, cup, isEurope]);

  const adjustCPUTactic = (teamKey, opponentKey, scoreSelf, scoreOpp, isHomeSide, setTacticSetter, setCounterSetter, setPressingSetter, currentMatchTime) => {
    const team = teamid[teamKey];
    const opp = teamid[opponentKey];
    if (!team || !opp) return;

    const selfFormation = isHomeSide ? homeFormation : awayFormation;
    const oppFormation = isHomeSide ? awayFormation : homeFormation;
    const selfLineup = cpuLineupsRef.current[teamKey] || cpuLineups[teamKey] || {};
    const oppLineup = (opponentKey === playerTeamId) ? (lineupRef.current || lineup) : (cpuLineupsRef.current[opponentKey] || cpuLineups[opponentKey] || {});
    const oppActiveRoles = (opponentKey === playerTeamId) ? (playerRoles || {}) : (cpuRolesRef.current[opponentKey] || cpuRoles[opponentKey] || {});
    const oppActiveMentality = isHomeSide ? awayTacticRef.current : homeTacticRef.current;
    const currentTactic = isHomeSide ? homeTacticRef.current : awayTacticRef.current;
    const currentTeamRoles = cpuRolesRef.current[teamKey] || cpuRoles[teamKey] || {};

    let proposedTactic = currentTactic;
    let proposedRoles = currentTeamRoles;

    const plan = runCPUTacticAdjustment({
      team,
      opp,
      lineup: selfLineup,
      formation: selfFormation,
      oppLineup,
      oppFormation,
      oppRoles: oppActiveRoles,
      oppMentality: oppActiveMentality,
      scoreSelf,
      scoreOpp,
      isLeg2,
      leg1HomeScore,
      leg1AwayScore,
      currentMatchTime,
      isHomeSide,
      currentMentality: currentTactic,
      currentRoles: currentTeamRoles,
      setTactic: (t) => { proposedTactic = t; },
      setRoles: (r) => { proposedRoles = r; }
    });

    const setTactic = isHomeSide ? setHomeTactic : setAwayTactic;
    const teamName = team.name;

    // Update CPU player roles and log if roles changed during active play
    const prevSummary = summarizeActiveRoles(selfLineup, selfFormation, currentTeamRoles)
      .map(s => `${s.lastName} (${s.shortLabel})`).join(', ');
    const nextSummary = summarizeActiveRoles(selfLineup, selfFormation, proposedRoles)
      .map(s => `${s.lastName} (${s.shortLabel})`).join(', ');

    if (prevSummary !== nextSummary) {
      cpuRolesRef.current = {
        ...cpuRolesRef.current,
        [teamKey]: proposedRoles
      };
      setCpuRoles(prev => ({
        ...prev,
        [teamKey]: proposedRoles
      }));
      if (currentMatchTime > 3 && nextSummary) {
        logEvent(`🧠 ${teamName} tactical shift: ${nextSummary}`, "normal", "neutral", { skipBanner: true });
      }
    }

    const tacticChanged = proposedTactic !== currentTactic;

    if (tacticChanged) {
      if (isHomeSide) {
        homeTacticRef.current = proposedTactic;
      } else {
        awayTacticRef.current = proposedTactic;
      }
      setTactic(proposedTactic);
      // Only log mid-match mentality changes after initial kickoff synchronization (> 3')
      if (currentMatchTime > 3) {
        const label = proposedTactic === 'defense' ? 'DEFENSIVE' : (proposedTactic === 'attack' ? 'ATTACKING' : 'NORMAL');
        logEvent(`📋 ${teamName} changes mentality to ${label}!`, "normal", "neutral", { skipBanner: true });
      }
    }

    // Dynamic CPU Playbook Instructions, Counter-Attack & Smart Tackling
    if (selfLineup && Object.keys(selfLineup).filter(k => selfLineup[k]).length >= 7) {
      const mem = getCpuAiMemory(teamKey);
      const aiRes = updateCPUTacticalAI({
        memory: mem,
        teamName,
        lineup: selfLineup,
        formationKey: selfFormation,
        roles: proposedRoles,
        posture: plan?.posture || (proposedTactic === 'defense' ? 'defensive' : (proposedTactic === 'attack' ? 'attacking' : 'balanced')),
        tier: plan?.tier ?? 0,
        scoreSelf,
        scoreOpp,
        isLeg2,
        leg1HomeScore,
        leg1AwayScore,
        isHomeSide,
        oppMentality: oppActiveMentality,
        currentMatchTime,
        isStrictReferee,
        matchCards: matchCardsRef.current,
        teamKey
      });

      cpuInstructionsRef.current = {
        ...cpuInstructionsRef.current,
        [teamKey]: aiRes.instructions
      };
      setCpuInstructions(prev => ({
        ...prev,
        [teamKey]: aiRes.instructions
      }));
      cpuTeamTacticsRef.current = {
        ...cpuTeamTacticsRef.current,
        [teamKey]: aiRes.teamTactics
      };
      if (setCounterSetter) {
        setCounterSetter(Boolean(aiRes.teamTactics.counterAttack));
      }
      if (currentMatchTime > 3 && Array.isArray(aiRes.logMessages)) {
        aiRes.logMessages.forEach((msg) => {
          logEvent(msg, "normal", "neutral", { skipBanner: true });
        });
      }
    }
  };

  const handleSubstitution = (isHome) => {
    const { season } = getPlayerTeamNameAndSeason();
    const activeRuleCupId = isEurope ? 'europe' : (isTournament ? (tournamentState?.cupId || 'tournament') : (isLeague ? 'league' : cup));
    const maxSubs = getSubstitutionLimit(activeRuleCupId, season, leagueState?.country || '');
    if (isHome) {
      if (homeSubs >= maxSubs) return;
      setHomeSubs(prev => prev + 1);
      logEvent(`🔄 Substitution for ${teamid[teamonename].name}: fresh legs brought on!`, "normal");
    } else {
      if (awaySubs >= maxSubs) return;
      setAwaySubs(prev => prev + 1);
      logEvent(`🔄 Substitution for ${teamid[teamtwoname].name}: fresh legs brought on!`, "normal");
    }
  };

  const finalizePendingWhistleIfStoppageDone = () => {
    const cur = clockStateRef.current;
    if (cur.halfPhase === 'FIRST_HALF' && cur.time === 45 && cur.stoppageAddedTotal > 0 && cur.stoppageMinutes >= cur.stoppageAddedTotal) {
      syncMatchClock({ time: 45, stoppageMinutes: 0, stoppageAddedTotal: 0, halfPhase: 'HALFTIME' });
      return true;
    }
    if (cur.halfPhase === 'SECOND_HALF' && cur.time === 90 && cur.stoppageAddedTotal > 0 && cur.stoppageMinutes >= cur.stoppageAddedTotal) {
      syncMatchClock({ time: 90, stoppageMinutes: 0, stoppageAddedTotal: 0, halfPhase: 'END_OF_REGULATION' });
      return true;
    }
    return false;
  };

  const stepMatchClockAndAnnounce = (stepMins = 1) => {
    const nextClock = advanceMatchClock(clockStateRef.current, stepMins);
    syncMatchClock(nextClock);
    if (nextClock.announcedAdded > 0) {
      logEvent(
        `⏱️ Fourth official signals +${nextClock.announcedAdded} minute${nextClock.announcedAdded > 1 ? 's' : ''} of ${nextClock.time === 45 ? '1st-half' : '2nd-half'} stoppage time!`,
        "normal",
        "neutral",
        { clockLabel: nextClock.label }
      );
    }
    return nextClock;
  };

  function increaseTime() {
    if (isGameOver) return;

    const prevClock = clockStateRef.current;
    const isHalfStart = (prevClock.time === 0 && prevClock.halfPhase === 'FIRST_HALF') ||
      prevClock.halfPhase === 'HALFTIME' ||
      (prevClock.time === 90 && prevClock.halfPhase === 'EXTRA_TIME' && prevClock.stoppageMinutes === 0);

    // 12-Box Engine advances strictly +1' per step (Step 1, Step 2, Step 3)
    const timeDelta = engineMode === ENGINE_MODE_ZONES_12 ? 1 : 3;
    const nextClock = stepMatchClockAndAnnounce(timeDelta);
    const nextTime = nextClock.time;
    const nextMilestone = nextClock.halfPhase === 'FIRST_HALF' ? 45 : (nextClock.halfPhase === 'SECOND_HALF' ? 90 : 120);
    let zoneRes = null;

    if (engineMode === ENGINE_MODE_ZONES_12) {
      const homeLineupData = resolveLiveLineup(teamonename);
      const awayLineupData = resolveLiveLineup(teamtwoname);
      const homeRolesActive = getActiveRolesForTeam(teamonename);
      const awayRolesActive = getActiveRolesForTeam(teamtwoname);
      const homeTeamObj = teamid[teamonename] || {};
      const awayTeamObj = teamid[teamtwoname] || {};
      const postGoalKickoffSide = isHalfStart ? null : zone12KickoffPendingRef.current;
      const isKickoffRestart = Boolean(isHalfStart || postGoalKickoffSide);
      const activeRecycleState = (isHalfStart || postGoalKickoffSide) ? null : zone12RecycleRef.current;
      zone12KickoffPendingRef.current = null;
      zone12RecycleRef.current = null;
      const activeHumanTeamTactics = teamInstructionsRef.current;
      const cpuHomeTactics = cpuTeamTacticsRef.current[teamonename] || {};
      const cpuAwayTactics = cpuTeamTacticsRef.current[teamtwoname] || {};
      const homeTeamTactics = (!isHomeDisabled && teamonename === playerTeamId)
        ? activeHumanTeamTactics
        : {
          mentality: homeTactic,
          counterAttack: cpuHomeTactics.counterAttack ?? homeCounter,
          pressing: homePressing,
          attackingFocus: cpuHomeTactics.attackingFocus || 'mixed',
          passing: cpuHomeTactics.passing || 'short',
          tackling: cpuHomeTactics.tackling || 'normal'
        };
      const awayTeamTactics = (!isAwayDisabled && teamtwoname === playerTeamId)
        ? activeHumanTeamTactics
        : {
          mentality: awayTactic,
          counterAttack: cpuAwayTactics.counterAttack ?? awayCounter,
          pressing: awayPressing,
          attackingFocus: cpuAwayTactics.attackingFocus || 'mixed',
          passing: cpuAwayTactics.passing || 'short',
          tackling: cpuAwayTactics.tackling || 'normal'
        };

      const peekStep2Clock = advanceMatchClock(nextClock, 1, { fixedAddedMinutes: nextClock.stoppageAddedTotal || 2 });
      const peekStep3Clock = advanceMatchClock(peekStep2Clock, 1, { fixedAddedMinutes: peekStep2Clock.stoppageAddedTotal || 2 });

      zoneRes = simulateZone12Possession({
        homeLineup: homeLineupData,
        awayLineup: awayLineupData,
        homeRoles: homeRolesActive,
        awayRoles: awayRolesActive,
        homeInstructions: getActiveInstructionsForTeam(teamonename),
        awayInstructions: getActiveInstructionsForTeam(teamtwoname),
        homeTeamTactics,
        awayTeamTactics,
        homeFormation,
        awayFormation,
        homeTactic,
        awayTactic,
        homeTeam: homeTeamObj,
        awayTeam: awayTeamObj,
        minute: nextTime,
        maxMinute: nextMilestone,
        stepMinuteLabels: {
          step1: nextClock.label,
          step2: peekStep2Clock.label,
          step3: peekStep3Clock.label
        },
        preferredAttacker: isHalfStart ? null : (postGoalKickoffSide || zone12NextAttackerRef.current),
        isKickoffRestart,
        recycleState: activeRecycleState
      });
    }

    const minuteScale = timeDelta / 3;

    // Deplete individual player conditions for the active lineup
    const { teamName, season } = getPlayerTeamNameAndSeason();
    if (Object.keys(lineup).length > 0) {
      let lineupChanged = false;
      let injuredPlayerName = null;
      let injuredPlayerMsg = null;
      const newLineup = { ...lineup };
      const updatedSquad = squad.map(sp => {
        // If this player is in the current starting lineup on the field
        const slotEntry = Object.entries(newLineup).find(([slotId, lp]) => lp && lp.name === sp.name);
        if (slotEntry) {
          const [slotId, lp] = slotEntry;

          let drop = 0;
          if (sp.position === "GK") {
            // GK depletes much slower: ~1-2% chance of 1% drop per 3 mins
            drop = Math.random() < (0.06 * minuteScale) ? 1 : 0;
          } else {
            // Other positions deplete ~5-9% over 90 mins (approx 0.27-0.39% drop per 3-min turn)
            // Pressing increases fatigue
            const isPressingActive = isPlayerHome ? homePressing : awayPressing;
            const threshold = (isPressingActive ? 0.39 : 0.27) * minuteScale;
            drop = Math.random() < threshold ? 1 : 0;
          }

          let newCond = Math.max(0, sp.condition - drop);
          lineupChanged = true;

          // Mid-match injury check
          let injuryMatches = sp.injuryMatchesLeft !== undefined ? sp.injuryMatchesLeft : 0;
          let injury = sp.injury || null;

          if (injuryMatches === 0) {
            let turnInjuryChance = 0.0003; // ~0.03% base chance for fit players per 3 mins
            if (newCond <= 40) {
              turnInjuryChance = 0.005; // 0.5% chance per turn for extremely exhausted players
            } else if (newCond <= 60) {
              turnInjuryChance = 0.0025; // 0.25% chance per turn
            } else if (newCond <= 80) {
              turnInjuryChance = 0.001; // 0.1% chance per turn
            }

            if (Math.random() < (turnInjuryChance * minuteScale)) {
              const injuries = [
                { name: "Bruised Ribs", duration: 1 + Math.floor(Math.random() * 2) },
                { name: "Twisted Ankle", duration: 2 + Math.floor(Math.random() * 2) },
                { name: "Pulled Hamstring", duration: 3 + Math.floor(Math.random() * 2) },
                { name: "Knee Sprain", duration: 5 + Math.floor(Math.random() * 2) }
              ];
              const selectedInjury = injuries[Math.floor(Math.random() * injuries.length)];
              injury = selectedInjury.name;
              injuryMatches = selectedInjury.duration;
              newCond = Math.max(0, newCond - 30); // drop condition due to injury

              injuredPlayerName = sp.name;
              const injuredSide = isPlayerHome ? 'home' : 'away';
              const injuredTeamObj = isPlayerHome ? teamid?.[teamonename] : teamid?.[teamtwoname];
              setMatchInjuries(prev => [
                ...prev,
                {
                  id: `${nextTime}_${sp.name}_${Math.random().toString(36).slice(2, 6)}`,
                  minute: Math.max(1, nextTime),
                  side: injuredSide,
                  teamName: injuredTeamObj?.name || 'Team',
                  playerName: sp.name,
                  position: sp.position || 'P',
                  injury,
                  duration: injuryMatches
                }
              ]);
              const isCaptainInjured = sp.name === captainRef.current;
              injuredPlayerMsg = `🤕 INJURY ALERT!\n\n${sp.name} (${sp.position}, Age ${sp.age}) has suffered a ${injury} and cannot continue! (Out for ${injuryMatches} matches)\n\nPlease open the substitution modal to replace or remove him.${isCaptainInjured ? '\n\n©️ Your captain is injured — the armband will pass automatically when he is replaced or removed (or choose a new captain manually in Tactics).' : ''}`;
            }
          }

          newLineup[slotId] = {
            ...lp,
            condition: newCond,
            injuryMatchesLeft: injuryMatches,
            injury: injury
          };

          return {
            ...sp,
            condition: newCond,
            injuryMatchesLeft: injuryMatches,
            injury: injury
          };
        }
        return sp;
      });

      if (lineupChanged) {
        lineupRef.current = newLineup;
        setSquad(updatedSquad);
        setLineup(newLineup);

        if (teamName) {
          const rosterKey = `retro_roster_${teamName}_${season}`;
          const lineupKey = `retro_lineup_${teamName}_${season}`;
          localStorage.setItem(rosterKey, JSON.stringify(updatedSquad));
          localStorage.setItem(lineupKey, JSON.stringify(newLineup));

          updateTeamStatsInStorage(newLineup, getSavedFormation());
        }
      }

      if (injuredPlayerName) {
        logEvent(`🤕 INJURY: ${injuredPlayerName} is forced off the pitch due to injury!`, "normal");
        setIsPlaying(false);
        setShowSubModal(true);
        setTimeout(() => {
          alert(injuredPlayerMsg);
        }, 100);
      }
    }

    if (homePressing) {
      setHomePressingDuration(prev => prev + timeDelta);
    } else {
      setHomePressingDuration(prev => Math.max(0, prev - timeDelta));
    }

    if (awayPressing) {
      setAwayPressingDuration(prev => prev + timeDelta);
    } else {
      setAwayPressingDuration(prev => Math.max(0, prev - timeDelta));
    }

    setHasHomeChance(false);
    setHasAwayChance(false);
    setHasHomeScoreChance(false);
    setHasAwayScoreChance(false);
    setPendingSetPiece(null);
    setBallPosition("center");

    if (engineMode === ENGINE_MODE_ZONES_12 && zoneRes) {
      const isMilestoneStop = nextTime === 120 && nextClock.halfPhase === 'EXTRA_TIME';
      const step1 = zoneRes.steps[0];
      const s1Side = zoneRes.step1Side || zoneRes.attackingSide;
      const s1DefSide = s1Side === 'home' ? 'away' : 'home';
      const s1AttKey = s1Side === 'home' ? teamonename : teamtwoname;
      const s1DefKey = s1Side === 'home' ? teamtwoname : teamonename;
      if (step1) {
        updateZone12RollDisplay(step1, s1Side);
      }

      const s1AttFoul = (!isMilestoneStop && step1) ? evaluateDuelFoul({
        teamKey: s1AttKey,
        side: s1Side,
        rawRoll: step1.attackerDie,
        rollSides: 10,
        sector: 'mid',
        isPressing: s1Side === 'home' ? homePressing : awayPressing,
        opponentKey: s1DefKey,
        forcedOffender: step1.attackerPlayer ? { player: step1.attackerPlayer, slotId: step1.attackerSlotId } : null
      }) : null;
      const s1DefFoul = (!isMilestoneStop && step1) ? evaluateDuelFoul({
        teamKey: s1DefKey,
        side: s1DefSide,
        rawRoll: step1.defenderDie,
        rollSides: 10,
        sector: 'mid',
        isPressing: s1DefSide === 'home' ? homePressing : awayPressing,
        opponentKey: s1AttKey,
        forcedOffender: step1.defenderPlayer ? { player: step1.defenderPlayer, slotId: step1.defenderSlotId } : null
      }) : null;

      if (!step1 || (!step1.success && !step1.counterTriggered) || isMilestoneStop) {
        // Midfield recycled to hold possession (diff 0..1), stopped cleanly (turnover), or half/full-time whistle reached
        zone12PendingRef.current = null;
        zone12NextAttackerRef.current = isMilestoneStop ? null : (zoneRes.nextAttacker || s1DefSide);
        zone12RecycleRef.current = isMilestoneStop ? null : (zoneRes.nextRecycleState || null);
        const endZone = (zoneRes.isHoldPossession && !isMilestoneStop) ? zoneRes.activeZone : zoneRes.startZone;
        const endPath = (zoneRes.isHoldPossession && !isMilestoneStop && Array.isArray(zoneRes.zonePath) && zoneRes.zonePath.length > 0)
          ? zoneRes.zonePath
          : [zoneRes.startZone];
        setLastZone12Result({
          ...zoneRes,
          steps: step1 ? [step1] : [],
          zonePath: endPath,
          activeZone: endZone,
          isGoal: false
        });
        if (!isMilestoneStop && step1?.stepLog) {
          logDuelWithFouls(
            step1.stepLog.text,
            step1.stepLog.type || "normal",
            zoneRes.isHoldPossession ? zoneRes.attackingSide : "neutral",
            [s1AttFoul, s1DefFoul]
          );
        }
        setBallPosition("center");
        finalizePendingWhistleIfStoppageDone();
      } else {
        // Either initiator broke through (diff >= +2) OR defender stole it for instant counter (diff <= -2)
        zone12PendingRef.current = zoneRes;
        zone12RecycleRef.current = null;
        zone12NextAttackerRef.current = zoneRes.nextAttacker || (zoneRes.attackingSide === 'home' ? 'away' : 'home');
        const secondZone = zoneRes.zonePath[1] || zoneRes.startZone;
        setLastZone12Result({
          ...zoneRes,
          steps: [step1],
          zonePath: secondZone === zoneRes.startZone ? [zoneRes.startZone] : zoneRes.zonePath.slice(0, 2),
          activeZone: secondZone,
          isGoal: false
        });
        if (step1.stepLog) {
          logDuelWithFouls(step1.stepLog.text, step1.stepLog.type || "chance", zoneRes.attackingSide, [s1AttFoul, s1DefFoul]);
        }
        if (zoneRes.attackingSide === 'home') {
          setHasHomeChance(true);
          setBallPosition("home-attack");
        } else {
          setHasAwayChance(true);
          setBallPosition("away-attack");
        }
      }
    }

    // AI CPU substitutions
    if (nextClock.halfPhase === 'SECOND_HALF' || nextTime > 45) {
      const activeRuleCupId = isEurope ? 'europe' : (isTournament ? (tournamentState?.cupId || 'tournament') : (isLeague ? 'league' : cup));
      const activeRuleCountry = leagueState?.country || '';
      const maxSubs = getSubstitutionLimit(activeRuleCupId, season, activeRuleCountry);
      const maxStoppages = getStoppageLimit(activeRuleCupId, season, activeRuleCountry);

      // Home CPU sub
      if (isHomeDisabled && homeSubs < maxSubs && nextTime >= 60 && Math.random() < 0.20) {
        const isStoppage = nextClock.halfPhase !== 'HALFTIME';
        if (!isStoppage || maxStoppages >= 99 || homeStoppagesUsed < maxStoppages) {
          setHomeSubs(prev => prev + 1);
          if (isStoppage && maxStoppages < 99) {
            setHomeStoppagesUsed(prev => prev + 1);
          }
          logEvent(`🔄 Substitution for ${teamid[teamonename].name}: fresh legs brought on!`, "normal", "home", { skipBanner: true });
        }
      }
      // Away CPU sub
      if (isAwayDisabled && awaySubs < maxSubs && nextTime >= 60 && Math.random() < 0.20) {
        const isStoppage = nextClock.halfPhase !== 'HALFTIME';
        if (!isStoppage || maxStoppages >= 99 || awayStoppagesUsed < maxStoppages) {
          setAwaySubs(prev => prev + 1);
          if (isStoppage && maxStoppages < 99) {
            setAwayStoppagesUsed(prev => prev + 1);
          }
          logEvent(`🔄 Substitution for ${teamid[teamtwoname].name}: fresh legs brought on!`, "normal", "away", { skipBanner: true });
        }
      }
    }

    // Dynamic AI reactive tactical adjustments (dependent on strength, time, and scoreline)
    if (playerTeamId === null || teamonename !== playerTeamId) {
      adjustCPUTactic(teamonename, teamtwoname, scorehome, scoreaway, true, handleCPUTacticChangeHome, setHomeCounter, setHomePressing, nextTime);
    }
    if (playerTeamId === null || teamtwoname !== playerTeamId) {
      adjustCPUTactic(teamtwoname, teamonename, scoreaway, scorehome, false, handleCPUTacticChangeAway, setAwayCounter, setAwayPressing, nextTime);
    }
  }

  // Hook to initialize tactics at kickoff (dependent on team strength relative to player)
  useEffect(() => {
    if (teamid && teamonename && teamtwoname) {
      if (playerTeamId === null || teamonename !== playerTeamId) {
        adjustCPUTactic(teamonename, teamtwoname, 0, 0, true, handleCPUTacticChangeHome, setHomeCounter, setHomePressing, 0);
      }
      if (isAwayDisabled || teamtwoname !== playerTeamId) {
        adjustCPUTactic(teamtwoname, teamonename, 0, 0, false, handleCPUTacticChangeAway, setAwayCounter, setAwayPressing, 0);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamid, teamonename, teamtwoname, playerTeamId]);

  // Automatically track substitution count when the sub modal is opened
  useEffect(() => {
    if (showSubModal) {
      setSubsBeforeModalOpen(isPlayerHome ? homeSubs : awaySubs);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSubModal]);

  // Automatically pause autoplay and initialize penalty shootout
  useEffect(() => {
    if (isPenaltyShootout) {
      setIsPlaying(false);
      // Determine first shooter randomly (Coin toss)
      const first = Math.random() > 0.5 ? 'home' : 'away';
      setPenaltyFirstShooter(first);
      setPenaltyTurn(first);
      setHomePenalty(0);
      setAwayPenalty(0);
      setPenaltyHomeShots(0);
      setPenaltyAwayShots(0);
      setPenaltyWinner(null);
      setIsPenaltyCPUProcessing(false);
      if (teamid && teamonename && teamtwoname) {
        logEvent(`📢 PENALTY SHOOTOUT! A coin toss decided that ${teamid[first === 'home' ? teamonename : teamtwoname].name} will shoot first!`, "kickoff");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPenaltyShootout]);

  // CPU shoots automatically when it is their turn
  useEffect(() => {
    if (!isPenaltyShootout || !penaltyTurn || penaltyWinner || isPenaltyCPUProcessing) return;

    const isHomeTurn = (penaltyTurn === 'home');
    const isCPUTurn = isHomeTurn ? isHomeDisabled : isAwayDisabled;

    if (isCPUTurn) {
      setIsPenaltyCPUProcessing(true);
      const delay = Math.max(1600, simSpeed * 1.2);
      const timer = setTimeout(() => {
        executePenalty(penaltyTurn);
        setIsPenaltyCPUProcessing(false);
      }, delay);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPenaltyShootout, penaltyTurn, penaltyWinner, isHomeDisabled, isAwayDisabled, simSpeed]);

  // Autoplay game loop
  useEffect(() => {
    if (playMode !== "auto" || !isPlaying || isGameOver || isPenaltyShootout || showGoalFlash) {
      return;
    }

    // Dynamic pacing: grant extra time during key attack build-ups, set-piece deliveries, and goal chances
    let stepDelay = simSpeed;
    if (pendingSetPiece) {
      stepDelay = Math.round(simSpeed * 1.25);
    } else if (hasHomeScoreChance || hasAwayScoreChance) {
      stepDelay = Math.round(simSpeed * 1.3);
    } else if (hasHomeChance || hasAwayChance) {
      stepDelay = Math.round(simSpeed * 1.15);
    }

    const timer = setTimeout(() => {
      if (pendingSetPiece) {
        const sp = pendingSetPiece;
        setPendingSetPiece(null);
        const spData = sp.data;
        updateZone12RollDisplay(spData.step, sp.side);
        setLastZone12Result({
          ...sp.zoneRes,
          isSetPiece: sp.kind,
          setPieceDelivered: true,
          zonePath: [spData.boxZone],
          activeZone: spData.boxZone,
          steps: [...(sp.zoneRes.steps || []), spData.step],
          isGoal: spData.isGoal,
          scorer: spData.scorer,
          assister: spData.assister || null
        });
        logEvent(
          spData.log.text,
          spData.isGoal ? "goal" : (spData.isOnTarget ? "save" : "info"),
          spData.isGoal ? sp.side : sp.defSide
        );
        if (spData.isGoal) {
          applyZone12Goal({ attackingSide: sp.side, scorer: spData.scorer, assister: spData.assister || null });
        } else {
          setBallPosition("center");
        }
        finalizePendingWhistleIfStoppageDone();
      } else if (hasHomeScoreChance) {
        handleHomeScoreChance();
      } else if (hasAwayScoreChance) {
        handleAwayScoreChance();
      } else if (hasHomeChance) {
        handleHomeChance();
      } else if (hasAwayChance) {
        handleAwayChance();
      } else {
        increaseTime();
      }
    }, stepDelay);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    playMode,
    isPlaying,
    isGameOver,
    isPenaltyShootout,
    showGoalFlash,
    time,
    stoppageMinutes,
    halfPhase,
    hasHomeChance,
    hasAwayChance,
    hasHomeScoreChance,
    hasAwayScoreChance,
    pendingSetPiece,
    simSpeed
  ]);

  /**
   * Resolves current pitch lineup from synced refs so same-turn dual checks see removals immediately.
   */
  const resolveLiveLineup = (teamKey) => {
    if (teamKey === null || teamKey === undefined) return {};
    if (
      (playerTeamId !== null && teamKey === playerTeamId) ||
      (teamKey === teamonename && !isHomeDisabled && !cpuLineupsRef.current[teamonename]) ||
      (teamKey === teamtwoname && !isAwayDisabled && !cpuLineupsRef.current[teamtwoname])
    ) {
      return lineupRef.current || {};
    }
    return cpuLineupsRef.current[teamKey] || {};
  };

  /**
   * Picks a random active outfield player on the pitch for a given team and sector ('def' | 'mid' | 'att').
   */
  const pickFoulPlayerForSector = (teamKey, sector) => {
    const activeLineup = resolveLiveLineup(teamKey);
    const formation = (teamKey === teamonename ? homeFormation : awayFormation) || getSavedFormation() || '4-4-2';
    const slots = getFormationSlots(formation);

    const activeEntries = [];
    slots.forEach(slot => {
      if (slot.role === 'gk') return;
      const p = activeLineup[slot.id];
      if (p) {
        activeEntries.push({ slotId: slot.id, role: slot.role, player: p });
      }
    });

    if (activeEntries.length === 0) {
      const teamNameFallback = teamid[teamKey]?.name || 'Team';
      const fallbackRoleLabel = sector === 'def' ? 'Defender' : (sector === 'att' ? 'Forward' : 'Midfielder');
      const fallbackPos = sector === 'def' ? 'DC' : (sector === 'att' ? 'ST' : 'MC');
      return {
        slotId: null,
        player: { name: `${teamNameFallback} ${fallbackRoleLabel}`, position: fallbackPos },
        isSynthetic: true
      };
    }

    const fallbackOrder = sector === 'att'
      ? ['att', 'mid', 'def']
      : (sector === 'def' ? ['def', 'mid', 'att'] : ['mid', 'def', 'att']);

    let pool = [];
    for (const roleKey of fallbackOrder) {
      const matched = activeEntries.filter(entry => entry.role === roleKey);
      if (matched.length > 0) {
        pool = matched;
        break;
      }
    }
    if (pool.length === 0) pool = activeEntries;

    // Weight already-booked players significantly lower so teams don't repeatedly draw second yellows
    const teamRedCount = matchCardsRef.current.filter(
      c => c.teamKey === teamKey && (c.type === 'red' || c.type === 'second_yellow')
    ).length;
    const bookedWeight = teamRedCount > 0 ? 0.10 : 0.22;
    const weights = pool.map(entry => {
      const hasYellow = matchCardsRef.current.some(
        c => c.teamKey === teamKey && c.playerName === entry.player.name && c.type === 'yellow'
      );
      return hasYellow ? bookedWeight : 1.0;
    });
    const totalWeight = weights.reduce((sum, w) => sum + w, 0);
    let cursor = Math.random() * totalWeight;
    let picked = pool[0];
    for (let i = 0; i < pool.length; i++) {
      cursor -= weights[i];
      if (cursor <= 0) {
        picked = pool[i];
        break;
      }
    }
    return { ...picked, isSynthetic: false };
  };

  /**
   * Evaluates a duel roll for fouls, yellow cards, second yellows, and direct red cards.
   */
  const evaluateDuelFoul = ({ teamKey, side, rawRoll, rollSides, sector, isPressing, opponentKey, forcedOffender = null }) => {
    const teamRedCards = matchCardsRef.current.filter(
      c => c.teamKey === teamKey && (c.type === 'red' || c.type === 'second_yellow')
    ).length;
    const matchRedCards = matchCardsRef.current.filter(
      c => c.type === 'red' || c.type === 'second_yellow'
    ).length;

    const isHumanTeamForFoul =
      (playerTeamId !== null && teamKey === playerTeamId) ||
      (teamKey === teamonename && !isHomeDisabled && !cpuLineupsRef.current[teamonename]) ||
      (teamKey === teamtwoname && !isAwayDisabled && !cpuLineupsRef.current[teamtwoname]);
    const activeTacklingMode = isHumanTeamForFoul
      ? (teamInstructionsRef.current?.tackling || 'normal')
      : (cpuTeamTacticsRef.current[teamKey]?.tackling || 'normal');

    const check = resolveFoulCheck({
      rawRoll,
      sides: rollSides,
      isPressing,
      tackling: activeTacklingMode,
      refereeStrictness: isStrictReferee ? 'strict' : 'normal',
      teamRedCards,
      matchRedCards,
      foulFrequencyScale: engineMode === ENGINE_MODE_ZONES_12 ? 0.85 : 1
    });
    if (!check.foul) return null;

    const liveForTeam = resolveLiveLineup(teamKey);
    const hasForcedSlot = Boolean(forcedOffender?.player?.name && forcedOffender?.slotId && liveForTeam?.[forcedOffender.slotId]);
    const offender = (forcedOffender && forcedOffender.player && forcedOffender.player.name)
      ? {
        slotId: hasForcedSlot ? forcedOffender.slotId : null,
        player: forcedOffender.player,
        isSynthetic: !hasForcedSlot
      }
      : pickFoulPlayerForSector(teamKey, sector);
    const offenderTeamName = teamid[teamKey]?.name || 'Team';
    const opponentTeamName = teamid[opponentKey]?.name || 'Opponent';
    const oppLineup = resolveLiveLineup(opponentKey);

    const priorYellows = offender.isSynthetic
      ? 0
      : matchCardsRef.current.filter(
        c => c.teamKey === teamKey && c.playerName === offender.player.name && c.type === 'yellow'
      ).length;

    const softenExtremeRed =
      check.outcome === 'yellow' &&
      priorYellows >= 1 &&
      (teamRedCards >= 1 || matchRedCards >= 1) &&
      Math.random() < (teamRedCards >= 1 ? 0.85 : 0.65);

    if (check.outcome === 'warning' || softenExtremeRed) {
      return {
        outcome: 'warning',
        type: 'foul',
        side,
        payload: getFoulWarningCommentary(offender.player.name, offenderTeamName, opponentTeamName, oppLineup, sector, referee, side)
      };
    }

    const cardType = check.outcome === 'red'
      ? 'red'
      : (priorYellows >= 1 ? 'second_yellow' : 'yellow');

    const cardEntry = {
      id: `${time}_${teamKey}_${offender.player.name}_${Math.random().toString(36).slice(2, 6)}`,
      time,
      displayTime: formatMatchClock(clockStateRef.current.time, clockStateRef.current.stoppageMinutes),
      teamKey,
      side,
      playerName: offender.player.name,
      position: offender.player.position || '',
      slotId: offender.slotId,
      type: cardType,
      sector,
      isSynthetic: Boolean(offender.isSynthetic)
    };

    matchCardsRef.current = [...matchCardsRef.current, cardEntry];
    setMatchCards(matchCardsRef.current);

    let payload;
    let eventType = 'yellow-card';
    if (cardType === 'yellow') {
      payload = getYellowCardCommentary(offender.player.name, offenderTeamName, opponentTeamName, oppLineup, sector, referee, side);
    } else if (cardType === 'second_yellow') {
      eventType = 'red-card';
      payload = getSecondYellowRedCommentary(offender.player.name, offenderTeamName, opponentTeamName, oppLineup, sector, referee, side);
    } else {
      eventType = 'red-card';
      payload = getDirectRedCardCommentary(offender.player.name, offenderTeamName, opponentTeamName, oppLineup, sector, referee, side);
    }

    let humanRedCardAlert = null;
    if ((cardType === 'red' || cardType === 'second_yellow') && !offender.isSynthetic && offender.slotId) {
      const isHumanSide =
        (playerTeamId !== null && teamKey === playerTeamId) ||
        (teamKey === teamonename && !isHomeDisabled && !cpuLineupsRef.current[teamonename]) ||
        (teamKey === teamtwoname && !isAwayDisabled && !cpuLineupsRef.current[teamtwoname]);

      if (isHumanSide) {
        const updatedLineup = { ...(lineupRef.current || {}), [offender.slotId]: null };
        lineupRef.current = updatedLineup;
        setLineup(updatedLineup);

        const { teamName, season } = getPlayerTeamNameAndSeason();
        if (teamName) {
          localStorage.setItem(`retro_lineup_${teamName}_${season}`, JSON.stringify(updatedLineup));
          updateTeamStatsInStorage(updatedLineup, getSavedFormation());
        }

        setPlayerMinutes(prev => {
          const next = { ...prev };
          const pm = next[offender.player.name];
          if (pm) {
            const entryTime = pm.enteredAt !== null ? pm.enteredAt : 0;
            next[offender.player.name] = {
              ...pm,
              exitedAt: time,
              minutesPlayed: pm.minutesPlayed + Math.max(0, time - entryTime),
              enteredAt: null,
              sentOff: true
            };
          }
          return next;
        });

        const remainingCount = Object.values(updatedLineup).filter(Boolean).length;
        const reasonText = cardType === 'red' ? 'Direct Red Card' : 'Second Yellow Card';
        const nextCaptainAfterRed = reassignCaptainIfRemoved(updatedLineup, offender.player.name, reasonText);
        humanRedCardAlert = `🟥 RED CARD (${time}')!\n\n${offender.player.name} (${offender.player.position || 'Player'}) has been SENT OFF (${reasonText})!\n\nYour team is down to ${remainingCount} men. You may reorganize your remaining players before resuming.${nextCaptainAfterRed ? `\n\n©️ Captain's armband passed to ${nextCaptainAfterRed}.` : ''}`;
      } else {
        const updatedCpuLineup = { ...(cpuLineupsRef.current[teamKey] || {}), [offender.slotId]: null };
        cpuLineupsRef.current = { ...cpuLineupsRef.current, [teamKey]: updatedCpuLineup };
        setCpuLineups(prev => ({ ...prev, [teamKey]: updatedCpuLineup }));

        const isHomeTeam = teamKey === teamonename;
        const currentCpuTactic = isHomeTeam ? homeTacticRef.current : awayTacticRef.current;
        const setCpuTactic = isHomeTeam ? setHomeTactic : setAwayTactic;
        const selfScore = isHomeTeam ? scorehome : scoreaway;
        const oppScore = isHomeTeam ? scoreaway : scorehome;
        if (currentCpuTactic === 'attack') {
          if (isHomeTeam) homeTacticRef.current = 'balanced';
          else awayTacticRef.current = 'balanced';
          setCpuTactic('balanced');
        } else if (selfScore >= oppScore && time >= 55 && currentCpuTactic !== 'defense') {
          if (isHomeTeam) homeTacticRef.current = 'defense';
          else awayTacticRef.current = 'defense';
          setCpuTactic('defense');
        }
      }
    }

    return {
      outcome: cardType,
      type: eventType,
      side,
      payload,
      cardEntry,
      humanRedCardAlert
    };
  };

  /**
   * Logs duel outcome alongside any foul warnings or bookings without clashing sound effects.
   */
  const logDuelWithFouls = (duelPayload, duelType, duelSide, foulResults) => {
    const validFouls = (foulResults || []).filter(Boolean);
    const warnings = validFouls.filter(r => r.outcome === 'warning');
    const cards = validFouls.filter(r => r.outcome !== 'warning');

    warnings.forEach(w => {
      const warnText = w.payload && typeof w.payload === 'object' ? w.payload.text : String(w.payload);
      logEvent({ text: warnText, sound: null, side: w.side }, 'foul', w.side, { skipBanner: duelType === 'goal' });
    });

    if (cards.length > 0) {
      const duelText = duelPayload && typeof duelPayload === 'object' ? duelPayload.text : String(duelPayload);
      logEvent({ text: duelText, sound: null, side: duelSide }, duelType, duelSide);
      cards.forEach((c, idx) => {
        const skipCardBanner = duelType === 'goal';
        if (idx === cards.length - 1) {
          logEvent(c.payload, c.type, c.side, { skipBanner: skipCardBanner });
        } else {
          const cardText = c.payload && typeof c.payload === 'object' ? c.payload.text : String(c.payload);
          logEvent({ text: cardText, sound: null, side: c.side }, c.type, c.side, { skipBanner: skipCardBanner });
        }
      });
    } else {
      logEvent(duelPayload, duelType, duelSide);
    }

    const alertRes = validFouls.find(r => r.humanRedCardAlert);
    if (alertRes) {
      setIsPlaying(false);
      if (squad && squad.length > 0) {
        setShowSubModal(true);
      }
      setTimeout(() => {
        alert(alertRes.humanRedCardAlert);
      }, 150);
    }
  };

  useEffect(() => {
    if (time === 0 && halfPhase === 'FIRST_HALF') {
      logEvent({
        text: `Referee ${referee} calls the captains. KICK OFF! The match is underway!`,
        sound: "kickoff.wav"
      }, "kickoff", "neutral");
      return;
    }

    if (halfPhase === 'HALFTIME') {
      logEvent({
        text: `Halftime whistle blows! ${teamid[teamonename].name} ${scorehome} - ${scoreaway} ${teamid[teamtwoname].name}. The players head to the lockers.`,
        sound: "halfwhis.wav"
      }, "kickoff", "neutral");
      setHomePressingDuration(prev => Math.max(0, prev - 10));
      setAwayPressingDuration(prev => Math.max(0, prev - 10));
      setIsPlaying(false);
      return;
    }

    if (halfPhase === 'END_OF_REGULATION') {
      let needsExtraTime = false;
      let playerAgg = 0;
      let oppAgg = 0;
      let isKnockoutLeg2 = false;

      const currentCalEvent = leagueState?.calendar ? leagueState.calendar[leagueState.calendarIndex] : null;
      const isDomesticCupMatch = isLeague && currentCalEvent && (currentCalEvent.type === "domestic_cup" || currentCalEvent.isDomesticCup);
      const isLeaguePlayoffMatch = isLeague && currentCalEvent && (currentCalEvent.type === "league_playoff" || currentCalEvent.isLeaguePlayoff);
      const isEuropeanQualifierMatch = isLeague && currentCalEvent && currentCalEvent.type === "europe_qualifier" && Boolean(leagueState?.europeanQualifierState);

      if (isDomesticCupMatch || isLeaguePlayoffMatch) {
        needsExtraTime = (scorehome === scoreaway);
      } else if (isEuropeanQualifierMatch) {
        if (currentCalEvent.leg === 1) {
          needsExtraTime = false;
        } else {
          isKnockoutLeg2 = true;
          const qs = leagueState.europeanQualifierState;
          const tieRes = resolveTwoLegTie({
            playerTeamId: leagueState.playerTeamId,
            leg1HomeId: qs.leg1HomeId,
            leg1HomeScore: qs.leg1HomeScore,
            leg1AwayScore: qs.leg1AwayScore,
            leg2HomeId: qs.leg2HomeId,
            leg2HomeScore: scorehome,
            leg2AwayScore: scoreaway,
            seasonStr: leagueState.season,
            isSA: false
          });
          playerAgg = tieRes.playerAgg;
          oppAgg = tieRes.oppAgg;
          needsExtraTime = tieRes.needsET;
        }
      } else if (isLeague || (isTournament && (tournamentState?.stage === "groups" || tournamentState?.stage === "finalGroup"))) {
        needsExtraTime = false;
      } else if (isEurope) {
        // Parse European cup parameters dynamically from active save state
        const raw = localStorage.getItem("retro_league_career");
        const lState = JSON.parse(raw);
        const currentEvent = lState.calendar[lState.calendarIndex];
        const cupState = lState.europeanCupState;
        const pId = cupState.europeanPlayerTeamId;

        const isGroupStage = currentEvent.stage === "group_stage" || currentEvent.stage === "league_stage";
        const isLeg1 = currentEvent.stage !== "final" && currentEvent.matchday === 1;

        if (isGroupStage || isLeg1) {
          needsExtraTime = false;
        } else if (currentEvent.stage === "final") {
          // Single leg final goes straight to Extra Time
          needsExtraTime = (scorehome === scoreaway);
        } else {
          // Knockout Leg 2: check aggregate scores to determine if we go to Extra Time
          isKnockoutLeg2 = true;
          const toCamelCase = (str) => str.replace(/_([a-z0-9])/g, (g) => g[1].toUpperCase());
          const kStateKeyLeg1 = toCamelCase(currentEvent.stage) + "Leg1";
          const m1 = cupState.knockoutState[kStateKeyLeg1].find(f => f.homeId === pId || f.awayId === pId);

          const isHomeLeg2 = teamonename === pId;

          if (isHomeLeg2) {
            playerAgg = scorehome + m1.awayScore;
            oppAgg = scoreaway + m1.homeScore;
          } else {
            playerAgg = scoreaway + m1.homeScore;
            oppAgg = scorehome + m1.awayScore;
          }

          if (playerAgg === oppAgg) {
            const seasonShort = lState.season.split("/")[0];
            const isSA = lState.region === "south_america" || lState.country === "argentina" || lState.country === "brazil" || lState.country === "colombia";
            const useAwayGoals = parseInt(seasonShort) < 2021 && !isSA;

            if (useAwayGoals) {
              const playerAwayGoals = isHomeLeg2 ? m1.awayScore : scoreaway;
              const oppAwayGoals = isHomeLeg2 ? scoreaway : m1.awayScore;

              if (playerAwayGoals === oppAwayGoals) {
                needsExtraTime = true;
              } else {
                needsExtraTime = false;
              }
            } else {
              needsExtraTime = true;
            }
          } else {
            needsExtraTime = false;
          }
        }
      } else {
        // Cup tournaments with single legs
        needsExtraTime = (scorehome === scoreaway);
      }

      if (needsExtraTime) {
        syncMatchClock({ time: 90, stoppageMinutes: 0, stoppageAddedTotal: 0, halfPhase: 'EXTRA_TIME' });
        logEvent("Full time whistle! Tied on aggregate. We head to Extra Time!", "kickoff");
      } else {
        syncMatchClock({ time: 90, stoppageMinutes: 0, stoppageAddedTotal: 0, halfPhase: 'FULLTIME' });
        setIsGameOver(true);
        if ((isEurope || isEuropeanQualifierMatch) && isKnockoutLeg2) {
          logEvent(`FULL TIME! Final Score: ${teamid[teamonename].name} ${scorehome} - ${scoreaway} ${teamid[teamtwoname].name} (Aggregate: ${playerAgg} - ${oppAgg})`, "kickoff");
        } else {
          logEvent(`FULL TIME! Final Score: ${teamid[teamonename].name} ${scorehome} - ${scoreaway} ${teamid[teamtwoname].name}`, "kickoff");
        }
      }
      return;
    }

    if (time === 120 && halfPhase === 'EXTRA_TIME') {
      const currentCalEvent = leagueState?.calendar ? leagueState.calendar[leagueState.calendarIndex] : null;
      const isEuropeanQualifierLeg2 = isLeague && currentCalEvent && currentCalEvent.type === "europe_qualifier" && currentCalEvent.leg === 2 && Boolean(leagueState?.europeanQualifierState);

      if (isEuropeanQualifierLeg2) {
        const qs = leagueState.europeanQualifierState;
        const tieRes = resolveTwoLegTie({
          playerTeamId: leagueState.playerTeamId,
          leg1HomeId: qs.leg1HomeId,
          leg1HomeScore: qs.leg1HomeScore,
          leg1AwayScore: qs.leg1AwayScore,
          leg2HomeId: qs.leg2HomeId,
          leg2HomeScore: scorehome,
          leg2AwayScore: scoreaway,
          seasonStr: leagueState.season,
          isSA: false
        });
        if (tieRes.needsET) {
          setIsPenaltyShootout(true);
          logEvent(`End of Extra Time! Aggregate still level (${tieRes.playerAgg} - ${tieRes.oppAgg}). We are going to a penalty shootout!`, "kickoff");
        } else {
          setIsGameOver(true);
          logEvent(`END OF EXTRA TIME! Final Score: ${teamid[teamonename].name} ${scorehome} - ${scoreaway} ${teamid[teamtwoname].name} (Aggregate: ${tieRes.playerAgg} - ${tieRes.oppAgg})`, "kickoff");
        }
        return;
      }

      if (scorehome !== scoreaway) {
        setIsGameOver(true);
        logEvent(`END OF EXTRA TIME! Final Score: ${teamid[teamonename].name} ${scorehome} - ${scoreaway} ${teamid[teamtwoname].name}`, "kickoff");
        return;
      }

      setIsPenaltyShootout(true);
      logEvent("End of Extra Time! Still tied! We are going to a penalty shootout!", "kickoff");
      return;
    }

    // Midfield calculations
    if (
      time > 0 &&
      !isGameOver &&
      !isPenaltyShootout &&
      halfPhase !== 'HALFTIME' &&
      halfPhase !== 'END_OF_REGULATION' &&
      halfPhase !== 'FULLTIME' &&
      !(time === 90 && halfPhase === 'EXTRA_TIME')
    ) {
      if (engineMode === ENGINE_MODE_ZONES_12) {
        // 12-Box Skills Engine executes possession & dynamic +1/+2/+3 minute clock directly inside increaseTime()
        return;
      }

      const m1 = getModifiedStat(teamonename, "midfield");
      const m2 = getModifiedStat(teamtwoname, "midfield");
      const roll1Result = rollMidfield(m1, engineMode);
      const roll2Result = rollMidfield(m2, engineMode);
      const r1 = roll1Result.total;
      const r2 = roll2Result.total;
      setrollOne(r1);
      setRollTwo(r2);

      const foul1 = evaluateDuelFoul({
        teamKey: teamonename,
        side: "home",
        rawRoll: roll1Result.roll,
        rollSides: roll1Result.sides,
        sector: "mid",
        isPressing: homePressing,
        opponentKey: teamtwoname
      });
      const foul2 = evaluateDuelFoul({
        teamKey: teamtwoname,
        side: "away",
        rawRoll: roll2Result.roll,
        rollSides: roll2Result.sides,
        sector: "mid",
        isPressing: awayPressing,
        opponentKey: teamonename
      });

      const homeLineupData = resolveLiveLineup(teamonename);
      const awayLineupData = resolveLiveLineup(teamtwoname);
      const homeName = teamid[teamonename].name;
      const awayName = teamid[teamtwoname].name;

      const midWinMargin = engineMode === ENGINE_MODE_D10 ? 2 : 1;
      const kickoffSide = d10KickoffSideRef.current;
      d10KickoffSideRef.current = null;

      if (kickoffSide) {
        // After a goal, the conceding team restarts from the center circle in midfield
        if (kickoffSide === 'home' && r1 - r2 >= midWinMargin) {
          logDuelWithFouls(
            getMidfieldWinCommentary(homeName, awayName, homeLineupData, awayLineupData),
            "chance",
            "home",
            [foul1, foul2]
          );
          setHasHomeChance(true);
          setBallPosition("home-attack");
        } else if (kickoffSide === 'away' && r2 - r1 >= midWinMargin) {
          logDuelWithFouls(
            getMidfieldWinCommentary(awayName, homeName, awayLineupData, homeLineupData),
            "chance",
            "away",
            [foul1, foul2]
          );
          setHasAwayChance(true);
          setBallPosition("away-attack");
        } else {
          const kickoffTeamName = kickoffSide === 'home' ? homeName : awayName;
          logDuelWithFouls(
            `${kickoffTeamName} restarts from the center circle and works possession across midfield.`,
            "normal",
            "neutral",
            [foul1, foul2]
          );
          setBallPosition("center");
          finalizePendingWhistleIfStoppageDone();
        }
      } else if (r1 - r2 >= midWinMargin) {
        logDuelWithFouls(
          getMidfieldWinCommentary(homeName, awayName, homeLineupData, awayLineupData),
          "chance",
          "home",
          [foul1, foul2]
        );
        setHasHomeChance(true);
        setBallPosition("home-attack");
      } else if (r2 - r1 >= midWinMargin) {
        logDuelWithFouls(
          getMidfieldWinCommentary(awayName, homeName, awayLineupData, homeLineupData),
          "chance",
          "away",
          [foul1, foul2]
        );
        setHasAwayChance(true);
        setBallPosition("away-attack");
      } else {
        logDuelWithFouls(
          getMidfieldDrawCommentary(homeName, awayName, homeLineupData, awayLineupData),
          "normal",
          "neutral",
          [foul1, foul2]
        );
        setBallPosition("center");
        finalizePendingWhistleIfStoppageDone();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [time, stoppageMinutes, halfPhase]);

  const recordGoalEvent = (side, scoringTeamName, goalMinute, scorer, assister = null, displayMinute = null) => {
    if (!scorer) return;
    const shownMinute = displayMinute || String(goalMinute);
    const entry = {
      type: 'goal',
      side,
      team: scoringTeamName,
      minute: goalMinute,
      displayMinute: shownMinute,
      scorer: {
        name: scorer.name,
        position: scorer.position || 'ST',
        team: scoringTeamName,
        minute: goalMinute,
        displayMinute: shownMinute
      },
      assister: assister ? {
        name: assister.name,
        position: assister.position || 'MC',
        team: scoringTeamName,
        minute: goalMinute,
        displayMinute: shownMinute
      } : null
    };
    matchGoalEventsRef.current.push(entry);
    setMatchGoals([...matchGoalEventsRef.current]);
  };

  // Helper to award a goal in 12-Box Skills Engine during Step 2 (Long Shot) or Step 3 (Box Shot/Header)
  const applyZone12Goal = (zoneRes) => {
    const isHomeGoal = zoneRes.attackingSide === 'home';
    const concededSide = isHomeGoal ? 'away' : 'home';
    // Force clean restart from midfield by the conceding team (opponent kicks off from center)
    zone12PendingRef.current = null;
    zone12RecycleRef.current = null;
    zone12NextAttackerRef.current = concededSide;
    zone12KickoffPendingRef.current = concededSide;
    setHasHomeChance(false);
    setHasAwayChance(false);
    setHasHomeScoreChance(false);
    setHasAwayScoreChance(false);

    const homeTeamObj = teamid[teamonename] || {};
    const awayTeamObj = teamid[teamtwoname] || {};
    const scoringTeamName = isHomeGoal ? homeTeamObj.name : awayTeamObj.name;
    const curClock = clockStateRef.current;
    const goalMinute = Math.max(1, curClock.time);
    const goalClockLabel = formatMatchClock(curClock.time, curClock.stoppageMinutes);

    recordGoalEvent(
      isHomeGoal ? 'home' : 'away',
      scoringTeamName,
      goalMinute,
      zoneRes.scorer,
      zoneRes.assister,
      goalClockLabel
    );

    if (isHomeGoal) {
      const nextHomeScore = scorehome + 1;
      setScoreHome(nextHomeScore);
      setBallPosition("home-goal");
      triggerGoalFlash(homeTeamObj);
      if (playerTeamId === null || teamonename !== playerTeamId) {
        adjustCPUTactic(teamonename, teamtwoname, nextHomeScore, scoreaway, true, handleCPUTacticChangeHome, setHomeCounter, setHomePressing, time);
      }
      if (playerTeamId === null || teamtwoname !== playerTeamId) {
        adjustCPUTactic(teamtwoname, teamonename, scoreaway, nextHomeScore, false, handleCPUTacticChangeAway, setAwayCounter, setAwayPressing, time);
      }
    } else {
      const nextAwayScore = scoreaway + 1;
      setScoreAway(nextAwayScore);
      setBallPosition("away-goal");
      triggerGoalFlash(awayTeamObj);
      if (playerTeamId === null || teamonename !== playerTeamId) {
        adjustCPUTactic(teamonename, teamtwoname, scorehome, nextAwayScore, true, handleCPUTacticChangeHome, setHomeCounter, setHomePressing, time);
      }
      if (playerTeamId === null || teamtwoname !== playerTeamId) {
        adjustCPUTactic(teamtwoname, teamonename, nextAwayScore, scorehome, false, handleCPUTacticChangeAway, setAwayCounter, setAwayPressing, time);
      }
    }
  };

  // Shared 12-Box Step 2 handler (Wing Cross / Wing Dribble / Through-Ball / Long Shot) with d10 foul checks
  const resolveZone12Step2 = (side) => {
    const zoneRes = zone12PendingRef.current;
    const step2 = zoneRes?.steps?.[1];
    if (!zoneRes || !step2) {
      zone12PendingRef.current = null;
      setBallPosition("center");
      return;
    }

    stepMatchClockAndAnnounce(1);

    const isHomeAtt = side === 'home';
    const defSide = isHomeAtt ? 'away' : 'home';
    const attKey = isHomeAtt ? teamonename : teamtwoname;
    const defKey = isHomeAtt ? teamtwoname : teamonename;
    const attPress = isHomeAtt ? homePressing : awayPressing;
    const defPress = isHomeAtt ? awayPressing : homePressing;
    const isCenterDuel = step2.zone === 'c2' || step2.zone === 'b2';

    updateZone12RollDisplay(step2, side);

    // Feed visible Step 2 pitch action into CPU tactical memory (zero hidden-state peeking)
    const obsMin = clockStateRef.current.time;
    if (playerTeamId === null || teamonename !== playerTeamId) {
      observeZone12Step2(getCpuAiMemory(teamonename), {
        cpuSide: 'home',
        attackingSide: side,
        step2,
        isShot: Boolean(zoneRes.isShot),
        isGoal: Boolean(zoneRes.isGoal),
        minute: obsMin
      });
    }
    if (playerTeamId === null || teamtwoname !== playerTeamId) {
      observeZone12Step2(getCpuAiMemory(teamtwoname), {
        cpuSide: 'away',
        attackingSide: side,
        step2,
        isShot: Boolean(zoneRes.isShot),
        isGoal: Boolean(zoneRes.isGoal),
        minute: obsMin
      });
    }

    const attFoul = evaluateDuelFoul({
      teamKey: attKey,
      side,
      rawRoll: step2.attackerDie,
      rollSides: 10,
      sector: isCenterDuel && step2.phase !== 'LONG DISTANCE SHOT' ? 'mid' : 'att',
      isPressing: attPress,
      opponentKey: defKey,
      forcedOffender: step2.attackerPlayer ? { player: step2.attackerPlayer, slotId: step2.attackerSlotId } : null
    });
    const defFoul = evaluateDuelFoul({
      teamKey: defKey,
      side: defSide,
      rawRoll: step2.defenderDie,
      rollSides: 10,
      sector: isCenterDuel && step2.phase !== 'LONG DISTANCE SHOT' ? 'mid' : 'def',
      isPressing: defPress,
      opponentKey: attKey,
      forcedOffender: step2.defenderPlayer ? { player: step2.defenderPlayer, slotId: step2.defenderSlotId } : null
    });

    const hasStep3 = zoneRes.steps.length >= 3;
    if (hasStep3 && step2.success) {
      // Pass / cross / dribble succeeded -> move the ball into the penalty box (d2/a2) NOW so the attacker visibly has it before Step 3!
      const step3Zone = zoneRes.steps[2]?.zone || (isHomeAtt ? 'd2' : 'a2');
      const deliveryPath = (step2.zone && step2.zone !== step3Zone)
        ? [step2.zone, step3Zone]
        : [step3Zone];
      setLastZone12Result({
        ...zoneRes,
        steps: zoneRes.steps.slice(0, 2),
        zonePath: deliveryPath,
        activeZone: step3Zone,
        isGoal: false
      });
      if (step2.stepLog) {
        logDuelWithFouls(step2.stepLog.text, step2.stepLog.type || "chance", side, [attFoul, defFoul]);
      }
      if (isHomeAtt) setHasHomeScoreChance(true);
      else setHasAwayScoreChance(true);
    } else {
      zone12PendingRef.current = null;
      zone12NextAttackerRef.current = zoneRes.nextAttacker || defSide;
      zone12RecycleRef.current = zoneRes.nextRecycleState || null;
      if (step2.stepLog) {
        logDuelWithFouls(
          step2.stepLog.text,
          step2.stepLog.type || (zoneRes.isGoal ? "goal" : "save"),
          zoneRes.isGoal ? side : defSide,
          [attFoul, defFoul]
        );
      }
      if (zoneRes.isGoal) {
        setLastZone12Result(zoneRes);
        applyZone12Goal(zoneRes);
      } else if (defFoul) {
        // Defensive foul in the attacking third (Step 2) -> Direct Free Kick (Stage 1: place & curve ball; Stage 2: resolve shot/goal!)
        const attTeamName = teamid[attKey]?.name || 'Attacker';
        const defTeamName = teamid[defKey]?.name || 'Defender';
        const fkTaker = isHomeAtt ? zoneRes.homeFreeKickTaker : zoneRes.awayFreeKickTaker;
        const oppGk = isHomeAtt ? zoneRes.awayGk : zoneRes.homeGk;
        const fkRes = resolveZone12FreeKick({
          attackingSide: side,
          foulZone: step2?.zone || (isHomeAtt ? 'c2' : 'b2'),
          taker: fkTaker,
          gk: oppGk,
          attTeamName,
          defTeamName,
          minute: Math.max(1, clockStateRef.current.time)
        });
        setLastZone12Result({
          ...zoneRes,
          isSetPiece: 'free_kick',
          setPieceDelivered: false,
          zonePath: fkRes.zonePath,
          activeZone: fkRes.boxZone,
          isGoal: false
        });
        setPendingSetPiece({ kind: 'free_kick', data: fkRes, zoneRes, side, defSide });
        return;
      } else if (zoneRes.cornerAwarded) {
        // Long shot deflected/tipped behind -> Corner Kick (Stage 1: corner flag -> box delivery; Stage 2: header/goal/clearance!)
        const attTeamName = teamid[attKey]?.name || 'Attacker';
        const defTeamName = teamid[defKey]?.name || 'Defender';
        const cornerRes = resolveZone12CornerKick({
          attackingSide: side,
          taker: isHomeAtt ? zoneRes.homeCornerTaker : zoneRes.awayCornerTaker,
          attacker: isHomeAtt ? zoneRes.homeAerialTarget : zoneRes.awayAerialTarget,
          defenderDc: isHomeAtt ? zoneRes.awayBestDc : zoneRes.homeBestDc,
          gk: isHomeAtt ? zoneRes.awayGk : zoneRes.homeGk,
          attTeamName,
          defTeamName,
          minute: Math.max(1, clockStateRef.current.time)
        });
        setLastZone12Result({
          ...zoneRes,
          isSetPiece: 'corner',
          setPieceDelivered: false,
          zonePath: cornerRes.zonePath,
          activeZone: cornerRes.boxZone,
          isGoal: false
        });
        logEvent(cornerRes.deliveryLog.text, "chance", side);
        setPendingSetPiece({ kind: 'corner', data: cornerRes, zoneRes, side, defSide });
        return;
      } else {
        setLastZone12Result(zoneRes);
        setBallPosition("center");
      }
      finalizePendingWhistleIfStoppageDone();
    }
  };

  // Shared 12-Box Step 3 handler (Box Shot / Header) with d10 foul checks & in-match Penalty Kick awards
  const resolveZone12Step3 = (side) => {
    const zoneRes = zone12PendingRef.current;
    zone12PendingRef.current = null;
    if (!zoneRes) {
      setBallPosition("center");
      return;
    }

    stepMatchClockAndAnnounce(1);

    const isHomeAtt = side === 'home';
    const defSide = isHomeAtt ? 'away' : 'home';
    const attKey = isHomeAtt ? teamonename : teamtwoname;
    const defKey = isHomeAtt ? teamtwoname : teamonename;
    const attPress = isHomeAtt ? homePressing : awayPressing;
    const defPress = isHomeAtt ? awayPressing : homePressing;
    zone12NextAttackerRef.current = zoneRes.nextAttacker || defSide;

    const step3 = zoneRes.steps[2] || zoneRes.steps[zoneRes.steps.length - 1];
    if (step3) {
      updateZone12RollDisplay(step3, side);
    }

    const attFoul = step3 ? evaluateDuelFoul({
      teamKey: attKey,
      side,
      rawRoll: step3.attackerDie,
      rollSides: 10,
      sector: 'att',
      isPressing: attPress,
      opponentKey: defKey,
      forcedOffender: step3.attackerPlayer ? { player: step3.attackerPlayer, slotId: step3.attackerSlotId } : null
    }) : null;
    const defFoul = step3 ? evaluateDuelFoul({
      teamKey: defKey,
      side: defSide,
      rawRoll: step3.defenderDie,
      rollSides: 10,
      sector: 'def',
      isPressing: defPress,
      opponentKey: attKey,
      forcedOffender: step3.defenderPlayer ? { player: step3.defenderPlayer, slotId: step3.defenderSlotId } : null
    }) : null;

    if (step3?.stepLog) {
      logDuelWithFouls(
        step3.stepLog.text,
        step3.stepLog.type || (zoneRes.isGoal ? "goal" : "save"),
        zoneRes.isGoal ? side : defSide,
        [attFoul, defFoul]
      );
    }

    if (zoneRes.isGoal) {
      zone12RecycleRef.current = null;
      setLastZone12Result(zoneRes);
      applyZone12Goal(zoneRes);
      finalizePendingWhistleIfStoppageDone();
      return;
    }

    zone12RecycleRef.current = zoneRes.nextRecycleState || null;

    // Defensive foul inside the penalty box (Step 3) when not already a goal -> Penalty Kick!
    if (defFoul) {
      const attTeamName = teamid[attKey]?.name || 'Attacker';
      const defTeamName = teamid[defKey]?.name || 'Defender';
      const offenderLabel = defFoul.cardEntry?.playerName || step3?.defender || 'Defender';
      logEvent(
        `🚨 PENALTY KICK! ${offenderLabel} (${defTeamName}) commits a foul inside the penalty area on ${step3?.attacker || 'the attacker'}! Referee ${referee} points to the spot!`,
        "chance",
        side
      );

      const attLiveLineup = resolveLiveLineup(attKey);
      const isHumanAttSide = (isHomeAtt && !isHomeDisabled) || (!isHomeAtt && !isAwayDisabled);
      let taker = isHomeAtt ? zoneRes.homePenaltyTaker : zoneRes.awayPenaltyTaker;
      if (isHumanAttSide) {
        const { teamName, season } = getPlayerTeamNameAndSeason();
        if (teamName && season) {
          const savedPenNames = getSavedPenaltyTakers(teamName, season);
          const validOrder = resolveValidPenaltyTakers(attLiveLineup, savedPenNames, 5);
          if (validOrder.length > 0) {
            const picked = Object.values(attLiveLineup || {}).find(p => p && p.name === validOrder[0]);
            if (picked) taker = picked;
          }
        }
      }
      const gk = isHomeAtt ? zoneRes.awayGk : zoneRes.homeGk;
      const penRes = resolveZone12PenaltyKick({
        attackingSide: side,
        zone: step3?.zone || (isHomeAtt ? 'd2' : 'a2'),
        taker,
        gk,
        attTeamName,
        defTeamName,
        minute: Math.max(1, clockStateRef.current.time)
      });

      updateZone12RollDisplay(penRes.step, side);
      setLastZone12Result({
        ...zoneRes,
        steps: [...(zoneRes.steps || []), penRes.step],
        isGoal: penRes.isGoal,
        scorer: penRes.isGoal ? penRes.taker : null,
        assister: null
      });
      logEvent(penRes.log.text, penRes.isGoal ? "goal" : "save", penRes.isGoal ? side : defSide);

      if (penRes.isGoal) {
        applyZone12Goal({ attackingSide: side, scorer: penRes.taker, assister: null });
      } else {
        setBallPosition("center");
      }
      finalizePendingWhistleIfStoppageDone();
      return;
    }

    // Shot deflected by DC or tipped behind by GK -> Corner Kick (Stage 1: corner flag -> box delivery; Stage 2: header/goal/clearance!)
    if (zoneRes.cornerAwarded) {
      const attTeamName = teamid[attKey]?.name || 'Attacker';
      const defTeamName = teamid[defKey]?.name || 'Defender';
      const cornerRes = resolveZone12CornerKick({
        attackingSide: side,
        taker: isHomeAtt ? zoneRes.homeCornerTaker : zoneRes.awayCornerTaker,
        attacker: isHomeAtt ? zoneRes.homeAerialTarget : zoneRes.awayAerialTarget,
        defenderDc: isHomeAtt ? zoneRes.awayBestDc : zoneRes.homeBestDc,
        gk: isHomeAtt ? zoneRes.awayGk : zoneRes.homeGk,
        attTeamName,
        defTeamName,
        minute: Math.max(1, clockStateRef.current.time)
      });
      setLastZone12Result({
        ...zoneRes,
        isSetPiece: 'corner',
        setPieceDelivered: false,
        zonePath: cornerRes.zonePath,
        activeZone: cornerRes.boxZone,
        isGoal: false
      });
      logEvent(cornerRes.deliveryLog.text, "chance", side);
      setPendingSetPiece({ kind: 'corner', data: cornerRes, zoneRes, side, defSide });
      return;
    }

    setLastZone12Result(zoneRes);
    setBallPosition("center");
    finalizePendingWhistleIfStoppageDone();
  };

  // Home Attacks
  function handleHomeChance() {
    setHasHomeChance(false);

    if (engineMode === ENGINE_MODE_ZONES_12 && zone12PendingRef.current) {
      resolveZone12Step2('home');
      return;
    }

    const homeAttStat = getModifiedStat(teamonename, "attack");
    const awayDefStat = getModifiedStat(teamtwoname, "defense");
    const homeAttRes = rollAttackDef(homeAttStat, engineMode);
    const awayDefRes = rollAttackDef(awayDefStat, engineMode);
    const homeattack = homeAttRes.total;
    const awaydefense = awayDefRes.total;

    setrollOne(homeattack);
    setRollTwo(awaydefense);

    const homeFoul = evaluateDuelFoul({
      teamKey: teamonename,
      side: "home",
      rawRoll: homeAttRes.roll,
      rollSides: homeAttRes.sides,
      sector: "att",
      isPressing: homePressing,
      opponentKey: teamtwoname
    });
    const awayFoul = evaluateDuelFoul({
      teamKey: teamtwoname,
      side: "away",
      rawRoll: awayDefRes.roll,
      rollSides: awayDefRes.sides,
      sector: "def",
      isPressing: awayPressing,
      opponentKey: teamonename
    });

    const homeLineupData = resolveLiveLineup(teamonename);
    const awayLineupData = resolveLiveLineup(teamtwoname);
    const homeName = teamid[teamonename].name;
    const awayName = teamid[teamtwoname].name;

    if (homeattack > awaydefense) {
      logDuelWithFouls(
        getAttackSuccessCommentary(homeName, awayName, homeLineupData, awayLineupData, homeFormation, getActiveRolesForTeam(teamonename)),
        "chance",
        "home",
        [homeFoul, awayFoul]
      );
      setHasHomeScoreChance(true);
    } else {
      logDuelWithFouls(
        getAttackFailCommentary(awayName, homeName, awayLineupData, homeLineupData),
        "save",
        "away",
        [homeFoul, awayFoul]
      );
      setBallPosition("center");
      finalizePendingWhistleIfStoppageDone();
    }
  }

  /**
   * Resolves the goalkeeper save modifier (-1, 0, +1) from the active GK on the pitch.
   */
  const resolveGoalkeeperSaveMod = (teamKey) => {
    const liveLineup = resolveLiveLineup(teamKey);
    const hasActiveLineup = Boolean(liveLineup && Object.values(liveLineup).some(Boolean));
    if (!hasActiveLineup) return 0;

    const formation = (teamKey === teamonename ? homeFormation : awayFormation) || getSavedFormation() || '4-4-2';
    const slots = getFormationSlots(formation);
    const gkSlot = slots.find(s => s.role === 'gk');
    const gkPlayer = (gkSlot && liveLineup[gkSlot.id]) || liveLineup.gk_0 || null;
    return getGoalkeeperSaveModifier(gkPlayer, true, engineMode);
  };

  function handleHomeScoreChance() {
    setHasHomeScoreChance(false);

    if (engineMode === ENGINE_MODE_ZONES_12 && zone12PendingRef.current) {
      resolveZone12Step3('home');
      return;
    }

    const awaySaveMod = resolveGoalkeeperSaveMod(teamtwoname);
    const homeShotRes = rollShotOnGoal(0);
    const awaySaveRes = rollShotOnGoal(awaySaveMod);
    const homescore = homeShotRes.total;
    const awaysave = awaySaveRes.total;
    setrollOne(homescore);
    setRollTwo(awaysave);

    const homeLineupData = resolveLiveLineup(teamonename);
    const awayLineupData = resolveLiveLineup(teamtwoname);
    const homeName = teamid[teamonename].name;
    const awayName = teamid[teamtwoname].name;

    if (homescore > awaysave) {
      const homeRoles = getActiveRolesForTeam(teamonename);
      const goalRes = getGoalCommentary(homeName, awayName, homeLineupData, awayLineupData, homeFormation, homeRoles);
      logEvent(goalRes, "goal", "home");
      if (goalRes?.scorer) {
        recordGoalEvent(
          'home',
          homeName,
          Math.max(1, clockStateRef.current.time),
          goalRes.scorer,
          goalRes.assister,
          formatMatchClock(clockStateRef.current.time, clockStateRef.current.stoppageMinutes)
        );
      }
      const nextHomeScore = scorehome + 1;
      setScoreHome(nextHomeScore);
      setHasHomeChance(false);
      setHasAwayChance(false);
      setHasHomeScoreChance(false);
      setHasAwayScoreChance(false);
      d10KickoffSideRef.current = 'away';
      setBallPosition("home-goal");
      triggerGoalFlash(teamid[teamonename]);

      // Immediate AI tactical reaction to the goal
      if (playerTeamId === null || teamonename !== playerTeamId) {
        adjustCPUTactic(teamonename, teamtwoname, nextHomeScore, scoreaway, true, handleCPUTacticChangeHome, setHomeCounter, setHomePressing, time);
      }
      if (playerTeamId === null || teamtwoname !== playerTeamId) {
        adjustCPUTactic(teamtwoname, teamonename, scoreaway, nextHomeScore, false, handleCPUTacticChangeAway, setAwayCounter, setAwayPressing, time);
      }
    } else {
      const homeRoles = getActiveRolesForTeam(teamonename);
      logEvent(getSaveCommentary(awayName, homeName, awayLineupData, homeLineupData, homeFormation, homeRoles), "save", "away");
      setBallPosition("center");
    }
    finalizePendingWhistleIfStoppageDone();
  }

  // Away Attacks
  function handleAwayChance() {
    setHasAwayChance(false);

    if (engineMode === ENGINE_MODE_ZONES_12 && zone12PendingRef.current) {
      resolveZone12Step2('away');
      return;
    }

    const awayAttStat = getModifiedStat(teamtwoname, "attack");
    const homeDefStat = getModifiedStat(teamonename, "defense");
    const awayAttRes = rollAttackDef(awayAttStat, engineMode);
    const homeDefRes = rollAttackDef(homeDefStat, engineMode);
    const awayattack = awayAttRes.total;
    const homedefense = homeDefRes.total;

    setrollOne(homedefense);
    setRollTwo(awayattack);

    const awayFoul = evaluateDuelFoul({
      teamKey: teamtwoname,
      side: "away",
      rawRoll: awayAttRes.roll,
      rollSides: awayAttRes.sides,
      sector: "att",
      isPressing: awayPressing,
      opponentKey: teamonename
    });
    const homeFoul = evaluateDuelFoul({
      teamKey: teamonename,
      side: "home",
      rawRoll: homeDefRes.roll,
      rollSides: homeDefRes.sides,
      sector: "def",
      isPressing: homePressing,
      opponentKey: teamtwoname
    });

    const homeLineupData = resolveLiveLineup(teamonename);
    const awayLineupData = resolveLiveLineup(teamtwoname);
    const homeName = teamid[teamonename].name;
    const awayName = teamid[teamtwoname].name;

    if (awayattack > homedefense) {
      logDuelWithFouls(
        getAttackSuccessCommentary(awayName, homeName, awayLineupData, homeLineupData, awayFormation, getActiveRolesForTeam(teamtwoname)),
        "chance",
        "away",
        [awayFoul, homeFoul]
      );
      setHasAwayScoreChance(true);
    } else {
      logDuelWithFouls(
        getAttackFailCommentary(homeName, awayName, homeLineupData, awayLineupData),
        "save",
        "home",
        [awayFoul, homeFoul]
      );
      setBallPosition("center");
      finalizePendingWhistleIfStoppageDone();
    }
  }

  function handleAwayScoreChance() {
    setHasAwayScoreChance(false);

    if (engineMode === ENGINE_MODE_ZONES_12 && zone12PendingRef.current) {
      resolveZone12Step3('away');
      return;
    }

    const homeSaveMod = resolveGoalkeeperSaveMod(teamonename);
    const awayShotRes = rollShotOnGoal(0);
    const homeSaveRes = rollShotOnGoal(homeSaveMod);
    const awayscore = awayShotRes.total;
    const homesave = homeSaveRes.total;
    setrollOne(homesave);
    setRollTwo(awayscore);

    const homeLineupData = resolveLiveLineup(teamonename);
    const awayLineupData = resolveLiveLineup(teamtwoname);
    const homeName = teamid[teamonename].name;
    const awayName = teamid[teamtwoname].name;

    if (awayscore > homesave) {
      const awayRoles = getActiveRolesForTeam(teamtwoname);
      const goalRes = getGoalCommentary(awayName, homeName, awayLineupData, homeLineupData, awayFormation, awayRoles);
      logEvent(goalRes, "goal", "away");
      if (goalRes?.scorer) {
        recordGoalEvent(
          'away',
          awayName,
          Math.max(1, clockStateRef.current.time),
          goalRes.scorer,
          goalRes.assister,
          formatMatchClock(clockStateRef.current.time, clockStateRef.current.stoppageMinutes)
        );
      }
      const nextAwayScore = scoreaway + 1;
      setScoreAway(nextAwayScore);
      setHasHomeChance(false);
      setHasAwayChance(false);
      setHasHomeScoreChance(false);
      setHasAwayScoreChance(false);
      d10KickoffSideRef.current = 'home';
      setBallPosition("away-goal");
      triggerGoalFlash(teamid[teamtwoname]);

      // Immediate AI tactical reaction to the goal
      if (playerTeamId === null || teamonename !== playerTeamId) {
        adjustCPUTactic(teamonename, teamtwoname, scorehome, nextAwayScore, true, handleCPUTacticChangeHome, setHomeCounter, setHomePressing, time);
      }
      if (playerTeamId === null || teamtwoname !== playerTeamId) {
        adjustCPUTactic(teamtwoname, teamonename, nextAwayScore, scorehome, false, handleCPUTacticChangeAway, setAwayCounter, setAwayPressing, time);
      }
    } else {
      const awayRoles = getActiveRolesForTeam(teamtwoname);
      logEvent(getSaveCommentary(homeName, awayName, homeLineupData, awayLineupData, awayFormation, awayRoles), "save", "home");
      setBallPosition("center");
    }
    finalizePendingWhistleIfStoppageDone();
  }

  // Helper to check shootout winner
  function getShootoutWinner(hScore, aScore, hShots, aShots, firstShooter) {
    if (hShots <= 5 && aShots <= 5) {
      const hRem = 5 - hShots;
      const aRem = 5 - aShots;
      if (hScore > aScore + aRem) return 'home';
      if (aScore > hScore + hRem) return 'away';
    } else {
      // Sudden death (must have taken equal number of shots to compare)
      if (hShots === aShots) {
        if (hScore > aScore) return 'home';
        if (aScore > hScore) return 'away';
      }
    }
    return null;
  }

  // Unified penalty execution logic
  function executePenalty(shootingTeam) {
    if (shootingTeam !== 'home' && shootingTeam !== 'away') return;
    const isHome = shootingTeam === 'home';
    const attackerTeamKey = isHome ? teamonename : teamtwoname;
    const defenderTeamKey = isHome ? teamtwoname : teamonename;
    const attackerLineup = getTeamLineup(attackerTeamKey);
    const defenderLineup = getTeamLineup(defenderTeamKey);
    const attackerName = teamid[attackerTeamKey].name;
    const defenderName = teamid[defenderTeamKey].name;

    const penRes = rollPenalty(teamid[attackerTeamKey].attack, engineMode);
    const r = penRes.total;
    const target = penRes.targetThreshold;

    if (isHome) {
      setrollOne(r);
      setRollTwo(target);
    } else {
      setrollOne(target);
      setRollTwo(r);
    }

    const attackerFormation = isHome ? homeFormation : awayFormation;
    const attackerRoles = getActiveRolesForTeam(attackerTeamKey);
    let isGoal = penRes.isGoal;
    if (r > 7) {
      logEvent(getPenaltyGoalCommentary(attackerName, defenderName, attackerLineup, defenderLineup, attackerFormation, attackerRoles), "goal", isHome ? "home" : "away");
      triggerGoalFlash(teamid[attackerTeamKey]);
      isGoal = true;
    } else {
      logEvent(getPenaltyMissCommentary(attackerName, defenderName, attackerLineup, defenderLineup, attackerFormation, attackerRoles), "miss", isHome ? "home" : "away");
    }

    // Since react states update asynchronously, compute local next scores
    const nextHomePenalty = homepenalty + (isHome && isGoal ? 1 : 0);
    const nextAwayPenalty = awaypenalty + (!isHome && isGoal ? 1 : 0);
    const nextHomeShots = penaltyHomeShots + (isHome ? 1 : 0);
    const nextAwayShots = penaltyAwayShots + (!isHome ? 1 : 0);

    if (isHome && isGoal) setHomePenalty(nextHomePenalty);
    if (!isHome && isGoal) setAwayPenalty(nextAwayPenalty);
    setPenaltyHomeShots(nextHomeShots);
    setPenaltyAwayShots(nextAwayShots);

    const winner = getShootoutWinner(nextHomePenalty, nextAwayPenalty, nextHomeShots, nextAwayShots, penaltyFirstShooter);

    if (winner) {
      setPenaltyWinner(winner);
      setIsGameOver(true);
      logEvent(`🏆 PENALTY SHOOTOUT OVER! ${teamid[winner === 'home' ? teamonename : teamtwoname].name} wins the shootout ${nextHomePenalty} - ${nextAwayPenalty}!`, "kickoff");
    } else {
      const nextTurn = isHome ? 'away' : 'home';
      setPenaltyTurn(nextTurn);
    }
  }

  function handleHomePenalty() {
    if (penaltyTurn !== 'home' || isPenaltyCPUProcessing || penaltyWinner) return;
    executePenalty('home');
  }

  function handleAwayPenalty() {
    if (penaltyTurn !== 'away' || isPenaltyCPUProcessing || penaltyWinner) return;
    executePenalty('away');
  }



  const getWinnerId = (m) => {
    if (m.homeScore > m.awayScore) return m.homeId;
    if (m.awayScore > m.homeScore) return m.awayId;
    return m.penaltyHomeScore > m.penaltyAwayScore ? m.homeId : m.awayId;
  };

  const getLoserId = (m) => {
    const w = getWinnerId(m);
    return m.homeId === w ? m.awayId : m.homeId;
  };

  // Helper to advance knockout round stages
  const advanceKnockoutRound = (stateCopy) => {
    const completedMatches = stateCopy.knockoutState[stateCopy.stage];
    const isWorldCup = stateCopy.isWorldCup;
    const isCopa = stateCopy.teams.length === 12 || stateCopy.teams.length === 10;

    if (stateCopy.stage === "roundOf32") {
      const roundOf16 = [
        { homeId: getWinnerId(completedMatches[0]), awayId: getWinnerId(completedMatches[1]), played: false, homeScore: 0, awayScore: 0, stageName: "Round of 16" },
        { homeId: getWinnerId(completedMatches[2]), awayId: getWinnerId(completedMatches[3]), played: false, homeScore: 0, awayScore: 0, stageName: "Round of 16" },
        { homeId: getWinnerId(completedMatches[4]), awayId: getWinnerId(completedMatches[5]), played: false, homeScore: 0, awayScore: 0, stageName: "Round of 16" },
        { homeId: getWinnerId(completedMatches[6]), awayId: getWinnerId(completedMatches[7]), played: false, homeScore: 0, awayScore: 0, stageName: "Round of 16" },
        { homeId: getWinnerId(completedMatches[8]), awayId: getWinnerId(completedMatches[9]), played: false, homeScore: 0, awayScore: 0, stageName: "Round of 16" },
        { homeId: getWinnerId(completedMatches[10]), awayId: getWinnerId(completedMatches[11]), played: false, homeScore: 0, awayScore: 0, stageName: "Round of 16" },
        { homeId: getWinnerId(completedMatches[12]), awayId: getWinnerId(completedMatches[13]), played: false, homeScore: 0, awayScore: 0, stageName: "Round of 16" },
        { homeId: getWinnerId(completedMatches[14]), awayId: getWinnerId(completedMatches[15]), played: false, homeScore: 0, awayScore: 0, stageName: "Round of 16" }
      ];
      stateCopy.knockoutState.roundOf16 = roundOf16;
      stateCopy.stage = "roundOf16";
    } else if (stateCopy.stage === "roundOf16") {
      const quarterFinals = [
        { homeId: getWinnerId(completedMatches[0]), awayId: getWinnerId(completedMatches[1]), played: false, homeScore: 0, awayScore: 0, stageName: "Quarter-finals" },
        { homeId: getWinnerId(completedMatches[2]), awayId: getWinnerId(completedMatches[3]), played: false, homeScore: 0, awayScore: 0, stageName: "Quarter-finals" },
        { homeId: getWinnerId(completedMatches[4]), awayId: getWinnerId(completedMatches[5]), played: false, homeScore: 0, awayScore: 0, stageName: "Quarter-finals" },
        { homeId: getWinnerId(completedMatches[6]), awayId: getWinnerId(completedMatches[7]), played: false, homeScore: 0, awayScore: 0, stageName: "Quarter-finals" }
      ];
      stateCopy.knockoutState.quarterFinals = quarterFinals;
      stateCopy.stage = "quarterFinals";
    } else if (stateCopy.stage === "quarterFinals") {
      const semiFinals = [
        { homeId: getWinnerId(completedMatches[0]), awayId: getWinnerId(completedMatches[1]), played: false, homeScore: 0, awayScore: 0, stageName: "Semi-finals" },
        { homeId: getWinnerId(completedMatches[2]), awayId: getWinnerId(completedMatches[3]), played: false, homeScore: 0, awayScore: 0, stageName: "Semi-finals" }
      ];
      stateCopy.knockoutState.semiFinals = semiFinals;
      stateCopy.stage = "semiFinals";
    } else if (stateCopy.stage === "semiFinals") {
      if (isWorldCup || isCopa) {
        stateCopy.knockoutState.thirdPlace = [
          { homeId: getLoserId(completedMatches[0]), awayId: getLoserId(completedMatches[1]), played: false, homeScore: 0, awayScore: 0, stageName: "Third-Place Match" }
        ];
      }
      stateCopy.knockoutState.final = [
        { homeId: getWinnerId(completedMatches[0]), awayId: getWinnerId(completedMatches[1]), played: false, homeScore: 0, awayScore: 0, stageName: "Grand Final" }
      ];
      stateCopy.stage = (isWorldCup || isCopa) ? "thirdPlace" : "final";
    } else if (stateCopy.stage === "thirdPlace") {
      stateCopy.stage = "final";
    } else if (stateCopy.stage === "final") {
      stateCopy.stage = "over";
    }
  };

  // Exit match and trigger standings update and AI simulations for League & Tournaments
  const handleExitMatch = () => {
    const getFinalMinutesMap = () => {
      const finalMinutesMap = {};
      const finalTime = time; // 90 or 120
      Object.keys(playerMinutes).forEach(name => {
        const pm = playerMinutes[name];
        let mins = pm.minutesPlayed;
        if (pm.enteredAt !== null) {
          mins += (finalTime - pm.enteredAt);
        }
        finalMinutesMap[name] = mins;
      });
      return finalMinutesMap;
    };

    const getCardsForTeamKey = (tKey) => matchCardsRef.current.filter(c => c.teamKey === tKey && !c.isSynthetic);

    if (isLeague) {
      let justPlayedFixtures = [];
      let roundTitle = "";

      if (leagueState.calendar) {
        // Interleaved Calendar Campaign Mode
        const currentEvent = leagueState.calendar[leagueState.calendarIndex];

        if (currentEvent && (currentEvent.type === "domestic_cup" || currentEvent.isDomesticCup) && leagueState.domesticCupState) {
          const domCup = leagueState.domesticCupState;
          const stage = currentEvent.stage;
          const pId = leagueState.playerTeamId;
          const stageMatches = domCup.knockoutState ? (domCup.knockoutState[stage] || []) : [];

          // Record player's match result
          const userMatch = stageMatches.find(m => m.homeId === pId || m.awayId === pId);
          if (userMatch) {
            userMatch.played = true;
            userMatch.homeScore = scorehome;
            userMatch.awayScore = scoreaway;
            if (scorehome === scoreaway) {
              userMatch.penaltyHomeScore = homepenalty;
              userMatch.penaltyAwayScore = awaypenalty;
              userMatch.winnerId = homepenalty > awaypenalty ? userMatch.homeId : userMatch.awayId;
            } else {
              userMatch.winnerId = scorehome > scoreaway ? userMatch.homeId : userMatch.awayId;
            }
          }

          // Simulate AI matches in this round
          stageMatches.forEach(m => {
            if (!m.played && m.homeId !== pId && m.awayId !== pId) {
              const h = (domCup.participatingTeams && domCup.participatingTeams.find(t => t.idnum === m.homeId)) || leagueState.teams.find(t => t.idnum === m.homeId);
              const a = (domCup.participatingTeams && domCup.participatingTeams.find(t => t.idnum === m.awayId)) || leagueState.teams.find(t => t.idnum === m.awayId);
              const { homeGoals, awayGoals } = simulateFixture(h, a);
              m.homeScore = homeGoals;
              m.awayScore = awayGoals;
              m.played = true;
              if (homeGoals === awayGoals) {
                const penH = Math.floor(Math.random() * 3) + 3;
                let penA = Math.floor(Math.random() * 3) + 3;
                if (penA === penH) penA += 1;
                m.penaltyHomeScore = penH;
                m.penaltyAwayScore = penA;
                m.winnerId = penH > penA ? m.homeId : m.awayId;
              } else {
                m.winnerId = homeGoals > awayGoals ? m.homeId : m.awayId;
              }
            }
          });

          // Advance cup state
          leagueState.domesticCupState = advanceDomesticCup(
            leagueState.domesticCupState,
            leagueState.teams,
            pId,
            leagueState.managerName
          );

          if (userMatch) {
            const pTeamObjCup = leagueState.teams.find(t => t.idnum === pId);
            const isCupWinner = userMatch.winnerId === pId;
            const cupStory = generateDomesticCupMatchNews({
              cupName: leagueState.domesticCupState.cupName,
              stageName: userMatch.stageName || CUP_STAGE_NAMES[stage] || stage,
              userFixture: userMatch,
              teamName: pTeamObjCup ? pTeamObjCup.name : "Your Team",
              managerName: leagueState.managerName || "Sir Alex",
              isWinner: isCupWinner,
              nextStageName: CUP_STAGE_NAMES[leagueState.domesticCupState.stage],
              round: leagueState.currentRound || 1
            });
            leagueState.newsFeed = appendAndPruneNews(leagueState.newsFeed, cupStory, leagueState.currentRound || 1);
          }

          leagueState.calendarIndex += 1;
          justPlayedFixtures = stageMatches.map(m => ({
            homeId: m.homeId,
            awayId: m.awayId,
            homeScore: m.homeScore,
            awayScore: m.awayScore,
            played: true
          }));
          roundTitle = `${domCup.cupName.toUpperCase()} - ${(stage || "").replace(/_/g, ' ').toUpperCase()}`;
        } else if (currentEvent && (currentEvent.type === "league_playoff" || currentEvent.isLeaguePlayoff) && leagueState.leaguePlayoffState?.enabled) {
          const poState = leagueState.leaguePlayoffState;
          const poPhase = currentEvent.phase || "season";
          const poBracket = poState.brackets?.[poPhase];
          const stage = currentEvent.stage || poBracket?.stage;
          const pId = leagueState.playerTeamId;
          const stageMatches = poBracket?.knockoutState?.[stage] || [];

          const userMatch = stageMatches.find(m => m.homeId === pId || m.awayId === pId);
          if (userMatch) {
            userMatch.played = true;
            userMatch.homeScore = scorehome;
            userMatch.awayScore = scoreaway;
            if (scorehome === scoreaway) {
              userMatch.penaltyHomeScore = homepenalty;
              userMatch.penaltyAwayScore = awaypenalty;
              userMatch.winnerId = homepenalty > awaypenalty ? userMatch.homeId : userMatch.awayId;
            } else {
              userMatch.winnerId = scorehome > scoreaway ? userMatch.homeId : userMatch.awayId;
            }
          }

          stageMatches.forEach(m => {
            if (!m.played && m.homeId !== pId && m.awayId !== pId) {
              const h = leagueState.teams.find(t => t.idnum === m.homeId) || { attack: 5, midfield: 5, defense: 5 };
              const a = leagueState.teams.find(t => t.idnum === m.awayId) || { attack: 5, midfield: 5, defense: 5 };
              const { homeGoals, awayGoals } = simulateFixture(h, a);
              m.homeScore = homeGoals;
              m.awayScore = awayGoals;
              m.played = true;
              if (homeGoals === awayGoals) {
                const penH = Math.floor(Math.random() * 3) + 3;
                let penA = Math.floor(Math.random() * 3) + 3;
                if (penA === penH) penA += 1;
                m.penaltyHomeScore = penH;
                m.penaltyAwayScore = penA;
                m.winnerId = penH > penA ? m.homeId : m.awayId;
              } else {
                m.winnerId = homeGoals > awayGoals ? m.homeId : m.awayId;
              }
            }
          });

          leagueState.leaguePlayoffState = advanceLeaguePlayoffBracket(poState, poPhase);
          const updatedBracket = leagueState.leaguePlayoffState.brackets?.[poPhase];
          const stageLabel = getPlayoffStageDisplayName(stage, poPhase, leagueState.leaguePlayoffState);

          if (updatedBracket?.isCompleted && updatedBracket?.winnerName) {
            if (poPhase === "apertura") {
              leagueState.aperturaChampion = updatedBracket.winnerName;
            } else if (poPhase === "clausura") {
              leagueState.clausuraChampion = updatedBracket.winnerName;
            } else {
              leagueState.playoffChampion = updatedBracket.winnerName;
            }

            const capCountry = leagueState.country
              ? leagueState.country.charAt(0).toUpperCase() + leagueState.country.slice(1)
              : "League";
            const trophyTitle = poPhase === "apertura"
              ? `${capCountry} Apertura Champion`
              : (poPhase === "clausura"
                ? `${capCountry} Clausura Champion`
                : (leagueState.leaguePlayoffState.trophyLabel || `${capCountry} Playoff Champion`));

            const pTeamPo = leagueState.teams.find(t => t.idnum === pId);
            const oppTeamPo = userMatch
              ? leagueState.teams.find(t => t.idnum === (userMatch.homeId === pId ? userMatch.awayId : userMatch.homeId))
              : null;
            const isHomePo = Boolean(userMatch && userMatch.homeId === pId);
            const poScoreStr = userMatch
              ? `${isHomePo ? userMatch.homeScore : userMatch.awayScore}-${isHomePo ? userMatch.awayScore : userMatch.homeScore}${userMatch.penaltyHomeScore !== null && userMatch.penaltyHomeScore !== undefined ? ` (${isHomePo ? userMatch.penaltyHomeScore : userMatch.penaltyAwayScore}-${isHomePo ? userMatch.penaltyAwayScore : userMatch.penaltyHomeScore} pens)` : ''}`
              : '';

            leagueState.newsFeed = appendAndPruneNews(leagueState.newsFeed, generatePlayoffFinalNews({
              playoffTitle: updatedBracket.title,
              trophyTitle,
              stageLabel,
              teamName: pTeamPo?.name || "Your Club",
              opponentName: oppTeamPo?.name || "Opponent",
              managerName: leagueState.managerName || "Sir Alex",
              scoreStr: poScoreStr,
              userPlayed: Boolean(userMatch),
              userWon: Boolean(userMatch && userMatch.winnerId === pId),
              winnerName: updatedBracket.winnerName,
              season: leagueState.season,
              round: leagueState.currentRound || 1
            }), leagueState.currentRound || 1);
          }

          leagueState.calendarIndex += 1;
          justPlayedFixtures = stageMatches.map(m => ({
            homeId: m.homeId,
            awayId: m.awayId,
            homeScore: m.homeScore,
            awayScore: m.awayScore,
            penaltyHomeScore: m.penaltyHomeScore,
            penaltyAwayScore: m.penaltyAwayScore,
            played: true
          }));
          roundTitle = `${(updatedBracket?.title || poState.name || 'PLAYOFFS').toUpperCase()} - ${stageLabel.toUpperCase()}`;
        } else if (currentEvent && currentEvent.type === "europe_qualifier" && leagueState.europeanQualifierState) {
          const qualState = leagueState.europeanQualifierState;
          const pId = leagueState.playerTeamId;
          const pTeam = leagueState.teams.find(t => t.idnum === pId);
          const opp = qualState.opponent;

          if (currentEvent.leg === 1) {
            qualState.leg1HomeScore = scorehome;
            qualState.leg1AwayScore = scoreaway;
            qualState.leg1Played = true;
            roundTitle = `${qualState.competitionLabel} 3RD QUALIFYING ROUND - LEG 1`;
          } else {
            qualState.leg2HomeScore = scorehome;
            qualState.leg2AwayScore = scoreaway;
            qualState.leg2Played = true;
            const hasPens = Boolean(penaltyWinner || (homepenalty + awaypenalty > 0));
            if (hasPens) {
              qualState.leg2PenaltyHomeScore = homepenalty;
              qualState.leg2PenaltyAwayScore = awaypenalty;
            }
            const tieRes = resolveTwoLegTie({
              playerTeamId: pId,
              leg1HomeId: qualState.leg1HomeId,
              leg1HomeScore: qualState.leg1HomeScore,
              leg1AwayScore: qualState.leg1AwayScore,
              leg2HomeId: qualState.leg2HomeId,
              leg2HomeScore: scorehome,
              leg2AwayScore: scoreaway,
              leg2PenHome: hasPens ? homepenalty : null,
              leg2PenAway: hasPens ? awaypenalty : null,
              seasonStr: leagueState.season,
              isSA: false
            });

            qualState.completed = true;
            qualState.qualified = tieRes.playerWon;
            qualState.tieSummary = tieRes;
            roundTitle = `${qualState.competitionLabel} 3RD QUALIFYING ROUND - LEG 2`;

            const decNote = tieRes.decidedBy === 'penalties'
              ? `on penalties (${tieRes.playerPen}-${tieRes.oppPen})`
              : (tieRes.decidedBy === 'away_goals' ? 'on away goals' : 'on aggregate');

            if (tieRes.playerWon && pTeam && opp) {
              const setup = buildEuropeanCupSetup({
                competition: qualState.competition,
                seasonStr: leagueState.season,
                isSA: false,
                selectedTeamObj: pTeam,
                nextSeasonTeams: leagueState.teams,
                targetReplaceTeamName: opp.name
              });
              leagueState.europeanCup = setup.europeanCup;
              leagueState.europeanCupState = setup.europeanCupState;
              leagueState.calendar = insertEuropeanEventsIntoCalendar(leagueState.calendar, setup.dynamicSchedules, 2);

              leagueState.newsFeed = appendAndPruneNews(leagueState.newsFeed, {
                id: `news_qual_win_${Date.now()}`,
                round: leagueState.currentRound || 1,
                dateStr: '3rd Qualifying Round',
                category: 'cup',
                categoryLabel: '🏆 QUALIFIED FOR EUROPE',
                title: `✅ ${pTeam.name} Qualify for ${qualState.competitionLabel}!`,
                summary: `${pTeam.name} defeated ${opp.name} (${tieRes.playerAgg}-${tieRes.oppAgg} agg, ${decNote}) to clinch their place in ${qualState.competitionLabel}.`,
                body: `Celebrations are underway after ${pTeam.name} overcame ${opp.name} across two intense qualifying legs (${tieRes.playerAgg}-${tieRes.oppAgg} on aggregate, winning ${decNote})!\n\n${pTeam.name} have officially replaced ${opp.name} in this season's ${qualState.competitionLabel}.`,
                isRead: false,
                timestamp: Date.now()
              }, leagueState.currentRound || 1);
            } else if (pTeam && opp) {
              leagueState.europeanCup = null;
              leagueState.europeanCupState = null;
              leagueState.newsFeed = appendAndPruneNews(leagueState.newsFeed, {
                id: `news_qual_loss_${Date.now()}`,
                round: leagueState.currentRound || 1,
                dateStr: '3rd Qualifying Round',
                category: 'cup',
                categoryLabel: '🇪🇺 QUALIFYING EXIT',
                title: `❌ ${pTeam.name} Eliminated from ${qualState.competitionLabel} Qualifying`,
                summary: `${pTeam.name} fell to ${opp.name} (${tieRes.playerAgg}-${tieRes.oppAgg} agg, lost ${decNote}) and will focus on domestic competitions this season.`,
                body: `Heartbreak in the 3rd Qualifying Round as ${pTeam.name} fell short against ${opp.name} (${tieRes.playerAgg}-${tieRes.oppAgg} on aggregate).\n\nFocus now shifts to the domestic league and cup campaign.`,
                isRead: false,
                timestamp: Date.now()
              }, leagueState.currentRound || 1);
            }
          }

          justPlayedFixtures = [{
            homeId: teamonename,
            awayId: teamtwoname,
            homeScore: scorehome,
            awayScore: scoreaway,
            penaltyHomeScore: (penaltyWinner || (homepenalty + awaypenalty > 0)) ? homepenalty : undefined,
            penaltyAwayScore: (penaltyWinner || (homepenalty + awaypenalty > 0)) ? awaypenalty : undefined,
            played: true
          }];
          leagueState.calendarIndex += 1;
        } else if (currentEvent) {
          const currentRoundFixtures = leagueState.fixtures[currentEvent.index - 1] || [];
          justPlayedFixtures = currentRoundFixtures;
          roundTitle = `ROUND ${currentEvent.index} RESULTS`;
          const { scorers: liveMatchScorers, assists: liveMatchAssists } = extractMatchScorersAndAssists();
          const hasAllMatchScorers = liveMatchScorers.length > 0 || (scorehome + scoreaway === 0);

          currentRoundFixtures.forEach(f => {
            const isPlayerFixture = f.homeId === leagueState.playerTeamId || f.awayId === leagueState.playerTeamId;
            if (isPlayerFixture) {
              f.homeScore = scorehome;
              f.awayScore = scoreaway;
              f.played = true;
              if (hasAllMatchScorers) {
                f.scorers = liveMatchScorers;
                f.assists = liveMatchAssists;
                f.scorersRecorded = true;
                leagueState.playerStats = recordMatchEventsInStats(leagueState.playerStats || {}, liveMatchScorers, liveMatchAssists);
              }
            } else {
              // Simulate AI fixture based on team ratings
              const h = leagueState.teams.find(t => t.idnum === f.homeId);
              const a = leagueState.teams.find(t => t.idnum === f.awayId);

              const { homeGoals, awayGoals } = simulateFixture(h, a);
              f.homeScore = homeGoals;
              f.awayScore = awayGoals;
              f.played = true;
            }
          });

          // Recalculate standings from round 1 up to current league round
          leagueState.teams.forEach(t => {
            t.played = 0; t.won = 0; t.drawn = 0; t.lost = 0; t.gf = 0; t.ga = 0; t.points = 0;
          });

          leagueState.fixtures.forEach(roundFixtures => {
            roundFixtures.forEach(f => {
              if (f.played) {
                const h = leagueState.teams.find(t => t.idnum === f.homeId);
                const a = leagueState.teams.find(t => t.idnum === f.awayId);

                h.played += 1;
                a.played += 1;
                h.gf += f.homeScore;
                h.ga += f.awayScore;
                a.gf += f.awayScore;
                a.ga += f.homeScore;

                if (f.homeScore > f.awayScore) {
                  h.won += 1; h.points += 3;
                  a.lost += 1;
                } else if (f.awayScore > f.homeScore) {
                  a.won += 1; a.points += 3;
                  h.lost += 1;
                } else {
                  h.drawn += 1; h.points += 1;
                  a.drawn += 1; a.points += 1;
                }
              }
            });
          });

          // Increment Display Domestic Round Only if last matchday of calendar of same index
          leagueState.currentRound = currentEvent.index + 1;
          leagueState.calendarIndex += 1;
        }
      } else {
        // Legacy League Campaign Mode
        const currentRoundFixtures = leagueState.fixtures[leagueState.currentRound - 1];
        justPlayedFixtures = currentRoundFixtures;
        roundTitle = `ROUND ${leagueState.currentRound} RESULTS`;
        const { scorers: liveMatchScorers, assists: liveMatchAssists } = extractMatchScorersAndAssists();
        const hasAllMatchScorers = liveMatchScorers.length > 0 || (scorehome + scoreaway === 0);

        currentRoundFixtures.forEach(f => {
          const isPlayerFixture = f.homeId === leagueState.playerTeamId || f.awayId === leagueState.playerTeamId;
          if (isPlayerFixture) {
            f.homeScore = scorehome;
            f.awayScore = scoreaway;
            f.played = true;
            if (hasAllMatchScorers) {
              f.scorers = liveMatchScorers;
              f.assists = liveMatchAssists;
              f.scorersRecorded = true;
              leagueState.playerStats = recordMatchEventsInStats(leagueState.playerStats || {}, liveMatchScorers, liveMatchAssists);
            }
          } else {
            const h = leagueState.teams.find(t => t.idnum === f.homeId);
            const a = leagueState.teams.find(t => t.idnum === f.awayId);
            const { homeGoals, awayGoals } = simulateFixture(h, a);
            f.homeScore = homeGoals;
            f.awayScore = awayGoals;
            f.played = true;
          }
        });

        leagueState.teams.forEach(t => {
          t.played = 0; t.won = 0; t.drawn = 0; t.lost = 0; t.gf = 0; t.ga = 0; t.points = 0;
        });

        leagueState.fixtures.forEach(roundFixtures => {
          roundFixtures.forEach(f => {
            if (f.played) {
              const h = leagueState.teams.find(t => t.idnum === f.homeId);
              const a = leagueState.teams.find(t => t.idnum === f.awayId);
              h.played += 1; a.played += 1;
              h.gf += f.homeScore; h.ga += f.awayScore;
              a.gf += f.awayScore; a.ga += f.homeScore;
              if (f.homeScore > f.awayScore) {
                h.won += 1; h.points += 3; a.lost += 1;
              } else if (f.awayScore > f.homeScore) {
                a.won += 1; a.points += 3; h.lost += 1;
              } else {
                h.drawn += 1; h.points += 1; a.drawn += 1; a.points += 1;
              }
            }
          });
        });

        leagueState.currentRound += 1;
      }

      // Update Fan Confidence after match played
      const pId = leagueState.playerTeamId;
      const isPlayerHome = teamonename === pId;
      const opponentId = isPlayerHome ? teamtwoname : teamonename;
      const playerTeam = leagueState.teams.find(t => t.idnum === pId);
      const opponentTeam = leagueState.teams.find(t => t.idnum === opponentId) || (leagueState.domesticCupState?.participatingTeams?.find(t => t.idnum === opponentId));
      const playerGoals = isPlayerHome ? scorehome : scoreaway;
      const opponentGoals = isPlayerHome ? scoreaway : scorehome;
      leagueState.fanConfidence = updateFanConfidence(leagueState.fanConfidence, playerTeam, opponentTeam, playerGoals, opponentGoals);

      const calIdxPlayed = leagueState.calendar ? Math.max(0, (leagueState.calendarIndex || 1) - 1) : (leagueState.currentRound || 2) - 2;
      const isDomCupPlayed = roundTitle && !roundTitle.includes("RESULTS") && !roundTitle.includes("QUALIFYING");
      const isQualPlayed = roundTitle && roundTitle.includes("QUALIFYING");
      const wonPens = (isDomCupPlayed || isQualPlayed) && playerGoals === opponentGoals && (
        penaltyWinner === playerTeamId ||
        (isPlayerHome ? homepenalty > awaypenalty : awaypenalty > homepenalty)
      );
      recordLiveUserMatchToProfile({
        matchKey: `${leagueState.season}:live:${calIdxPlayed}:${teamonename}-${teamtwoname}`,
        playerGoals,
        opponentGoals,
        isHome: isPlayerHome,
        playerTeam,
        opponentTeam,
        wonOnPenalties: Boolean(wonPens),
        season: leagueState.season,
        country: leagueState.country,
        division: leagueState.division || 1,
        competitionLabel: isQualPlayed ? "European Qualifier" : (isDomCupPlayed ? (leagueState.domesticCupState?.cupName || "Domestic Cup") : "League"),
        fallbackManagerName: leagueState.managerName
      });

      // Save the advanced league state to localStorage first so that updateTeamStatsInStorage works on the updated state
      localStorage.setItem("retro_league_career", JSON.stringify(leagueState));

      // Restore starting lineup and roles so mid-match substitutions/adjustments don't persist
      if (savedStartingLineup) {
        localStorage.setItem(`retro_lineup_${playerTeam.name}_${leagueState.season}`, JSON.stringify(savedStartingLineup));
      }
      if (savedStartingRoles) {
        localStorage.setItem(`retro_roles_${playerTeam.name}_${leagueState.season}`, JSON.stringify(savedStartingRoles));
      }

      // Update roster & lineup conditions/injuries/suspensions
      updatePlayerConditionsAndInjuries(playerTeam.name, leagueState.season, false, true, getFinalMinutesMap(), getCardsForTeamKey(playerTeamId));
      const oppIdRound = teamonename === playerTeamId ? teamtwoname : teamonename;
      const oppTeamRound = teamid ? teamid[oppIdRound] : null;
      if (oppTeamRound && oppTeamRound.name) {
        updatePlayerConditionsAndInjuries(oppTeamRound.name, leagueState.season, false, true, null, getCardsForTeamKey(oppIdRound), { suppressAlerts: true });
      }

      // Load updated lineup and update team stats in storage
      const lineupKey = `retro_lineup_${playerTeam.name}_${leagueState.season}`;
      const savedLineup = localStorage.getItem(lineupKey);
      if (savedLineup) {
        try {
          const parsedLineup = JSON.parse(savedLineup);
          updateTeamStatsInStorage(parsedLineup, getSavedFormation(), savedStartingRoles || playerRoles);
          // Re-load the leagueState from storage so that the newly updated team stats are included!
          const refreshedRaw = localStorage.getItem("retro_league_career");
          if (refreshedRaw) {
            leagueState = JSON.parse(refreshedRaw);
          }
        } catch (e) {
          console.error("Error updating team stats after player condition changes", e);
        }
      }

      localStorage.setItem("retro_league_career", JSON.stringify(leagueState));
      const isDomCupFinished = roundTitle && !roundTitle.includes("RESULTS") && !roundTitle.includes("QUALIFYING");
      const isQualFinished = roundTitle && roundTitle.includes("QUALIFYING");
      navigate("/league/dashboard", {
        state: {
          showRoundResults: true,
          fixtures: justPlayedFixtures,
          roundTitle,
          themeColor: isQualFinished ? "#ffd700" : (isDomCupFinished ? "#ff0055" : "#00ff64")
        }
      });
    } else if (isEurope) {
      // European Cup Campaign Mode
      const stateCopy = JSON.parse(JSON.stringify(leagueState));
      const currentEvent = stateCopy.calendar[stateCopy.calendarIndex];
      const cupState = stateCopy.europeanCupState;
      const pId = cupState.europeanPlayerTeamId;

      const advanceKnockoutToNextRound = (cState, stg) => {
        const toCamelCase = (str) => str.replace(/_([a-z0-9])/g, (g) => g[1].toUpperCase());
        const leg1 = cState.knockoutState[toCamelCase(stg) + "Leg1"];
        const leg2 = cState.knockoutState[toCamelCase(stg) + "Leg2"];
        const winners = [];

        for (let i = 0; i < leg1.length; i++) {
          const m1 = leg1[i];
          const m2 = leg2.find(m => m.homeId === m1.awayId && m.awayId === m1.homeId);

          const homeAgg = m1.homeScore + (m2 ? m2.awayScore : 0);
          const awayAgg = m1.awayScore + (m2 ? m2.homeScore : 0);
          let winnerId = null;

          if (homeAgg > awayAgg) {
            winnerId = m1.homeId;
          } else if (awayAgg > homeAgg) {
            winnerId = m1.awayId;
          } else {
            // Tied on aggregate: check rules
            const seasonShort = cState.season.split("/")[0];
            const isSA = cState.region === "south_america" || cState.country === "argentina" || cState.country === "brazil" || cState.country === "colombia";
            const useAwayGoals = parseInt(seasonShort) < 2021 && !isSA;

            let goesToExtraTime = true;
            if (useAwayGoals) {
              const homeAwayGoals = m2 ? m2.awayScore : 0; // Team A played away in Leg 2
              const awayAwayGoals = m1.awayScore;          // Team B played away in Leg 1

              if (homeAwayGoals > awayAwayGoals) {
                winnerId = m1.homeId;
                goesToExtraTime = false;
              } else if (awayAwayGoals > homeAwayGoals) {
                winnerId = m1.awayId;
                goesToExtraTime = false;
              }
            }

            if (goesToExtraTime) {
              // Simulate extra time & penalties between team A (m1.homeId) and team B (m1.awayId)
              const teamA = cState.teams.find(t => t.idnum === m1.homeId);
              const teamB = cState.teams.find(t => t.idnum === m1.awayId);

              const attA = teamA ? (teamA.attack || 3) : 3;
              const midA = teamA ? (teamA.midfield || 3) : 3;
              const defA = teamA ? (teamA.defense || 3) : 3;

              const attB = teamB ? (teamB.attack || 3) : 3;
              const midB = teamB ? (teamB.midfield || 3) : 3;
              const defB = teamB ? (teamB.defense || 3) : 3;

              // 1. Simulate extra time goals
              const midDiff = midA - midB;
              const homeChancesExp = Math.max(0.3, Math.min(2.0, 1.2 + midDiff * 0.13));
              const randomShift = (Math.random() - 0.5) * 0.7;
              const homeChances = Math.round(homeChancesExp + randomShift);
              const awayChances = Math.max(0, 2 - homeChances);

              const homeConv = Math.max(0.1, Math.min(0.65, 0.3 + (attA - defB) * 0.05));
              const awayConv = Math.max(0.1, Math.min(0.65, 0.3 + (attB - defA) * 0.05));

              let extraA = 0;
              for (let c = 0; c < homeChances; c++) {
                if (Math.random() < homeConv) extraA++;
              }
              let extraB = 0;
              for (let c = 0; c < awayChances; c++) {
                if (Math.random() < awayConv) extraB++;
              }

              // Update the Leg 2 scores to reflect simulated extra time
              if (m2) {
                m2.awayScore += extraA; // team A was away in Leg 2
                m2.homeScore += extraB; // team B was home in Leg 2
              }

              const newHomeAgg = homeAgg + extraA;
              const newAwayAgg = awayAgg + extraB;

              if (newHomeAgg > newAwayAgg) {
                winnerId = m1.homeId;
              } else if (newAwayAgg > newHomeAgg) {
                winnerId = m1.awayId;
              } else {
                // Still tied after Extra Time: simulate penalties
                let penA = 0;
                let penB = 0;
                for (let r = 0; r < 5; r++) {
                  if (Math.random() < Math.max(0.5, Math.min(0.9, 0.75 + (attA - defB) * 0.03))) penA++;
                  if (Math.random() < Math.max(0.5, Math.min(0.9, 0.75 + (attB - defA) * 0.03))) penB++;
                }
                while (penA === penB) {
                  if (Math.random() < Math.max(0.5, Math.min(0.9, 0.75 + (attA - defB) * 0.03))) penA++;
                  if (Math.random() < Math.max(0.5, Math.min(0.9, 0.75 + (attB - defA) * 0.03))) penB++;
                }

                // Save penalty scores in Leg 2
                if (m2) {
                  m2.penaltyHomeScore = penB; // Leg 2 home is team B
                  m2.penaltyAwayScore = penA; // Leg 2 away is team A
                }

                winnerId = penA > penB ? m1.homeId : m1.awayId;
              }
            }
          }
          winners.push(winnerId);
        }

        const seasonShort = stateCopy.season.split("/")[0];
        const activeClRules = stateCopy.region === "south_america"
          ? clibRules
          : (stateCopy.region === "north_america" ? concacafRules : clRules);
        const activeUefaRules = stateCopy.region === "south_america" ? csudRules : uefaRules;
        const rules = stateCopy.europeanCup === "cl" ? activeClRules[seasonShort] : (stateCopy.europeanCup === "uefa" ? activeUefaRules[seasonShort] : ueclRules[seasonShort]);
        const currentIdx = rules.stages.indexOf(stg);
        const nextStage = rules.stages[currentIdx + 1];

        if (stg === "playoffs") {
          const top8Ids = cState.knockoutState.top8Ids || [];
          const r16Leg1 = [];
          for (let i = 0; i < 8; i++) {
            r16Leg1.push({
              homeId: winners[i],
              awayId: top8Ids[i],
              played: false,
              homeScore: 0,
              awayScore: 0
            });
          }
          const r16Leg2 = r16Leg1.map(m => ({
            homeId: m.awayId,
            awayId: m.homeId,
            played: false,
            homeScore: 0,
            awayScore: 0
          }));

          cState.knockoutState.roundOf16Leg1 = r16Leg1;
          cState.knockoutState.roundOf16Leg2 = r16Leg2;
        } else if (nextStage === "final") {
          cState.knockoutState.final = [
            { homeId: winners[0], awayId: winners[1], played: false, homeScore: 0, awayScore: 0 }
          ];
        } else if (nextStage) {
          const nextLeg1 = [];
          for (let i = 0; i < winners.length; i += 2) {
            nextLeg1.push({ homeId: winners[i], awayId: winners[i + 1], played: false, homeScore: 0, awayScore: 0 });
          }
          const nextLeg2 = nextLeg1.map(m => ({ homeId: m.awayId, awayId: m.homeId, played: false, homeScore: 0, awayScore: 0 }));

          cState.knockoutState[toCamelCase(nextStage) + "Leg1"] = nextLeg1;
          cState.knockoutState[toCamelCase(nextStage) + "Leg2"] = nextLeg2;
        }
      };

      const isCL = stateCopy.europeanCup === "cl";
      const isUEFA = stateCopy.europeanCup === "uefa";
      const isUECL = stateCopy.europeanCup === "uecl";
      const seasonShort = stateCopy.season.split("/")[0];
      const activeClRules = stateCopy.region === "south_america"
        ? clibRules
        : (stateCopy.region === "north_america" ? concacafRules : clRules);
      const activeUefaRules = stateCopy.region === "south_america" ? csudRules : uefaRules;
      const rules = isCL ? activeClRules[seasonShort] : (isUEFA ? activeUefaRules[seasonShort] : ueclRules[seasonShort]);

      if (isCL || ((isUEFA || isUECL) && rules && (rules.format === "group_then_knockout" || rules.format === "league_then_knockout"))) {
        if (currentEvent.stage === "group_stage" || currentEvent.stage === "league_stage") {
          const mIndex = currentEvent.matchday - 1;
          const userFixture = cupState.fixtures[mIndex].find(f => f.homeId === pId || f.awayId === pId);
          userFixture.homeScore = scorehome;
          userFixture.awayScore = scoreaway;
          userFixture.played = true;

          // Simulate other matches
          cupState.fixtures[mIndex].forEach(f => {
            if (!f.played) {
              const h = cupState.teams.find(t => t.idnum === f.homeId);
              const a = cupState.teams.find(t => t.idnum === f.awayId);
              const { homeGoals, awayGoals } = simulateFixture(h, a);
              f.homeScore = homeGoals;
              f.awayScore = awayGoals;
              f.played = true;
            }
          });

          // Transition CL/UEFA group stage to knockouts after all group matchdays complete
          const totalGroupMatchdays = rules.calendarSchedules.filter(s => s.stage === "group_stage" || s.stage === "league_stage").length;
          if (currentEvent.matchday === totalGroupMatchdays || ((seasonShort === "1999" || seasonShort === "2000" || seasonShort === "2001") && currentEvent.matchday === 6)) {
            if (rules && rules.format === "league_then_knockout") {
              const sortedTeams = cupState.teams.map(t => {
                let gf = 0, ga = 0, points = 0;
                cupState.fixtures.forEach(matchdayFixtures => {
                  matchdayFixtures.forEach(f => {
                    if (f.played && (f.homeId === t.idnum || f.awayId === t.idnum)) {
                      const isHome = f.homeId === t.idnum;
                      const myScore = isHome ? f.homeScore : f.awayScore;
                      const oppScore = isHome ? f.awayScore : f.homeScore;
                      gf += myScore; ga += oppScore;
                      if (myScore > oppScore) { points += 3; }
                      else if (myScore < oppScore) { /* lost */ }
                      else { points += 1; }
                    }
                  });
                });
                return { ...t, points, gd: gf - ga, gf };
              }).sort((a, b) => {
                if (b.points !== a.points) return b.points - a.points;
                if (b.gd !== a.gd) return b.gd - a.gd;
                return b.gf - a.gf;
              });

              const top8Ids = sortedTeams.slice(0, 8).map(t => t.idnum);
              const playoffTeams = sortedTeams.slice(8, 24);

              const playoffsLeg1 = [];
              for (let i = 0; i < 8; i++) {
                playoffsLeg1.push({
                  homeId: playoffTeams[15 - i].idnum,
                  awayId: playoffTeams[i].idnum,
                  played: false,
                  homeScore: 0,
                  awayScore: 0
                });
              }
              const playoffsLeg2 = playoffsLeg1.map(m => ({
                homeId: m.awayId,
                awayId: m.homeId,
                played: false,
                homeScore: 0,
                awayScore: 0
              }));

              cupState.knockoutState = {
                playoffsLeg1,
                playoffsLeg2,
                top8Ids,
                roundOf16Leg1: null,
                roundOf16Leg2: null,
                quarterFinalsLeg1: null,
                quarterFinalsLeg2: null,
                semiFinalsLeg1: null,
                semiFinalsLeg2: null,
                final: null
              };
            } else if ([...new Set((cupState.teams || []).map(t => t.group))].filter(g => g && g !== "bye" && g !== "champion").length === 4 && cupState.fixtures.length <= 6 && seasonShort !== "1993") {
              const groups = ["A", "B", "C", "D"];
              const winners = {};
              const runnersUp = {};
              groups.forEach(g => {
                const gTeams = cupState.teams.filter(t => t.group === g).map(t => {
                  let gf = 0, ga = 0, points = 0;
                  cupState.fixtures.forEach(matchdayFixtures => {
                    matchdayFixtures.forEach(f => {
                      if (f.played && f.group === g && (f.homeId === t.idnum || f.awayId === t.idnum)) {
                        const isHome = f.homeId === t.idnum;
                        const myScore = isHome ? f.homeScore : f.awayScore;
                        const oppScore = isHome ? f.awayScore : f.homeScore;
                        gf += myScore; ga += oppScore;
                        if (myScore > oppScore) { points += 3; }
                        else if (myScore === oppScore) { points += 1; }
                      }
                    });
                  });
                  return { ...t, points, gd: gf - ga, gf };
                }).sort((a, b) => {
                  if (b.points !== a.points) return b.points - a.points;
                  if (b.gd !== a.gd) return b.gd - a.gd;
                  return b.gf - a.gf;
                });
                winners[g] = gTeams[0];
                runnersUp[g] = gTeams[1];
              });
              const qfLeg1 = [
                { homeId: winners["A"].idnum, awayId: runnersUp["B"].idnum, played: false, homeScore: 0, awayScore: 0 },
                { homeId: winners["B"].idnum, awayId: runnersUp["A"].idnum, played: false, homeScore: 0, awayScore: 0 },
                { homeId: winners["C"].idnum, awayId: runnersUp["D"].idnum, played: false, homeScore: 0, awayScore: 0 },
                { homeId: winners["D"].idnum, awayId: runnersUp["C"].idnum, played: false, homeScore: 0, awayScore: 0 }
              ];
              const qfLeg2 = qfLeg1.map(m => ({ homeId: m.awayId, awayId: m.homeId, played: false, homeScore: 0, awayScore: 0 }));
              cupState.knockoutState = {
                roundOf32Leg1: null, roundOf32Leg2: null,
                roundOf16Leg1: null, roundOf16Leg2: null,
                quarterFinalsLeg1: qfLeg1,
                quarterFinalsLeg2: qfLeg2,
                semiFinalsLeg1: null,
                semiFinalsLeg2: null,
                final: null
              };
            } else if (seasonShort === "2009" || seasonShort === "2010" || seasonShort === "2011" || seasonShort === "2012" || seasonShort === "2013" || seasonShort === "2014" || seasonShort === "2015" || seasonShort === "2016" || seasonShort === "2017" || seasonShort === "2018" || seasonShort === "2019" || seasonShort === "2020" || seasonShort === "2021" || seasonShort === "2022" || seasonShort === "2023") {
              if (stateCopy.europeanCup === "cl" || (stateCopy.region === "south_america" && stateCopy.europeanCup === "uefa" && (seasonShort === "2020" || seasonShort === "2021")) || seasonShort === "2021" || seasonShort === "2022" || seasonShort === "2023") {
                // Champions League 2009: 8 groups, top 2 advance to Round of 16
                const groups = ["A", "B", "C", "D", "E", "F", "G", "H"];
                const winners = {};
                const runnersUp = {};

                groups.forEach(g => {
                  const gTeams = cupState.teams.filter(t => t.group === g).map(t => {
                    let gf = 0, ga = 0, points = 0;
                    cupState.fixtures.forEach(matchdayFixtures => {
                      matchdayFixtures.forEach(f => {
                        if (f.played && f.group === g && (f.homeId === t.idnum || f.awayId === t.idnum)) {
                          const isHome = f.homeId === t.idnum;
                          const myScore = isHome ? f.homeScore : f.awayScore;
                          const oppScore = isHome ? f.awayScore : f.homeScore;
                          gf += myScore; ga += oppScore;
                          if (myScore > oppScore) { points += 3; }
                          else if (myScore < oppScore) { /* lost */ }
                          else { points += 1; }
                        }
                      });
                    });
                    return { ...t, points, gd: gf - ga, gf };
                  }).sort((a, b) => {
                    if (b.points !== a.points) return b.points - a.points;
                    if (b.gd !== a.gd) return b.gd - a.gd;
                    return b.gf - a.gf;
                  });

                  winners[g] = gTeams[0];
                  runnersUp[g] = gTeams[1];
                });

                const r16Leg1 = [
                  { homeId: winners["A"].idnum, awayId: runnersUp["B"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["B"].idnum, awayId: runnersUp["A"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["C"].idnum, awayId: runnersUp["D"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["D"].idnum, awayId: runnersUp["C"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["E"].idnum, awayId: runnersUp["F"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["F"].idnum, awayId: runnersUp["E"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["G"].idnum, awayId: runnersUp["H"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["H"].idnum, awayId: runnersUp["G"].idnum, played: false, homeScore: 0, awayScore: 0 }
                ];
                const r16Leg2 = r16Leg1.map(m => ({
                  homeId: m.awayId,
                  awayId: m.homeId,
                  played: false,
                  homeScore: 0,
                  awayScore: 0
                }));

                cupState.knockoutState = {
                  roundOf32Leg1: null, roundOf32Leg2: null,
                  roundOf16Leg1: r16Leg1,
                  roundOf16Leg2: r16Leg2,
                  quarterFinalsLeg1: null,
                  quarterFinalsLeg2: null,
                  semiFinalsLeg1: null,
                  semiFinalsLeg2: null,
                  final: null
                };
              } else {
                // Europa League 2009: 12 groups, top 2 advance + 8 best 3rd placed to form Round of 32
                const groups = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"];
                const winners = {};
                const runnersUp = {};
                const thirds = [];

                groups.forEach(g => {
                  const gTeams = cupState.teams.filter(t => t.group === g).map(t => {
                    let gf = 0, ga = 0, points = 0;
                    cupState.fixtures.forEach(matchdayFixtures => {
                      matchdayFixtures.forEach(f => {
                        if (f.played && f.group === g && (f.homeId === t.idnum || f.awayId === t.idnum)) {
                          const isHome = f.homeId === t.idnum;
                          const myScore = isHome ? f.homeScore : f.awayScore;
                          const oppScore = isHome ? f.awayScore : f.homeScore;
                          gf += myScore; ga += oppScore;
                          if (myScore > oppScore) { points += 3; }
                          else if (myScore < oppScore) { /* lost */ }
                          else { points += 1; }
                        }
                      });
                    });
                    return { ...t, points, gd: gf - ga, gf };
                  }).sort((a, b) => {
                    if (b.points !== a.points) return b.points - a.points;
                    if (b.gd !== a.gd) return b.gd - a.gd;
                    return b.gf - a.gf;
                  });

                  winners[g] = gTeams[0];
                  runnersUp[g] = gTeams[1];
                  thirds.push(gTeams[2]);
                });

                // Sort thirds to find best 8
                const bestThirds = [...thirds].sort((a, b) => {
                  if (b.points !== a.points) return b.points - a.points;
                  const gdA = a.gf - a.ga;
                  const gdB = b.gf - b.ga;
                  if (gdB !== gdA) return gdB - gdA;
                  return b.gf - a.gf;
                }).slice(0, 8);

                // Seeding / Pairing for Round of 32
                const r32Leg1 = [
                  { homeId: winners["A"].idnum, awayId: bestThirds[0].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["B"].idnum, awayId: bestThirds[1].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["C"].idnum, awayId: bestThirds[2].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["D"].idnum, awayId: bestThirds[3].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["E"].idnum, awayId: bestThirds[4].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["F"].idnum, awayId: bestThirds[5].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["G"].idnum, awayId: bestThirds[6].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["H"].idnum, awayId: bestThirds[7].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["I"].idnum, awayId: runnersUp["J"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["J"].idnum, awayId: runnersUp["I"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["K"].idnum, awayId: runnersUp["L"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["L"].idnum, awayId: runnersUp["K"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: runnersUp["A"].idnum, awayId: runnersUp["B"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: runnersUp["C"].idnum, awayId: runnersUp["D"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: runnersUp["E"].idnum, awayId: runnersUp["F"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: runnersUp["G"].idnum, awayId: runnersUp["H"].idnum, played: false, homeScore: 0, awayScore: 0 }
                ];

                const r32Leg2 = r32Leg1.map(m => ({
                  homeId: m.awayId,
                  awayId: m.homeId,
                  played: false,
                  homeScore: 0,
                  awayScore: 0
                }));

                cupState.knockoutState = {
                  roundOf32Leg1: r32Leg1,
                  roundOf32Leg2: r32Leg2,
                  roundOf16Leg1: null,
                  roundOf16Leg2: null,
                  quarterFinalsLeg1: null,
                  quarterFinalsLeg2: null,
                  semiFinalsLeg1: null,
                  semiFinalsLeg2: null,
                  final: null
                };
              }
            } else if (seasonShort === "1999" || seasonShort === "2000" || seasonShort === "2001") {
              if (cupState.teams.length === 32) {
                // End of 1st Group Stage (32 teams -> 16 teams)
                const groups = ["A", "B", "C", "D", "E", "F", "G", "H"];
                const winners = {};
                const runnersUp = {};

                groups.forEach(g => {
                  const gTeams = cupState.teams.filter(t => t.group === g).map(t => {
                    let gf = 0, ga = 0, points = 0;
                    cupState.fixtures.forEach(matchdayFixtures => {
                      matchdayFixtures.forEach(f => {
                        if (f.played && f.group === g && (f.homeId === t.idnum || f.awayId === t.idnum)) {
                          const isHome = f.homeId === t.idnum;
                          const myScore = isHome ? f.homeScore : f.awayScore;
                          const oppScore = isHome ? f.awayScore : f.homeScore;
                          gf += myScore; ga += oppScore;
                          if (myScore > oppScore) { points += 3; }
                          else if (myScore < oppScore) { /* lost */ }
                          else { points += 1; }
                        }
                      });
                    });
                    return { ...t, points, gd: gf - ga, gf };
                  }).sort((a, b) => {
                    if (b.points !== a.points) return b.points - a.points;
                    if (b.gd !== a.gd) return b.gd - a.gd;
                    return b.gf - a.gf;
                  });

                  winners[g] = JSON.parse(JSON.stringify(gTeams[0]));
                  runnersUp[g] = JSON.parse(JSON.stringify(gTeams[1]));
                });

                // Re-group 16 teams into Groups A, B, C, D
                const groupA = [winners["A"], runnersUp["B"], winners["E"], runnersUp["F"]];
                const groupB = [winners["B"], runnersUp["A"], winners["F"], runnersUp["E"]];
                const groupC = [winners["C"], runnersUp["D"], winners["G"], runnersUp["H"]];
                const groupD = [winners["D"], runnersUp["C"], winners["H"], runnersUp["G"]];

                groupA.forEach(t => t.group = "A");
                groupB.forEach(t => t.group = "B");
                groupC.forEach(t => t.group = "C");
                groupD.forEach(t => t.group = "D");

                const advancingTeams = [...groupA, ...groupB, ...groupC, ...groupD];

                // Generate 6 new matchdays of fixtures for the 2nd Group Stage
                const extraFixtures = [];
                for (let m = 0; m < 6; m++) extraFixtures.push([]);

                ["A", "B", "C", "D"].forEach(g => {
                  const gTeams = advancingTeams.filter(t => t.group === g);
                  const t0 = gTeams[0].idnum;
                  const t1 = gTeams[1].idnum;
                  const t2 = gTeams[2].idnum;
                  const t3 = gTeams[3].idnum;

                  // Matchday 7 (extraFixtures[0])
                  extraFixtures[0].push({ homeId: t0, awayId: t1, played: false, homeScore: 0, awayScore: 0, group: g });
                  extraFixtures[0].push({ homeId: t2, awayId: t3, played: false, homeScore: 0, awayScore: 0, group: g });
                  // Matchday 8 (extraFixtures[1])
                  extraFixtures[1].push({ homeId: t0, awayId: t2, played: false, homeScore: 0, awayScore: 0, group: g });
                  extraFixtures[1].push({ homeId: t1, awayId: t3, played: false, homeScore: 0, awayScore: 0, group: g });
                  // Matchday 9 (extraFixtures[2])
                  extraFixtures[2].push({ homeId: t0, awayId: t3, played: false, homeScore: 0, awayScore: 0, group: g });
                  extraFixtures[2].push({ homeId: t1, awayId: t2, played: false, homeScore: 0, awayScore: 0, group: g });
                  // Matchday 10 (extraFixtures[3])
                  extraFixtures[3].push({ homeId: t1, awayId: t0, played: false, homeScore: 0, awayScore: 0, group: g });
                  extraFixtures[3].push({ homeId: t3, awayId: t2, played: false, homeScore: 0, awayScore: 0, group: g });
                  // Matchday 11 (extraFixtures[4])
                  extraFixtures[4].push({ homeId: t2, awayId: t0, played: false, homeScore: 0, awayScore: 0, group: g });
                  extraFixtures[4].push({ homeId: t3, awayId: t1, played: false, homeScore: 0, awayScore: 0, group: g });
                  // Matchday 12 (extraFixtures[5])
                  extraFixtures[5].push({ homeId: t3, awayId: t0, played: false, homeScore: 0, awayScore: 0, group: g });
                  extraFixtures[5].push({ homeId: t2, awayId: t1, played: false, homeScore: 0, awayScore: 0, group: g });
                });

                cupState.teams = advancingTeams;
                cupState.fixtures.push(...extraFixtures);
                cupState.knockoutState = {
                  roundOf32Leg1: null, roundOf32Leg2: null,
                  roundOf16Leg1: null, roundOf16Leg2: null,
                  quarterFinalsLeg1: null, quarterFinalsLeg2: null,
                  semiFinalsLeg1: null, semiFinalsLeg2: null,
                  final: null
                };
              } else {
                // End of 2nd Group Stage (16 teams -> 8 teams)
                const groups = ["A", "B", "C", "D"];
                const winners = {};
                const runnersUp = {};

                groups.forEach(g => {
                  const gTeams = cupState.teams.filter(t => t.group === g).map(t => {
                    let gf = 0, ga = 0, points = 0;
                    // Fixtures are in cupState.fixtures[6..11] for the 2nd stage
                    cupState.fixtures.forEach((matchdayFixtures, idx) => {
                      if (idx >= 6) {
                        matchdayFixtures.forEach(f => {
                          if (f.played && f.group === g && (f.homeId === t.idnum || f.awayId === t.idnum)) {
                            const isHome = f.homeId === t.idnum;
                            const myScore = isHome ? f.homeScore : f.awayScore;
                            const oppScore = isHome ? f.awayScore : f.homeScore;
                            gf += myScore; ga += oppScore;
                            if (myScore > oppScore) { points += 3; }
                            else if (myScore < oppScore) { /* lost */ }
                            else { points += 1; }
                          }
                        });
                      }
                    });
                    return { ...t, points, gd: gf - ga, gf };
                  }).sort((a, b) => {
                    if (b.points !== a.points) return b.points - a.points;
                    if (b.gd !== a.gd) return b.gd - a.gd;
                    return b.gf - a.gf;
                  });

                  winners[g] = gTeams[0];
                  runnersUp[g] = gTeams[1];
                });

                const qfLeg1 = [
                  { homeId: winners["A"].idnum, awayId: runnersUp["B"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["B"].idnum, awayId: runnersUp["A"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["C"].idnum, awayId: runnersUp["D"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["D"].idnum, awayId: runnersUp["C"].idnum, played: false, homeScore: 0, awayScore: 0 }
                ];
                const qfLeg2 = qfLeg1.map(m => ({
                  homeId: m.awayId,
                  awayId: m.homeId,
                  played: false,
                  homeScore: 0,
                  awayScore: 0
                }));

                cupState.knockoutState = {
                  roundOf32Leg1: null, roundOf32Leg2: null,
                  roundOf16Leg1: null, roundOf16Leg2: null,
                  quarterFinalsLeg1: qfLeg1,
                  quarterFinalsLeg2: qfLeg2,
                  semiFinalsLeg1: null,
                  semiFinalsLeg2: null,
                  final: null
                };
              }
            } else if (seasonShort === "1989" || seasonShort === "1990" || seasonShort === "1991" || seasonShort === "1992" || seasonShort === "1993" || seasonShort === "1994" || seasonShort === "1995" || seasonShort === "1996" || seasonShort === "1997" || seasonShort === "1998" || seasonShort === "1999" || seasonShort === "2000" || seasonShort === "2001" || seasonShort === "2002" || seasonShort === "2003" || seasonShort === "2004" || seasonShort === "2005" || seasonShort === "2006" || seasonShort === "2007" || seasonShort === "2008") {
              if (stateCopy.region === "south_america" && (seasonShort === "1989" || seasonShort === "1990" || seasonShort === "1991" || seasonShort === "1992" || seasonShort === "1993" || seasonShort === "1994" || seasonShort === "1995" || seasonShort === "1996" || seasonShort === "1997" || seasonShort === "1998" || seasonShort === "1999")) {
                const groups = ["A", "B", "C", "D", "E"];
                const winnersList = [];
                const runnersUpList = [];
                const thirdsList = [];

                groups.forEach(g => {
                  const gTeams = cupState.teams.filter(t => t.group === g).map(t => {
                    let gf = 0, ga = 0, points = 0;
                    cupState.fixtures.forEach(matchdayFixtures => {
                      matchdayFixtures.forEach(f => {
                        if (f.played && f.group === g && (f.homeId === t.idnum || f.awayId === t.idnum)) {
                          const isHome = f.homeId === t.idnum;
                          const myScore = isHome ? f.homeScore : f.awayScore;
                          const oppScore = isHome ? f.awayScore : f.homeScore;
                          gf += myScore; ga += oppScore;
                          if (myScore > oppScore) { points += 3; }
                          else if (myScore < oppScore) { /* lost */ }
                          else { points += 1; }
                        }
                      });
                    });
                    return { ...t, points, gd: gf - ga, gf };
                  }).sort((a, b) => {
                    if (b.points !== a.points) return b.points - a.points;
                    if (b.gd !== a.gd) return b.gd - a.gd;
                    return b.gf - a.gf;
                  });

                  winnersList.push(gTeams[0]);
                  runnersUpList.push(gTeams[1]);
                  thirdsList.push(gTeams[2]);
                });

                const sortRank = (list) => [...list].sort((a, b) => {
                  if (b.points !== a.points) return b.points - a.points;
                  if (b.gd !== a.gd) return b.gd - a.gd;
                  return b.gf - a.gf;
                });

                const sortedWinners = sortRank(winnersList);
                const sortedRunnersUp = sortRank(runnersUpList);
                const sortedThirds = sortRank(thirdsList);

                const defendingChamp = cupState.teams.find(t => t.group === "bye");

                const r16Leg1 = [
                  { homeId: defendingChamp.idnum, awayId: sortedThirds[4].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: sortedWinners[0].idnum, awayId: sortedThirds[3].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: sortedWinners[1].idnum, awayId: sortedThirds[2].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: sortedWinners[2].idnum, awayId: sortedThirds[1].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: sortedWinners[3].idnum, awayId: sortedThirds[0].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: sortedWinners[4].idnum, awayId: sortedRunnersUp[4].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: sortedRunnersUp[0].idnum, awayId: sortedRunnersUp[3].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: sortedRunnersUp[1].idnum, awayId: sortedRunnersUp[2].idnum, played: false, homeScore: 0, awayScore: 0 }
                ];
                const r16Leg2 = r16Leg1.map(m => ({
                  homeId: m.awayId,
                  awayId: m.homeId,
                  played: false,
                  homeScore: 0,
                  awayScore: 0
                }));

                cupState.knockoutState = {
                  roundOf32Leg1: null, roundOf32Leg2: null,
                  roundOf16Leg1: r16Leg1,
                  roundOf16Leg2: r16Leg2,
                  quarterFinalsLeg1: null,
                  quarterFinalsLeg2: null,
                  semiFinalsLeg1: null,
                  semiFinalsLeg2: null,
                  final: null
                };
              } else {
                const groups = ["A", "B", "C", "D", "E", "F", "G", "H"];
                const winners = {};
                const runnersUp = {};

                groups.forEach(g => {
                  const gTeams = cupState.teams.filter(t => t.group === g).map(t => {
                    let gf = 0, ga = 0, points = 0;
                    cupState.fixtures.forEach(matchdayFixtures => {
                      matchdayFixtures.forEach(f => {
                        if (f.played && f.group === g && (f.homeId === t.idnum || f.awayId === t.idnum)) {
                          const isHome = f.homeId === t.idnum;
                          const myScore = isHome ? f.homeScore : f.awayScore;
                          const oppScore = isHome ? f.awayScore : f.homeScore;
                          gf += myScore; ga += oppScore;
                          if (myScore > oppScore) { points += 3; }
                          else if (myScore < oppScore) { /* lost */ }
                          else { points += 1; }
                        }
                      });
                    });
                    return { ...t, points, gd: gf - ga, gf };
                  }).sort((a, b) => {
                    if (b.points !== a.points) return b.points - a.points;
                    if (b.gd !== a.gd) return b.gd - a.gd;
                    return b.gf - a.gf;
                  });

                  winners[g] = gTeams[0];
                  runnersUp[g] = gTeams[1];
                });

                const r16Leg1 = [
                  { homeId: winners["A"].idnum, awayId: runnersUp["B"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["B"].idnum, awayId: runnersUp["A"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["C"].idnum, awayId: runnersUp["D"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["D"].idnum, awayId: runnersUp["C"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["E"].idnum, awayId: runnersUp["F"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["F"].idnum, awayId: runnersUp["E"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["G"].idnum, awayId: runnersUp["H"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["H"].idnum, awayId: runnersUp["G"].idnum, played: false, homeScore: 0, awayScore: 0 }
                ];
                const r16Leg2 = r16Leg1.map(m => ({
                  homeId: m.awayId,
                  awayId: m.homeId,
                  played: false,
                  homeScore: 0,
                  awayScore: 0
                }));

                cupState.knockoutState = {
                  roundOf32Leg1: null, roundOf32Leg2: null,
                  roundOf16Leg1: r16Leg1,
                  roundOf16Leg2: r16Leg2,
                  quarterFinalsLeg1: null,
                  quarterFinalsLeg2: null,
                  semiFinalsLeg1: null,
                  semiFinalsLeg2: null,
                  final: null
                };
              }
            } else {
              const isTwoGroupSeason = seasonShort === "1991" || seasonShort === "1992" || seasonShort === "1993";
              const isSixGroupSeason = seasonShort === "1997" || seasonShort === "1998";
              const groups = isTwoGroupSeason
                ? ["A", "B"]
                : (isSixGroupSeason ? ["A", "B", "C", "D", "E", "F"] : ["A", "B", "C", "D"]);
              const winners = {};
              const runnersUp = {};

              groups.forEach(g => {
                const gTeams = cupState.teams.filter(t => t.group === g).map(t => {
                  let gf = 0, ga = 0, points = 0;
                  cupState.fixtures.forEach(matchdayFixtures => {
                    matchdayFixtures.forEach(fx => {
                      if (fx.played && fx.group === g && (fx.homeId === t.idnum || fx.awayId === t.idnum)) {
                        const isHome = fx.homeId === t.idnum;
                        const myScore = isHome ? fx.homeScore : fx.awayScore;
                        const oppScore = isHome ? fx.awayScore : fx.homeScore;
                        gf += myScore; ga += oppScore;
                        if (myScore > oppScore) { points += 3; }
                        else if (myScore < oppScore) { /* lost */ }
                        else { points += 1; }
                      }
                    });
                  });
                  return { ...t, points, gd: gf - ga, gf };
                }).sort((a, b) => {
                  if (b.points !== a.points) return b.points - a.points;
                  if (b.gd !== a.gd) return b.gd - a.gd;
                  return b.gf - a.gf;
                });

                winners[g] = gTeams[0];
                runnersUp[g] = gTeams[1];
              });

              if (seasonShort === "1991" || seasonShort === "1992") {
                cupState.knockoutState = {
                  roundOf32Leg1: null, roundOf32Leg2: null,
                  roundOf16Leg1: null, roundOf16Leg2: null,
                  quarterFinalsLeg1: null, quarterFinalsLeg2: null,
                  semiFinalsLeg1: null, semiFinalsLeg2: null,
                  final: [
                    { homeId: winners["A"].idnum, awayId: winners["B"].idnum, played: false, homeScore: 0, awayScore: 0 }
                  ]
                };
              } else if (seasonShort === "1993") {
                const sfLeg1 = [
                  { homeId: winners["A"].idnum, awayId: runnersUp["B"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["B"].idnum, awayId: runnersUp["A"].idnum, played: false, homeScore: 0, awayScore: 0 }
                ];
                const sfLeg2 = sfLeg1.map(m => ({
                  homeId: m.awayId, awayId: m.homeId, played: false, homeScore: 0, awayScore: 0
                }));
                cupState.knockoutState = {
                  roundOf32Leg1: null, roundOf32Leg2: null,
                  roundOf16Leg1: null, roundOf16Leg2: null,
                  quarterFinalsLeg1: null, quarterFinalsLeg2: null,
                  semiFinalsLeg1: sfLeg1,
                  semiFinalsLeg2: sfLeg2,
                  final: null
                };
              } else if (isSixGroupSeason) {
                const runnersUpList = Object.values(runnersUp);
                runnersUpList.sort((a, b) => {
                  if (b.points !== a.points) return b.points - a.points;
                  if (b.gd !== a.gd) return b.gd - a.gd;
                  return b.gf - a.gf;
                });
                const bestRunners = [runnersUpList[0], runnersUpList[1]];
                const wA = winners["A"];
                const wB = winners["B"];
                const wC = winners["C"];
                const wD = winners["D"];
                const wE = winners["E"];
                const wF = winners["F"];

                const qfLeg1 = [
                  { homeId: wA.idnum, awayId: bestRunners[1].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: wB.idnum, awayId: bestRunners[0].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: wC.idnum, awayId: wD.idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: wE.idnum, awayId: wF.idnum, played: false, homeScore: 0, awayScore: 0 }
                ];
                const qfLeg2 = qfLeg1.map(m => ({
                  homeId: m.awayId,
                  awayId: m.homeId,
                  played: false,
                  homeScore: 0,
                  awayScore: 0
                }));

                cupState.knockoutState = {
                  roundOf32Leg1: null, roundOf32Leg2: null,
                  roundOf16Leg1: null, roundOf16Leg2: null,
                  quarterFinalsLeg1: qfLeg1,
                  quarterFinalsLeg2: qfLeg2,
                  semiFinalsLeg1: null,
                  semiFinalsLeg2: null,
                  final: null
                };
              } else {
                const qfLeg1 = [
                  { homeId: winners["A"].idnum, awayId: runnersUp["B"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["B"].idnum, awayId: runnersUp["A"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["C"].idnum, awayId: runnersUp["D"].idnum, played: false, homeScore: 0, awayScore: 0 },
                  { homeId: winners["D"].idnum, awayId: runnersUp["C"].idnum, played: false, homeScore: 0, awayScore: 0 }
                ];
                const qfLeg2 = qfLeg1.map(m => ({
                  homeId: m.awayId,
                  awayId: m.homeId,
                  played: false,
                  homeScore: 0,
                  awayScore: 0
                }));

                cupState.knockoutState = {
                  roundOf32Leg1: null, roundOf32Leg2: null,
                  roundOf16Leg1: null, roundOf16Leg2: null,
                  quarterFinalsLeg1: qfLeg1,
                  quarterFinalsLeg2: qfLeg2,
                  semiFinalsLeg1: null,
                  semiFinalsLeg2: null,
                  final: null
                };
              }
            }
          }
        } else {
          // Play user CL Knockout match
          const toCamelCase = (str) => str.replace(/_([a-z0-9])/g, (g) => g[1].toUpperCase());
          const kStateKey = toCamelCase(currentEvent.stage) + (currentEvent.stage !== "final" ? "Leg" + currentEvent.matchday : "");
          const bracket = cupState.knockoutState[kStateKey];
          const userFixture = bracket.find(f => f.homeId === pId || f.awayId === pId);
          userFixture.homeScore = scorehome;
          userFixture.awayScore = scoreaway;
          userFixture.played = true;

          // Simulate other CL Knockout matches
          bracket.forEach(f => {
            if (!f.played) {
              const h = cupState.teams.find(t => t.idnum === f.homeId);
              const a = cupState.teams.find(t => t.idnum === f.awayId);
              const { homeGoals, awayGoals } = simulateFixture(h, a);
              f.homeScore = homeGoals;
              f.awayScore = awayGoals;
              f.played = true;
            }
          });

          // Advance round if Leg 2 is done
          if (currentEvent.stage !== "final" && currentEvent.matchday === 2) {
            advanceKnockoutToNextRound(cupState, currentEvent.stage);
          }
        }
      } else if (isUEFA && rules && rules.format === "pure_knockout") {
        // UEFA Cup Knockout play
        const toCamelCase = (str) => str.replace(/_([a-z0-9])/g, (g) => g[1].toUpperCase());
        const kStateKey = toCamelCase(currentEvent.stage) + (currentEvent.stage !== "final" ? "Leg" + currentEvent.matchday : "");
        const bracket = cupState.knockoutState[kStateKey];
        const userFixture = bracket.find(f => f.homeId === pId || f.awayId === pId);
        userFixture.homeScore = scorehome;
        userFixture.awayScore = scoreaway;
        userFixture.played = true;

        // Simulate other UEFA matches
        bracket.forEach(f => {
          if (!f.played) {
            const h = cupState.teams.find(t => t.idnum === f.homeId);
            const a = cupState.teams.find(t => t.idnum === f.awayId);
            const { homeGoals, awayGoals } = simulateFixture(h, a);
            f.homeScore = homeGoals;
            f.awayScore = awayGoals;
            f.played = true;
          }
        });

        // Advance knockout round if Leg 2 is done
        if (currentEvent.stage !== "final" && currentEvent.matchday === 2) {
          advanceKnockoutToNextRound(cupState, currentEvent.stage);
        }
      }

      // Update Fan Confidence after European cup match
      const isPlayerHome = teamonename === pId;
      const opponentId = isPlayerHome ? teamtwoname : teamonename;
      const playerTeam = cupState.teams.find(t => t.idnum === pId);
      const opponentTeam = cupState.teams.find(t => t.idnum === opponentId);
      const playerGoals = isPlayerHome ? scorehome : scoreaway;
      const opponentGoals = isPlayerHome ? scoreaway : scorehome;
      stateCopy.fanConfidence = updateFanConfidence(stateCopy.fanConfidence, playerTeam, opponentTeam, playerGoals, opponentGoals);

      let justPlayedFixtures = [];
      let roundTitle = "";
      {
        const isCL = stateCopy.europeanCup === "cl";
        const isUEFA = stateCopy.europeanCup === "uefa";
        const seasonShort = stateCopy.season.split("/")[0];
        const activeClRules = stateCopy.region === "south_america"
          ? clibRules
          : (stateCopy.region === "north_america" ? concacafRules : clRules);
        const activeUefaRules = stateCopy.region === "south_america" ? csudRules : uefaRules;
        const rules = isCL ? activeClRules[seasonShort] : (isUEFA ? activeUefaRules[seasonShort] : ueclRules[seasonShort]);
        const hasGroupStage = rules && (
          (rules.format === "group_then_knockout" && currentEvent.stage === "group_stage") ||
          (rules.format === "league_then_knockout" && currentEvent.stage === "league_stage")
        );

        if (hasGroupStage) {
          const mIndex = currentEvent.matchday - 1;
          justPlayedFixtures = cupState.fixtures[mIndex] || [];
          roundTitle = `${stateCopy.europeanCup.toUpperCase()} MATCHDAY ${currentEvent.matchday}`;
        } else {
          const toCamelCase = (str) => str.replace(/_([a-z0-9])/g, (g) => g[1].toUpperCase());
          const kStateKey = toCamelCase(currentEvent.stage) + (currentEvent.stage !== "final" ? "Leg" + currentEvent.matchday : "");
          justPlayedFixtures = cupState.knockoutState[kStateKey] || [];
          roundTitle = `${currentEvent.stage.replace(/_/g, ' ').toUpperCase()}${currentEvent.stage !== "final" ? ` LEG ${currentEvent.matchday}` : ""}`;
        }
      }

      stateCopy.calendarIndex += 1;

      // Breaking News for Continental Finals & Decisive Knockout Ties (CL / UEL / UECL / Libertadores / Sudamericana / CONCACAF)
      {
        const isEuroFinal = currentEvent.stage === "final";
        const isEuroDecisiveKo = !isEuroFinal &&
          currentEvent.stage !== "group_stage" &&
          currentEvent.stage !== "league_stage" &&
          currentEvent.matchday === 2;

        if (isEuroFinal || isEuroDecisiveKo) {
          const compLabel = getContinentalCompetitionLabel(stateCopy.europeanCup, stateCopy.region, stateCopy.season);
          const stageLabel = isEuroFinal ? `${compLabel} Final` : currentEvent.stage.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
          const pName = playerTeam?.name || "Your Club";
          const oName = opponentTeam?.name || "Opponent";
          const hasPens = (scorehome === scoreaway) && (homepenalty + awaypenalty > 0);
          const pPens = isPlayerHome ? homepenalty : awaypenalty;
          const oPens = isPlayerHome ? awaypenalty : homepenalty;

          let tieWon = false;
          let scoreText = `${playerGoals}-${opponentGoals}`;
          if (isEuroFinal) {
            tieWon = playerGoals > opponentGoals || (playerGoals === opponentGoals && (penaltyWinner === pId || pPens > oPens));
            if (hasPens) scoreText += ` (${pPens}-${oPens} pens)`;
          } else {
            const pAgg = isPlayerHome ? (scorehome + (leg1AwayScore || 0)) : (scoreaway + (leg1HomeScore || 0));
            const oAgg = isPlayerHome ? (scoreaway + (leg1HomeScore || 0)) : (scorehome + (leg1AwayScore || 0));
            tieWon = pAgg > oAgg || (pAgg === oAgg && (penaltyWinner === pId || pPens > oPens));
            scoreText = `${pAgg}-${oAgg} agg${hasPens ? `, ${pPens}-${oPens} pens` : ''}`;
          }

          const euroNews = generateContinentalCupMatchNews({
            competitionName: compLabel,
            stageName: stageLabel,
            isFinal: isEuroFinal,
            teamName: pName,
            opponentName: oName,
            managerName: stateCopy.managerName || "Sir Alex",
            scoreStr: scoreText,
            isWinner: tieWon,
            venueName: stadiumName,
            round: stateCopy.currentRound || 1
          });
          stateCopy.newsFeed = appendAndPruneNews(stateCopy.newsFeed, euroNews, stateCopy.currentRound || 1);
        }
      }

      {
        const isEuroHome = teamonename === pId;
        const euroOppId = isEuroHome ? teamtwoname : teamonename;
        const euroPlayerTeam = stateCopy.teams?.find(t => t.idnum === stateCopy.playerTeamId) || cupState.teams.find(t => t.idnum === pId);
        const euroOppTeam = cupState.teams.find(t => t.idnum === euroOppId);
        const euroPlayerGoals = isEuroHome ? scorehome : scoreaway;
        const euroOppGoals = isEuroHome ? scoreaway : scorehome;
        const wonEuroPens = Boolean(
          euroPlayerGoals === euroOppGoals &&
          (penaltyWinner === pId || (isEuroHome ? homepenalty > awaypenalty : awaypenalty > homepenalty))
        );
        recordLiveUserMatchToProfile({
          matchKey: `${stateCopy.season}:europe:${stateCopy.calendarIndex - 1}:${teamonename}-${teamtwoname}`,
          playerGoals: euroPlayerGoals,
          opponentGoals: euroOppGoals,
          isHome: isEuroHome,
          playerTeam: euroPlayerTeam,
          opponentTeam: euroOppTeam,
          wonOnPenalties: wonEuroPens,
          season: stateCopy.season,
          country: stateCopy.country,
          division: stateCopy.division || 1,
          competitionLabel: stateCopy.europeanCup === "cl" ? "Champions Cup" : (stateCopy.europeanCup === "uefa" ? "Europa/UEFA Cup" : "Conference League"),
          fallbackManagerName: stateCopy.managerName
        });
      }

      // Save the advanced career state to localStorage first so that updateTeamStatsInStorage works on the updated state
      localStorage.setItem("retro_league_career", JSON.stringify(stateCopy));

      // Restore starting lineup and roles so mid-match substitutions/adjustments don't persist
      if (savedStartingLineup) {
        localStorage.setItem(`retro_lineup_${playerTeam.name}_${stateCopy.season}`, JSON.stringify(savedStartingLineup));
      }
      if (savedStartingRoles) {
        localStorage.setItem(`retro_roles_${playerTeam.name}_${stateCopy.season}`, JSON.stringify(savedStartingRoles));
      }

      // Update roster & lineup conditions/injuries/suspensions
      updatePlayerConditionsAndInjuries(playerTeam.name, stateCopy.season, false, true, getFinalMinutesMap(), getCardsForTeamKey(playerTeamId));
      const oppIdEuro = teamonename === playerTeamId ? teamtwoname : teamonename;
      const oppTeamEuro = teamid ? teamid[oppIdEuro] : null;
      if (oppTeamEuro && oppTeamEuro.name) {
        updatePlayerConditionsAndInjuries(oppTeamEuro.name, stateCopy.season, false, true, null, getCardsForTeamKey(oppIdEuro), { suppressAlerts: true });
      }

      // Load updated lineup and update team stats in storage
      const lineupKey = `retro_lineup_${playerTeam.name}_${stateCopy.season}`;
      const savedLineup = localStorage.getItem(lineupKey);
      if (savedLineup) {
        try {
          const parsedLineup = JSON.parse(savedLineup);
          updateTeamStatsInStorage(parsedLineup, getSavedFormation(), savedStartingRoles || playerRoles);
          // Re-load the leagueState from storage
          const refreshedRaw = localStorage.getItem("retro_league_career");
          if (refreshedRaw) {
            const refreshedState = JSON.parse(refreshedRaw);
            stateCopy.teams = refreshedState.teams;
            stateCopy.europeanCupState.teams = refreshedState.europeanCupState.teams;
            stateCopy.fanConfidence = refreshedState.fanConfidence;
          }
        } catch (e) {
          console.error("Error updating team stats after player condition changes in Europe", e);
        }
      }

      localStorage.setItem("retro_league_career", JSON.stringify(stateCopy));
      navigate("/league/dashboard", {
        state: {
          showRoundResults: true,
          fixtures: justPlayedFixtures,
          roundTitle,
          themeColor: "#00e5ff"
        }
      });
    } else if (isTournament) {
      const stateCopy = { ...tournamentState };
      const currentStage = stateCopy.stage;

      let justPlayedFixtures = [];
      let roundTitle = "";
      if (currentStage === "groups") {
        justPlayedFixtures = stateCopy.fixtures[stateCopy.currentRound - 1] || [];
        roundTitle = `GROUP STAGE - ROUND ${stateCopy.currentRound}`;
      } else if (currentStage === "finalGroup") {
        justPlayedFixtures = stateCopy.knockoutState.finalGroup[stateCopy.currentRound - 1] || [];
        roundTitle = `FINAL ROUND - ROUND ${stateCopy.currentRound}`;
      } else {
        justPlayedFixtures = stateCopy.knockoutState[currentStage] || [];
        roundTitle = `${currentStage.replace(/([A-Z])/g, ' $1').toUpperCase()} RESULTS`;
      }

      if (currentStage === "groups" || currentStage === "finalGroup") {
        const roundFixtures = currentStage === "groups"
          ? stateCopy.fixtures[stateCopy.currentRound - 1]
          : stateCopy.knockoutState.finalGroup[stateCopy.currentRound - 1];

        const playerFixture = roundFixtures.find(
          f => f.homeId === stateCopy.playerTeamId || f.awayId === stateCopy.playerTeamId
        );
        if (playerFixture) {
          playerFixture.homeScore = scorehome;
          playerFixture.awayScore = scoreaway;
          playerFixture.played = true;
        }

        // Simulate other AI group stage fixtures
        roundFixtures.forEach(f => {
          if (!f.played) {
            const h = stateCopy.teams.find(t => t.idnum === f.homeId);
            const a = stateCopy.teams.find(t => t.idnum === f.awayId);

            const { homeGoals, awayGoals } = simulateFixture(h, a);
            f.homeScore = homeGoals;
            f.awayScore = awayGoals;
            f.played = true;
          }
        });

        // Advance round
        if (currentStage === "groups") {
          if (stateCopy.currentRound < stateCopy.fixtures.length) {
            stateCopy.currentRound += 1;
          } else {
            // Transition to Knockout Stage!
            initializeKnockouts(stateCopy);
          }
        } else {
          // finalGroup
          if (stateCopy.currentRound < 3) {
            stateCopy.currentRound += 1;
          } else {
            stateCopy.stage = "over";
          }
        }
      } else {
        // Knockout Stages
        const activeMatches = stateCopy.knockoutState[currentStage];
        const playerMatch = activeMatches.find(
          f => f.homeId === stateCopy.playerTeamId || f.awayId === stateCopy.playerTeamId
        );

        playerMatch.homeScore = scorehome;
        playerMatch.awayScore = scoreaway;
        playerMatch.penaltyHomeScore = homepenalty;
        playerMatch.penaltyAwayScore = awaypenalty;
        playerMatch.played = true;

        // Simulate other AI knockout fixtures
        activeMatches.forEach(f => {
          if (!f.played) {
            const h = stateCopy.teams.find(t => t.idnum === f.homeId);
            const a = stateCopy.teams.find(t => t.idnum === f.awayId);
            const { homeGoals, awayGoals } = simulateFixture(h, a);

            let pH = 0, pA = 0;
            if (homeGoals === awayGoals) {
              if (Math.random() > 0.5) { pH = 5; pA = 4; }
              else { pH = 4; pA = 5; }
            }
            f.homeScore = homeGoals;
            f.awayScore = awayGoals;
            f.penaltyHomeScore = pH;
            f.penaltyAwayScore = pA;
            f.played = true;
          }
        });

        // Advance knockout tier
        advanceKnockoutRound(stateCopy);
      }

      // Update Fan Confidence after tournament match
      const pId = stateCopy.playerTeamId;
      const isPlayerHome = teamonename === pId;
      const opponentId = isPlayerHome ? teamtwoname : teamonename;
      const playerTeam = stateCopy.teams.find(t => t.idnum === pId);
      const opponentTeam = stateCopy.teams.find(t => t.idnum === opponentId);
      const playerGoals = isPlayerHome ? scorehome : scoreaway;
      const opponentGoals = isPlayerHome ? scoreaway : scorehome;
      stateCopy.fanConfidence = updateFanConfidence(stateCopy.fanConfidence, playerTeam, opponentTeam, playerGoals, opponentGoals);

      // Breaking News for International Tournament Knockout / Final outcomes
      if (currentStage !== "groups" && currentStage !== "finalGroup") {
        const isTournFinal = currentStage === "final";
        const pPens = isPlayerHome ? homepenalty : awaypenalty;
        const oPens = isPlayerHome ? awaypenalty : homepenalty;
        const hasPens = (scorehome === scoreaway) && (homepenalty + awaypenalty > 0);
        const tournWon = playerGoals > opponentGoals || (playerGoals === opponentGoals && (penaltyWinner === pId || pPens > oPens));
        const scoreText = `${playerGoals}-${opponentGoals}${hasPens ? ` (${pPens}-${oPens} pens)` : ''}`;
        const stagePretty = currentStage.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
        const tournNews = generateTournamentOutcomeNews({
          cupName: stateCopy.cupName || "International Cup",
          stageName: stagePretty,
          isFinal: isTournFinal,
          teamName: playerTeam?.name || "Your Nation",
          opponentName: opponentTeam?.name || "Opponent",
          managerName: stateCopy.managerName || "Sir Alex",
          scoreStr: scoreText,
          isWinner: tournWon,
          venueName: stadiumName,
          round: stateCopy.currentRound || 1
        });
        stateCopy.newsFeed = [tournNews, ...(Array.isArray(stateCopy.newsFeed) ? stateCopy.newsFeed : [])];
      }

      // Save the advanced tournament state to localStorage first so that updateTeamStatsInStorage works on the updated state
      localStorage.setItem("retro_tournament_state", JSON.stringify(stateCopy));

      // Restore starting lineup and roles so mid-match substitutions/adjustments don't persist
      const rosterSeason = stateCopy.cupId ? (stateCopy.cupId.match(/\d+/) ? stateCopy.cupId.match(/\d+/)[0] : "1995") : "1995";
      if (savedStartingLineup) {
        localStorage.setItem(`retro_lineup_${playerTeam.name}_${rosterSeason}`, JSON.stringify(savedStartingLineup));
      }
      if (savedStartingRoles) {
        localStorage.setItem(`retro_roles_${playerTeam.name}_${rosterSeason}`, JSON.stringify(savedStartingRoles));
      }

      // Update roster & lineup conditions/injuries/suspensions
      updatePlayerConditionsAndInjuries(playerTeam.name, rosterSeason, true, true, getFinalMinutesMap(), getCardsForTeamKey(playerTeamId));
      const oppIdTourn = teamonename === playerTeamId ? teamtwoname : teamonename;
      const oppTeamTourn = teamid ? teamid[oppIdTourn] : null;
      if (oppTeamTourn && oppTeamTourn.name) {
        updatePlayerConditionsAndInjuries(oppTeamTourn.name, rosterSeason, true, true, null, getCardsForTeamKey(oppIdTourn), { suppressAlerts: true });
      }

      // Load updated lineup and update team stats in storage
      const lineupKey = `retro_lineup_${playerTeam.name}_${rosterSeason}`;
      const savedLineup = localStorage.getItem(lineupKey);
      if (savedLineup) {
        try {
          const parsedLineup = JSON.parse(savedLineup);
          updateTeamStatsInStorage(parsedLineup, getSavedFormation(), savedStartingRoles || playerRoles);
          // Re-load tournamentState from storage
          const refreshedRaw = localStorage.getItem("retro_tournament_state");
          if (refreshedRaw) {
            const refreshedState = JSON.parse(refreshedRaw);
            stateCopy.teams = refreshedState.teams;
          }
        } catch (e) {
          console.error("Error updating team stats after player condition changes in Tournament", e);
        }
      }

      localStorage.setItem("retro_tournament_state", JSON.stringify(stateCopy));
      navigate("/tournament/dashboard", {
        state: {
          showRoundResults: true,
          fixtures: justPlayedFixtures,
          roundTitle,
          themeColor: "#ffd700"
        }
      });
    } else {
      const { teamName, season } = getPlayerTeamNameAndSeason();
      if (teamName && savedStartingLineup) {
        localStorage.setItem(`retro_lineup_${teamName}_${season}`, JSON.stringify(savedStartingLineup));
      }
      if (teamName && savedStartingRoles) {
        localStorage.setItem(`retro_roles_${teamName}_${season}`, JSON.stringify(savedStartingRoles));
      }
      navigate("/friendly");
    }
  };

  // Dynamic theme customization for different cup competitions
  const theme = {
    background: undefined,
    border: undefined,
    boxShadow: undefined,
    scoreboardStyle: {},
    buttonStyle: {}
  };

  const currentCalendarEvent = leagueState?.calendar ? leagueState.calendar[leagueState.calendarIndex] : null;
  const isDomesticCupMatch = isLeague && currentCalendarEvent && (currentCalendarEvent.type === "domestic_cup" || currentCalendarEvent.isDomesticCup);
  const isLeaguePlayoffMatch = isLeague && currentCalendarEvent && (currentCalendarEvent.type === "league_playoff" || currentCalendarEvent.isLeaguePlayoff);

  if (isLeaguePlayoffMatch) {
    const primary = "#ffd700";
    theme.border = "2.5px solid #ffd700";
    theme.boxShadow = "0 0 35px rgba(255, 215, 0, 0.25)";
    theme.scoreboardStyle = {
      borderColor: primary,
      boxShadow: `0 10px 40px rgba(0, 0, 0, 0.7), inset 0 0 20px rgba(255, 215, 0, 0.06)`
    };
    theme.buttonStyle = {
      borderColor: primary,
      color: primary,
      background: "rgba(255, 215, 0, 0.05)",
      textShadow: `0 0 5px ${primary}`,
      boxShadow: `0 0 15px rgba(255, 215, 0, 0.25)`
    };
  } else if (isDomesticCupMatch) {
    const primary = "#ff0055";
    theme.border = "2.5px solid #ff0055";
    theme.boxShadow = "0 0 35px rgba(255, 0, 85, 0.25)";
    theme.scoreboardStyle = {
      borderColor: primary,
      boxShadow: `0 10px 40px rgba(0, 0, 0, 0.7), inset 0 0 20px rgba(255, 0, 85, 0.05)`
    };
    theme.buttonStyle = {
      borderColor: primary,
      color: primary,
      background: "rgba(255, 0, 85, 0.04)",
      textShadow: `0 0 5px ${primary}`,
      boxShadow: `0 0 15px rgba(255, 0, 85, 0.25)`
    };
  } else if (isEurope) {
    const isCL = leagueState?.europeanCup === "cl";
    theme.background = isCL
      ? "radial-gradient(circle, #0b2545 0%, #020712 100%)"
      : "radial-gradient(circle, #3d1b04 0%, #0c0400 100%)";
    theme.border = isCL
      ? "2.5px solid #00e5ff"
      : "2.5px solid #ff8800";
    theme.boxShadow = isCL
      ? "0 0 35px rgba(0, 229, 255, 0.25)"
      : "0 0 35px rgba(255, 136, 0, 0.25)";

    const primary = isCL ? "#00e5ff" : "#ff8800";
    const secondary = isCL ? "rgba(0, 229, 255, 0.25)" : "rgba(255, 136, 0, 0.25)";
    const secondaryGlow = isCL ? "rgba(0, 229, 255, 0.05)" : "rgba(255, 136, 0, 0.05)";

    theme.scoreboardStyle = {
      borderColor: primary,
      boxShadow: `0 10px 40px rgba(0, 0, 0, 0.7), inset 0 0 20px ${secondaryGlow}`
    };
    theme.buttonStyle = {
      borderColor: primary,
      color: primary,
      background: isCL ? "rgba(0, 229, 255, 0.04)" : "rgba(255, 136, 0, 0.04)",
      textShadow: `0 0 5px ${primary}`,
      boxShadow: `0 0 15px ${secondary}`
    };
  } else if (isTournament) {
    const isWC = tournamentState?.isWorldCup;
    const isCopa = tournamentState?.teams?.length === 12 || tournamentState?.teams?.length === 10;
    theme.background = isWC
      ? "radial-gradient(circle, #0c1b33 0%, #030814 100%)"
      : (isCopa
        ? "radial-gradient(circle, #0a261c 0%, #020d09 100%)"
        : "radial-gradient(circle, #1f1135 0%, #080312 100%)");
    theme.border = isWC
      ? "2.5px solid #ffd700"
      : (isCopa
        ? "2.5px solid #00ff88"
        : "2.5px solid #c0c0c0");
    theme.boxShadow = isWC
      ? "0 0 35px rgba(255, 215, 0, 0.25)"
      : (isCopa
        ? "0 0 35px rgba(0, 255, 136, 0.25)"
        : "0 0 35px rgba(192, 192, 192, 0.25)");

    const primary = isWC ? "#ffd700" : (isCopa ? "#00ff88" : "#c0c0c0");
    const secondary = isWC ? "rgba(255, 215, 0, 0.25)" : (isCopa ? "rgba(0, 255, 136, 0.25)" : "rgba(192, 192, 192, 0.25)");
    const secondaryGlow = isWC ? "rgba(255, 215, 0, 0.05)" : (isCopa ? "rgba(0, 255, 136, 0.05)" : "rgba(192, 192, 192, 0.05)");

    theme.scoreboardStyle = {
      borderColor: primary,
      boxShadow: `0 10px 40px rgba(0, 0, 0, 0.7), inset 0 0 20px ${secondaryGlow}`
    };
    theme.buttonStyle = {
      borderColor: primary,
      color: primary,
      background: isWC
        ? "rgba(255, 215, 0, 0.04)"
        : (isCopa
          ? "rgba(0, 255, 136, 0.04)"
          : "rgba(192, 192, 192, 0.04)"),
      textShadow: `0 0 5px ${primary}`,
      boxShadow: `0 0 15px ${secondary}`
    };
  }

  const { season } = getPlayerTeamNameAndSeason();
  const activeRuleCupId = isEurope ? 'europe' : (isTournament ? (tournamentState?.cupId || 'tournament') : (isLeague ? 'league' : cup));
  const activeRuleCountry = leagueState?.country || '';
  const maxSubs = getSubstitutionLimit(activeRuleCupId, season, activeRuleCountry);
  const maxStoppages = getStoppageLimit(activeRuleCupId, season, activeRuleCountry);

  const isHomeSubDisabled = isHomeDisabled || homeSubs >= maxSubs || (time !== 45 && time !== 0 && homeStoppagesUsed >= maxStoppages) || time === 0 || isGameOver || isPenaltyShootout;
  const isAwaySubDisabled = isAwayDisabled || awaySubs >= maxSubs || (time !== 45 && time !== 0 && awayStoppagesUsed >= maxStoppages) || time === 0 || isGameOver || isPenaltyShootout;
  const isHomeTacticsDisabled = isHomeDisabled || (!(squad && squad.length > 0) && isHomeSubDisabled);
  const isAwayTacticsDisabled = isAwayDisabled || (!(squad && squad.length > 0) && isAwaySubDisabled);

  const activePlayerTeamKey = isPlayerHome ? teamonename : teamtwoname;
  const playerRedCountInMatch = activePlayerTeamKey === teamonename ? homeRedCount : awayRedCount;
  const maxAllowedOnPitch = Math.max(0, 11 - playerRedCountInMatch);

  const renderMatchStatList = (items, emptyLabel, renderRow) => {
    if (!items || items.length === 0) {
      return (
        <div style={{ fontSize: '10.5px', color: 'rgba(255,255,255,0.38)', fontStyle: 'italic', padding: '4px 0' }}>
          {emptyLabel}
        </div>
      );
    }
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {items.map((item, idx) => renderRow(item, idx))}
      </div>
    );
  };

  const renderMatchStatsPanel = () => {
    const homeName = teamid?.[teamonename]?.name || 'Home';
    const awayName = teamid?.[teamtwoname]?.name || 'Away';
    const homeGoalsList = matchGoals.filter(g => g.side === 'home');
    const awayGoalsList = matchGoals.filter(g => g.side === 'away');
    const homeYellows = homeCards.filter(c => c.type === 'yellow' || c.type === 'second_yellow');
    const awayYellows = awayCards.filter(c => c.type === 'yellow' || c.type === 'second_yellow');
    const homeReds = homeCards.filter(c => c.type === 'red' || c.type === 'second_yellow');
    const awayReds = awayCards.filter(c => c.type === 'red' || c.type === 'second_yellow');
    const homeInjs = matchInjuries.filter(inj => inj.side === 'home');
    const awayInjs = matchInjuries.filter(inj => inj.side === 'away');

    const statCategories = [
      {
        title: '⚽ GOALS',
        accent: '#00ff88',
        homeCount: scorehome,
        awayCount: scoreaway,
        homeItems: homeGoalsList,
        awayItems: awayGoalsList,
        empty: 'No goals yet',
        renderItem: (g, idx) => (
          <div key={`${g.minute}_${g.scorer?.name}_${idx}`} style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '6px',
            padding: '4px 8px',
            borderRadius: '5px',
            background: 'rgba(0, 255, 136, 0.08)',
            border: '1px solid rgba(0, 255, 136, 0.25)',
            fontSize: '11px'
          }}>
            <span style={{ color: '#fff', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              ⚽ {g.scorer?.name}
              {g.assister && (
                <span style={{ color: '#94a3b8', fontWeight: 500, fontSize: '9.5px' }}> ({g.assister.name})</span>
              )}
            </span>
            <span style={{ color: '#00ff88', fontFamily: 'Orbitron', fontSize: '9.5px', fontWeight: 800, flexShrink: 0 }}>
              {g.displayMinute || g.minute}'
            </span>
          </div>
        )
      },
      {
        title: '🟨 YELLOW CARDS',
        accent: '#ffd700',
        homeCount: homeYellowCount,
        awayCount: awayYellowCount,
        homeItems: homeYellows,
        awayItems: awayYellows,
        empty: 'No yellow cards',
        renderItem: (c) => (
          <div key={c.id} style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '6px',
            padding: '4px 8px',
            borderRadius: '5px',
            background: 'rgba(255, 215, 0, 0.08)',
            border: '1px solid rgba(255, 215, 0, 0.25)',
            fontSize: '11px'
          }}>
            <span style={{ color: '#ffe89e', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              🟨 {c.playerName} {c.position ? <span style={{ color: '#94a3b8', fontSize: '9.5px' }}>({c.position})</span> : null}
            </span>
            <span style={{ color: '#ffd700', fontFamily: 'Orbitron', fontSize: '9.5px', fontWeight: 800, flexShrink: 0 }}>
              {c.displayTime || c.time}'
            </span>
          </div>
        )
      },
      {
        title: '🟥 RED CARDS',
        accent: '#ff4d6d',
        homeCount: homeRedCount,
        awayCount: awayRedCount,
        homeItems: homeReds,
        awayItems: awayReds,
        empty: 'No red cards',
        renderItem: (c) => (
          <div key={c.id} style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '6px',
            padding: '4px 8px',
            borderRadius: '5px',
            background: 'rgba(255, 46, 76, 0.12)',
            border: '1px solid rgba(255, 46, 76, 0.35)',
            fontSize: '11px'
          }}>
            <span style={{ color: '#ffb3be', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              🟥 {c.playerName}{' '}
              <span style={{ color: '#ff8fa3', fontSize: '9px' }}>
                ({c.type === 'second_yellow' ? '2nd Y' : 'Direct Red'})
              </span>
            </span>
            <span style={{ color: '#ff4d6d', fontFamily: 'Orbitron', fontSize: '9.5px', fontWeight: 800, flexShrink: 0 }}>
              {c.displayTime || c.time}'
            </span>
          </div>
        )
      },
      {
        title: '🤕 INJURIES',
        accent: '#f97316',
        homeCount: homeInjs.length,
        awayCount: awayInjs.length,
        homeItems: homeInjs,
        awayItems: awayInjs,
        empty: 'No injuries',
        renderItem: (inj) => (
          <div key={inj.id} style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '6px',
            padding: '4px 8px',
            borderRadius: '5px',
            background: 'rgba(249, 115, 22, 0.1)',
            border: '1px solid rgba(249, 115, 22, 0.3)',
            fontSize: '11px'
          }}>
            <span style={{ color: '#fed7aa', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              🤕 {inj.playerName}{' '}
              <span style={{ color: '#fdba74', fontSize: '9.5px' }}>
                ({inj.injury}, {inj.duration}m)
              </span>
            </span>
            <span style={{ color: '#f97316', fontFamily: 'Orbitron', fontSize: '9.5px', fontWeight: 800, flexShrink: 0 }}>
              {inj.minute}'
            </span>
          </div>
        )
      }
    ];

    return (
      <div style={{
        width: '100%',
        background: 'rgba(6, 12, 24, 0.86)',
        border: '1px solid rgba(0, 229, 255, 0.25)',
        borderRadius: '10px',
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        boxSizing: 'border-box'
      }}>
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr auto 1fr',
          alignItems: 'center',
          borderBottom: '1px solid rgba(255,255,255,0.1)',
          paddingBottom: '8px',
          gap: '10px'
        }}>
          <div style={{ fontFamily: 'Orbitron', fontSize: '12px', fontWeight: 900, color: '#00ff88' }}>
            {homeName} {homeRedCount > 0 && <span style={{ color: '#ff4d6d', fontSize: '10px' }}>({11 - homeRedCount} MEN)</span>}
          </div>
          <div style={{ fontFamily: 'Orbitron', fontSize: '10px', color: '#94a3b8', letterSpacing: '1px' }}>
            MATCH STATS
          </div>
          <div style={{ fontFamily: 'Orbitron', fontSize: '12px', fontWeight: 900, color: '#00e5ff', textAlign: 'right' }}>
            {awayRedCount > 0 && <span style={{ color: '#ff4d6d', fontSize: '10px' }}>({11 - awayRedCount} MEN) </span>}{awayName}
          </div>
        </div>

        {statCategories.map(cat => (
          <div key={cat.title} style={{
            background: 'rgba(0,0,0,0.32)',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: '8px',
            padding: '10px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: '48px 1fr 48px',
              alignItems: 'center',
              fontFamily: 'Orbitron',
              fontSize: '10.5px',
              fontWeight: 900
            }}>
              <span style={{ color: cat.accent, fontSize: '13px' }}>{cat.homeCount}</span>
              <span style={{ color: cat.accent, textAlign: 'center', letterSpacing: '0.8px' }}>{cat.title}</span>
              <span style={{ color: cat.accent, fontSize: '13px', textAlign: 'right' }}>{cat.awayCount}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>{renderMatchStatList(cat.homeItems, cat.empty, cat.renderItem)}</div>
              <div>{renderMatchStatList(cat.awayItems, cat.empty, cat.renderItem)}</div>
            </div>
          </div>
        ))}
      </div>
    );
  };

  const renderTeamSubsTacticsBar = (isHomeSide) => {
    const subsUsed = isHomeSide ? homeSubs : awaySubs;
    const stoppagesUsed = isHomeSide ? homeStoppagesUsed : awayStoppagesUsed;
    const isTacticsDisabled = isHomeSide ? isHomeTacticsDisabled : isAwayTacticsDisabled;
    return (
      <div className="team-card-bars">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
          <span style={{ fontSize: '9px', color: '#888', fontFamily: 'Orbitron' }}>
            SUBS: <strong style={{ color: '#fff' }}>{maxSubs - subsUsed}</strong> LEFT
            {maxStoppages < 99 && (
              <div style={{ fontSize: '7.5px', marginTop: '2px', color: '#aaa' }}>
                WINDOWS: <strong style={{ color: '#fff' }}>{maxStoppages - stoppagesUsed}</strong> LEFT
              </div>
            )}
          </span>
          <button
            disabled={isTacticsDisabled}
            onClick={() => {
              if (squad && squad.length > 0) {
                setIsPlaying(false);
                setShowSubModal(true);
              } else {
                handleSubstitution(isHomeSide);
              }
            }}
            style={{
              background: isTacticsDisabled ? 'rgba(255,255,255,0.03)' : 'rgba(0, 229, 255, 0.1)',
              border: isTacticsDisabled ? '1px solid rgba(255,255,255,0.05)' : '1px solid #00e5ff',
              color: isTacticsDisabled ? '#888' : '#00e5ff',
              padding: '3px 8px',
              borderRadius: '12px',
              fontSize: '8px',
              cursor: isTacticsDisabled ? 'not-allowed' : 'pointer',
              fontWeight: 'bold',
              transition: 'all 0.2s ease',
              opacity: isTacticsDisabled ? 0.4 : 1,
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              boxShadow: isTacticsDisabled ? 'none' : '0 0 10px rgba(0, 229, 255, 0.2)',
              textShadow: isTacticsDisabled ? 'none' : '0 0 3px rgba(0, 229, 255, 0.5)'
            }}
            title="Open team tactics, positions, roles, instructions, and substitutions"
          >
            ⚙️ TACTICS
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className="match-dashboard-container"
      style={{
        background: theme.background,
        border: theme.border,
        boxShadow: theme.boxShadow
      }}
    >
      {showGoalFlash && (
        <div className="goal-flash-overlay">
          <div
            className="goal-flash-text"
            style={{
              '--team-primary': scoringTeamColors.primary,
              '--team-secondary': scoringTeamColors.secondary
            }}
          >
            GOAL!!!
          </div>
          <div className="goal-flash-sub">{goalSubtitle}</div>
        </div>
      )}

      {/* Stadium Scoreboard */}
      <div
        className="stadium-scoreboard"
        style={theme.scoreboardStyle}
      >
        <div className="board-panel team-name-left">
          <h2>{teamid[teamonename].name.toUpperCase()}</h2>
        </div>

        <div className="board-panel score-digits">
          <span className="digit-green">{scorehome}</span>
          <span className="digit-divider">:</span>
          <span className="digit-green">{scoreaway}</span>
        </div>

        <div className="board-panel team-name-right">
          <h2>{teamid[teamtwoname].name.toUpperCase()}</h2>
        </div>

        <div className="board-panel match-clock">
          <span className="clock-label">TIME</span>
          <span className="clock-val">{formatMatchClock(time, stoppageMinutes)}'</span>
          {stoppageAddedTotal > 0 && (halfPhase === 'FIRST_HALF' || halfPhase === 'SECOND_HALF') && (
            <span style={{ fontSize: '9px', color: '#ffd700', fontFamily: 'Orbitron', marginTop: '2px', letterSpacing: '0.5px' }}>
              +{stoppageAddedTotal} ADDED
            </span>
          )}
        </div>
      </div>

      {/* Stadium & Attendance Info Strip + Match Engine Badge */}
      <div
        className="match-venue-strip"
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '14px',
          padding: '6px 18px',
          margin: '0 auto 14px',
          maxWidth: '880px',
          background: 'rgba(0, 0, 0, 0.45)',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: '20px',
          fontSize: '11px',
          fontFamily: 'Orbitron',
          color: '#ccc',
          letterSpacing: '0.6px',
          boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)'
        }}
      >
        {stadiumName && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span>🏟️</span>
            <strong style={{ color: venueInfo.isNeutral ? '#ffd700' : '#fff' }}>{stadiumName}</strong>
            {venueInfo.badgeLabel && (
              <span style={{
                padding: '1px 7px',
                borderRadius: '10px',
                fontSize: '9px',
                fontWeight: 'bold',
                background: venueInfo.isNeutral ? 'rgba(255, 215, 0, 0.16)' : 'rgba(0, 229, 255, 0.16)',
                border: venueInfo.isNeutral ? '1px solid rgba(255, 215, 0, 0.55)' : '1px solid rgba(0, 229, 255, 0.55)',
                color: venueInfo.isNeutral ? '#ffd700' : '#00e5ff'
              }}>
                {venueInfo.isNeutral ? '⚖️ NEUTRAL' : '🏟️ HOST'}
              </span>
            )}
          </span>
        )}
        {attendanceInfo && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#aaa' }}>
            <span>👥</span>
            <span>ATTENDANCE:</span>
            <strong style={{ color: '#00ff64' }}>{attendanceInfo.attendance.toLocaleString()}</strong>
            <span style={{ fontSize: '9.5px', opacity: 0.75 }}>({attendanceInfo.percent}%)</span>
          </span>
        )}
        <button
          type="button"
          onClick={toggleEngineMode}
          title="Click to toggle Match Engine between d10 (1-10) and classic d6 (1-5)"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            background: engineMode === 'd10' ? 'rgba(0, 229, 255, 0.15)' : 'rgba(255, 215, 0, 0.15)',
            border: engineMode === 'd10' ? '1px solid rgba(0, 229, 255, 0.6)' : '1px solid rgba(255, 215, 0, 0.6)',
            color: engineMode === 'd10' ? '#00e5ff' : '#ffd700',
            borderRadius: '12px',
            padding: '2px 9px',
            fontSize: '10px',
            fontFamily: 'Orbitron',
            cursor: 'pointer',
            letterSpacing: '0.5px',
            transition: 'all 0.2s ease'
          }}
        >
          <span>🎲</span>
          <span>
            {engineMode === ENGINE_MODE_ZONES_12
              ? (isD12RollActive ? 'ENGINE: 12-Box (2×d12 Skills)' : 'ENGINE: 12-Box (d10+Skill)')
              : (engineMode === 'd10' ? 'ENGINE: d10 (1-10 scale)' : 'ENGINE: d6 (1-5 classic)')}
          </span>
        </button>
      </div>

      {/* Main Grid: Home, Pitch, Away */}
      <div className="teams match-arena-layout">

        {/* Left Side: Home Squad Card */}
        <div className="team-stats-card panel-left glass-card">
          <div className="kit-wrapper">
            {renderKit(teamid[teamonename])}
          </div>
          <h3 className="team-card-title">{teamid[teamonename].name}</h3>
          {homeManagerName && (
            <div style={{
              fontSize: '10px',
              color: '#ffd700',
              fontFamily: 'Orbitron',
              letterSpacing: '0.5px',
              marginBottom: '6px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}>
              <span>👔</span>
              {homeManagerNationality && <NationFlag nation={homeManagerNationality} size={13} />}
              <span>{homeManagerName}</span>
            </div>
          )}
          {homeFormation && (
            <span style={{ fontSize: '9px', color: '#00ff64', fontFamily: 'Orbitron', letterSpacing: '1px', marginBottom: '4px', opacity: 0.8 }}>
              ⚽ {homeFormation}
            </span>
          )}
          {cpuLineups[teamonename] && Object.keys(cpuLineups[teamonename]).length > 0 && (
            <button
              type="button"
              onClick={() => setShowOpponentModal(teamonename)}
              style={{
                background: 'rgba(0, 229, 255, 0.12)',
                border: '1px solid #00e5ff',
                color: '#00e5ff',
                fontSize: '9px',
                fontFamily: 'Orbitron',
                borderRadius: '4px',
                padding: '3px 8px',
                cursor: 'pointer',
                marginBottom: '6px',
                letterSpacing: '0.5px'
              }}
            >
              📋 VIEW TEAM
            </button>
          )}

          {renderTeamSubsTacticsBar(true)}

          <div className="dice-roll-container">
            <span className="roll-label">{engineMode === ENGINE_MODE_ZONES_12 ? (isD12RollActive ? 'DUEL SUCCESSES (2×d12)' : 'ZONE DUEL TOTAL (d10+SKILL)') : (engineMode === 'd10' ? 'MIDFIELD ROLL (d10)' : 'MIDFIELD ROLL (d6)')}</span>
            <div className="roll-number-glowing">{rollone}</div>
            {renderZone12BreakdownCard(zone12DuelBreakdown.home)}
          </div>

          {/* Tactical Selector Panel */}
          <TacticsPanel
            disabled={isHomeDisabled}
            counter={homeCounter}
            setCounter={setHomeCounter}
            pressing={homePressing}
            setPressing={setHomePressing}
            tactic={homeTactic}
            setTactic={handleHomeTacticChange}
            mentalityCooldown={0}
            lineup={(teamonename === playerTeamId || (!isHomeDisabled && Object.keys(lineup).length > 0 && !cpuLineups[teamonename])) ? lineup : cpuLineups[teamonename]}
            formation={homeFormation || getSavedFormation() || '4-4-2'}
            playerRoles={(teamonename === playerTeamId || (!isHomeDisabled && Object.keys(lineup).length > 0 && !cpuLineups[teamonename])) ? playerRoles : (cpuRoles[teamonename] || {})}
            onToggleRole={(teamonename === playerTeamId || (!isHomeDisabled && Object.keys(lineup).length > 0 && !cpuLineups[teamonename])) ? handleTogglePlayerRole : undefined}
            playerInstructions={(teamonename === playerTeamId || (!isHomeDisabled && Object.keys(lineup).length > 0 && !cpuLineups[teamonename])) ? playerInstructions : {}}
            onChangeInstruction={(teamonename === playerTeamId || (!isHomeDisabled && Object.keys(lineup).length > 0 && !cpuLineups[teamonename])) ? handleChangePlayerInstruction : undefined}
            captainName={(teamonename === playerTeamId || (!isHomeDisabled && Object.keys(lineup).length > 0 && !cpuLineups[teamonename])) ? captainName : ''}
            onSelectCaptain={(teamonename === playerTeamId || (!isHomeDisabled && Object.keys(lineup).length > 0 && !cpuLineups[teamonename])) ? handleSelectMatchCaptain : undefined}
            onOpenTeamInstructions={!isHomeDisabled && teamonename === playerTeamId ? () => setShowTeamInstructionsModal(true) : undefined}
            teamInstructionsSummary={!isHomeDisabled && teamonename === playerTeamId ? matchTeamInstructionsSummary : ''}
          />
        </div>

        {/* Center Side: Navigation Tabs + Active View */}
        <div className="pitch-controller-center">
          {/* Tabs Above Field Terrain */}
          <div style={{
            display: 'flex',
            gap: '6px',
            width: '100%',
            background: 'rgba(0, 0, 0, 0.45)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: '8px',
            padding: '4px'
          }}>
            {[
              { id: 'match', label: '⚽ MATCH' },
              { id: 'commentary', label: `📜 COMMENTARY LOG (${chronicle.length})` },
              {
                id: 'stats',
                label: `📊 MATCH STATS (${scorehome + scoreaway + homeYellowCount + awayYellowCount + homeRedCount + awayRedCount + matchInjuries.length})`
              }
            ].map(tab => {
              const isActive = centerTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCenterTab(tab.id)}
                  style={{
                    flex: 1,
                    padding: '7px 8px',
                    borderRadius: '6px',
                    border: isActive ? '1px solid #00ff88' : '1px solid transparent',
                    background: isActive ? 'rgba(0, 255, 136, 0.15)' : 'transparent',
                    color: isActive ? '#00ff88' : '#94a3b8',
                    fontFamily: 'Orbitron',
                    fontSize: '9.5px',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    letterSpacing: '0.5px',
                    transition: 'all 0.2s ease',
                    whiteSpace: 'nowrap'
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {centerTab === 'match' && (
            <>
              {engineMode === ENGINE_MODE_ZONES_12 ? (
                <Zone12MatchView
                  lastZoneResult={lastZone12Result}
                  homeTeamName={teamid[teamonename]?.name}
                  awayTeamName={teamid[teamtwoname]?.name}
                />
              ) : (
                <>
                  {/* Animated SVG/CSS Football Pitch */}
                  <div className="retro-tactical-pitch">
                    <div className="pitch-goal-net net-left"></div>
                    <div className="pitch-goal-net net-right"></div>

                    {/* Glowing Football animation */}
                    <div className={`glowing-football ball-pos-${ballPosition}`}>
                      ⚽
                    </div>
                  </div>

                  {/* Momentum Indicator Bar */}
                  <div className="momentum-bar-wrapper">
                    <span className="momentum-title">MIDFIELD MOMENTUM</span>
                    <div className="momentum-gauge">
                      <div className="momentum-gauge-fill" style={{
                        left: `${Math.max(5, Math.min(95, 50 + ((rollone - rolltwo) * (engineMode === 'd10' ? 3.5 : 6))))}%`,
                        width: '12px'
                      }}></div>
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {centerTab === 'stats' && renderMatchStatsPanel()}

          {centerTab === 'commentary' && (
            <div className="cm-live-commentary-section" style={{ marginTop: 0, width: '100%' }}>
              {/* CM 01/02 Incident & Chronicle Stream */}
              <div className="cm-commentary-console" style={{ marginTop: 0 }}>
                <div className="cm-console-header">
                  <span className="cm-header-title">
                    <span className="cm-retro-icon">⚽</span> CM 01/02 MATCH INCIDENT &amp; COMMENTARY LOG
                  </span>
                  <span className="cm-header-ref">
                    REF: {referee.toUpperCase()}{isStrictReferee ? ' (STRICT)' : ''}
                  </span>
                </div>
                <div className="cm-commentary-stream" style={{ maxHeight: '360px' }}>
                  {chronicle.map((item, index) => {
                    let rowClass = `cm-comm-item cm-type-${item.type}`;
                    if (item.type === 'goal') rowClass += ' goal';
                    else if (item.type === 'save') rowClass += ' save';
                    else if (item.type === 'miss') rowClass += ' miss';
                    else if (item.type === 'chance') rowClass += ' chance';
                    else if (item.type === 'yellow-card') rowClass += ' yellow-card';
                    else if (item.type === 'red-card') rowClass += ' red-card';
                    else if (item.type === 'foul') rowClass += ' foul';
                    if (index === 0) rowClass += ' latest-item';

                    const sideColor = item.side === 'away'
                      ? (teamid[teamtwoname]?.primaryColor || '#40e0d0')
                      : item.side === 'home'
                        ? (teamid[teamonename]?.primaryColor || '#ffdd44')
                        : '#00a2a2';

                    const borderLeftColor = item.type === 'goal'
                      ? '#ffd700'
                      : (item.type === 'yellow-card'
                        ? '#ffd700'
                        : (item.type === 'red-card'
                          ? '#ff2e4c'
                          : (item.type === 'foul'
                            ? '#ff9800'
                            : (item.side === 'neutral' ? '#00a2a2' : sideColor))));

                    return (
                      <div
                        key={index}
                        className={rowClass}
                        style={{ borderLeftColor }}
                      >
                        <span className="cm-comm-min">{item.time}'</span>
                        <span className="cm-comm-text">{item.text}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Interactive Arena Actions */}
          <div className="arena-game-controls">

            {/* Normal Time next events */}
            {playMode === "manual" && !isGameOver && !isPenaltyShootout && !hasHomeChance && !hasAwayChance && !hasHomeScoreChance && !hasAwayScoreChance && (
              <button
                className="match-control-btn kickoff-theme-btn glowing-btn"
                onClick={() => {
                  if ((time === 0 && halfPhase === 'FIRST_HALF') || halfPhase === 'HALFTIME') {
                    playSoundFile(whistleAudioRef);
                  }
                  increaseTime();
                }}
                style={theme.buttonStyle}
              >
                {time === 0 && halfPhase === 'FIRST_HALF'
                  ? "KICK OFF MATCH"
                  : (halfPhase === 'HALFTIME'
                    ? "START 2ND HALF"
                    : (stoppageMinutes > 0 ? "ADVANCE TIME (Stoppage Time)" : "ADVANCE TIME (Next Event)"))}
              </button>
            )}

            {/* Active RPG Play buttons */}
            {playMode === "manual" && hasHomeChance && (
              <button className="match-control-btn active-attack-btn glowing-btn pulse" onClick={handleHomeChance}>
                🔥 {teamid[teamonename].name} Attack! ({engineMode === ENGINE_MODE_ZONES_12 ? '12-Box' : (engineMode === 'd10' ? 'd10' : 'd6')})
              </button>
            )}

            {playMode === "manual" && hasHomeScoreChance && (
              <button className="match-control-btn score-shoot-btn glowing-btn pulse-glow" onClick={handleHomeScoreChance}>
                🎯 {teamid[teamonename].name} Shooting Chance! Shoot on Goal ({engineMode === ENGINE_MODE_ZONES_12 ? 'd10 + Skill' : 'd6'})
              </button>
            )}

            {playMode === "manual" && hasAwayChance && (
              <button className="match-control-btn active-attack-btn glowing-btn pulse" onClick={handleAwayChance}>
                🔥 {teamid[teamtwoname].name} Attack! ({engineMode === ENGINE_MODE_ZONES_12 ? '12-Box' : (engineMode === 'd10' ? 'd10' : 'd6')})
              </button>
            )}

            {playMode === "manual" && hasAwayScoreChance && (
              <button className="match-control-btn score-shoot-btn glowing-btn pulse-glow" onClick={handleAwayScoreChance}>
                🎯 {teamid[teamtwoname].name} Shooting Chance! Shoot on Goal ({engineMode === ENGINE_MODE_ZONES_12 ? 'd10 + Skill' : 'd6'})
              </button>
            )}

            {/* Autoplay Controls */}
            {playMode === "auto" && !isGameOver && !isPenaltyShootout && (
              <div className="autoplay-manager-panel glass-card" style={{ width: '100%', padding: '15px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '8px' }}>
                  <span style={{ fontSize: '11px', fontFamily: 'Orbitron', color: '#ffb300', fontWeight: 'bold', letterSpacing: '1.5px' }}>
                    AUTOPLAY MANAGER
                  </span>
                  <span style={{ fontSize: '10px', color: '#888', fontStyle: 'italic' }}>
                    {isPlaying ? (showGoalFlash ? "⏳ Celebration Pause" : "▶ Simulated play running") : "⏸ Simulation paused"}
                  </span>
                </div>

                {/* Main controls row */}
                <div style={{ display: 'flex', gap: '15px', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
                  {/* Play/Pause Button */}
                  <button
                    onClick={() => {
                      const nextPlaying = !isPlaying;
                      setIsPlaying(nextPlaying);
                      if (nextPlaying && ((time === 0 && halfPhase === 'FIRST_HALF') || halfPhase === 'HALFTIME')) {
                        playSoundFile(whistleAudioRef);
                      }
                    }}
                    className="glowing-btn"
                    style={{
                      padding: '10px 24px',
                      fontFamily: 'Orbitron',
                      fontSize: '12px',
                      fontWeight: 'bold',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      border: isPlaying ? '2px solid #ff4500' : '2px solid #00ff64',
                      background: isPlaying ? 'rgba(255, 69, 0, 0.05)' : 'rgba(0, 255, 100, 0.05)',
                      color: isPlaying ? '#ff4500' : '#00ff64',
                      boxShadow: isPlaying ? '0 0 15px rgba(255, 69, 0, 0.2)' : '0 0 15px rgba(0, 255, 100, 0.2)',
                      transition: 'all 0.2s ease',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px'
                    }}
                  >
                    {isPlaying ? (
                      <>
                        <span style={{ fontSize: '10px' }}>⏸</span> PAUSE PLAY
                      </>
                    ) : (
                      <>
                        <span style={{ fontSize: '10px' }}>▶</span> RESUME PLAY
                      </>
                    )}
                  </button>

                  {/* Speed Controls */}
                  <div style={{ display: 'flex', background: 'rgba(0,0,0,0.4)', borderRadius: '8px', padding: '3px', border: '1px solid rgba(255,255,255,0.08)' }}>
                    {[
                      { label: "Slow", delay: 3200, title: "Relaxed Reading Pace (3.2s)" },
                      { label: "1x Normal", delay: 2200, title: "Authentic CM Pace (2.2s)" },
                      { label: "2x Fast", delay: 1200, title: "Fast Pace (1.2s)" },
                      { label: "3x Quick", delay: 600, title: "Quick Simulation (0.6s)" }
                    ].map(speedOpt => (
                      <button
                        key={speedOpt.label}
                        onClick={() => setSimSpeed(speedOpt.delay)}
                        title={speedOpt.title}
                        style={{
                          padding: '6px 12px',
                          fontFamily: 'Orbitron',
                          fontSize: '10px',
                          fontWeight: 'bold',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          border: 'none',
                          background: simSpeed === speedOpt.delay ? 'rgba(255, 215, 0, 0.18)' : 'transparent',
                          color: simSpeed === speedOpt.delay ? '#ffd700' : '#888',
                          textShadow: simSpeed === speedOpt.delay ? '0 0 5px rgba(255, 215, 0, 0.4)' : 'none',
                          transition: 'all 0.2s ease'
                        }}
                      >
                        {speedOpt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Status Indicator */}
                <div style={{ width: '100%', background: 'rgba(255,255,255,0.02)', padding: '8px 12px', borderRadius: '6px', textAlign: 'center', fontSize: '11.5px', color: '#ccc', fontFamily: 'monospace' }}>
                  {(() => {
                    if (showGoalFlash) return "🥅 Goal celebration in progress...";
                    if (hasHomeScoreChance) return `🎯 ${teamid[teamonename].name} is shooting!`;
                    if (hasAwayScoreChance) return `🎯 ${teamid[teamtwoname].name} is shooting!`;
                    if (hasHomeChance) return `🔥 ${teamid[teamonename].name} is in attack!`;
                    if (hasAwayChance) return `🔥 ${teamid[teamtwoname].name} is in attack!`;
                    if (time === 0 && halfPhase === 'FIRST_HALF') return "⚽ Awaiting kickoff. Press Play to start.";
                    if (halfPhase === 'HALFTIME') return "☕ Halftime interval. Press Play to start 2nd half.";
                    if (stoppageAddedTotal > 0 && (halfPhase === 'FIRST_HALF' || halfPhase === 'SECOND_HALF')) {
                      return `⏱️ Stoppage time (+${stoppageAddedTotal}m added)...`;
                    }
                    return "🔄 Standard midfield contest in progress...";
                  })()}
                </div>
              </div>
            )}


            {/* Shootouts */}
            {isPenaltyShootout && (
              <div className="penalty-shootout-actions animated-slide-in">
                <h3>PENALTY SHOOTOUT</h3>

                {/* Round Info */}
                {(() => {
                  const currentRoundNum = Math.max(penaltyHomeShots, penaltyAwayShots) + 1;
                  if (penaltyWinner) {
                    return (
                      <div className="penalty-winner-banner" style={{ color: '#00ff64', fontFamily: 'Orbitron', fontWeight: 'bold', fontSize: '16px', margin: '10px 0' }}>
                        🏆 WINNER: {teamid[penaltyWinner === 'home' ? teamonename : teamtwoname].name.toUpperCase()}
                      </div>
                    );
                  }

                  const isHomeTurn = (penaltyTurn === 'home');
                  const nextTeamName = teamid[isHomeTurn ? teamonename : teamtwoname].name;
                  const isCPUTurn = isHomeTurn ? isHomeDisabled : isAwayDisabled;

                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', margin: '5px 0' }}>
                      <span style={{ fontSize: '14px', color: '#ffb300', fontFamily: 'Orbitron' }}>
                        {currentRoundNum <= 5 ? `ROUND ${currentRoundNum} OF 5` : `💥 SUDDEN DEATH (ROUND ${currentRoundNum})`}
                      </span>
                      <span style={{ fontSize: '11px', color: '#aaa', letterSpacing: '1px' }}>
                        {isCPUTurn ? `🤖 CPU is preparing to shoot for ${nextTeamName}...` : `👉 YOUR TURN: Shoot for ${nextTeamName}!`}
                      </span>
                    </div>
                  );
                })()}

                <div className="penalty-board" style={{ fontSize: '20px', letterSpacing: '1px', margin: '5px 0' }}>
                  <span style={{ color: '#00e5ff' }}>{teamid[teamonename].name} {homepenalty}</span>
                  <span style={{ color: '#888', margin: '0 10px' }}>-</span>
                  <span style={{ color: '#00e5ff' }}>{awaypenalty} {teamid[teamtwoname].name}</span>
                </div>

                <div style={{ fontSize: '11px', color: '#888', margin: '0 0 10px 0' }}>
                  Shots: {penaltyHomeShots} | {penaltyAwayShots}
                </div>

                {!penaltyWinner && (
                  <div className="penalty-buttons-deck">
                    <button
                      className="penalty-btn glowing-btn"
                      onClick={handleHomePenalty}
                      disabled={penaltyTurn !== 'home' || isHomeDisabled || isPenaltyCPUProcessing}
                      style={{
                        opacity: (penaltyTurn === 'home' && !isHomeDisabled && !isPenaltyCPUProcessing) ? 1 : 0.3,
                        cursor: (penaltyTurn === 'home' && !isHomeDisabled && !isPenaltyCPUProcessing) ? 'pointer' : 'not-allowed',
                        borderColor: (penaltyTurn === 'home' && !isHomeDisabled && !isPenaltyCPUProcessing) ? '#ffd700' : 'rgba(255,255,255,0.1)',
                        color: (penaltyTurn === 'home' && !isHomeDisabled && !isPenaltyCPUProcessing) ? '#ffd700' : '#888',
                        background: (penaltyTurn === 'home' && !isHomeDisabled && !isPenaltyCPUProcessing) ? 'rgba(255, 215, 0, 0.1)' : 'transparent',
                      }}
                    >
                      Home Shoot ({teamid[teamonename].name})
                    </button>
                    <button
                      className="penalty-btn glowing-btn"
                      onClick={handleAwayPenalty}
                      disabled={penaltyTurn !== 'away' || isAwayDisabled || isPenaltyCPUProcessing}
                      style={{
                        opacity: (penaltyTurn === 'away' && !isAwayDisabled && !isPenaltyCPUProcessing) ? 1 : 0.3,
                        cursor: (penaltyTurn === 'away' && !isAwayDisabled && !isPenaltyCPUProcessing) ? 'pointer' : 'not-allowed',
                        borderColor: (penaltyTurn === 'away' && !isAwayDisabled && !isPenaltyCPUProcessing) ? '#ffd700' : 'rgba(255,255,255,0.1)',
                        color: (penaltyTurn === 'away' && !isAwayDisabled && !isPenaltyCPUProcessing) ? '#ffd700' : '#888',
                        background: (penaltyTurn === 'away' && !isAwayDisabled && !isPenaltyCPUProcessing) ? 'rgba(255, 215, 0, 0.1)' : 'transparent',
                      }}
                    >
                      Away Shoot ({teamid[teamtwoname].name})
                    </button>
                  </div>
                )}

                {!penaltyWinner && (
                  <button className="match-control-btn end-game-btn" onClick={handleExitMatch} style={{ marginTop: '10px' }}>
                    END MATCH & EXIT
                  </button>
                )}
              </div>
            )}

            {/* Game Over exit button */}
            {isGameOver && (
              <button className="match-control-btn end-game-btn glowing-btn" onClick={handleExitMatch}>
                {isTournament
                  ? "🏆 EXIT TO TOURNAMENT OFFICE"
                  : (isEurope
                    ? "🏆 EXIT TO LEAGUE OFFICE"
                    : (isLeague
                      ? "🏆 EXIT TO LEAGUE OFFICE"
                      : "🏆 EXIT TO EXHIBITION LOBBY"))}
              </button>
            )}

          </div>

          {/* Iconic CM 01/02 Flashing Single-Line Live Commentary Bar (always visible below controls) */}
          <div className="cm-live-commentary-section">
            <div
              className={`cm-live-commentary-bar ${liveBanner?.type === 'goal' ? 'cm-goal-flash' : (liveBanner?.type === 'red-card' ? 'cm-red-flash' : '')}`}
              style={getCommentaryBarStyle()}
            >
              {liveBanner?.text || "⚽ Match awaiting kickoff..."}
            </div>
          </div>

        </div>

        {/* Right Side: Away Squad Card */}
        <div className="team-stats-card panel-right glass-card">
          <div className="kit-wrapper">
            {renderKit(teamid[teamtwoname])}
          </div>
          <h3 className="team-card-title">{teamid[teamtwoname].name}</h3>
          {awayManagerName && (
            <div style={{
              fontSize: '10px',
              color: '#00e5ff',
              fontFamily: 'Orbitron',
              letterSpacing: '0.5px',
              marginBottom: '6px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}>
              <span>👔</span>
              {awayManagerNationality && <NationFlag nation={awayManagerNationality} size={13} />}
              <span>{awayManagerName}</span>
            </div>
          )}
          {awayFormation && (
            <span style={{ fontSize: '9px', color: '#00ff64', fontFamily: 'Orbitron', letterSpacing: '1px', marginBottom: '4px', opacity: 0.8 }}>
              ⚽ {awayFormation}
            </span>
          )}
          {cpuLineups[teamtwoname] && Object.keys(cpuLineups[teamtwoname]).length > 0 && (
            <button
              type="button"
              onClick={() => setShowOpponentModal(teamtwoname)}
              style={{
                background: 'rgba(0, 229, 255, 0.12)',
                border: '1px solid #00e5ff',
                color: '#00e5ff',
                fontSize: '9px',
                fontFamily: 'Orbitron',
                borderRadius: '4px',
                padding: '3px 8px',
                cursor: 'pointer',
                marginBottom: '6px',
                letterSpacing: '0.5px'
              }}
            >
              📋 VIEW TEAM
            </button>
          )}

          {renderTeamSubsTacticsBar(false)}

          <div className="dice-roll-container">
            <span className="roll-label">{engineMode === ENGINE_MODE_ZONES_12 ? (isD12RollActive ? 'DUEL SUCCESSES (2×d12)' : 'ZONE DUEL TOTAL (d10+SKILL)') : (engineMode === 'd10' ? 'MIDFIELD ROLL (d10)' : 'MIDFIELD ROLL (d6)')}</span>
            <div className="roll-number-glowing">{rolltwo}</div>
            {renderZone12BreakdownCard(zone12DuelBreakdown.away)}
          </div>

          {/* Tactical Selector Panel */}
          <TacticsPanel
            disabled={isAwayDisabled}
            counter={awayCounter}
            setCounter={setAwayCounter}
            pressing={awayPressing}
            setPressing={setAwayPressing}
            tactic={awayTactic}
            setTactic={handleAwayTacticChange}
            mentalityCooldown={0}
            lineup={(teamtwoname === playerTeamId || (!isAwayDisabled && Object.keys(lineup).length > 0 && !cpuLineups[teamtwoname])) ? lineup : cpuLineups[teamtwoname]}
            formation={awayFormation || getSavedFormation() || '4-4-2'}
            playerRoles={(teamtwoname === playerTeamId || (!isAwayDisabled && Object.keys(lineup).length > 0 && !cpuLineups[teamtwoname])) ? playerRoles : (cpuRoles[teamtwoname] || {})}
            onToggleRole={(teamtwoname === playerTeamId || (!isAwayDisabled && Object.keys(lineup).length > 0 && !cpuLineups[teamtwoname])) ? handleTogglePlayerRole : undefined}
            playerInstructions={(teamtwoname === playerTeamId || (!isAwayDisabled && Object.keys(lineup).length > 0 && !cpuLineups[teamtwoname])) ? playerInstructions : {}}
            onChangeInstruction={(teamtwoname === playerTeamId || (!isAwayDisabled && Object.keys(lineup).length > 0 && !cpuLineups[teamtwoname])) ? handleChangePlayerInstruction : undefined}
            captainName={(teamtwoname === playerTeamId || (!isAwayDisabled && Object.keys(lineup).length > 0 && !cpuLineups[teamtwoname])) ? captainName : ''}
            onSelectCaptain={(teamtwoname === playerTeamId || (!isAwayDisabled && Object.keys(lineup).length > 0 && !cpuLineups[teamtwoname])) ? handleSelectMatchCaptain : undefined}
            onOpenTeamInstructions={!isAwayDisabled && teamtwoname === playerTeamId ? () => setShowTeamInstructionsModal(true) : undefined}
            teamInstructionsSummary={!isAwayDisabled && teamtwoname === playerTeamId ? matchTeamInstructionsSummary : ''}
          />
        </div>

      </div>

      {showSubModal && (
        <div className="sub-modal-overlay">
          <div className="sub-modal-container">
            {/* Modal Header */}
            <div className="sub-modal-header">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <h2 className="sub-modal-title">
                    MANUAL SUBSTITUTIONS & ROLES
                  </h2>
                  {playerRedCountInMatch > 0 && (
                    <span style={{
                      background: '#c91834',
                      border: '1px solid #ff4d6d',
                      color: '#fff',
                      fontSize: '9px',
                      fontFamily: 'Orbitron',
                      fontWeight: 'bold',
                      padding: '2px 7px',
                      borderRadius: '4px'
                    }}>
                      🟥 DOWN TO {maxAllowedOnPitch} MEN
                    </span>
                  )}
                </div>
                <span className="sub-modal-subtitle">
                  Drag & Drop or Click to swap players, or click role badges to change player duties. Subs used: <strong style={{ color: '#00e5ff' }}>{isPlayerHome ? homeSubs : awaySubs} / {maxSubs}</strong>{maxStoppages < 99 && <> (Stoppages: <strong style={{ color: '#00e5ff' }}>{isPlayerHome ? homeStoppagesUsed : awayStoppagesUsed} / {maxStoppages}</strong>)</>}
                </span>
              </div>
              <button
                onClick={handleCloseSubModal}
                className="sub-modal-close-btn"
              >
                ✕
              </button>
            </div>

            {/* Modal Content */}
            <div className="sub-modal-content">
              {/* Pitch Area */}
              <div className="sub-modal-pitch-area">
                <div className="sub-modal-pitch-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                  <span className="sub-modal-pitch-title">TACTICAL FORMATION: {getSavedFormation().toUpperCase()}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => setShowTeamInstructionsModal(true)}
                      style={{
                        background: 'rgba(0, 229, 255, 0.14)',
                        border: '1px solid #00e5ff',
                        borderRadius: '5px',
                        color: '#00e5ff',
                        fontSize: '9px',
                        fontWeight: 'bold',
                        fontFamily: 'Orbitron',
                        padding: '3px 9px',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap'
                      }}
                      title="View & edit live Team Instructions (Attacking Focus, Passing, Mentality, etc.)"
                    >
                      ⚙️ TEAM INSTRUCTIONS ({matchTeamInstructionsSummary})
                    </button>
                    {(() => {
                      const modalPitchPlayers = getFormationSlots(getSavedFormation()).map(s => lineup[s.id]).filter(Boolean);
                      const resolvedModalCap = modalPitchPlayers.some(p => p.name === captainName) ? captainName : (modalPitchPlayers[0]?.name || '');
                      return modalPitchPlayers.length > 0 ? (
                        <label style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '9px', fontFamily: 'Orbitron', color: '#ffd700' }}>
                          <span>©️ CAPTAIN:</span>
                          <select
                            value={resolvedModalCap}
                            onChange={(e) => handleSelectMatchCaptain(e.target.value)}
                            style={{
                              background: 'rgba(255, 215, 0, 0.12)',
                              color: '#ffd700',
                              border: '1px solid rgba(255, 215, 0, 0.45)',
                              borderRadius: '4px',
                              padding: '2px 6px',
                              fontSize: '9px',
                              fontFamily: 'Orbitron, sans-serif',
                              fontWeight: 'bold',
                              cursor: 'pointer',
                              outline: 'none'
                            }}
                          >
                            {modalPitchPlayers.map(p => (
                              <option key={p.name} value={p.name} style={{ background: '#0c1614', color: '#fff' }}>
                                {p.name} ({p.position})
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : null;
                    })()}
                    {(() => {
                      const activeMentality = isPlayerHome ? homeTactic : awayTactic;
                      const calc = calculateTeamTacticalStats(lineup, getSavedFormation(), playerRoles, activeMentality);
                      const dDiv = calc.divisors?.def || 4;
                      const mDiv = calc.divisors?.mid || 4;
                      const aDiv = calc.divisors?.att || 2;
                      return (
                        <span style={{ fontSize: '9.5px', fontFamily: 'Orbitron', color: '#00ff64', letterSpacing: '0.5px' }}>
                          🛡️ DEF: {calc.defense} ({Number(calc.defSum.toFixed(1))}÷{dDiv}) &nbsp;|&nbsp; ⚙️ MID: {calc.midfield} ({Number(calc.midSum.toFixed(1))}÷{mDiv}) &nbsp;|&nbsp; ⚔️ ATT: {calc.attack} ({Number(calc.attSum.toFixed(1))}÷{aDiv})
                        </span>
                      );
                    })()}
                  </div>
                </div>

                {/* Visual field */}
                <div className="sub-modal-pitch-field">
                  {/* Field lines representation */}
                  <div style={{ position: 'absolute', top: '4%', bottom: '4%', left: '4%', right: '4%', border: '1px solid rgba(255,255,255,0.1)', pointerEvents: 'none' }} />
                  <div style={{ position: 'absolute', top: '50%', left: '4%', right: '4%', height: '1px', background: 'rgba(255,255,255,0.1)', pointerEvents: 'none' }} />
                  <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: '60px', height: '60px', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '50%', pointerEvents: 'none' }} />

                  {/* Penalty Areas */}
                  <div style={{ position: 'absolute', top: '4%', left: '25%', right: '25%', height: '12%', border: '1px solid rgba(255,255,255,0.08)', borderTop: 'none', pointerEvents: 'none' }} />
                  <div style={{ position: 'absolute', bottom: '4%', left: '25%', right: '25%', height: '12%', border: '1px solid rgba(255,255,255,0.08)', borderBottom: 'none', pointerEvents: 'none' }} />

                  {/* Pitch Slots */}
                  {getFormationSlots(getSavedFormation()).map(slot => {
                    const assignedPlayer = lineup[slot.id];
                    const idealPos = getIdealSlotPosition(slot.role, slot.x, slot.y);
                    const slotWithPos = { ...slot, idealPos, label: idealPos };
                    const currentRole = playerRoles[slot.id] || 'normal';
                    const roleMeta = assignedPlayer
                      ? getRoleMetadata(slotWithPos, assignedPlayer, currentRole)
                      : null;
                    const instrMeta = assignedPlayer
                      ? getInstructionMetadata(slotWithPos, assignedPlayer, roleMeta?.id || 'normal', playerInstructions[slot.id])
                      : null;

                    let displayRating = 1;
                    let penalty = 0;
                    let penaltyTitle = "";
                    if (assignedPlayer) {
                      penalty = getPositionPenalty(assignedPlayer.positions || [assignedPlayer.position], idealPos);
                      const reduction = (assignedPlayer.condition < 80 ? 1 : 0) + penalty;
                      displayRating = Math.max(1, assignedPlayer.rating - reduction);

                      if (penalty > 0) {
                        penaltyTitle = `Skill reduced by ${penalty} for playing out of position (Ideal: ${idealPos}, Plays: ${(assignedPlayer.positions || [assignedPlayer.position]).join(', ')})`;
                      }
                      if (assignedPlayer.condition < 80) {
                        penaltyTitle += (penaltyTitle ? " & " : "") + "Rating reduced by 1 due to low condition (<80%)";
                      }
                    }

                    return (
                      <div
                        key={slot.id}
                        onDragOver={(e) => { e.preventDefault(); setDragOverSlotId(slot.id); }}
                        onDragLeave={() => setDragOverSlotId(null)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragOverSlotId(null);
                          if (draggedPlayer) {
                            executeSwap(draggedPlayer, slot.id, assignedPlayer);
                            setDraggedPlayer(null);
                          }
                        }}
                        style={{
                          left: `${slot.x}%`,
                          top: `${slot.y}%`
                        }}
                        className="sub-modal-pitch-slot"
                      >
                        {assignedPlayer ? (
                          <div
                            draggable={true}
                            onDragStart={(e) => {
                              setDraggedPlayer(assignedPlayer);
                            }}
                            onClick={() => {
                              if (selectedRosterPlayer) {
                                if (selectedRosterPlayer.name === assignedPlayer.name) {
                                  setSelectedRosterPlayer(null);
                                  return;
                                }
                                executeSwap(selectedRosterPlayer, slot.id, assignedPlayer);
                                setSelectedRosterPlayer(null);
                              } else {
                                setSelectedRosterPlayer(assignedPlayer);
                              }
                            }}
                            style={{
                              background: selectedRosterPlayer?.name === assignedPlayer.name ? 'rgba(0, 229, 255, 0.25)' : undefined,
                              border: `1.5px solid ${selectedRosterPlayer?.name === assignedPlayer.name ? '#00e5ff' : getPositionColor(assignedPlayer.position)}`,
                              boxShadow: `0 4px 10px rgba(0,0,0,0.5), 0 0 8px ${getPositionColor(assignedPlayer.position)}33`,
                              position: 'relative'
                            }}
                            className="sub-modal-player-card"
                          >
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                removePlayerFromField(slot.id, assignedPlayer);
                              }}
                              style={{
                                position: 'absolute',
                                top: '-6px',
                                right: '-6px',
                                background: '#ff3b30',
                                color: 'white',
                                border: 'none',
                                borderRadius: '50%',
                                width: '16px',
                                height: '16px',
                                fontSize: '10px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                zIndex: 10,
                                fontWeight: 'bold',
                                boxShadow: '0 2px 4px rgba(0,0,0,0.3)'
                              }}
                              title="Remove player from field"
                            >
                              ✕
                            </button>
                            <span
                              style={{ color: getPositionColor(assignedPlayer.position) }}
                              className="sub-modal-player-position"
                            >
                              {assignedPlayer.position}
                            </span>
                            <span className="sub-modal-player-name" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '2px' }}>
                              {captainName === assignedPlayer.name && (
                                <span
                                  title="Match Captain"
                                  style={{
                                    background: 'linear-gradient(135deg, #ffd700, #ffb300)',
                                    color: '#121217',
                                    fontSize: '7px',
                                    fontWeight: 'bold',
                                    fontFamily: 'Orbitron, sans-serif',
                                    borderRadius: '2px',
                                    padding: '0 3px',
                                    lineHeight: '1.2'
                                  }}
                                >
                                  C
                                </span>
                              )}
                              <span>{assignedPlayer.injuryMatchesLeft > 0 ? "🤕 " : ""}{getPlayerMatchCardStatus(activePlayerTeamKey, assignedPlayer.name).yellows > 0 ? "🟨 " : ""}{getLastName(assignedPlayer.name)}</span>
                            </span>
                            <div style={{ display: 'flex', gap: '4px', alignItems: 'center', justifyContent: 'center' }}>
                              <span
                                style={{ color: (assignedPlayer.condition < 80 || penalty > 0) ? '#ffa500' : '#00ff64' }}
                                className="sub-modal-player-rating"
                                title={penaltyTitle}
                              >
                                ★{displayRating}
                              </span>
                              <span
                                style={{ color: assignedPlayer.condition < 80 ? '#ffa500' : '#00ff64', fontSize: '7px', fontWeight: 'bold', fontFamily: 'Orbitron, sans-serif' }}
                                className="sub-modal-player-condition"
                              >
                                ⚡{assignedPlayer.condition}%
                              </span>
                              <PlayerInfoButton
                                player={assignedPlayer}
                                onOpen={(pl) => setInfoPlayer({ player: pl, teamName: teamid[activePlayerTeamKey]?.name || '' })}
                                size="xs"
                              />
                            </div>
                            {roleMeta && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRoleModalTarget({ slot: slotWithPos, player: assignedPlayer });
                                }}
                                title={`${roleMeta.label} • ${instrMeta?.label || 'Standard'}: ${instrMeta?.desc || roleMeta.desc} (Click to configure role & instructions)`}
                                style={{
                                  marginTop: '2px',
                                  padding: '1px 4px',
                                  fontSize: '6.5px',
                                  fontFamily: 'Orbitron, sans-serif',
                                  fontWeight: 'bold',
                                  borderRadius: '3px',
                                  border: `1px solid ${slot.role === 'gk' ? (instrMeta?.color || '#ffd700') : roleMeta.color}`,
                                  background: roleMeta.id === 'normal' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.75)',
                                  color: slot.role === 'gk' ? (instrMeta?.color || '#ffd700') : roleMeta.color,
                                  cursor: 'pointer',
                                  lineHeight: 1.2
                                }}
                              >
                                {slot.role === 'gk' ? `GK • ${instrMeta?.shortLabel || 'SHORT'}` : `${roleMeta.shortLabel} • ${instrMeta?.shortLabel || 'PASS'}`} ⚙
                              </button>
                            )}
                          </div>
                        ) : (() => {
                          const isAtMaxMen = playerRedCountInMatch > 0 && Object.values(lineup).filter(Boolean).length >= maxAllowedOnPitch;
                          return (
                            <div
                              onClick={() => {
                                if (selectedRosterPlayer) {
                                  executeSwap(selectedRosterPlayer, slot.id, null);
                                  setSelectedRosterPlayer(null);
                                }
                              }}
                              style={{
                                border: dragOverSlotId === slot.id ? '2px dashed #00ff64' : (isAtMaxMen ? '1px dashed rgba(255, 77, 109, 0.5)' : undefined),
                                background: dragOverSlotId === slot.id ? 'rgba(0, 255, 100, 0.12)' : undefined,
                                color: dragOverSlotId === slot.id ? '#00ff64' : (isAtMaxMen ? '#ffb3be' : undefined)
                              }}
                              className="sub-modal-empty-slot"
                              title={isAtMaxMen ? `Down to ${maxAllowedOnPitch} men — drag an on-pitch player here to cover this slot` : "Assign or move player here"}
                            >
                              <span style={isAtMaxMen ? { fontSize: '7.5px', fontFamily: 'Orbitron', fontWeight: 'bold' } : undefined}>
                                {isAtMaxMen ? `${maxAllowedOnPitch}M / MOVE` : '+'}
                              </span>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Roster Area (Bench & Reserves) */}
              <div className="sub-modal-roster-area">
                <h3 className="sub-modal-roster-header">SQUAD ROSTER & BENCH</h3>
                <div className="sub-modal-roster-list">
                  {squad
                    .filter(player => {
                      const isStarting = Object.values(lineup).some(lp => lp && lp.name === player.name);
                      if (isStarting) return false;
                      if (selectedBenchNames && selectedBenchNames.length > 0) {
                        return selectedBenchNames.includes(player.name);
                      }
                      return true;
                    })
                    .map(player => {
                      const isInjured = player.injuryMatchesLeft > 0;
                      const isSuspended = player.suspensionMatchesLeft > 0;
                      const isSentOff = getPlayerMatchCardStatus(activePlayerTeamKey, player.name).isSentOff;
                      const hasExited = playerMinutes[player.name]?.exitedAt !== null && playerMinutes[player.name]?.started;
                      const isBlocked = isInjured || isSuspended || isSentOff || hasExited;

                      return (
                        <div
                          key={player.name}
                          draggable={!isBlocked}
                          onDragStart={(e) => {
                            if (isBlocked) { e.preventDefault(); return; }
                            setDraggedPlayer(player);
                          }}
                          onClick={() => {
                            if (isBlocked) return;
                            if (selectedRosterPlayer?.name === player.name) {
                              setSelectedRosterPlayer(null);
                            } else {
                              setSelectedRosterPlayer(player);
                            }
                          }}
                          style={{
                            background: selectedRosterPlayer?.name === player.name ? 'rgba(0, 229, 255, 0.15)' : undefined,
                            border: selectedRosterPlayer?.name === player.name ? '1px solid #00e5ff' : undefined,
                            opacity: isBlocked ? 0.45 : 1,
                            cursor: isBlocked ? 'not-allowed' : 'pointer'
                          }}
                          className="sub-modal-roster-item"
                        >
                          <div className="sub-modal-roster-item-info">
                            <span
                              style={{ color: getPositionColor(player.position) }}
                              className="sub-modal-roster-item-position"
                              title={`Plays positions: ${(player.positions || [player.position]).join(', ')}`}
                            >
                              {player.position}
                            </span>
                            <span className="sub-modal-roster-item-name">
                              {isSentOff ? "🟥 " : (isSuspended ? "🟥 " : (isInjured ? "🤕 " : ""))}{player.name}
                            </span>
                            <PlayerInfoButton
                              player={player}
                              onOpen={(pl) => setInfoPlayer({ player: pl, teamName: teamid[activePlayerTeamKey]?.name || '' })}
                              size="xs"
                            />
                          </div>

                          <div className="sub-modal-roster-item-stats">
                            {isSentOff ? (
                              <span style={{ color: '#ff2e4c', fontSize: '9px', fontWeight: 'bold', fontFamily: 'Orbitron' }}>
                                🟥 SENT OFF
                              </span>
                            ) : isSuspended ? (
                              <span style={{ color: '#ff4d6d', fontSize: '9px', fontWeight: 'bold', fontFamily: 'Orbitron' }}>
                                🟥 SUS ({player.suspensionMatchesLeft}m)
                              </span>
                            ) : isInjured ? (
                              <span className="sub-modal-roster-item-injured">
                                Injured ({player.injuryMatchesLeft}m)
                              </span>
                            ) : hasExited ? (
                              <span style={{ color: '#ff4500', fontSize: '9px', fontWeight: 'bold' }}>
                                SUBBED OUT
                              </span>
                            ) : (
                              <>
                                <span
                                  style={{ color: player.condition < 80 ? '#ffa500' : '#00ff64' }}
                                  className="sub-modal-roster-item-condition"
                                >
                                  ⚡{player.condition}%
                                </span>
                                <span
                                  style={{ color: player.condition < 80 ? '#ffa500' : '#ffd700' }}
                                  className="sub-modal-roster-item-rating"
                                >
                                  ★{player.condition < 80 ? Math.max(1, player.rating - 1) : player.rating}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="sub-modal-footer">
              <button
                onClick={handleCloseSubModal}
                className="sub-modal-resume-btn"
              >
                RESUME MATCH
              </button>
            </div>
          </div>
        </div>
      )}

      {showOpponentModal !== null && showOpponentModal !== undefined && teamid && teamid[showOpponentModal] && (() => {
        const oppTeam = teamid[showOpponentModal];
        const isOppHome = showOpponentModal === teamonename;
        const oppFormation = isOppHome ? homeFormation : awayFormation;
        const oppTactic = (isOppHome ? homeTactic : awayTactic) || 'normal';
        const oppLineup = cpuLineups[showOpponentModal] || {};
        const oppBench = cpuBenches[showOpponentModal] || [];
        const oppRoles = cpuRoles[showOpponentModal] || {};
        const slots = getFormationSlots(oppFormation || '4-4-2');

        return (
          <div
            className="sub-modal-overlay"
            onClick={() => setShowOpponentModal(null)}
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'rgba(0, 0, 0, 0.85)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 2000,
              padding: '16px'
            }}
          >
            <div
              className="sub-modal-content"
              onClick={(e) => e.stopPropagation()}
              style={{
                background: 'linear-gradient(180deg, #10131c 0%, #080a0f 100%)',
                border: '1.5px solid rgba(0, 229, 255, 0.35)',
                borderRadius: '12px',
                width: '95%',
                maxWidth: '1050px',
                maxHeight: '90vh',
                overflowY: 'auto',
                boxShadow: '0 0 35px rgba(0, 229, 255, 0.25)',
                display: 'flex',
                flexDirection: 'column'
              }}
            >
              {/* Header */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '16px 22px',
                borderBottom: '1px solid rgba(255,255,255,0.1)',
                background: 'rgba(0,0,0,0.3)'
              }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0, fontFamily: 'Orbitron', color: '#00e5ff', fontSize: '18px', letterSpacing: '1px' }}>
                      {oppTeam?.name}
                    </h2>
                    {(() => {
                      const isHomeOpp = showOpponentModal === teamonename;
                      const oppMgr = isHomeOpp ? homeManagerName : awayManagerName;
                      const oppNat = isHomeOpp ? homeManagerNationality : awayManagerNationality;
                      return oppMgr ? (
                        <span style={{
                          fontSize: '10px',
                          color: '#ffd700',
                          fontFamily: 'Orbitron',
                          background: 'rgba(255, 215, 0, 0.1)',
                          border: '1px solid rgba(255, 215, 0, 0.25)',
                          borderRadius: '10px',
                          padding: '2px 8px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px'
                        }}>
                          <span>👔</span>
                          {oppNat && <NationFlag nation={oppNat} size={13} />}
                          <span>{oppMgr}</span>
                        </span>
                      ) : null;
                    })()}
                    <span style={{
                      fontSize: '9px',
                      fontFamily: 'Orbitron',
                      fontWeight: 'bold',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      background: 'rgba(0, 229, 255, 0.15)',
                      border: '1px solid rgba(0, 229, 255, 0.4)',
                      color: '#00e5ff'
                    }}>
                      OPPONENT
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '12px', alignItems: 'center', marginTop: '4px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '11px', color: '#00ff64', fontFamily: 'Orbitron', fontWeight: 'bold' }}>
                      ⚽ Formation: {oppFormation}
                    </span>
                    <span style={{ fontSize: '10px', color: '#ffd700', fontFamily: 'Orbitron', textTransform: 'uppercase' }}>
                      Mentality: {oppTactic}
                    </span>
                    <span style={{ fontSize: '10px', color: '#aaa', fontFamily: 'Orbitron' }}>
                      LIVE: ATT {getModifiedStat(showOpponentModal, "attack")} | MID {getModifiedStat(showOpponentModal, "midfield")} | DEF {getModifiedStat(showOpponentModal, "defense")}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOpponentModal(null)}
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.15)',
                    borderRadius: '6px',
                    color: '#fff',
                    fontSize: '18px',
                    cursor: 'pointer',
                    padding: '4px 12px',
                    lineHeight: 1
                  }}
                >
                  ✕
                </button>
              </div>

              {/* Two Column Layout: Pitch & Bench */}
              <div style={{ display: 'flex', gap: '20px', padding: '20px', flexWrap: 'wrap' }}>
                {/* Column 1: Field Lineup */}
                <div style={{ flex: '1 1 540px', display: 'flex', flexDirection: 'column', gap: '10px', minWidth: '320px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '11px', fontFamily: 'Orbitron', fontWeight: 'bold', color: '#00e5ff', letterSpacing: '0.8px' }}>
                      STARTING XI ON FIELD
                    </span>
                  </div>

                  <div
                    className="sub-modal-pitch-field"
                    style={{
                      position: 'relative',
                      height: '360px',
                      minHeight: '360px',
                      background: '#0a4a1a',
                      backgroundImage: 'radial-gradient(rgba(0, 255, 100, 0.15) 1.5px, transparent 1.5px), radial-gradient(rgba(0, 255, 100, 0.15) 1.5px, #0a4a1a 1.5px)',
                      backgroundSize: '24px 24px',
                      backgroundPosition: '0 0, 12px 12px',
                      borderRadius: '10px',
                      border: '1.5px solid rgba(255, 255, 255, 0.12)',
                      overflow: 'hidden'
                    }}
                  >
                    {/* Pitch Lines */}
                    <div style={{ position: 'absolute', top: '4%', bottom: '4%', left: '4%', right: '4%', border: '1px solid rgba(255,255,255,0.1)', pointerEvents: 'none' }} />
                    <div style={{ position: 'absolute', top: '50%', left: '4%', right: '4%', height: '1px', background: 'rgba(255,255,255,0.1)', pointerEvents: 'none' }} />
                    <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: '60px', height: '60px', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '50%', pointerEvents: 'none' }} />
                    <div style={{ position: 'absolute', top: '4%', left: '25%', right: '25%', height: '12%', border: '1px solid rgba(255,255,255,0.08)', borderTop: 'none', pointerEvents: 'none' }} />
                    <div style={{ position: 'absolute', bottom: '4%', left: '25%', right: '25%', height: '12%', border: '1px solid rgba(255,255,255,0.08)', borderBottom: 'none', pointerEvents: 'none' }} />

                    {/* Field Players */}
                    {slots.map(slot => {
                      const p = oppLineup[slot.id];
                      const idealPos = getIdealSlotPosition(slot.role, slot.x, slot.y);
                      const activeRole = oppRoles[slot.id] || 'normal';
                      const roleMeta = p ? getRoleMetadata(idealPos, p.positions || [idealPos], activeRole) : null;
                      return (
                        <div
                          key={slot.id}
                          style={{
                            position: 'absolute',
                            left: `${slot.x}%`,
                            top: `${slot.y}%`,
                            transform: 'translate(-50%, -50%)',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            zIndex: 10
                          }}
                        >
                          {p ? (
                            <div
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                background: 'rgba(12, 12, 18, 0.92)',
                                border: `1.5px solid ${getPositionColor(p.position || idealPos)}`,
                                borderRadius: '6px',
                                padding: '2px 6px',
                                minWidth: '58px',
                                maxWidth: '85px',
                                boxShadow: '0 2px 8px rgba(0,0,0,0.6)'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '3px' }}>
                                <span style={{ fontSize: '7.5px', fontWeight: 'bold', fontFamily: 'Orbitron', color: getPositionColor(p.position || idealPos) }}>
                                  {idealPos}
                                </span>
                                <span style={{ fontSize: '7.5px', color: '#ffd700', fontWeight: 'bold' }}>
                                  ★{p.rating}
                                </span>
                                <PlayerInfoButton
                                  player={p}
                                  onOpen={(pl) => setInfoPlayer({ player: pl, teamName: oppTeam?.name || '' })}
                                  size="xs"
                                />
                              </div>
                              <span style={{ fontSize: '8.5px', fontWeight: 'bold', color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '75px', textAlign: 'center' }}>
                                {getPlayerMatchCardStatus(showOpponentModal, p.name).yellows > 0 ? "🟨 " : ""}{getLastName(p.name)}
                              </span>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '2px', marginTop: '1px' }}>
                                <span style={{ fontSize: '7px', color: (p.condition || 100) < 80 ? '#ff4500' : '#00ff64' }}>
                                  ⚡{p.condition || 100}%
                                </span>
                                {idealPos !== 'GK' && roleMeta && activeRole !== 'normal' && (
                                  <span style={{ fontSize: '6.5px', fontFamily: 'Orbitron', fontWeight: 'bold', color: roleMeta.color, background: 'rgba(0,0,0,0.5)', padding: '0 2px', borderRadius: '2px' }}>
                                    {roleMeta.shortLabel}
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div style={{
                              padding: '3px 8px',
                              borderRadius: '4px',
                              background: 'rgba(0,0,0,0.5)',
                              border: '1px dashed #555',
                              color: '#888',
                              fontSize: '8px',
                              fontFamily: 'Orbitron'
                            }}>
                              {idealPos}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Column 2: Substitutes Bench */}
                <div style={{ flex: '1 1 360px', display: 'flex', flexDirection: 'column', gap: '10px', minWidth: '280px' }}>
                  {(() => {
                    const oppSentOffCards = matchCards.filter(
                      c => c.teamKey === showOpponentModal && (c.type === 'red' || c.type === 'second_yellow')
                    );
                    if (oppSentOffCards.length === 0) return null;
                    return (
                      <div style={{
                        padding: '8px 10px',
                        background: 'rgba(255, 46, 76, 0.12)',
                        border: '1px solid rgba(255, 46, 76, 0.4)',
                        borderRadius: '6px',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '6px'
                      }}>
                        <span style={{ fontSize: '10px', fontFamily: 'Orbitron', fontWeight: 'bold', color: '#ff4d6d' }}>
                          🟥 SENT OFF:
                        </span>
                        {oppSentOffCards.map(c => (
                          <span key={c.id} style={{ fontSize: '10.5px', color: '#fff', background: 'rgba(0,0,0,0.4)', padding: '2px 6px', borderRadius: '4px' }}>
                            {c.playerName} ({c.time}'{c.type === 'second_yellow' ? ' 2ndY' : ' Red'})
                          </span>
                        ))}
                      </div>
                    );
                  })()}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '11px', fontFamily: 'Orbitron', fontWeight: 'bold', color: '#aaa', letterSpacing: '0.8px' }}>
                      AVAILABLE SUBSTITUTES ({oppBench.length})
                    </span>
                  </div>

                  <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    maxHeight: '360px',
                    overflowY: 'auto',
                    background: 'rgba(255, 255, 255, 0.02)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    borderRadius: '8px',
                    padding: '8px'
                  }}>
                    {oppBench && oppBench.length > 0 ? (
                      oppBench.map((p, idx) => (
                        <div
                          key={p.name || idx}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '6px 10px',
                            background: 'rgba(0, 0, 0, 0.35)',
                            border: '1px solid rgba(255, 255, 255, 0.05)',
                            borderRadius: '5px',
                            fontSize: '11px'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden' }}>
                            <span style={{
                              fontSize: '9px',
                              fontWeight: 'bold',
                              fontFamily: 'Orbitron',
                              color: getPositionColor(p.position),
                              background: 'rgba(255, 255, 255, 0.06)',
                              padding: '2px 5px',
                              borderRadius: '3px'
                            }}>
                              {p.position || 'SUB'}
                            </span>
                            <span style={{ color: '#fff', fontWeight: '500', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '140px' }}>
                              {p.name}
                            </span>
                            <PlayerInfoButton
                              player={p}
                              onOpen={(pl) => setInfoPlayer({ player: pl, teamName: oppTeam?.name || '' })}
                              size="xs"
                            />
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '10px', flexShrink: 0 }}>
                            {p.age && <span style={{ color: '#888' }}>{p.age}y</span>}
                            <span style={{ color: (p.condition || 100) < 80 ? '#ff4500' : '#00ff64' }}>
                              ⚡{p.condition || 100}%
                            </span>
                            <span style={{ color: '#ffd700', fontWeight: 'bold' }}>
                              ★{p.rating}
                            </span>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div style={{ fontSize: '11px', color: '#666', fontStyle: 'italic', padding: '12px', textAlign: 'center' }}>
                        No substitutes on the bench
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div style={{
                padding: '12px 22px',
                borderTop: '1px solid rgba(255,255,255,0.08)',
                display: 'flex',
                justifyContent: 'flex-end',
                background: 'rgba(0,0,0,0.2)'
              }}>
                <button
                  type="button"
                  onClick={() => setShowOpponentModal(null)}
                  style={{
                    background: 'rgba(0, 229, 255, 0.15)',
                    border: '1px solid #00e5ff',
                    color: '#00e5ff',
                    fontFamily: 'Orbitron',
                    fontSize: '11px',
                    fontWeight: 'bold',
                    padding: '8px 20px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    letterSpacing: '1px'
                  }}
                >
                  CLOSE
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {infoPlayer && (
        <PlayerInfoModal
          player={infoPlayer.player}
          teamName={infoPlayer.teamName}
          onClose={() => setInfoPlayer(null)}
        />
      )}
      {roleModalTarget && (
        <PlayerRoleInstructionsModal
          isOpen={Boolean(roleModalTarget)}
          onClose={() => setRoleModalTarget(null)}
          player={roleModalTarget.player}
          slot={roleModalTarget.slot}
          currentRoleId={playerRoles[roleModalTarget.slot.id] || 'normal'}
          currentInstructionId={playerInstructions[roleModalTarget.slot.id]}
          onSelectRole={handleTogglePlayerRole}
          onSelectInstruction={handleChangePlayerInstruction}
        />
      )}

      <TeamInstructionsModal
        isOpen={showTeamInstructionsModal}
        onClose={() => setShowTeamInstructionsModal(false)}
        teamName={getPlayerTeamNameAndSeason().teamName || ''}
        teamTactics={teamInstructions}
        onUpdate={handleUpdateMatchTeamInstructions}
        subtitle={`Live tactical adjustments for ${getPlayerTeamNameAndSeason().teamName || 'your club'} (takes effect immediately)`}
      />
    </div>
  );
}
