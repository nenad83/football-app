import { getFormationSlots, getIdealSlotPosition } from '../components/FormationTactics';
import { getAvailableInstructionsForSlot } from './tacticalRoleEngine';
import { getPlayerSkills } from './zone12MatchEngine';

/**
 * ==============================================================================
 * CPU DYNAMIC TACTICAL AI (cpuTacticalAI.js)
 * ==============================================================================
 * Makes CPU managers feel alive, squad-aware, and reactive without being
 * telepathic or unbeatable:
 *  1. Squad-Based Playbooks (Plan A + Plan B) tailored to real player skills
 *     with controlled pre-match variety (~30% chance to open with close #2).
 *  2. Pitch-Observed Opponent Reading — never inspects hidden human UI settings;
 *     only reacts after observing repeated actions on the pitch (3+ times),
 *     with human-like ~70% recognition and at most 1 defensive focus at a time
 *     (so every defensive adjustment leaves a counterable trade-off).
 *  3. Mid-Match Plan Switching (Plan A -> Plan B / Late Siege) with 15' cooldown.
 *  4. Smart Counter-Attack & Hard/Easy Tackling with strict card, red-card,
 *     and strict-referee self-preservation guardrails.
 */

const PLAYBOOK_LABELS = {
  aerial_wings: 'wing play with High Crosses to their Target Man',
  low_cutback: 'whipped Low Crosses for their Poacher',
  wing_dribble: 'direct 1v1 Wing Dribbles and Cut-Insides',
  central_playmaker: 'central playmaking and Through-Balls',
  direct_long: 'direct Long Balls into the box'
};

const DEF_COUNTER_LABELS = {
  anti_aerial: 'tightening up on the flanks and in the air against crosses',
  anti_ground: 'closing down cutbacks and stepping in on low passes',
  anti_dribble: 'pressing aggressively to stop wide dribblers',
  anti_amc: 'assigning tighter central marking against the playmaker'
};

export function createCPUMatchMemory() {
  return {
    initialized: false,
    planA: null,
    planB: null,
    activePlan: null,
    preferredFlank: 'both_flanks',
    lastPlanSwitchMin: -20,
    lastDefAdaptMin: -20,
    lastCounterChangeMin: -20,
    lastTacklingChangeMin: -20,
    lastShotMin: 0,
    ownChannelFails: { left: 0, center: 0, right: 0 },
    ownChannelWins: { left: 0, center: 0, right: 0 },
    oppObserved: {
      highCross: 0,
      lowCross: 0,
      wingDribble: 0,
      amcPlay: 0,
      leftAttacks: 0,
      rightAttacks: 0,
      centerAttacks: 0
    },
    activeDefCounter: null,
    instructions: {},
    teamTactics: {
      attackingFocus: 'mixed',
      passing: 'short',
      tackling: 'normal',
      counterAttack: false
    }
  };
}

function resolveChannelFromZone(zone, attackingSide) {
  const z = String(zone || '').toLowerCase();
  if (z === 'c2' || z === 'b2' || z === 'd2' || z === 'a2') return 'center';
  if (attackingSide === 'home') {
    if (z === 'c1' || z === 'd1' || z === 'b1' || z === 'a1') return 'left';
    return 'right';
  }
  // Away attacks Right -> Left: row 3 (b3/a3) is Away's left wing, row 1 (b1/a1) is Away's right wing
  if (z === 'b3' || z === 'a3' || z === 'c3' || z === 'd3') return 'left';
  return 'right';
}

/**
 * Records what visibly happened in Step 2 on the pitch for a CPU team's memory.
 * Zero hidden-state reading: only tracks real match events.
 */
export function observeZone12Step2(memory, {
  cpuSide,
  attackingSide,
  step2,
  isShot = false,
  isGoal = false,
  minute = 0
}) {
  if (!memory || !step2) return;
  const channel = resolveChannelFromZone(step2.zone, attackingSide);
  const phase = String(step2.phase || '').toUpperCase();

  if (attackingSide === cpuSide) {
    if (step2.success || isShot || isGoal) {
      memory.ownChannelWins[channel] = (memory.ownChannelWins[channel] || 0) + 1;
      memory.ownChannelFails[channel] = 0;
      memory.lastShotMin = minute;
    } else {
      memory.ownChannelFails[channel] = (memory.ownChannelFails[channel] || 0) + 1;
    }
    return;
  }

  // Opponent attacked CPU -> observe visible style
  if (channel === 'left') memory.oppObserved.leftAttacks += 1;
  else if (channel === 'right') memory.oppObserved.rightAttacks += 1;
  else memory.oppObserved.centerAttacks += 1;

  if (phase.includes('HIGH CROSS')) {
    memory.oppObserved.highCross += 1;
  } else if (phase.includes('LOW CROSS')) {
    memory.oppObserved.lowCross += 1;
  } else if (phase.includes('DRIBBLE') || phase.includes('CUT INSIDE')) {
    memory.oppObserved.wingDribble += 1;
  } else if (
    phase.includes('AMC') ||
    phase.includes('THROUGH-BALL') ||
    phase.includes('SHADOW STRIKER') ||
    phase.includes('CENTRAL BOX PASS')
  ) {
    memory.oppObserved.amcPlay += 1;
  }
}

function getSlotEntries(lineup, formationKey) {
  const rawSlots = getFormationSlots(formationKey || '4-4-2');
  return rawSlots
    .map((s) => {
      const player = lineup?.[s.id];
      if (!player) return null;
      const idealPos = (getIdealSlotPosition(s.role, s.x, s.y) || player.position || 'MC').toUpperCase();
      return {
        slot: { ...s, idealPos, label: idealPos },
        slotId: s.id,
        idealPos,
        player,
        skills: getPlayerSkills(player)
      };
    })
    .filter(Boolean);
}

/**
 * Scores the CPU starting XI across coherent attacking playbooks and selects Plan A & Plan B.
 */
export function evaluateSquadPlaybooks(lineup, formationKey = '4-4-2') {
  const entries = getSlotEntries(lineup, formationKey);
  if (entries.length === 0) {
    return { planA: 'aerial_wings', planB: 'low_cutback', preferredFlank: 'both_flanks' };
  }

  const leftWingers = entries.filter((e) => ['AML', 'ML', 'FL', 'LW', 'DML'].includes(e.idealPos));
  const rightWingers = entries.filter((e) => ['AMR', 'MR', 'FR', 'RW', 'DMR'].includes(e.idealPos));
  const wingers = [...leftWingers, ...rightWingers];
  const fullbacks = entries.filter((e) => ['DL', 'DR'].includes(e.idealPos));
  const amcs = entries.filter((e) => e.idealPos === 'AMC');
  const mcs = entries.filter((e) => ['MC', 'DMC'].includes(e.idealPos));
  const strikers = entries.filter((e) => e.slot.role === 'att' || ['ST', 'CF', 'SC', 'FW'].includes(e.idealPos));

  const maxSkill = (arr, key, fallback = 5) =>
    arr.length > 0 ? Math.max(...arr.map((e) => e.skills[key] || 5)) : fallback;
  const avgSkill = (arr, key, fallback = 5) =>
    arr.length > 0 ? arr.reduce((s, e) => s + (e.skills[key] || 5), 0) / arr.length : fallback;

  const widePool = wingers.length > 0 ? wingers : fullbacks;
  const bestWingCross = maxSkill(widePool, 'crossing', 5);
  const bestWingDribble = maxSkill(wingers, 'dribbling', 4);
  const bestWingFin = maxSkill(wingers, 'finishing', 4);
  const bestStHeading = maxSkill(strikers, 'heading', 5);
  const bestStFinishing = maxSkill(strikers, 'finishing', 5);
  const bestAmcPass = maxSkill(amcs, 'passing', 0);
  const bestAmcDrib = maxSkill(amcs, 'dribbling', 0);
  const bestMcPass = maxSkill(mcs, 'passing', 5);
  const avgMidTackle = avgSkill([...mcs, ...strikers], 'tackling', 5);

  const leftPower = leftWingers.length > 0
    ? Math.max(maxSkill(leftWingers, 'crossing', 5), maxSkill(leftWingers, 'dribbling', 5))
    : 0;
  const rightPower = rightWingers.length > 0
    ? Math.max(maxSkill(rightWingers, 'crossing', 5), maxSkill(rightWingers, 'dribbling', 5))
    : 0;

  let preferredFlank = 'both_flanks';
  if (leftPower > 0 && rightPower === 0) preferredFlank = 'left';
  else if (rightPower > 0 && leftPower === 0) preferredFlank = 'right';
  else if (leftPower - rightPower >= 1.5) preferredFlank = 'left';
  else if (rightPower - leftPower >= 1.5) preferredFlank = 'right';

  const scores = [
    {
      id: 'aerial_wings',
      score: bestWingCross + bestStHeading + (bestStHeading >= bestStFinishing ? 1.0 : -0.5) + (wingers.length > 0 ? 0.6 : -0.5)
    },
    {
      id: 'low_cutback',
      score: bestWingCross + bestStFinishing + (bestStFinishing > bestStHeading ? 1.0 : -0.3) + (wingers.length > 0 ? 0.5 : -0.5)
    },
    {
      id: 'wing_dribble',
      score: wingers.length > 0
        ? (bestWingDribble * 1.25 + bestWingFin * 0.75 + (bestWingDribble >= 8 ? 1.2 : -1.0))
        : 0
    },
    {
      id: 'central_playmaker',
      score: amcs.length > 0
        ? (Math.max(bestAmcPass, bestAmcDrib) + bestStFinishing + (bestAmcPass >= 8 ? 1.2 : 0))
        : (bestMcPass >= 9 ? bestMcPass + bestStFinishing - 1.0 : 5)
    },
    {
      id: 'direct_long',
      score: (bestStHeading + avgMidTackle) * 0.88 + (bestMcPass <= 6 ? 1.2 : -1.2)
    }
  ].sort((a, b) => b.score - a.score);

  let planA = scores[0].id;
  let planB = scores[1]?.id || 'low_cutback';

  // Controlled pre-match unpredictability: if #2 is close to #1, ~30% chance to open with #2
  if (scores.length >= 2 && (scores[0].score - scores[1].score) <= 1.5 && Math.random() < 0.30) {
    planA = scores[1].id;
    planB = scores[0].id;
  }

  return { planA, planB, preferredFlank };
}

function pickValidInstruction(slot, player, roleId, preferredIds = []) {
  const available = getAvailableInstructionsForSlot(slot, player, roleId);
  if (!available || available.length === 0) return 'pass';
  const validSet = new Set(available.map((o) => o.id));
  for (const id of preferredIds) {
    if (id && validSet.has(id)) return id;
  }
  return available[0].id;
}

/**
 * Generates coherent slot-by-slot instructions and team focus/passing for the active plan,
 * posture, and optional defensive counter-focus.
 */
function buildInstructionsForPlan({
  lineup,
  formationKey,
  roles = {},
  activePlan = 'aerial_wings',
  preferredFlank = 'both_flanks',
  posture = 'balanced',
  activeDefCounter = null,
  overrideFocus = null
}) {
  const entries = getSlotEntries(lineup, formationKey);
  const instructions = {};
  const isProtectingLead = posture === 'defensive' || posture === 'park_bus' || posture === 'damage_control';
  const isPushingHard = posture === 'attacking' || posture === 'all_out_attack';

  let attackingFocus = overrideFocus || 'mixed';
  let passing = activePlan === 'direct_long' ? 'long' : 'short';

  if (!overrideFocus) {
    if (activePlan === 'aerial_wings' || activePlan === 'low_cutback' || activePlan === 'wing_dribble') {
      attackingFocus = preferredFlank || 'both_flanks';
    } else if (activePlan === 'central_playmaker') {
      const hasAmc = entries.some((e) => e.idealPos === 'AMC');
      attackingFocus = hasAmc ? 'center' : 'mixed';
    } else {
      attackingFocus = 'mixed';
    }
  }

  for (const { slot, slotId, idealPos, player, skills } of entries) {
    const roleId = roles?.[slotId] || 'normal';

    // 1. Goalkeeper
    if (slot.role === 'gk' || idealPos === 'GK') {
      const pref = (activePlan === 'direct_long' || (isPushingHard && posture === 'all_out_attack'))
        ? ['long', 'short']
        : ['short'];
      instructions[slotId] = pickValidInstruction(slot, player, roleId, pref);
      continue;
    }

    // 2. Full Backs / Wing Backs
    if (slot.role === 'def' && (idealPos === 'DL' || idealPos === 'DR')) {
      if (roleId === 'support_mid' || roleId === 'support_att') {
        let pref = ['high_cross', 'low_cross'];
        if (activePlan === 'low_cutback' || activePlan === 'central_playmaker') {
          pref = ['low_cross', 'high_cross'];
        } else if (activePlan === 'wing_dribble' && skills.dribbling >= 8) {
          pref = ['dribble', 'low_cross', 'high_cross'];
        }
        instructions[slotId] = pickValidInstruction(slot, player, roleId, pref);
      } else {
        // Normal FB defensive instruction driven by observed opponent style (if any)
        let pref = ['hold_line'];
        if (activeDefCounter === 'anti_aerial' || activeDefCounter === 'anti_ground') {
          pref = ['tight_mark_winger', 'hold_line'];
        } else if (activeDefCounter === 'anti_dribble') {
          pref = ['aggressive_press', 'hold_line'];
        }
        instructions[slotId] = pickValidInstruction(slot, player, roleId, pref);
      }
      continue;
    }

    // 3. Center Backs
    if (slot.role === 'def') {
      let pref = ['tight_marking'];
      if (activeDefCounter === 'anti_ground' || activeDefCounter === 'anti_dribble' || activeDefCounter === 'anti_amc') {
        pref = ['aggressive_tackle', 'tight_marking'];
      } else if (activeDefCounter === 'anti_aerial') {
        pref = ['tight_marking'];
      } else if (roleId === 'support_mid' && skills.passing >= 7) {
        pref = ['direct_pass', 'tight_marking'];
      }
      instructions[slotId] = pickValidInstruction(slot, player, roleId, pref);
      continue;
    }

    // 4. Wingers & Wide Midfielders
    const isWinger = ['AMR', 'AML', 'FL', 'FR', 'ML', 'MR', 'LW', 'RW', 'DML', 'DMR'].includes(idealPos);
    if (isWinger) {
      let pref = ['high_cross', 'low_cross'];
      if (activePlan === 'aerial_wings' || activePlan === 'direct_long') {
        pref = ['high_cross', 'low_cross'];
      } else if (activePlan === 'low_cutback') {
        pref = ['low_cross', 'high_cross'];
      } else if (activePlan === 'wing_dribble') {
        if (skills.finishing >= 8 && skills.finishing > skills.dribbling) {
          pref = ['cut_inside', 'dribble', 'low_cross'];
        } else if (skills.dribbling >= 7) {
          pref = ['dribble', 'cut_inside', 'low_cross'];
        } else {
          pref = ['low_cross', 'high_cross'];
        }
      } else if (activePlan === 'central_playmaker') {
        pref = skills.finishing >= 8
          ? ['cut_inside', 'low_cross', 'high_cross']
          : ['low_cross', 'high_cross'];
      }
      // Long-shot option for strong wide shooters (e.g. Robben, Nedved, Beckham)
      if (!isProtectingLead && skills.longShots >= 8 && skills.longShots >= skills.crossing && skills.longShots >= skills.dribbling) {
        pref = ['long_shot', ...pref];
      } else if (isPushingHard && posture === 'all_out_attack' && skills.longShots >= 8 && skills.longShots >= skills.crossing) {
        pref = ['long_shot', ...pref];
      }
      instructions[slotId] = pickValidInstruction(slot, player, roleId, pref);
      continue;
    }

    // 5. AMC (or MC pushed to support_att)
    const isAmcLike = idealPos === 'AMC' || (idealPos === 'MC' && roleId === 'support_att');
    if (isAmcLike) {
      let pref = ['pass'];
      if (isProtectingLead) {
        // Protect possession cleanly when defending a lead
        pref = ['pass'];
      } else if (activePlan === 'central_playmaker' || isPushingHard) {
        if (skills.longShots >= 8 && skills.longShots >= skills.passing && skills.longShots >= skills.dribbling) {
          pref = ['long_shot', 'pass'];
        } else if (skills.passing >= 9 && skills.passing >= skills.dribbling && skills.passing >= skills.longShots) {
          pref = ['through_ball', 'pass'];
        } else if (skills.finishing >= 8 && (posture === 'all_out_attack' || activePlan === 'aerial_wings')) {
          pref = ['shadow_striker', 'pass'];
        } else if (skills.dribbling >= 8 && skills.dribbling >= skills.longShots) {
          pref = ['dribble', 'pass'];
        } else if (skills.longShots >= 8) {
          pref = ['long_shot', 'pass'];
        } else {
          pref = ['pass'];
        }
      } else {
        // Normal play: pick strongest natural style (including genuine long-shot specialists!)
        if (skills.longShots >= 8 && skills.longShots >= skills.passing) pref = ['long_shot', 'pass'];
        else if (skills.dribbling >= 9 && skills.dribbling > skills.passing) pref = ['dribble', 'pass'];
        else if (skills.passing >= 9) pref = ['through_ball', 'pass'];
        else pref = ['pass'];
      }
      instructions[slotId] = pickValidInstruction(slot, player, roleId, pref);
      continue;
    }

    // 6. DMC
    if (idealPos === 'DMC' || String(player.position || '').toUpperCase() === 'DMC') {
      let pref = ['pass'];
      if (activeDefCounter === 'anti_amc' || isProtectingLead) {
        pref = ['man_mark', 'pass'];
      } else if (isPushingHard && skills.passing >= 9) {
        pref = ['through_ball', 'pass'];
      }
      instructions[slotId] = pickValidInstruction(slot, player, roleId, pref);
      continue;
    }

    // 7. MC
    if (slot.role === 'mid') {
      const pref = (!isProtectingLead && isPushingHard && skills.passing >= 9)
        ? ['through_ball', 'pass']
        : ['pass'];
      instructions[slotId] = pickValidInstruction(slot, player, roleId, pref);
      continue;
    }

    // 8. Strikers (ST / CF)
    if (slot.role === 'att') {
      let pref = ['balanced_finisher'];
      const finAcc = Math.round(((skills.finishing || 5) + (skills.acceleration || 5)) / 2);
      const dribAcc = Math.round(((skills.dribbling || 5) + (skills.acceleration || 5)) / 2);
      const tackAcc = Math.round(((skills.tackling || 5) + (skills.acceleration || 5)) / 2);

      if (activePlan === 'aerial_wings' || activePlan === 'direct_long') {
        pref = skills.heading >= 7 ? ['target_man', 'balanced_finisher'] : ['balanced_finisher'];
      } else if (activePlan === 'low_cutback' || activePlan === 'central_playmaker') {
        if (dribAcc >= 8 && dribAcc > finAcc) {
          pref = ['advanced_forward', 'poacher', 'balanced_finisher'];
        } else if (finAcc >= 7) {
          pref = ['poacher', 'balanced_finisher'];
        } else if (skills.passing >= 8 && skills.dribbling >= 7) {
          pref = ['false_nine', 'balanced_finisher'];
        }
      } else if (isPushingHard && tackAcc >= 7 && skills.acceleration >= 8) {
        pref = ['pressing_forward', 'poacher', 'balanced_finisher'];
      } else {
        if (skills.heading >= skills.finishing + 2) pref = ['target_man', 'balanced_finisher'];
        else if (dribAcc >= 8 && dribAcc > finAcc) pref = ['advanced_forward', 'poacher', 'balanced_finisher'];
        else if (finAcc >= skills.heading + 2) pref = ['poacher', 'balanced_finisher'];
        else if (skills.passing >= 8 && skills.passing > skills.finishing) pref = ['false_nine', 'balanced_finisher'];
      }
      instructions[slotId] = pickValidInstruction(slot, player, roleId, pref);
    }
  }

  return { instructions, attackingFocus, passing };
}

/**
 * Evaluates smart Counter-Attack & Hard/Normal/Easy Tackling with strict
 * discipline and match-state guardrails so the CPU never self-destructs.
 */
function evaluateSmartTeamTactics({
  posture,
  tier,
  effectiveGoalDiff,
  behindBy,
  currentMatchTime,
  isHomeSide,
  oppMentality,
  isStrictReferee,
  teamRedCards,
  teamYellows,
  bookedDefenders,
  hasFastCounterThreat = false
}) {
  // 1. Smart Counter-Attack (especially for underdogs & squads with fast attackers!)
  let counterAttack = false;
  if (posture === 'damage_control') {
    counterAttack = hasFastCounterThreat;
  } else if (posture === 'cautious_def' || posture === 'defensive' || posture === 'park_bus') {
    counterAttack = true;
  } else if (tier <= -1 && posture !== 'all_out_attack') {
    // Weaker teams look to sit compact and spring counter-attacks!
    counterAttack = true;
  } else if (oppMentality === 'attack' && posture !== 'all_out_attack') {
    counterAttack = true;
  } else if (hasFastCounterThreat && (!isHomeSide || tier <= 0) && posture !== 'all_out_attack') {
    counterAttack = true;
  } else if ((!isHomeSide || tier <= 0) && effectiveGoalDiff >= 0 && effectiveGoalDiff <= 1 && posture !== 'all_out_attack') {
    counterAttack = true;
  }
  // If comfortably ahead by 2+ late, control tempo calmly rather than rushing counters
  if (effectiveGoalDiff >= 2 && currentMatchTime >= 65) {
    counterAttack = false;
  }

  // 2. Smart Tackling with self-preservation guardrails
  let tackling = 'normal';
  if (
    teamRedCards >= 1 ||
    effectiveGoalDiff >= 3 ||
    (bookedDefenders >= 2 && effectiveGoalDiff >= 0)
  ) {
    tackling = 'easy';
  } else {
    const safeForHard =
      !isStrictReferee &&
      teamRedCards === 0 &&
      teamYellows < 3 &&
      bookedDefenders < 2 &&
      effectiveGoalDiff < 2 &&
      posture !== 'damage_control';

    if (safeForHard) {
      const protectingSlimLeadLate = effectiveGoalDiff === 1 && currentMatchTime >= 65;
      const underdogTightFight = tier <= -1 && currentMatchTime >= 45 && behindBy <= 1;
      const lateCrunchTime = Math.abs(effectiveGoalDiff) <= 1 && currentMatchTime >= 75;
      if (protectingSlimLeadLate || underdogTightFight || lateCrunchTime) {
        tackling = 'hard';
      }
    }
  }

  return { counterAttack, tackling };
}

/**
 * Main per-tick / per-event CPU Tactical AI updater.
 * Mutates `memory` in place and returns `{ instructions, teamTactics, logMessages }`.
 */
export function updateCPUTacticalAI({
  memory,
  teamName = 'Opponent',
  lineup = {},
  formationKey = '4-4-2',
  roles = {},
  posture = 'balanced',
  tier = 0,
  scoreSelf = 0,
  scoreOpp = 0,
  isLeg2 = false,
  leg1HomeScore = 0,
  leg1AwayScore = 0,
  isHomeSide = false,
  oppMentality = 'balanced',
  currentMatchTime = 0,
  isStrictReferee = false,
  matchCards = [],
  teamKey = null
}) {
  if (!memory) return { instructions: {}, teamTactics: { attackingFocus: 'mixed', passing: 'short', tackling: 'normal', counterAttack: false }, logMessages: [] };

  const logMessages = [];
  const goalDiff = scoreSelf - scoreOpp;
  const leg1Diff = isLeg2 ? (isHomeSide ? (leg1AwayScore - leg1HomeScore) : (leg1HomeScore - leg1AwayScore)) : 0;
  const effectiveGoalDiff = isLeg2 ? (goalDiff + leg1Diff) : goalDiff;
  const behindBy = effectiveGoalDiff < 0 ? Math.abs(effectiveGoalDiff) : 0;

  // Discipline counts for this CPU team
  const teamCards = (matchCards || []).filter((c) => c.teamKey === teamKey);
  const teamRedCards = teamCards.filter((c) => c.type === 'red' || c.type === 'second_yellow').length;
  const teamYellows = teamCards.filter((c) => c.type === 'yellow').length;
  const bookedDefenders = teamCards.filter(
    (c) => c.type === 'yellow' && ['DL', 'DR', 'DC', 'CB', 'SW', 'DMC', 'DM', 'WBL', 'WBR'].includes(String(c.position || '').toUpperCase())
  ).length;

  // 1. Kickoff Initialization: score squad & choose Plan A + Plan B
  if (!memory.initialized && lineup && Object.keys(lineup).filter((k) => lineup[k]).length >= 7) {
    const evalRes = evaluateSquadPlaybooks(lineup, formationKey);
    memory.planA = evalRes.planA;
    memory.planB = evalRes.planB;
    memory.activePlan = evalRes.planA;
    memory.preferredFlank = evalRes.preferredFlank;
    memory.initialized = true;
  }

  let overrideFocus = null;

  // 2. Mid-Match Offensive Adaptation (15-minute cooldown so CPU doesn't spam changes)
  const canSwitchPlan = memory.initialized && currentMatchTime >= 25 && (currentMatchTime - memory.lastPlanSwitchMin) >= 15;
  if (canSwitchPlan) {
    const fails = memory.ownChannelFails || { left: 0, center: 0, right: 0 };
    const isStalled = (currentMatchTime - memory.lastShotMin) >= 20 && effectiveGoalDiff <= 0;
    const isBlockedWide = (fails.left >= 3 || fails.right >= 3);
    const isBlockedCenter = fails.center >= 3;
    const isHalftimePivot = currentMatchTime >= 45 && currentMatchTime <= 50 && effectiveGoalDiff < 0;
    const isLateChase = currentMatchTime >= 72 && behindBy === 1 && memory.activePlan !== 'direct_long';

    if (isLateChase && Math.random() < 0.60) {
      memory.activePlan = 'direct_long';
      memory.lastPlanSwitchMin = currentMatchTime;
      memory.ownChannelFails = { left: 0, center: 0, right: 0 };
      logMessages.push(`🧠 ${teamName} switches to ${PLAYBOOK_LABELS.direct_long}!`);
    } else if ((isHalftimePivot || isStalled || isBlockedWide || isBlockedCenter) && memory.planB) {
      const nextPlan = memory.activePlan === memory.planA ? memory.planB : memory.planA;
      if (nextPlan && nextPlan !== memory.activePlan) {
        memory.activePlan = nextPlan;
        memory.lastPlanSwitchMin = currentMatchTime;
        memory.ownChannelFails = { left: 0, center: 0, right: 0 };
        logMessages.push(`🧠 ${teamName} adjusts attack — switching to ${PLAYBOOK_LABELS[nextPlan] || nextPlan}!`);
      } else if (isBlockedWide) {
        // Flip flank if one wing is getting locked down
        overrideFocus = fails.left >= 3 ? 'right' : 'left';
        memory.preferredFlank = overrideFocus;
        memory.lastPlanSwitchMin = currentMatchTime;
        memory.ownChannelFails = { left: 0, center: 0, right: 0 };
        logMessages.push(`🧠 ${teamName} shifts play toward the ${overrideFocus} flank!`);
      }
    }
  }

  // 3. Pitch-Observed Defensive Adaptation (Never telepathic, imperfect ~70% manager read, max 1 focus)
  const canAdaptDef = currentMatchTime >= 15 && (currentMatchTime - memory.lastDefAdaptMin) >= 15;
  if (canAdaptDef) {
    const obs = memory.oppObserved;
    const threats = [
      { id: 'anti_aerial', count: obs.highCross },
      { id: 'anti_ground', count: obs.lowCross },
      { id: 'anti_dribble', count: obs.wingDribble },
      { id: 'anti_amc', count: obs.amcPlay }
    ].sort((a, b) => b.count - a.count);

    const topThreat = threats[0];
    if (topThreat && topThreat.count >= 3 && topThreat.id !== memory.activeDefCounter) {
      // Human-like imperfection: ~70% chance manager spots and adjusts to the top threat
      memory.lastDefAdaptMin = currentMatchTime;
      if (Math.random() < 0.70) {
        memory.activeDefCounter = topThreat.id;
        // Decay observed counts so future pivots by the human player can be noticed later
        memory.oppObserved.highCross = Math.floor(obs.highCross / 2);
        memory.oppObserved.lowCross = Math.floor(obs.lowCross / 2);
        memory.oppObserved.wingDribble = Math.floor(obs.wingDribble / 2);
        memory.oppObserved.amcPlay = Math.floor(obs.amcPlay / 2);
        logMessages.push(`🔒 ${teamName} adjusts defensively — ${DEF_COUNTER_LABELS[topThreat.id]}!`);
      }
    }
  }

  // 4. Smart Counter-Attack & Tackling (with short cooldown except urgent safety drops)
  const prevTactics = memory.teamTactics || {};
  const attackingPlayers = Object.values(lineup || {}).filter(p => p && ['ST', 'CF', 'SC', 'LW', 'RW', 'AML', 'AMR', 'ML', 'MR'].includes(String(p.position || '').toUpperCase()));
  const fastCount = attackingPlayers.filter(p => (getPlayerSkills(p).acceleration || 5) >= 8).length;
  const hasFastCounterThreat = fastCount >= 2 || (attackingPlayers.length > 0 && (attackingPlayers.reduce((s, p) => s + (getPlayerSkills(p).acceleration || 5), 0) / attackingPlayers.length) >= 7.5);
  const desired = evaluateSmartTeamTactics({
    posture,
    tier,
    effectiveGoalDiff,
    behindBy,
    currentMatchTime,
    isHomeSide,
    oppMentality,
    isStrictReferee,
    teamRedCards,
    teamYellows,
    bookedDefenders,
    hasFastCounterThreat
  });

  let nextCounter = prevTactics.counterAttack ?? false;
  if (desired.counterAttack !== nextCounter && (currentMatchTime === 0 || currentMatchTime - memory.lastCounterChangeMin >= 8)) {
    nextCounter = desired.counterAttack;
    memory.lastCounterChangeMin = currentMatchTime;
    if (currentMatchTime > 3) {
      logMessages.push(
        nextCounter
          ? `⚡ ${teamName} sets up to hit on the Counter-Attack!`
          : `📋 ${teamName} moves away from Counter-Attack to build more patiently.`
      );
    }
  }

  let nextTackling = prevTactics.tackling || 'normal';
  const isUrgentSafetyDrop = desired.tackling === 'easy' && nextTackling !== 'easy';
  if (desired.tackling !== nextTackling && (currentMatchTime === 0 || isUrgentSafetyDrop || currentMatchTime - memory.lastTacklingChangeMin >= 10)) {
    nextTackling = desired.tackling;
    memory.lastTacklingChangeMin = currentMatchTime;
    if (currentMatchTime > 3) {
      if (nextTackling === 'hard') {
        logMessages.push(`⚔️ ${teamName} steps into HARD tackling to win duels!`);
      } else if (nextTackling === 'easy') {
        logMessages.push(`🛡️ ${teamName} eases off tackling to avoid cards and fouls.`);
      } else {
        logMessages.push(`📋 ${teamName} returns to normal tackling intensity.`);
      }
    }
  }

  // 5. Build coherent slot instructions & team focus/passing
  const built = buildInstructionsForPlan({
    lineup,
    formationKey,
    roles,
    activePlan: memory.activePlan || 'aerial_wings',
    preferredFlank: memory.preferredFlank,
    posture,
    activeDefCounter: memory.activeDefCounter,
    overrideFocus
  });

  const nextTeamTactics = {
    attackingFocus: built.attackingFocus,
    passing: built.passing,
    tackling: nextTackling,
    counterAttack: nextCounter
  };

  memory.instructions = built.instructions;
  memory.teamTactics = nextTeamTactics;

  return {
    instructions: built.instructions,
    teamTactics: nextTeamTactics,
    logMessages
  };
}
