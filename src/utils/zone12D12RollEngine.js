/**
 * ==============================================================================
 * 12-BOX D12 2-SKILL ROLL-UNDER ENGINE (zone12D12RollEngine.js)
 * ==============================================================================
 * New opposed 2-skill roll-under system (d12 vs 1-10 player skills).
 * Preserves the original d10 + Skill diff engine intact inside zone12MatchEngine.js
 * so either roll system can be toggled cleanly.
 *
 * Core Mechanic:
 * - Each player in a duel rolls 2 x d12 against 2 relevant skills.
 * - A die roll <= effective target (clamped 1..11) is a SUCCESS (0, 1, or 2).
 * - Attacker successes > Defender successes  => Attacker wins the duel!
 * - Equal successes (2-2, 1-1, 0-0) in build-up / progression => Ball stays with
 *   attacking team and recycles back to a teammate or GK (up to 2 recycles).
 * - Defender successes > Attacker successes  => Turnover! (0-2 triggers Counter!)
 * - Box Shots: Striker rolls 2 skills (e.g. Finishing + Decisions) vs
 *   DC (1 skill, e.g. Marking/Heading/Tackling) + GK (Handling).
 *   Attacker > Defender => GOAL! Equal or less => SAVE / BLOCKED!
 * ==============================================================================
 */

function rollD12() {
  return Math.floor(Math.random() * 12) + 1;
}

// Maps a d12 roll-under die into a 1-10 foul-compatible die for Match.js resolveFoulCheck
// (rolling 12 is a critical miss in roll-under -> maps to 1 to trigger foul/card checks cleanly)
function toFoulCompatDie(d12Roll) {
  if (d12Roll === 12) return 1;
  return Math.max(2, Math.min(10, d12Roll));
}

function pickRandom(arr) {
  if (!arr || arr.length === 0) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickLine(variants) {
  return variants[Math.floor(Math.random() * variants.length)];
}

function clampTarget11(v) {
  return Math.max(1, Math.min(11, Math.round(Number(v) || 5)));
}

function splitMod(mod) {
  const m = Math.round(Number(mod) || 0);
  if (m === 0) return [0, 0];
  if (m > 0) return [Math.ceil(m / 2), Math.floor(m / 2)];
  return [Math.floor(m / 2), Math.ceil(m / 2)];
}

function getTacklingMod(teamTacticsObj = null) {
  const mode = String(teamTacticsObj?.tackling || 'normal').toLowerCase();
  if (mode === 'hard') return 1;
  if (mode === 'easy') return -1;
  return 0;
}

/**
 * Resolves an opposed 2-skill d12 roll-under check.
 * Each side rolls 2 x d12; roll <= effectiveTarget (1..11) counts as 1 success.
 */
export function resolveOpposed2SkillD12({
  attSkill1 = 5,
  attSkill2 = 5,
  defSkill1 = 5,
  defSkill2 = 5,
  attMod = 0,
  defMod = 0
}) {
  const [aMod1, aMod2] = splitMod(attMod);
  const [dMod1, dMod2] = splitMod(defMod);

  const attTarget1 = clampTarget11(attSkill1 + aMod1);
  const attTarget2 = clampTarget11(attSkill2 + aMod2);
  const defTarget1 = clampTarget11(defSkill1 + dMod1);
  const defTarget2 = clampTarget11(defSkill2 + dMod2);

  const attDie1 = rollD12();
  const attDie2 = rollD12();
  const defDie1 = rollD12();
  const defDie2 = rollD12();

  const attHit1 = attDie1 <= attTarget1;
  const attHit2 = attDie2 <= attTarget2;
  const defHit1 = defDie1 <= defTarget1;
  const defHit2 = defDie2 <= defTarget2;

  const attSuccesses = (attHit1 ? 1 : 0) + (attHit2 ? 1 : 0);
  const defSuccesses = (defHit1 ? 1 : 0) + (defHit2 ? 1 : 0);
  const diff = attSuccesses - defSuccesses;

  return {
    attDie: attDie1,
    attDie1,
    attDie2,
    attRolls: [attDie1, attDie2],
    attTargets: [attTarget1, attTarget2],
    attTarget1,
    attTarget2,
    attHit1,
    attHit2,
    attSuccesses,
    attTotal: attSuccesses,
    defDie: toFoulCompatDie(defDie1),
    defDie1,
    defDie2,
    defRolls: [defDie1, defDie2],
    defTargets: [defTarget1, defTarget2],
    defTarget1,
    defTarget2,
    defHit1,
    defHit2,
    defSuccesses,
    defTotal: defSuccesses,
    diff,
    attWon: diff > 0,
    isTie: diff === 0,
    defWon: diff < 0,
    isCleanAttWin: diff === 2,
    isCleanDefWin: diff === -2
  };
}

function fmt2SkillRoll(name1, t1, d1, hit1, name2, t2, d2, hit2, succ) {
  return `${name1}:${d1}/${t1}${hit1 ? '✓' : '✗'} + ${name2}:${d2}/${t2}${hit2 ? '✓' : '✗'} = ${succ}`;
}

function buildD12Breakdown(duel, attName1, attName2, defName1, defName2) {
  return {
    att: [
      { name: attName1, roll: duel.attDie1, target: duel.attTarget1, hit: duel.attHit1 },
      { name: attName2, roll: duel.attDie2, target: duel.attTarget2, hit: duel.attHit2 }
    ],
    def: [
      { name: defName1, roll: duel.defDie1, target: duel.defTarget1, hit: duel.defHit1 },
      { name: defName2, roll: duel.defDie2, target: duel.defTarget2, hit: duel.defHit2 }
    ]
  };
}

/**
 * Classifies a non-goal shot into realistic football outcomes:
 * - 'wide' (off-target / woodwork, isOnTarget: false) when attacker gets 0 successes
 * - 'blocked' (blocked by DC, isOnTarget: false; grantsCorner if tied 1-1) when DC hits & GK doesn't
 * - 'save' (GK save, isOnTarget: true; grantsCorner on tight tied parry) when GK stops it
 */
function classifyNonGoalShot(finDuel, is1v1Gk = false, isLongShot = false) {
  if (finDuel.attSuccesses === 0) {
    return { outcome: 'wide', isOnTarget: false, grantsCorner: false };
  }
  if (isLongShot && finDuel.diff === 1) {
    // 2 vs 1 or 1 vs 0 on a long shot: stinging strike on target, GK makes a diving save (often for a corner on 2-1!)
    return {
      outcome: 'save',
      isOnTarget: true,
      grantsCorner: finDuel.attSuccesses === 2 && Math.random() < 0.70
    };
  }
  if (!is1v1Gk && finDuel.defHit1 && !finDuel.defHit2) {
    return {
      outcome: 'blocked',
      isOnTarget: false,
      grantsCorner: finDuel.isTie
    };
  }
  return {
    outcome: 'save',
    isOnTarget: true,
    grantsCorner: finDuel.isTie && Math.random() < 0.72
  };
}

function buildMissOrSaveLog(minute, shooterName, dcName, gkName, outcome, grantsCorner, contextLabel = 'inside the box') {
  const safeDc = dcName || 'the defender';
  const safeGk = gkName || 'the keeper';
  if (outcome === 'wide') {
    return {
      text: pickLine([
        `${minute}' ❌ WIDE! ${shooterName} strikes ${contextLabel}, but drags the effort wide of the far post!`,
        `${minute}' ❌ OVER THE BAR! ${shooterName} snatches at the chance ${contextLabel} and blazes it over!`,
        `${minute}' ❌ OFF TARGET! ${shooterName} fires ${contextLabel} — it clips the outside of the woodwork and goes behind!`
      ]),
      type: 'info'
    };
  }
  if (outcome === 'blocked') {
    return {
      text: grantsCorner
        ? pickLine([
          `${minute}' 🛡️ BLOCKED FOR A CORNER! ${safeDc} throws himself in front of ${shooterName}'s shot and deflects it behind!`,
          `${minute}' 🛡️ DEFLECTED WIDE! Crucial block by ${safeDc} on ${shooterName}'s strike — corner kick awarded!`,
          `${minute}' 🛡️ BRAVE BLOCK! ${safeDc} gets a vital boot to ${shooterName}'s effort to turn it out for a corner!`
        ])
        : pickLine([
          `${minute}' 🛡️ BLOCKED! ${safeDc} gets across quickly to block ${shooterName}'s shot and clear the danger!`,
          `${minute}' 🛡️ SOLID DEFENDING! ${safeDc} throws his body on the line to snuff out ${shooterName}'s strike!`,
          `${minute}' 🛡️ SHOT BLOCKED! ${shooterName} pulls the trigger ${contextLabel}, straight into the shins of ${safeDc}!`
        ]),
      type: 'info'
    };
  }
  return {
    text: grantsCorner
      ? pickLine([
        `${minute}' 🧤 TIPPED OVER FOR A CORNER! ${safeGk} flies across to turn ${shooterName}'s effort behind!`,
        `${minute}' 🧤 PARRIED BEHIND! Full-stretch save by ${safeGk} to deny ${shooterName} — corner kick!`,
        `${minute}' 🧤 FINGERTIP SAVE! ${safeGk} pushes ${shooterName}'s strike round the post for a corner!`
      ])
      : pickLine([
        `${minute}' 🧤 SAVE! ${shooterName} gets a firm strike away ${contextLabel}, but ${safeGk} gathers cleanly!`,
        `${minute}' 🧤 DENIED! Sharp reflexes from ${safeGk} to hold onto ${shooterName}'s shot!`,
        `${minute}' 🧤 SAVED! ${safeGk} reads ${shooterName}'s effort well and smothers the ball!`
      ]),
    type: 'save'
  };
}

/**
 * Selects the 2 attacking skills + bonus for a striker's box finish based on instruction & service mode.
 */
function getStrikerD12FinishProfile(finisher, mode = 'standard') {
  const s = finisher?.skills || {};
  const fin = s.finishing ?? 5;
  const head = s.heading ?? 5;
  const acc = s.acceleration ?? 5;
  const drib = s.dribbling ?? 5;
  const dec = s.decisions ?? 5;
  const instr = finisher?.instruction || 'balanced_finisher';

  if (mode === 'high_cross') {
    const bonus = instr === 'target_man'
      ? 1
      : (['poacher', 'advanced_forward', 'false_nine'].includes(instr) ? -1 : 0);
    return {
      skill1: head,
      skill2: dec,
      name1: 'Heading',
      name2: 'Decisions',
      skillLabel: 'Head+Dec',
      instrBonus: bonus
    };
  }

  if (instr === 'poacher') {
    return {
      skill1: fin,
      skill2: acc,
      name1: 'Finishing',
      name2: 'Acceleration',
      skillLabel: 'Fin+Acc',
      instrBonus: 1
    };
  }

  if (instr === 'advanced_forward') {
    if (mode === 'through_ball' || mode === 'standard') {
      return {
        skill1: drib,
        skill2: acc,
        name1: 'Dribbling',
        name2: 'Acceleration',
        skillLabel: 'Drib+Acc',
        instrBonus: 1
      };
    }
    return {
      skill1: fin,
      skill2: acc,
      name1: 'Finishing',
      name2: 'Acceleration',
      skillLabel: 'Fin+Acc',
      instrBonus: 0
    };
  }

  if (instr === 'target_man') {
    return {
      skill1: fin,
      skill2: dec,
      name1: 'Finishing',
      name2: 'Decisions',
      skillLabel: 'Fin+Dec',
      instrBonus: mode === 'low_cross' ? -1 : 0
    };
  }

  return {
    skill1: fin,
    skill2: dec,
    name1: 'Finishing',
    name2: 'Decisions',
    skillLabel: 'Fin+Dec',
    instrBonus: 0
  };
}

/**
 * Resolves a Penalty Kick using the d12 2-skill roll-under system.
 * Taker rolls Finishing + Decisions (+3 spot bonus) vs GK Handling + Decisions.
 * Penalty scores if attacker gets >= defender successes AND at least 1 success (~78-84% conversion).
 */
export function resolveZone12PenaltyKickD12({
  attackingSide = 'home',
  zone = 'd2',
  taker = null,
  gk = null,
  attTeamName = 'Attacker',
  defTeamName = 'Defender',
  minute = 1
}, getPlayerSkills) {
  const safeTaker = taker || { name: 'Penalty Taker', position: 'ST', rating: 6 };
  const safeGk = gk || { name: 'Goalkeeper', position: 'GK', rating: 6 };
  const tSk = safeTaker.skills?.decisions ? safeTaker.skills : getPlayerSkills(safeTaker);
  const gSk = safeGk.skills?.decisions ? safeGk.skills : getPlayerSkills(safeGk);

  const duel = resolveOpposed2SkillD12({
    attSkill1: tSk.finishing ?? 6,
    attSkill2: tSk.decisions ?? 6,
    defSkill1: gSk.handling ?? 6,
    defSkill2: gSk.decisions ?? 6,
    attMod: 1,
    defMod: 0
  });

  const isGoal = duel.attSuccesses >= 1 && duel.attSuccesses >= duel.defSuccesses;
  const isWideMiss = !isGoal && duel.attSuccesses === 0;

  const log = isGoal
    ? {
      text: pickLine([
        `${minute}' ⚽ PENALTY GOAL! ${safeTaker.name} (${attTeamName}) steps up and buries the spot-kick past ${safeGk.name}!`,
        `${minute}' ⚽ PENALTY SCORED! Cool nerve from ${safeTaker.name} (${attTeamName}), sending ${safeGk.name} the wrong way from the spot!`,
        `${minute}' ⚽ GOAL FROM THE SPOT! ${safeTaker.name} (${attTeamName}) blasts the penalty into the corner past ${safeGk.name}!`
      ]),
      type: 'goal'
    }
    : (isWideMiss
      ? {
        text: pickLine([
          `${minute}' ❌ PENALTY MISSED! ${safeTaker.name} (${attTeamName}) drags the spot-kick wide of the post!`,
          `${minute}' ❌ OVER THE BAR! ${safeTaker.name} (${attTeamName}) blazes the penalty high over the crossbar!`,
          `${minute}' ❌ OFF THE POST! ${safeTaker.name} (${attTeamName}) rattles the upright from twelve yards!`
        ]),
        type: 'info'
      }
      : {
        text: pickLine([
          `${minute}' 🧤 PENALTY SAVED! ${safeGk.name} (${defTeamName}) guesses right and denies ${safeTaker.name} from twelve yards!`,
          `${minute}' 🧤 SPOT-KICK STOPPED! Brilliant reflexes from ${safeGk.name} (${defTeamName}) to keep out ${safeTaker.name}'s penalty!`,
          `${minute}' 🧤 PENALTY DENIED! ${safeTaker.name} (${attTeamName}) strikes firmly, but ${safeGk.name} throws himself across to parry it away!`
        ]),
        type: 'save'
      });

  return {
    isGoal,
    isShot: true,
    isOnTarget: !isWideMiss,
    taker: safeTaker,
    scorer: isGoal ? safeTaker : null,
    assister: null,
    log,
    step: {
      phase: 'PENALTY KICK (D12)',
      rollSystem: 'd12_2skill',
      d12Breakdown: buildD12Breakdown(duel, 'Fin', 'Dec', 'Hand', 'Dec'),
      zone,
      attacker: safeTaker.name,
      attackerPlayer: safeTaker,
      attackerSlotId: safeTaker.slotId || null,
      attackerPos: safeTaker.effectivePos || safeTaker.position || 'ST',
      attackerSkillName: 'Fin+Dec',
      attackerSkill: tSk.finishing ?? 6,
      attackerBonus: 1,
      attackerDie: duel.attDie1,
      attackerTotal: duel.attSuccesses,
      defender: safeGk.name,
      defenderPlayer: safeGk,
      defenderSlotId: safeGk.slotId || null,
      defenderPos: 'GK',
      defenderSkillName: 'Hand+Dec',
      defenderSkill: gSk.handling ?? 6,
      defenderBonus: 0,
      defenderDie: duel.defDie,
      defenderTotal: duel.defSuccesses,
      diff: duel.diff,
      requiredDiff: 0,
      success: isGoal,
      stepLog: log,
      summary: isGoal
        ? `⚽ PENALTY GOAL! ${safeTaker.name} (${fmt2SkillRoll('Fin', duel.attTarget1, duel.attDie1, duel.attHit1, 'Dec', duel.attTarget2, duel.attDie2, duel.attHit2, duel.attSuccesses)}) vs ${safeGk.name} (${fmt2SkillRoll('Hand', duel.defTarget1, duel.defDie1, duel.defHit1, 'Dec', duel.defTarget2, duel.defDie2, duel.defHit2, duel.defSuccesses)})`
        : `${isWideMiss ? '❌ PENALTY MISSED!' : `🧤 PENALTY SAVED by ${safeGk.name}!`} (${safeTaker.name} ${duel.attSuccesses} vs ${safeGk.name} ${duel.defSuccesses})`
    },
    attackingSide
  };
}

/**
 * Resolves a Corner Kick using the d12 2-skill roll-under system.
 * Pitch flow: ball moves to the exact corner flag (corner_tr/br or corner_tl/bl) -> swung into box (d2/a2).
 * Duel: Box Attacker (Heading + Finishing) vs Opponent DC (Heading) + GK (Handling).
 */
export function resolveZone12CornerKickD12({
  attackingSide = 'home',
  cornerZone = null,
  taker = null,
  attacker = null,
  defenderDc = null,
  gk = null,
  attTeamName = 'Attacker',
  defTeamName = 'Defender',
  minute = 1
}, getPlayerSkills) {
  const isHome = attackingSide === 'home';
  const resolvedCornerZone = cornerZone || (isHome
    ? (Math.random() < 0.5 ? 'corner_tr' : 'corner_br')
    : (Math.random() < 0.5 ? 'corner_tl' : 'corner_bl'));
  const boxZone = isHome ? 'd2' : 'a2';

  const safeTaker = taker || { name: 'Corner Taker', position: 'MR', rating: 6 };
  const safeAtt = attacker || { name: 'Striker', position: 'ST', rating: 6 };
  const safeDc = defenderDc || { name: 'Defender', position: 'DC', rating: 6 };
  const safeGk = gk || { name: 'Goalkeeper', position: 'GK', rating: 6 };

  const takerSk = safeTaker.skills?.crossing ? safeTaker.skills : getPlayerSkills(safeTaker);
  const attSk = safeAtt.skills?.heading ? safeAtt.skills : getPlayerSkills(safeAtt);
  const dcSk = safeDc.skills?.heading ? safeDc.skills : getPlayerSkills(safeDc);
  const gkSk = safeGk.skills?.handling ? safeGk.skills : getPlayerSkills(safeGk);

  // Corner delivery quality adjusts attacker slightly (+1 for elite crosser >= 8, -1 for poor <= 4)
  const deliveryMod = (takerSk.crossing ?? 6) >= 8 ? 1 : ((takerSk.crossing ?? 6) <= 4 ? -1 : 0);
  const targetManMod = safeAtt.instruction === 'target_man' ? 1 : 0;
  const tightMarkMod = safeDc.instruction === 'tight_marking' ? 1 : 0;

  const duel = resolveOpposed2SkillD12({
    attSkill1: attSk.heading ?? 6,
    attSkill2: attSk.finishing ?? 6,
    defSkill1: dcSk.heading ?? 6,
    defSkill2: gkSk.handling ?? 6,
    attMod: deliveryMod + targetManMod - 1,
    defMod: tightMarkMod
  });

  const isGoal = duel.attWon;
  const shotClass = isGoal ? { outcome: 'goal', isOnTarget: true } : classifyNonGoalShot(duel, false);

  const deliveryLog = {
    text: pickLine([
      `${minute}' 🚩 CORNER KICK (${attTeamName})! ${safeTaker.name} whips an in-swinging corner into the penalty box!`,
      `${minute}' 🚩 CORNER (${attTeamName})! ${safeTaker.name} floats a dangerous delivery toward the six-yard box!`,
      `${minute}' 🚩 SET PIECE! ${safeTaker.name} (${attTeamName}) bends the corner right into the crowded penalty area!`
    ]),
    type: 'chance'
  };

  const finishLog = isGoal
    ? {
      text: pickLine([
        `${minute}' ⚽ CORNER GOAL! ${safeAtt.name} (${attTeamName}) rises highest to power ${safeTaker.name}'s corner past ${safeGk.name}!`,
        `${minute}' ⚽ GOAL FROM THE CORNER! Towering header by ${safeAtt.name} (${attTeamName}) — unstoppable past ${safeGk.name}!`,
        `${minute}' ⚽ SET-PIECE GOAL! ${safeAtt.name} (${attTeamName}) beats ${safeDc.name} in the air and buries ${safeTaker.name}'s corner!`
      ]),
      type: 'goal'
    }
    : (shotClass.outcome === 'blocked'
      ? {
        text: pickLine([
          `${minute}' 🛡️ CLEARED! ${safeDc.name} (${defTeamName}) wins the crucial header ahead of ${safeAtt.name} to clear the corner!`,
          `${minute}' 🛡️ DEFENDED! ${safeDc.name} (${defTeamName}) commands the box and heads ${safeTaker.name}'s corner away!`,
          `${minute}' 🛡️ NO WAY THROUGH! ${safeDc.name} (${defTeamName}) gets up first to clear the corner kick!`
        ]),
        type: 'info'
      }
      : buildMissOrSaveLog(minute, safeAtt.name, safeDc.name, safeGk.name, shotClass.outcome, false, 'from the corner'));

  const step = {
    phase: 'CORNER KICK (D12)',
    rollSystem: 'd12_2skill',
    d12Breakdown: buildD12Breakdown(duel, 'Head', 'Fin', 'Head', 'Hand'),
    setPiece: 'corner',
    zone: boxZone,
    fromZone: resolvedCornerZone,
    attacker: safeAtt.name,
    attackerPlayer: safeAtt,
    attackerSlotId: safeAtt.slotId || null,
    attackerPos: safeAtt.effectivePos || safeAtt.position || 'ST',
    attackerSkillName: 'Head+Fin',
    attackerSkill: attSk.heading ?? 6,
    attackerBonus: deliveryMod + targetManMod - 1,
    attackerDie: duel.attDie1,
    attackerTotal: duel.attSuccesses,
    defender: `${safeDc.name} + ${safeGk.name}`,
    defenderPlayer: safeDc,
    defenderSlotId: safeDc.slotId || null,
    defenderPos: 'DC+GK',
    defenderSkillName: 'Head+Hand',
    defenderSkill: dcSk.heading ?? 6,
    defenderBonus: tightMarkMod,
    defenderDie: duel.defDie,
    defenderTotal: duel.defSuccesses,
    diff: duel.diff,
    requiredDiff: 1,
    success: isGoal,
    stepLog: finishLog,
    summary: `🚩 Corner (${safeTaker.name}): ${safeAtt.name} (${fmt2SkillRoll('Head', duel.attTarget1, duel.attDie1, duel.attHit1, 'Fin', duel.attTarget2, duel.attDie2, duel.attHit2, duel.attSuccesses)}) vs ${safeDc.name}+${safeGk.name} (${fmt2SkillRoll('Head', duel.defTarget1, duel.defDie1, duel.defHit1, 'Hand', duel.defTarget2, duel.defDie2, duel.defHit2, duel.defSuccesses)})`
  };

  return {
    isSetPiece: 'corner',
    attackingSide,
    cornerZone: resolvedCornerZone,
    boxZone,
    activeZone: boxZone,
    zonePath: [resolvedCornerZone, boxZone],
    isGoal,
    isShot: true,
    isOnTarget: shotClass.isOnTarget,
    outcome: shotClass.outcome,
    taker: safeTaker,
    scorer: isGoal ? safeAtt : null,
    assister: isGoal && safeTaker.name !== safeAtt.name ? safeTaker : null,
    deliveryLog,
    log: finishLog,
    step
  };
}

/**
 * Resolves a Direct Free Kick using the d12 2-skill roll-under system.
 * Pitch flow: ball placed at fk_* spot outside the penalty box -> curled toward goal (d2/a2).
 * Duel: Free-Kick Taker (Long Shots + Finishing, -2 wall difficulty) vs GK (Handling + Decisions).
 */
export function resolveZone12FreeKickD12({
  attackingSide = 'home',
  foulZone = null,
  taker = null,
  gk = null,
  attTeamName = 'Attacker',
  defTeamName = 'Defender',
  minute = 1
}, getPlayerSkills) {
  const isHome = attackingSide === 'home';
  const z = String(foulZone || '').toLowerCase();
  let fkZone;
  if (isHome) {
    fkZone = z.endsWith('1') ? 'fk_home_l' : (z.endsWith('3') ? 'fk_home_r' : 'fk_home_c');
  } else {
    fkZone = z.endsWith('3') ? 'fk_away_l' : (z.endsWith('1') ? 'fk_away_r' : 'fk_away_c');
  }
  const boxZone = isHome ? 'd2' : 'a2';

  const safeTaker = taker || { name: 'Free Kick Taker', position: 'AMC', rating: 6 };
  const safeGk = gk || { name: 'Goalkeeper', position: 'GK', rating: 6 };
  const tSk = safeTaker.skills?.longShots ? safeTaker.skills : getPlayerSkills(safeTaker);
  const gSk = safeGk.skills?.handling ? safeGk.skills : getPlayerSkills(safeGk);

  // -2 wall & distance difficulty so direct free kicks score ~12-18% for specialists, ~5-10% for average takers
  const duel = resolveOpposed2SkillD12({
    attSkill1: tSk.longShots ?? 6,
    attSkill2: tSk.finishing ?? 6,
    defSkill1: gSk.handling ?? 6,
    defSkill2: gSk.decisions ?? 6,
    attMod: -2,
    defMod: 0
  });

  const isGoal = duel.attWon;
  const isWallOrWide = !isGoal && duel.attSuccesses === 0;
  const grantsCorner = !isGoal && !isWallOrWide && duel.isTie && Math.random() < 0.55;

  const log = isGoal
    ? {
      text: pickLine([
        `${minute}' 🎯⚽ FREE-KICK GOAL! ${safeTaker.name} (${attTeamName}) curls a sublime free kick over the wall past ${safeGk.name}!`,
        `${minute}' 🎯⚽ SCREAMER FROM THE FREE KICK! ${safeTaker.name} (${attTeamName}) bends it into the top corner beyond ${safeGk.name}!`,
        `${minute}' 🎯⚽ DEAD-BALL MASTERCLASS! ${safeTaker.name} (${attTeamName}) whips the free kick unstoppable into the net!`
      ]),
      type: 'goal'
    }
    : (isWallOrWide
      ? {
        text: pickLine([
          `${minute}' 🎯❌ FREE KICK BLOCKED! ${safeTaker.name} (${attTeamName}) smashes the free kick straight into the defensive wall!`,
          `${minute}' 🎯❌ OVER THE BAR! ${safeTaker.name} (${attTeamName}) lifts the free kick just over ${safeGk.name}'s crossbar!`,
          `${minute}' 🎯❌ WIDE! ${safeTaker.name} (${attTeamName}) tries to curl the free kick inside the post, but it drifts wide!`
        ]),
        type: 'info'
      }
      : {
        text: grantsCorner
          ? pickLine([
            `${minute}' 🎯🧤 TIPPED OVER! ${safeGk.name} (${defTeamName}) leaps to push ${safeTaker.name}'s free kick over the bar for a corner!`,
            `${minute}' 🎯🧤 SUPERB SAVE! ${safeGk.name} (${defTeamName}) dives full stretch to turn ${safeTaker.name}'s free kick behind!`
          ])
          : pickLine([
            `${minute}' 🎯🧤 FREE KICK SAVED! ${safeTaker.name} (${attTeamName}) gets it over the wall, but ${safeGk.name} (${defTeamName}) catches comfortably!`,
            `${minute}' 🎯🧤 HELD BY THE KEEPER! ${safeGk.name} (${defTeamName}) reads ${safeTaker.name}'s free kick and gathers cleanly!`
          ]),
        type: 'save'
      });

  const step = {
    phase: 'DIRECT FREE KICK (D12)',
    rollSystem: 'd12_2skill',
    d12Breakdown: buildD12Breakdown(duel, 'LSh', 'Fin', 'Hand', 'Dec'),
    setPiece: 'free_kick',
    zone: boxZone,
    fromZone: fkZone,
    attacker: safeTaker.name,
    attackerPlayer: safeTaker,
    attackerSlotId: safeTaker.slotId || null,
    attackerPos: safeTaker.effectivePos || safeTaker.position || 'AMC',
    attackerSkillName: 'LSh+Fin',
    attackerSkill: tSk.longShots ?? 6,
    attackerBonus: -2,
    attackerDie: duel.attDie1,
    attackerTotal: duel.attSuccesses,
    defender: safeGk.name,
    defenderPlayer: safeGk,
    defenderSlotId: safeGk.slotId || null,
    defenderPos: 'GK',
    defenderSkillName: 'Hand+Dec',
    defenderSkill: gSk.handling ?? 6,
    defenderBonus: 0,
    defenderDie: duel.defDie,
    defenderTotal: duel.defSuccesses,
    diff: duel.diff,
    requiredDiff: 1,
    success: isGoal,
    stepLog: log,
    summary: `🎯 Free Kick: ${safeTaker.name} (${fmt2SkillRoll('LSh', duel.attTarget1, duel.attDie1, duel.attHit1, 'Fin', duel.attTarget2, duel.attDie2, duel.attHit2, duel.attSuccesses)}) vs ${safeGk.name} (${fmt2SkillRoll('Hand', duel.defTarget1, duel.defDie1, duel.defHit1, 'Dec', duel.defTarget2, duel.defDie2, duel.defHit2, duel.defSuccesses)})`
  };

  return {
    isSetPiece: 'free_kick',
    attackingSide,
    fkZone,
    boxZone,
    activeZone: boxZone,
    zonePath: [fkZone, boxZone],
    isGoal,
    isShot: true,
    isOnTarget: !isWallOrWide,
    grantsCorner,
    taker: safeTaker,
    scorer: isGoal ? safeTaker : null,
    assister: null,
    log,
    step
  };
}

/**
 * Full 12-box possession simulation using the new D12 2-skill roll-under system.
 * Returns the exact same result shape as runZone12PossessionCore in zone12MatchEngine.js.
 */
export function runZone12PossessionCoreD12({
  homeLineup = {},
  awayLineup = {},
  homeRoles = {},
  awayRoles = {},
  homeInstructions = {},
  awayInstructions = {},
  homeTeamTactics = null,
  awayTeamTactics = null,
  homeFormation = '4-4-2',
  awayFormation = '4-4-2',
  homeTactic = 'balanced',
  awayTactic = 'balanced',
  homeTeam = { name: 'Home' },
  awayTeam = { name: 'Away' },
  minute = 1,
  maxMinute = 90,
  preferredAttacker = null,
  isKickoffRestart = false,
  recycleState = null
}, helpers) {
  const {
    buildTeamZoneRoster,
    getPlayerSkills,
    formatPitchArea,
    getBoxNumericalModifiers,
    pickFlankActor,
    chooseTargetChannelHelper,
    pickHoldTargetHelper,
    resolveBoxDefenseHelper,
    resolveFlankOrDefBuildUpPlan
  } = helpers;

  const homeRoster = buildTeamZoneRoster(homeLineup, homeRoles, 'home', homeTeam, homeFormation, homeInstructions);
  const awayRoster = buildTeamZoneRoster(awayLineup, awayRoles, 'away', awayTeam, awayFormation, awayInstructions);

  const pickBestPenaltyTaker = (roster) => {
    const candidates = [
      ...(roster.pureStrikers || []),
      ...(roster.effectiveAmcs || []),
      ...(roster.all || [])
    ].filter((p) => p && p.effectivePos !== 'GK');
    if (candidates.length === 0) return { name: 'Penalty Taker', position: 'ST', skills: getPlayerSkills(null) };
    return candidates.reduce(
      (best, cur) => ((cur.skills?.finishing || 0) > (best.skills?.finishing || 0) ? cur : best),
      candidates[0]
    );
  };

  const pickBestCornerTaker = (roster) => {
    const pool = (roster.all || []).filter(p => p && p.effectivePos !== 'GK');
    if (pool.length === 0) return null;
    return pool.reduce((best, cur) => {
      const score = (cur.skills?.crossing || 0) * 1.4 + (cur.skills?.creativity || 0);
      const bestScore = (best.skills?.crossing || 0) * 1.4 + (best.skills?.creativity || 0);
      return score > bestScore ? cur : best;
    }, pool[0]);
  };
  const pickBestFreeKickTaker = (roster) => {
    const pool = (roster.all || []).filter(p => p && p.effectivePos !== 'GK');
    if (pool.length === 0) return null;
    return pool.reduce((best, cur) => {
      const score = (cur.skills?.longShots || 0) * 1.3 + (cur.skills?.finishing || 0);
      const bestScore = (best.skills?.longShots || 0) * 1.3 + (best.skills?.finishing || 0);
      return score > bestScore ? cur : best;
    }, pool[0]);
  };
  const pickAerialCornerTarget = (roster, excludeName = null) => {
    const candidates = [...(roster.strikers || []), ...(roster.dcs || [])]
      .filter(p => p && p.effectivePos !== 'GK' && p.name !== excludeName);
    if (candidates.length === 0) return roster.strikers?.[0] || roster.all?.[0] || null;
    // Sort by Heading + Finishing and pick randomly among top 3 aerial threats (strikers + tall DCs!)
    const sorted = [...candidates].sort(
      (a, b) => ((b.skills?.heading || 0) + (b.skills?.finishing || 0) * 0.5) - ((a.skills?.heading || 0) + (a.skills?.finishing || 0) * 0.5)
    );
    return pickRandom(sorted.slice(0, Math.min(3, sorted.length)));
  };

  const homePenaltyTaker = pickBestPenaltyTaker(homeRoster);
  const awayPenaltyTaker = pickBestPenaltyTaker(awayRoster);
  const homeCornerTaker = pickBestCornerTaker(homeRoster);
  const awayCornerTaker = pickBestCornerTaker(awayRoster);
  const homeFreeKickTaker = pickBestFreeKickTaker(homeRoster);
  const awayFreeKickTaker = pickBestFreeKickTaker(awayRoster);
  const homeAerialTarget = pickAerialCornerTarget(homeRoster, homeCornerTaker?.name);
  const awayAerialTarget = pickAerialCornerTarget(awayRoster, awayCornerTaker?.name);
  const homeBestDc = pickRandom(homeRoster.dcs) || homeRoster.all?.[0] || null;
  const awayBestDc = pickRandom(awayRoster.dcs) || awayRoster.all?.[0] || null;
  const homeGk = homeRoster.gk;
  const awayGk = awayRoster.gk;

  const initSide = (preferredAttacker === 'home' || preferredAttacker === 'away')
    ? preferredAttacker
    : (Math.random() < 0.5 ? 'home' : 'away');
  const oppSide = initSide === 'home' ? 'away' : 'home';
  const initIsHome = initSide === 'home';

  const initAttRoster = initIsHome ? homeRoster : awayRoster;
  const initDefRoster = initIsHome ? awayRoster : homeRoster;
  const initAttTeamName = initIsHome ? (homeTeam?.name || 'Home') : (awayTeam?.name || 'Away');
  const initDefTeamName = initIsHome ? (awayTeam?.name || 'Away') : (homeTeam?.name || 'Home');
  const initAttTactic = initIsHome ? homeTactic : awayTactic;
  const initDefTactic = initIsHome ? awayTactic : homeTactic;
  const initAttTeamTactics = initIsHome ? homeTeamTactics : awayTeamTactics;
  const initDefTeamTactics = initIsHome ? awayTeamTactics : homeTeamTactics;

  const initGk = initAttRoster.gk;
  const activeRecycle = (!isKickoffRestart && recycleState && recycleState.side === initSide && recycleState.player)
    ? recycleState
    : null;
  const recycleCount = Number(activeRecycle?.count || 0);
  const isRecoveryPass = Boolean(activeRecycle?.isRecovery);
  const isGkLong = !isKickoffRestart && !activeRecycle && (
    initGk?.instruction === 'long_ball' ||
    initAttTeamTactics?.passing === 'long'
  );

  const steps = [];
  const logs = [];
  const zonePath = [];
  const eventMin = Math.min(maxMinute, minute);
  const midEventMin = Math.min(maxMinute, minute + 1);
  const finishEventMin = Math.min(maxMinute, minute + 2);

  let attackingSide = initSide;
  let defendingSide = oppSide;
  let counterTriggered = false;
  let step2SkillBonus = 0;
  let forcedSecondChannel = null;

  const baseReturn = (overrides = {}) => ({
    minutesElapsed: 1,
    step1Side: initSide,
    attackingSide,
    nextAttacker: defendingSide,
    counterTriggered,
    holdPossession: false,
    isHoldPossession: false,
    nextRecycleState: null,
    startZone: zonePath[0] || (initIsHome ? 'b2' : 'c2'),
    activeZone: zonePath[zonePath.length - 1] || (initIsHome ? 'b2' : 'c2'),
    zonePath,
    steps,
    logs,
    isGoal: false,
    isShot: false,
    isOnTarget: false,
    shotOutcome: null,
    cornerAwarded: false,
    scorer: null,
    assister: null,
    homePenaltyTaker,
    awayPenaltyTaker,
    homeCornerTaker,
    awayCornerTaker,
    homeFreeKickTaker,
    awayFreeKickTaker,
    homeAerialTarget,
    awayAerialTarget,
    homeBestDc,
    awayBestDc,
    homeGk,
    awayGk,
    homeZonePlayers: homeRoster.zonePlayers,
    awayZonePlayers: awayRoster.zonePlayers,
    rollSystem: 'd12_2skill',
    ...overrides
  });

  // ============================================================================
  // STEP 1: BUILD-UP (GK LONG BALL or MIDFIELD / RECYCLED PASS)
  // ============================================================================
  const startZone = activeRecycle?.zone || (isGkLong ? (initIsHome ? 'a2' : 'd2') : (initIsHome ? 'b2' : 'c2'));
  zonePath.push(startZone);

  if (isGkLong) {
    // GK Long Ball directly into attacking channel / box!
    const chosenLong = chooseTargetChannelHelper(initAttRoster, initIsHome, initAttTeamTactics);
    const targetZone = chosenLong.zone;
    const boxZone = initIsHome ? 'd2' : 'a2';
    zonePath.push(targetZone);

    const isCenterLong = chosenLong.channel === 'center';
    const attTarget = isCenterLong
      ? pickRandom(initAttRoster.strikers)
      : (chosenLong.channel === 'left'
        ? pickFlankActor(initAttRoster.pureLeftWings, initAttRoster.dl, initAttRoster.dlOverlaps)
        : pickFlankActor(initAttRoster.pureRightWings, initAttRoster.dr, initAttRoster.drOverlaps)) || pickRandom(initAttRoster.strikers);

    const oppLongDef = isCenterLong
      ? pickRandom(initDefRoster.effectiveDcs)
      : (chosenLong.channel === 'left'
        ? (initIsHome ? initDefRoster.dr : initDefRoster.dl)
        : (initIsHome ? initDefRoster.dl : initDefRoster.dr)) || pickRandom(initDefRoster.effectiveDcs);

    const longNum = getBoxNumericalModifiers(initAttRoster, initDefRoster, targetZone, {
      mode: isCenterLong ? 'exact' : 'flank',
      isHomeAtt: initIsHome,
      minAttCount: 1
    });
    const attMentMod = initAttTactic === 'attack' ? 1 : (initAttTactic === 'defense' ? -2 : 0);
    const defMentMod = initDefTactic === 'defense' ? 1 : (initDefTactic === 'attack' ? -1 : 0);
    const targetManBonus = attTarget?.instruction === 'target_man' ? 1 : 0;

    const longDuel = resolveOpposed2SkillD12({
      attSkill1: attTarget?.skills?.heading ?? 5,
      attSkill2: attTarget?.skills?.decisions ?? 5,
      defSkill1: oppLongDef?.skills?.heading ?? 5,
      defSkill2: oppLongDef?.skills?.marking ?? 5,
      attMod: longNum.attBonus + attMentMod + targetManBonus,
      defMod: longNum.defBonus + defMentMod + getTacklingMod(initDefTeamTactics)
    });

    const longLog = longDuel.attWon
      ? {
        text: pickLine([
          `${eventMin}' 🚀 ${initGk?.name || 'The keeper'} launches a booming long ball and ${attTarget.name} (${initAttTeamName}) wins the aerial duel over ${oppLongDef.name}!`,
          `${eventMin}' 🚀 Direct route! ${attTarget.name} (${initAttTeamName}) climbs above ${oppLongDef.name} to bring down ${initGk?.name || 'the keeper'}'s long punt!`,
          `${eventMin}' 🚀 ${initAttTeamName} go long — ${attTarget.name} dominates ${oppLongDef.name} in the air to open up the attack!`
        ]),
        type: 'chance'
      }
      : (longDuel.isTie
        ? {
          text: pickLine([
            `${eventMin}' 🔄 ${attTarget.name} (${initAttTeamName}) contests ${initGk?.name || 'the keeper'}'s long ball with ${oppLongDef.name} — the second ball drops safely back for ${initAttTeamName}.`,
            `${eventMin}' 🔄 Tight aerial battle between ${attTarget.name} and ${oppLongDef.name}; ${initAttTeamName} collect the knock-down and reset.`,
            `${eventMin}' 🔄 Honours even in the air between ${attTarget.name} and ${oppLongDef.name} — ${initAttTeamName} recycle possession.`
          ]),
          type: 'info'
        }
        : {
          text: pickLine([
            `${eventMin}' ${initGk?.name || 'The keeper'} goes long toward ${attTarget.name}, but ${oppLongDef.name} (${initDefTeamName}) commands the air and clears!`,
            `${eventMin}' ${oppLongDef.name} (${initDefTeamName}) rises highest to win the long ball ahead of ${attTarget.name}!`,
            `${eventMin}' Too easy for ${oppLongDef.name} (${initDefTeamName}), who heads ${initGk?.name || 'the keeper'}'s long delivery straight back to his teammates.`
          ]),
          type: 'info'
        });

    steps.push({
      phase: 'GK LONG BALL (D12)',
      rollSystem: 'd12_2skill',
      d12Breakdown: buildD12Breakdown(longDuel, 'Head', 'Dec', 'Head', 'Mark'),
      zone: targetZone,
      attacker: attTarget.name,
      attackerPlayer: attTarget,
      attackerSlotId: attTarget.slotId || null,
      attackerPos: attTarget.effectivePos,
      attackerSkillName: 'Head+Dec',
      attackerSkill: attTarget.skills.heading,
      attackerBonus: longNum.attBonus + attMentMod + targetManBonus,
      attackerDie: longDuel.attDie1,
      attackerTotal: longDuel.attSuccesses,
      defender: oppLongDef.name,
      defenderPlayer: oppLongDef,
      defenderSlotId: oppLongDef.slotId || null,
      defenderPos: oppLongDef.effectivePos,
      defenderSkillName: 'Head+Mark',
      defenderSkill: oppLongDef.skills.heading,
      defenderBonus: longNum.defBonus + defMentMod + getTacklingMod(initDefTeamTactics),
      defenderDie: longDuel.defDie,
      defenderTotal: longDuel.defSuccesses,
      diff: longDuel.diff,
      requiredDiff: 1,
      success: longDuel.attWon,
      stepLog: longLog,
      summary: `Long ball: ${attTarget.name} (${fmt2SkillRoll('Head', longDuel.attTarget1, longDuel.attDie1, longDuel.attHit1, 'Dec', longDuel.attTarget2, longDuel.attDie2, longDuel.attHit2, longDuel.attSuccesses)}) vs ${oppLongDef.name} (${fmt2SkillRoll('Head', longDuel.defTarget1, longDuel.defDie1, longDuel.defHit1, 'Mark', longDuel.defTarget2, longDuel.defDie2, longDuel.defHit2, longDuel.defSuccesses)})`
    });
    logs.push(longLog);

    if (longDuel.isTie && recycleCount < 2) {
      const holdPick = pickHoldTargetHelper(initAttRoster, initIsHome ? 'b2' : 'c2', attTarget, initIsHome);
      return baseReturn({
        minutesElapsed: 1,
        nextAttacker: initSide,
        holdPossession: true,
        isHoldPossession: true,
        nextRecycleState: { side: initSide, zone: holdPick.zone, player: holdPick.player, count: recycleCount + 1 }
      });
    }

    if (!longDuel.attWon) {
      return baseReturn({ minutesElapsed: 1, nextAttacker: oppSide });
    }

    // Won the long ball! Straight into a Box Finish in d2/a2!
    zonePath.push(boxZone);
    const isHighCrossLong = !isCenterLong && attTarget.instruction === 'high_cross';
    const finisher = isCenterLong || ['dribble', 'long_shot', 'cut_inside', 'shadow_striker'].includes(attTarget.instruction)
      ? attTarget
      : (pickRandom(initAttRoster.strikers) || attTarget);
    const boxDef = resolveBoxDefenseHelper(initDefRoster, isHighCrossLong ? 'high_cross' : 'standard');
    const boxNum = getBoxNumericalModifiers(initAttRoster, initDefRoster, boxZone, {
      mode: 'exact',
      isHomeAtt: initIsHome,
      minAttCount: 1
    });
    const finProfile = getStrikerD12FinishProfile(finisher, isHighCrossLong ? 'high_cross' : 'standard');
    const finDuel = resolveOpposed2SkillD12({
      attSkill1: finProfile.skill1,
      attSkill2: finProfile.skill2,
      defSkill1: boxDef.dcSkillVal,
      defSkill2: boxDef.gkHand,
      attMod: attMentMod + finProfile.instrBonus + boxNum.attBonus,
      defMod: defMentMod + boxDef.dcInstrBonus + getTacklingMod(initDefTeamTactics) + boxNum.defBonus
    });
    const isGoal = finDuel.attWon;
    const shotClass = isGoal ? { outcome: 'goal', isOnTarget: true, grantsCorner: false } : classifyNonGoalShot(finDuel, false);
    const finLog = isGoal
      ? {
        text: pickLine([
          `${midEventMin}' ⚽ GOAL! After winning the long ball, ${finisher.name} (${initAttTeamName}) finishes clinically in the box past ${boxDef.gk?.name || 'the keeper'}!`,
          `${midEventMin}' ⚽ GOAL! Direct football works! ${finisher.name} (${initAttTeamName}) pounces inside the box and buries it past ${boxDef.gk?.name || 'the keeper'}!`,
          `${midEventMin}' ⚽ GOAL! ${finisher.name} (${initAttTeamName}) makes the long delivery count, firing cleanly past ${boxDef.gk?.name || 'the keeper'}!`
        ]),
        type: 'goal'
      }
      : buildMissOrSaveLog(midEventMin, finisher.name, boxDef.dc?.name, boxDef.gk?.name, shotClass.outcome, shotClass.grantsCorner, 'from the long ball');

    steps.push({
      phase: 'LONG BALL BOX FINISH (D12)',
      rollSystem: 'd12_2skill',
      d12Breakdown: buildD12Breakdown(finDuel, finProfile.name1, finProfile.name2, boxDef.dcSkillLabel, 'Hand'),
      zone: boxZone,
      attacker: finisher.name,
      attackerPlayer: finisher,
      attackerSlotId: finisher.slotId || null,
      attackerPos: finisher.effectivePos,
      attackerSkillName: finProfile.skillLabel,
      attackerSkill: finProfile.skill1,
      attackerBonus: attMentMod + finProfile.instrBonus + boxNum.attBonus,
      attackerDie: finDuel.attDie1,
      attackerTotal: finDuel.attSuccesses,
      defender: `${boxDef.dc?.name || 'DC'} + ${boxDef.gk?.name || 'GK'}`,
      defenderPlayer: boxDef.dc || null,
      defenderSlotId: boxDef.dc?.slotId || null,
      defenderPos: 'DC+GK',
      defenderSkillName: `${boxDef.dcSkillLabel}+Hand`,
      defenderSkill: boxDef.dcSkillVal,
      defenderBonus: defMentMod + boxDef.dcInstrBonus + getTacklingMod(initDefTeamTactics) + boxNum.defBonus,
      defenderDie: finDuel.defDie,
      defenderTotal: finDuel.defSuccesses,
      diff: finDuel.diff,
      requiredDiff: 1,
      success: isGoal,
      stepLog: finLog,
      summary: `${isGoal ? '⚽ GOAL!' : '🧤 SAVE!'} ${finisher.name} (${fmt2SkillRoll(finProfile.name1, finDuel.attTarget1, finDuel.attDie1, finDuel.attHit1, finProfile.name2, finDuel.attTarget2, finDuel.attDie2, finDuel.attHit2, finDuel.attSuccesses)}) vs ${boxDef.dc?.name || 'DC'}+${boxDef.gk?.name || 'GK'} (${fmt2SkillRoll(boxDef.dcSkillLabel, finDuel.defTarget1, finDuel.defDie1, finDuel.defHit1, 'Hand', finDuel.defTarget2, finDuel.defDie2, finDuel.defHit2, finDuel.defSuccesses)})`
    });
    logs.push(finLog);

    return baseReturn({
      minutesElapsed: 2,
      nextAttacker: oppSide,
      isGoal,
      isShot: true,
      isOnTarget: shotClass.isOnTarget,
      shotOutcome: shotClass.outcome,
      cornerAwarded: shotClass.grantsCorner,
      scorer: isGoal ? finisher : null,
      assister: isGoal && attTarget.name !== finisher.name ? attTarget : (isGoal ? initGk : null)
    });
  }

  // Standard Step 1: Midfield / Recycled Build-up Pass
  const attMids = initAttRoster.buildUpMids?.length > 0
    ? initAttRoster.buildUpMids
    : (initAttRoster.centralMids?.length > 0 ? initAttRoster.centralMids : initAttRoster.all);
  const defMids = initDefRoster.step1PressMids?.length > 0
    ? initDefRoster.step1PressMids
    : (initDefRoster.centralMids?.length > 0 ? initDefRoster.centralMids : initDefRoster.all);

  const resolvePressingDefender = (z) => {
    const isDeepBack = initIsHome ? z.startsWith('a') : z.startsWith('d');
    if (isDeepBack) {
      const highPressPool = [...(initDefRoster.strikers || []), ...(initDefRoster.effectiveAmcs || [])].filter(Boolean);
      if (highPressPool.length > 0) return pickRandom(highPressPool);
    }
    if (z === 'b1' || z === 'c1' || z === 'b3' || z === 'c3') {
      const widePress = initIsHome
        ? (z === 'b1' ? initDefRoster.rightWings : initDefRoster.leftWings)
        : (z === 'c1' ? initDefRoster.leftWings : initDefRoster.rightWings);
      if (widePress && widePress.length > 0) return pickRandom(widePress);
    }
    return pickRandom(defMids);
  };

  const midPasser = activeRecycle
    ? (Object.values(initAttRoster.zonePlayers).flat().find(p => p && p.name === activeRecycle.player.name) || activeRecycle.player)
    : pickRandom(attMids);
  const midMarker = activeRecycle ? resolvePressingDefender(startZone) : pickRandom(defMids);

  const isMidThroughBall = !activeRecycle && midPasser?.instruction === 'through_ball';
  const ballPlayDcBonus = (['DC', 'CB', 'SW'].includes(midPasser?.effectivePos) && midPasser?.instruction === 'direct_pass') ? 1 : 0;
  const isPressingFwd = midMarker?.instruction === 'pressing_forward';

  const step1Num = getBoxNumericalModifiers(initAttRoster, initDefRoster, startZone, {
    mode: (startZone === 'b2' || startZone === 'c2') ? 'midfield_step1' : 'exact',
    isHomeAtt: initIsHome,
    minAttCount: 1
  });
  const doublePivotBonus = initAttRoster.dmcCount >= 2 ? 1 : 0;
  const mentalityPassMod = initAttTactic === 'attack' ? 1 : (initAttTactic === 'defense' ? -2 : 0);
  const gkProtectionBonus = (midPasser?.effectivePos === 'GK' || midPasser?.name === initGk?.name) ? 3 : 0;

  // Possession initiative modifiers:
  // - Standard passes & crosses get a gentle +1 / -1 edge for ball-carrier initiative.
  // - Dribbles and Through-Balls are pure 0 / 0 skill-vs-skill contests!
  const STEP1_ATT_INITIATIVE = isMidThroughBall ? 0 : 1;
  const STEP1_DEF_INTERCEPT_MOD = isMidThroughBall ? 0 : -1;
  const STEP2_PASS_CROSS_ATT_INITIATIVE = 1;
  const STEP2_PASS_CROSS_DEF_INTERCEPT_MOD = -1;

  // Counter-attacking teams sit compact to spring interception traps in midfield (+2 def trap bonus)
  const defWantsCounter = initDefTeamTactics?.counterAttack === true;
  const counterTrapBonus = defWantsCounter ? 2 : 0;

  const attStep1Mod = step1Num.attBonus + doublePivotBonus + mentalityPassMod + ballPlayDcBonus + gkProtectionBonus + STEP1_ATT_INITIATIVE;
  const defStep1Mod = step1Num.defBonus + getTacklingMod(initDefTeamTactics) + (isPressingFwd ? 1 : 0) + counterTrapBonus + STEP1_DEF_INTERCEPT_MOD;

  const step1Duel = resolveOpposed2SkillD12({
    attSkill1: midPasser?.skills?.passing ?? 5,
    attSkill2: midPasser?.skills?.creativity ?? 5,
    defSkill1: isPressingFwd ? (midMarker?.skills?.tackling ?? 5) : (midMarker?.skills?.marking ?? 5),
    defSkill2: isPressingFwd ? (midMarker?.skills?.acceleration ?? 5) : (midMarker?.skills?.tackling ?? 5),
    attMod: attStep1Mod,
    defMod: defStep1Mod
  });

  // Through-Ball requires a clean 2 vs 0 win (no -3 penalty needed!).
  // On 2-1 or 1-0, runner is tracked and ball recycles safely; on tie or def win, intercepted!
  const step1Succeeded = isMidThroughBall ? step1Duel.isCleanAttWin : step1Duel.attWon;
  const isHoldTie = isMidThroughBall
    ? (step1Duel.diff === 1 && recycleCount < 2)
    : (step1Duel.isTie && recycleCount < 2);
  const isTurnover = !step1Succeeded && !isHoldTie;
  counterTriggered = !isKickoffRestart && (
    step1Duel.isCleanDefWin ||
    (step1Duel.defWon && defWantsCounter)
  );

  if (step1Succeeded && isMidThroughBall) {
    step2SkillBonus = 2;
  }

  const holdPick = isHoldTie ? pickHoldTargetHelper(initAttRoster, startZone, midPasser, initIsHome) : null;
  const areaLabel = formatPitchArea(startZone, initIsHome);

  const step1Log = step1Succeeded
    ? {
      text: isMidThroughBall
        ? pickLine([
          `${eventMin}' 🗡️ ${midPasser.name} (${initAttTeamName}) threads a defence-splitting pass through ${areaLabel} past ${midMarker.name}!`,
          `${eventMin}' 🗡️ Vision and precision! ${midPasser.name} (${initAttTeamName}) slices open ${areaLabel} with a killer through-ball!`,
          `${eventMin}' 🗡️ Brilliant creativity from ${midPasser.name} (${initAttTeamName}), bypassing ${midMarker.name} in ${areaLabel}!`
        ])
        : pickLine([
          `${eventMin}' ${midPasser.name} (${initAttTeamName}) works the ball cleanly out of ${areaLabel}, leaving ${midMarker.name} behind.`,
          `${eventMin}' Crisp build-up from ${midPasser.name} (${initAttTeamName}) in ${areaLabel} to progress the attack past ${midMarker.name}.`,
          `${eventMin}' ${midPasser.name} (${initAttTeamName}) finds a pocket of space in ${areaLabel} and drives ${initAttTeamName} forward!`
        ]),
      type: isMidThroughBall ? 'chance' : 'info'
    }
    : (isHoldTie && holdPick
      ? {
        text: pickLine([
          `${eventMin}' 🔄 ${midMarker.name} (${initDefTeamName}) closes down ${midPasser.name} in ${areaLabel} — ${initAttTeamName} keep the ball and recycle back to ${holdPick.player.name}.`,
          `${eventMin}' 🔄 Even battle in ${areaLabel}! ${midPasser.name} protects possession and lays it safely back to ${holdPick.player.name}.`,
          `${eventMin}' 🔄 Tight pressure from ${midMarker.name} forces ${midPasser.name} to reset the move back to ${holdPick.player.name}.`
        ]),
        type: 'info'
      }
      : {
        text: counterTriggered
          ? pickLine([
            `${eventMin}' ⚡ COUNTER-ATTACK! ${midMarker.name} (${initDefTeamName}) picks ${midPasser.name}'s pocket in ${areaLabel} and springs forward immediately!`,
            `${eventMin}' ⚡ Clinical steal! ${midMarker.name} (${initDefTeamName}) wins the ball cleanly off ${midPasser.name} in ${areaLabel} to launch a rapid break!`,
            `${eventMin}' ⚡ High turnover! ${midMarker.name} (${initDefTeamName}) robs ${midPasser.name} in ${areaLabel} and surges onto the counter!`
          ])
          : pickLine([
            `${eventMin}' ${midMarker.name} (${initDefTeamName}) reads ${midPasser.name}'s pass in ${areaLabel} and wins back possession!`,
            `${eventMin}' Good defensive work by ${midMarker.name} (${initDefTeamName}), breaking up ${midPasser.name}'s build-up in ${areaLabel}.`,
            `${eventMin}' ${midPasser.name} loses out to ${midMarker.name} (${initDefTeamName}) in ${areaLabel} — turnover!`
          ]),
        type: counterTriggered ? 'chance' : 'info'
      });

  const defS1Name1 = isPressingFwd ? 'Tack' : 'Mark';
  const defS1Name2 = isPressingFwd ? 'Acc' : 'Tack';

  steps.push({
    phase: isKickoffRestart
      ? 'KICKOFF BUILD-UP (D12)'
      : (activeRecycle
        ? 'RECYCLED BUILD-UP (D12)'
        : (isMidThroughBall ? 'MIDFIELD THROUGH-BALL (D12)' : 'MIDFIELD BUILD-UP (D12)')),
    rollSystem: 'd12_2skill',
    d12Breakdown: buildD12Breakdown(step1Duel, 'Pass', 'Cre', defS1Name1, defS1Name2),
    zone: startZone,
    attacker: midPasser.name,
    attackerPlayer: midPasser,
    attackerSlotId: midPasser.slotId || null,
    attackerPos: midPasser.effectivePos,
    attackerSkillName: 'Pass+Cre',
    attackerSkill: midPasser.skills.passing,
    attackerBonus: attStep1Mod,
    attackerDie: step1Duel.attDie1,
    attackerTotal: step1Duel.attSuccesses,
    defender: midMarker.name,
    defenderPlayer: midMarker,
    defenderSlotId: midMarker.slotId || null,
    defenderPos: midMarker.effectivePos,
    defenderSkillName: `${defS1Name1}+${defS1Name2}`,
    defenderSkill: isPressingFwd ? midMarker.skills.tackling : midMarker.skills.marking,
    defenderBonus: defStep1Mod,
    defenderDie: step1Duel.defDie,
    defenderTotal: step1Duel.defSuccesses,
    diff: step1Duel.diff,
    requiredDiff: isMidThroughBall ? 2 : 1,
    success: step1Succeeded,
    counterTriggered,
    holdPossession: isHoldTie,
    holdTargetZone: holdPick?.zone || null,
    stepLog: step1Log,
    summary: `${midPasser.name} (${fmt2SkillRoll('Pass', step1Duel.attTarget1, step1Duel.attDie1, step1Duel.attHit1, 'Cre', step1Duel.attTarget2, step1Duel.attDie2, step1Duel.attHit2, step1Duel.attSuccesses)}) vs ${midMarker.name} (${fmt2SkillRoll(defS1Name1, step1Duel.defTarget1, step1Duel.defDie1, step1Duel.defHit1, defS1Name2, step1Duel.defTarget2, step1Duel.defDie2, step1Duel.defHit2, step1Duel.defSuccesses)})`
  });
  logs.push(step1Log);

  // Case 1A: Tie -> Hold possession & recycle back!
  if (isHoldTie && holdPick) {
    return baseReturn({
      minutesElapsed: 1,
      nextAttacker: initSide,
      holdPossession: true,
      isHoldPossession: true,
      nextRecycleState: {
        side: initSide,
        zone: holdPick.zone,
        player: holdPick.player,
        count: recycleCount + 1
      }
    });
  }

  // Case 1B: Ordinary Turnover (no counter)
  if (isTurnover && !counterTriggered) {
    return baseReturn({
      minutesElapsed: 1,
      nextAttacker: oppSide
    });
  }

  // Case 1C: Counter-attack! Flip attacking side immediately and launch Step 2 with strong counter momentum!
  if (counterTriggered) {
    attackingSide = oppSide;
    defendingSide = initSide;
    const fastCounterBonus = (initDefRoster.strikers || []).some(p => (p?.skills?.acceleration || 0) >= 8) ? 3 : 2;
    step2SkillBonus = fastCounterBonus;
  } else if (activeRecycle && startZone !== (initIsHome ? 'b2' : 'c2')) {
    // Handle recycled passes starting outside central midfield (own box / flank) cleanly
    const plan = resolveFlankOrDefBuildUpPlan({
      startZone,
      attRoster: initAttRoster,
      isHomeAtt: initIsHome,
      attTeamTactics: initAttTeamTactics,
      isRecovery: isRecoveryPass
    });
    if (plan.kind === 'to_mc' && plan.nextPlayer) {
      return baseReturn({
        minutesElapsed: 1,
        nextAttacker: initSide,
        holdPossession: true,
        isHoldPossession: true,
        nextRecycleState: {
          side: initSide,
          zone: plan.nextZone,
          player: plan.nextPlayer,
          count: recycleCount
        }
      });
    }
    if (plan.kind === 'to_counter_step2') {
      forcedSecondChannel = plan.chosenChannel?.channel || null;
      step2SkillBonus = Math.max(step2SkillBonus, plan.counterBonus || 1);
    } else if (plan.chosenChannel?.channel) {
      forcedSecondChannel = plan.chosenChannel.channel;
    }
  }

  // ============================================================================
  // STEP 2: CHANCE CREATION (CENTER AMC or LEFT / RIGHT FLANK)
  // ============================================================================
  const isHomeAtt = attackingSide === 'home';
  const attRoster = isHomeAtt ? homeRoster : awayRoster;
  const defRoster = isHomeAtt ? awayRoster : homeRoster;
  const attTeamName = isHomeAtt ? (homeTeam?.name || 'Home') : (awayTeam?.name || 'Away');
  const defTeamName = isHomeAtt ? (awayTeam?.name || 'Away') : (homeTeam?.name || 'Home');
  const attTactic = isHomeAtt ? homeTactic : awayTactic;
  const defTactic = isHomeAtt ? awayTactic : homeTactic;
  const attTeamTactics = isHomeAtt ? homeTeamTactics : awayTeamTactics;
  const defTeamTactics = isHomeAtt ? awayTeamTactics : homeTeamTactics;

  const attMentalityMod = attTactic === 'attack' ? 1 : (attTactic === 'defense' ? -2 : 0);
  const defMentalityMod = defTactic === 'defense' ? 1 : (defTactic === 'attack' ? -1 : 0);
  const defTacklingMod = getTacklingMod(defTeamTactics);
  const boxZone = isHomeAtt ? 'd2' : 'a2';

  const boxNum = getBoxNumericalModifiers(attRoster, defRoster, boxZone, {
    mode: 'exact',
    isHomeAtt,
    minAttCount: 1
  });

  const channelPick = chooseTargetChannelHelper(attRoster, isHomeAtt, attTeamTactics, forcedSecondChannel);
  let channel = channelPick.channel;
  let secondZone = channelPick.zone;

  const hasAMCInCenter = Boolean(attRoster.effectiveAmcs && attRoster.effectiveAmcs.length > 0);
  const hasLeftWing = attRoster.leftWings && attRoster.leftWings.length > 0;
  const hasRightWing = attRoster.rightWings && attRoster.rightWings.length > 0;

  // If center was chosen with no AMC/False9, fall back to a flank if available, else MC
  if (channel === 'center' && !hasAMCInCenter) {
    if (hasLeftWing && hasRightWing) {
      channel = Math.random() < 0.5 ? 'left' : 'right';
    } else if (hasLeftWing) {
      channel = 'left';
    } else if (hasRightWing) {
      channel = 'right';
    }
    secondZone = channel === 'left'
      ? (isHomeAtt ? 'c1' : 'b3')
      : (channel === 'right' ? (isHomeAtt ? 'c3' : 'b1') : (isHomeAtt ? 'c2' : 'b2'));
  }

  zonePath.push(secondZone);

  // ----------------------------------------------------------------------------
  // BRANCH A: CENTRAL ATTACK (AMC / Attacking MC / False Nine in c2 / b2)
  // ----------------------------------------------------------------------------
  if (channel === 'center') {
    const amcPool = attRoster.holdingAmcs?.length > 0
      ? attRoster.holdingAmcs
      : (attRoster.effectiveAmcs?.length > 0 ? attRoster.effectiveAmcs : attRoster.centralMids);
    const amcPlayer = pickRandom(amcPool) || attRoster.all[0];
    const oppDefPool = defRoster.defensiveMids?.length > 0 ? defRoster.defensiveMids : defRoster.effectiveDcs;
    const oppCentralDef = pickRandom(oppDefPool) || defRoster.all[0];

    const amcNum = getBoxNumericalModifiers(attRoster, defRoster, secondZone, {
      mode: 'exact',
      isHomeAtt,
      minAttCount: 1
    });

    let amcInstr = ['long_shot', 'dribble', 'through_ball', 'pass', 'shadow_striker'].includes(amcPlayer.instruction)
      ? amcPlayer.instruction
      : 'pass';
    // Organic long-shot trigger: elite long-range shooters (>= 8) occasionally pull the trigger from outside the box
    const amcLsSkill = amcPlayer?.skills?.longShots || 0;
    if (amcInstr !== 'long_shot' && amcLsSkill >= 8) {
      const lsChance = amcLsSkill >= 9 ? 0.28 : 0.18;
      if (Math.random() < lsChance) amcInstr = 'long_shot';
    }
    const defDmcMod = oppCentralDef?.instruction === 'tight_mark' ? 1 : 0;

    // A1. AMC LONG SHOT (Long Shots + Decisions vs DC Marking + GK Handling — requires clean 2 vs 0 to score!)
    if (amcInstr === 'long_shot') {
      const boxDef = resolveBoxDefenseHelper(defRoster, 'standard');
      const lsDuel = resolveOpposed2SkillD12({
        attSkill1: amcPlayer.skills.longShots,
        attSkill2: amcPlayer.skills.decisions,
        defSkill1: oppCentralDef.skills.marking,
        defSkill2: boxDef.gkHand,
        attMod: attMentalityMod + step2SkillBonus + amcNum.attBonus,
        defMod: defMentalityMod + defDmcMod + defTacklingMod + amcNum.defBonus
      });
      const isGoal = lsDuel.isCleanAttWin;
      const shotClass = isGoal ? { outcome: 'goal', isOnTarget: true, grantsCorner: false } : classifyNonGoalShot(lsDuel, false, true);
      const lsLog = isGoal
        ? {
          text: pickLine([
            `${midEventMin}' 🚀 GOAL! THUNDERBOLT! ${amcPlayer.name} (${attTeamName}) unleashes a screamer from distance past ${boxDef.gk?.name || 'the keeper'}!`,
            `${midEventMin}' 🚀 GOAL! Unstoppable strike from outside the box by ${amcPlayer.name} (${attTeamName}) into the top corner!`,
            `${midEventMin}' 🚀 GOAL! ${amcPlayer.name} (${attTeamName}) lines it up from range and rockets it beyond ${boxDef.gk?.name || 'the keeper'}!`
          ]),
          type: 'goal'
        }
        : buildMissOrSaveLog(midEventMin, amcPlayer.name, oppCentralDef.name, boxDef.gk?.name, shotClass.outcome, shotClass.grantsCorner, 'from outside the box');

      steps.push({
        phase: 'AMC LONG SHOT (D12)',
        rollSystem: 'd12_2skill',
        d12Breakdown: buildD12Breakdown(lsDuel, 'LSh', 'Dec', 'Mark', 'Hand'),
        zone: secondZone,
        attacker: amcPlayer.name,
        attackerPlayer: amcPlayer,
        attackerSlotId: amcPlayer.slotId || null,
        attackerPos: amcPlayer.effectivePos,
        attackerSkillName: 'LSh+Dec',
        attackerSkill: amcPlayer.skills.longShots,
        attackerBonus: attMentalityMod + step2SkillBonus + amcNum.attBonus,
        attackerDie: lsDuel.attDie1,
        attackerTotal: lsDuel.attSuccesses,
        defender: `${oppCentralDef.name} + ${boxDef.gk?.name || 'GK'}`,
        defenderPlayer: oppCentralDef,
        defenderSlotId: oppCentralDef.slotId || null,
        defenderPos: 'DEF+GK',
        defenderSkillName: 'Mark+Hand',
        defenderSkill: oppCentralDef.skills.marking,
        defenderBonus: defMentalityMod + defDmcMod + defTacklingMod + amcNum.defBonus,
        defenderDie: lsDuel.defDie,
        defenderTotal: lsDuel.defSuccesses,
        diff: lsDuel.diff,
        requiredDiff: 2,
        success: isGoal,
        stepLog: lsLog,
        summary: `${isGoal ? '🚀 GOAL!' : '🧤 SAVE!'} ${amcPlayer.name} (${fmt2SkillRoll('LSh', lsDuel.attTarget1, lsDuel.attDie1, lsDuel.attHit1, 'Dec', lsDuel.attTarget2, lsDuel.attDie2, lsDuel.attHit2, lsDuel.attSuccesses)}) vs ${oppCentralDef.name}+GK (${fmt2SkillRoll('Mark', lsDuel.defTarget1, lsDuel.defDie1, lsDuel.defHit1, 'Hand', lsDuel.defTarget2, lsDuel.defDie2, lsDuel.defHit2, lsDuel.defSuccesses)})`
      });
      logs.push(lsLog);

      return baseReturn({
        minutesElapsed: 2,
        nextAttacker: defendingSide,
        isGoal,
        isShot: true,
        isOnTarget: shotClass.isOnTarget,
        shotOutcome: shotClass.outcome,
        cornerAwarded: shotClass.grantsCorner,
        scorer: isGoal ? amcPlayer : null,
        assister: isGoal && midPasser?.name !== amcPlayer.name ? midPasser : null
      });
    }

    // A2. AMC DRIBBLE / SHADOW STRIKER (Dribbling + Acceleration vs Tackling + Decisions -> shoots 1v1!)
    if (amcInstr === 'dribble' || amcInstr === 'shadow_striker') {
      const dribDuel = resolveOpposed2SkillD12({
        attSkill1: amcPlayer.skills.dribbling,
        attSkill2: amcPlayer.skills.acceleration,
        defSkill1: oppCentralDef.skills.tackling,
        defSkill2: oppCentralDef.skills.decisions,
        attMod: attMentalityMod + step2SkillBonus + amcNum.attBonus,
        defMod: defMentalityMod + defDmcMod + defTacklingMod + amcNum.defBonus
      });

      const area2 = formatPitchArea(secondZone, isHomeAtt);
      const isTieRecycle = dribDuel.isTie && recycleCount < 2;
      const recyclePick = isTieRecycle ? pickHoldTargetHelper(attRoster, isHomeAtt ? 'b2' : 'c2', amcPlayer, isHomeAtt) : null;

      const dribLog = dribDuel.attWon
        ? {
          text: pickLine([
            `${midEventMin}' 🔥 ${amcPlayer.name} (${attTeamName}) glides past ${oppCentralDef.name} in ${area2} and bursts into the penalty area!`,
            `${midEventMin}' 🔥 Electric feet from ${amcPlayer.name} (${attTeamName}), leaving ${oppCentralDef.name} stranded to drive at goal!`,
            `${midEventMin}' 🔥 ${amcPlayer.name} (${attTeamName}) weaves cleanly past ${oppCentralDef.name} and opens up a clear shot!`
          ]),
          type: 'chance'
        }
        : (isTieRecycle && recyclePick
          ? {
            text: pickLine([
              `${midEventMin}' 🔄 ${oppCentralDef.name} stands firm against ${amcPlayer.name}'s run — ${attTeamName} keep possession and lay it back to ${recyclePick.player.name}.`,
              `${midEventMin}' 🔄 No route through ${oppCentralDef.name}, so ${amcPlayer.name} checks back and recycles to ${recyclePick.player.name}.`,
              `${midEventMin}' 🔄 ${oppCentralDef.name} shepherds ${amcPlayer.name} away from goal; ${attTeamName} recycle cleanly to ${recyclePick.player.name}.`
            ]),
            type: 'info'
          }
          : {
            text: pickLine([
              `${midEventMin}' ${oppCentralDef.name} (${defTeamName}) times a crunching challenge on ${amcPlayer.name} in ${area2} to win possession!`,
              `${midEventMin}' Strong tackle from ${oppCentralDef.name} (${defTeamName}) stops ${amcPlayer.name} in his tracks!`,
              `${midEventMin}' ${amcPlayer.name} tries to beat ${oppCentralDef.name} centrally, but ${oppCentralDef.name} strips the ball cleanly!`
            ]),
            type: 'info'
          });

      steps.push({
        phase: 'AMC DRIBBLE (D12)',
        rollSystem: 'd12_2skill',
        d12Breakdown: buildD12Breakdown(dribDuel, 'Drib', 'Acc', 'Tack', 'Dec'),
        zone: secondZone,
        attacker: amcPlayer.name,
        attackerPlayer: amcPlayer,
        attackerSlotId: amcPlayer.slotId || null,
        attackerPos: amcPlayer.effectivePos,
        attackerSkillName: 'Drib+Acc',
        attackerSkill: amcPlayer.skills.dribbling,
        attackerBonus: attMentalityMod + step2SkillBonus + amcNum.attBonus,
        attackerDie: dribDuel.attDie1,
        attackerTotal: dribDuel.attSuccesses,
        defender: oppCentralDef.name,
        defenderPlayer: oppCentralDef,
        defenderSlotId: oppCentralDef.slotId || null,
        defenderPos: oppCentralDef.effectivePos,
        defenderSkillName: 'Tack+Dec',
        defenderSkill: oppCentralDef.skills.tackling,
        defenderBonus: defMentalityMod + defDmcMod + defTacklingMod + amcNum.defBonus,
        defenderDie: dribDuel.defDie,
        defenderTotal: dribDuel.defSuccesses,
        diff: dribDuel.diff,
        requiredDiff: 1,
        success: dribDuel.attWon,
        stepLog: dribLog,
        summary: `${amcPlayer.name} (${fmt2SkillRoll('Drib', dribDuel.attTarget1, dribDuel.attDie1, dribDuel.attHit1, 'Acc', dribDuel.attTarget2, dribDuel.attDie2, dribDuel.attHit2, dribDuel.attSuccesses)}) vs ${oppCentralDef.name} (${fmt2SkillRoll('Tack', dribDuel.defTarget1, dribDuel.defDie1, dribDuel.defHit1, 'Dec', dribDuel.defTarget2, dribDuel.defDie2, dribDuel.defHit2, dribDuel.defSuccesses)})`
      });
      logs.push(dribLog);

      if (isTieRecycle && recyclePick) {
        return baseReturn({
          minutesElapsed: 2,
          nextAttacker: attackingSide,
          holdPossession: true,
          isHoldPossession: true,
          nextRecycleState: { side: attackingSide, zone: recyclePick.zone, player: recyclePick.player, count: recycleCount + 1 }
        });
      }

      if (!dribDuel.attWon) {
        return baseReturn({ minutesElapsed: 2, nextAttacker: defendingSide });
      }

      // AMC beat his marker -> shoots in the box vs DC Marking + GK Handling!
      zonePath.push(boxZone);
      const boxDef = resolveBoxDefenseHelper(defRoster, 'standard');
      const finDuel = resolveOpposed2SkillD12({
        attSkill1: amcPlayer.skills.finishing,
        attSkill2: amcPlayer.skills.decisions,
        defSkill1: boxDef.dcSkillVal,
        defSkill2: boxDef.gkHand,
        attMod: attMentalityMod + boxNum.attBonus,
        defMod: defMentalityMod + boxDef.dcInstrBonus + defTacklingMod + boxNum.defBonus
      });
      const isGoal = finDuel.attWon;
      const shotClass = isGoal ? { outcome: 'goal', isOnTarget: true, grantsCorner: false } : classifyNonGoalShot(finDuel, false);
      const finLog = isGoal
        ? {
          text: pickLine([
            `${finishEventMin}' ⚽ GOAL! Solo brilliance! ${amcPlayer.name} (${attTeamName}) slots it calmly past ${boxDef.gk?.name || 'the keeper'}!`,
            `${finishEventMin}' ⚽ GOAL! ${amcPlayer.name} (${attTeamName}) finishes off his mazy run with a clinical strike into the corner!`,
            `${finishEventMin}' ⚽ GOAL! What a goal by ${amcPlayer.name} (${attTeamName}), beating ${boxDef.gk?.name || 'the keeper'} after surging into the box!`
          ]),
          type: 'goal'
        }
        : buildMissOrSaveLog(finishEventMin, amcPlayer.name, boxDef.dc?.name, boxDef.gk?.name, shotClass.outcome, shotClass.grantsCorner, 'inside the box');

      steps.push({
        phase: 'AMC BOX FINISH (D12)',
        rollSystem: 'd12_2skill',
        d12Breakdown: buildD12Breakdown(finDuel, 'Fin', 'Dec', boxDef.dcSkillLabel, 'Hand'),
        zone: boxZone,
        attacker: amcPlayer.name,
        attackerPlayer: amcPlayer,
        attackerSlotId: amcPlayer.slotId || null,
        attackerPos: amcPlayer.effectivePos,
        attackerSkillName: 'Fin+Dec',
        attackerSkill: amcPlayer.skills.finishing,
        attackerBonus: attMentalityMod + boxNum.attBonus,
        attackerDie: finDuel.attDie1,
        attackerTotal: finDuel.attSuccesses,
        defender: `${boxDef.dc?.name || 'DC'} + ${boxDef.gk?.name || 'GK'}`,
        defenderPlayer: boxDef.dc || null,
        defenderSlotId: boxDef.dc?.slotId || null,
        defenderPos: 'DC+GK',
        defenderSkillName: `${boxDef.dcSkillLabel}+Hand`,
        defenderSkill: boxDef.dcSkillVal,
        defenderBonus: defMentalityMod + boxDef.dcInstrBonus + defTacklingMod + boxNum.defBonus,
        defenderDie: finDuel.defDie,
        defenderTotal: finDuel.defSuccesses,
        diff: finDuel.diff,
        requiredDiff: 1,
        success: isGoal,
        stepLog: finLog,
        summary: `${isGoal ? '⚽ GOAL!' : '🧤 SAVE!'} ${amcPlayer.name} (${fmt2SkillRoll('Fin', finDuel.attTarget1, finDuel.attDie1, finDuel.attHit1, 'Dec', finDuel.attTarget2, finDuel.attDie2, finDuel.attHit2, finDuel.attSuccesses)}) vs DC+GK (${fmt2SkillRoll(boxDef.dcSkillLabel, finDuel.defTarget1, finDuel.defDie1, finDuel.defHit1, 'Hand', finDuel.defTarget2, finDuel.defDie2, finDuel.defHit2, finDuel.defSuccesses)})`
      });
      logs.push(finLog);

      return baseReturn({
        minutesElapsed: 3,
        nextAttacker: defendingSide,
        isGoal,
        isShot: true,
        isOnTarget: shotClass.isOnTarget,
        shotOutcome: shotClass.outcome,
        cornerAwarded: shotClass.grantsCorner,
        scorer: isGoal ? amcPlayer : null,
        assister: isGoal && midPasser?.name !== amcPlayer.name ? midPasser : null
      });
    }

    // A3. AMC PASS or THROUGH-BALL (Through-Ball is pure 0/0 and requires clean 2 vs 0 to split defence for +2 bonus!)
    const isAmcThroughBall = amcInstr === 'through_ball';
    const passDuel = resolveOpposed2SkillD12({
      attSkill1: amcPlayer.skills.passing,
      attSkill2: amcPlayer.skills.creativity,
      defSkill1: oppCentralDef.skills.marking,
      defSkill2: oppCentralDef.skills.tackling,
      attMod: attMentalityMod + step2SkillBonus + amcNum.attBonus + (isAmcThroughBall ? 0 : STEP2_PASS_CROSS_ATT_INITIATIVE),
      defMod: defMentalityMod + defDmcMod + defTacklingMod + amcNum.defBonus + (isAmcThroughBall ? 0 : STEP2_PASS_CROSS_DEF_INTERCEPT_MOD)
    });

    const area2 = formatPitchArea(secondZone, isHomeAtt);
    const amcPassSucceeded = isAmcThroughBall ? passDuel.isCleanAttWin : passDuel.attWon;
    const isTieRecycle = isAmcThroughBall
      ? (passDuel.diff === 1 && recycleCount < 2)
      : (passDuel.isTie && recycleCount < 2);
    const recyclePick = isTieRecycle ? pickHoldTargetHelper(attRoster, isHomeAtt ? 'b2' : 'c2', amcPlayer, isHomeAtt) : null;

    const passLog = amcPassSucceeded
      ? {
        text: isAmcThroughBall
          ? pickLine([
            `${midEventMin}' 🗡️ Killer pass! ${amcPlayer.name} (${attTeamName}) slips an incisive through-ball past ${oppCentralDef.name} into the penalty box!`,
            `${midEventMin}' 🗡️ Pure vision from ${amcPlayer.name} (${attTeamName}) — he threads it through the eye of a needle past ${oppCentralDef.name}!`,
            `${midEventMin}' 🗡️ ${amcPlayer.name} (${attTeamName}) splits the back line from ${area2} with a razor-sharp through-ball!`
          ])
          : pickLine([
            `${midEventMin}' ${amcPlayer.name} (${attTeamName}) slides a clever pass past ${oppCentralDef.name} into the box!`,
            `${midEventMin}' Neat link-up from ${amcPlayer.name} (${attTeamName}) in ${area2}, unlocking space in the penalty area!`,
            `${midEventMin}' ${amcPlayer.name} (${attTeamName}) picks out a runner inside the box past ${oppCentralDef.name}!`
          ]),
        type: 'chance'
      }
      : (isTieRecycle && recyclePick
        ? {
          text: pickLine([
            `${midEventMin}' 🔄 ${oppCentralDef.name} blocks the passing lane in ${area2} — ${amcPlayer.name} keeps possession and resets back to ${recyclePick.player.name}.`,
            `${midEventMin}' 🔄 Even midfield duel between ${amcPlayer.name} and ${oppCentralDef.name}; ${attTeamName} recycle to ${recyclePick.player.name}.`,
            `${midEventMin}' 🔄 Tight marking by ${oppCentralDef.name} forces ${amcPlayer.name} to play it safely back to ${recyclePick.player.name}.`
          ]),
          type: 'info'
        }
        : {
          text: pickLine([
            `${midEventMin}' ${oppCentralDef.name} (${defTeamName}) reads ${amcPlayer.name}'s pass in ${area2} and intercepts cleanly!`,
            `${midEventMin}' Crucial interception by ${oppCentralDef.name} (${defTeamName}) to snuff out ${amcPlayer.name}'s forward pass!`,
            `${midEventMin}' ${amcPlayer.name}'s pass from ${area2} is cut out smartly by ${oppCentralDef.name} (${defTeamName})!`
          ]),
          type: 'info'
        });

    steps.push({
      phase: isAmcThroughBall ? 'AMC THROUGH-BALL (D12)' : 'AMC PASS (D12)',
      rollSystem: 'd12_2skill',
      d12Breakdown: buildD12Breakdown(passDuel, 'Pass', 'Cre', 'Mark', 'Tack'),
      zone: secondZone,
      attacker: amcPlayer.name,
      attackerPlayer: amcPlayer,
      attackerSlotId: amcPlayer.slotId || null,
      attackerPos: amcPlayer.effectivePos,
      attackerSkillName: 'Pass+Cre',
      attackerSkill: amcPlayer.skills.passing,
      attackerBonus: attMentalityMod + step2SkillBonus + amcNum.attBonus,
      attackerDie: passDuel.attDie1,
      attackerTotal: passDuel.attSuccesses,
      defender: oppCentralDef.name,
      defenderPlayer: oppCentralDef,
      defenderSlotId: oppCentralDef.slotId || null,
      defenderPos: oppCentralDef.effectivePos,
      defenderSkillName: 'Mark+Tack',
      defenderSkill: oppCentralDef.skills.marking,
      defenderBonus: defMentalityMod + defDmcMod + defTacklingMod + amcNum.defBonus,
      defenderDie: passDuel.defDie,
      defenderTotal: passDuel.defSuccesses,
      diff: passDuel.diff,
      requiredDiff: isAmcThroughBall ? 2 : 1,
      success: amcPassSucceeded,
      holdPossession: isTieRecycle,
      stepLog: passLog,
      summary: `${amcPlayer.name} (${fmt2SkillRoll('Pass', passDuel.attTarget1, passDuel.attDie1, passDuel.attHit1, 'Cre', passDuel.attTarget2, passDuel.attDie2, passDuel.attHit2, passDuel.attSuccesses)}) vs ${oppCentralDef.name} (${fmt2SkillRoll('Mark', passDuel.defTarget1, passDuel.defDie1, passDuel.defHit1, 'Tack', passDuel.defTarget2, passDuel.defDie2, passDuel.defHit2, passDuel.defSuccesses)})`
    });
    logs.push(passLog);

    if (isTieRecycle && recyclePick) {
      return baseReturn({
        minutesElapsed: 2,
        nextAttacker: attackingSide,
        holdPossession: true,
        isHoldPossession: true,
        nextRecycleState: { side: attackingSide, zone: recyclePick.zone, player: recyclePick.player, count: recycleCount + 1 }
      });
    }

    if (!amcPassSucceeded) {
      return baseReturn({ minutesElapsed: 2, nextAttacker: defendingSide });
    }

    // Step 3: Striker finishes in the box!
    zonePath.push(boxZone);
    const strikerCandidates = attRoster.strikers.filter(p => p.name !== amcPlayer.name);
    const striker = pickRandom(strikerCandidates.length > 0 ? strikerCandidates : attRoster.strikers) || amcPlayer;
    const boxDef = resolveBoxDefenseHelper(defRoster, 'standard');
    const finProfile = getStrikerD12FinishProfile(striker, isAmcThroughBall ? 'through_ball' : 'standard');
    const tbBonus = isAmcThroughBall ? 2 : 0;

    const finDuel = resolveOpposed2SkillD12({
      attSkill1: finProfile.skill1,
      attSkill2: finProfile.skill2,
      defSkill1: boxDef.dcSkillVal,
      defSkill2: boxDef.gkHand,
      attMod: attMentalityMod + tbBonus + finProfile.instrBonus + boxNum.attBonus,
      defMod: defMentalityMod + boxDef.dcInstrBonus + defTacklingMod + boxNum.defBonus
    });
    const isGoal = finDuel.attWon;
    const shotClass = isGoal ? { outcome: 'goal', isOnTarget: true, grantsCorner: false } : classifyNonGoalShot(finDuel, false);
    const finLog = isGoal
      ? {
        text: isAmcThroughBall
          ? pickLine([
            `${finishEventMin}' ⚽ GOAL! ${amcPlayer.name} slips a defence-splitting through-ball into the box, and ${striker.name} buries it past ${boxDef.gk?.name || 'the keeper'}!`,
            `${finishEventMin}' ⚽ GOAL! Latching onto ${amcPlayer.name}'s killer pass, ${striker.name} drills a composed finish past ${boxDef.gk?.name || 'the keeper'}!`,
            `${finishEventMin}' ⚽ GOAL! Clinical combination! ${striker.name} races onto ${amcPlayer.name}'s through-ball and fires into the bottom corner!`
          ])
          : pickLine([
            `${finishEventMin}' ⚽ GOAL! Great link-up from ${amcPlayer.name} to ${striker.name}, who fires home from close range past ${boxDef.gk?.name || 'the keeper'}!`,
            `${finishEventMin}' ⚽ GOAL! ${striker.name} takes ${amcPlayer.name}'s pass in stride and finishes decisively past ${boxDef.gk?.name || 'the keeper'}!`,
            `${finishEventMin}' ⚽ GOAL! Sharp central move — ${striker.name} beats ${boxDef.dc?.name || 'his marker'} and guides it past ${boxDef.gk?.name || 'the keeper'}!`
          ]),
        type: 'goal'
      }
      : buildMissOrSaveLog(finishEventMin, striker.name, boxDef.dc?.name, boxDef.gk?.name, shotClass.outcome, shotClass.grantsCorner, 'inside the box');

    steps.push({
      phase: isAmcThroughBall ? 'THROUGH-BALL FINISH (D12)' : 'BOX FINISH (D12)',
      rollSystem: 'd12_2skill',
      d12Breakdown: buildD12Breakdown(finDuel, finProfile.name1, finProfile.name2, boxDef.dcSkillLabel, 'Hand'),
      zone: boxZone,
      attacker: striker.name,
      attackerPlayer: striker,
      attackerSlotId: striker.slotId || null,
      attackerPos: striker.effectivePos,
      attackerSkillName: finProfile.skillLabel,
      attackerSkill: finProfile.skill1,
      attackerBonus: attMentalityMod + tbBonus + finProfile.instrBonus + boxNum.attBonus,
      attackerDie: finDuel.attDie1,
      attackerTotal: finDuel.attSuccesses,
      defender: `${boxDef.dc?.name || 'DC'} + ${boxDef.gk?.name || 'GK'}`,
      defenderPlayer: boxDef.dc || null,
      defenderSlotId: boxDef.dc?.slotId || null,
      defenderPos: 'DC+GK',
      defenderSkillName: `${boxDef.dcSkillLabel}+Hand`,
      defenderSkill: boxDef.dcSkillVal,
      defenderBonus: defMentalityMod + boxDef.dcInstrBonus + defTacklingMod + boxNum.defBonus,
      defenderDie: finDuel.defDie,
      defenderTotal: finDuel.defSuccesses,
      diff: finDuel.diff,
      requiredDiff: 1,
      success: isGoal,
      stepLog: finLog,
      summary: `${isGoal ? '⚽ GOAL!' : '🧤 SAVE!'} ${striker.name} (${fmt2SkillRoll(finProfile.name1, finDuel.attTarget1, finDuel.attDie1, finDuel.attHit1, finProfile.name2, finDuel.attTarget2, finDuel.attDie2, finDuel.attHit2, finDuel.attSuccesses)}) vs ${boxDef.dc?.name || 'DC'}+${boxDef.gk?.name || 'GK'} (${fmt2SkillRoll(boxDef.dcSkillLabel, finDuel.defTarget1, finDuel.defDie1, finDuel.defHit1, 'Hand', finDuel.defTarget2, finDuel.defDie2, finDuel.defHit2, finDuel.defSuccesses)})`
    });
    logs.push(finLog);

    return baseReturn({
      minutesElapsed: 3,
      nextAttacker: defendingSide,
      isGoal,
      isShot: true,
      isOnTarget: shotClass.isOnTarget,
      shotOutcome: shotClass.outcome,
      cornerAwarded: shotClass.grantsCorner,
      scorer: isGoal ? striker : null,
      assister: isGoal && amcPlayer.name !== striker.name ? amcPlayer : null
    });
  }

  // ----------------------------------------------------------------------------
  // BRANCH B: FLANK ATTACK (Left or Right Wing / Overlapping Wing-Back)
  // ----------------------------------------------------------------------------
  const isLeft = channel === 'left';
  const winger = isLeft
    ? pickFlankActor(attRoster.pureLeftWings, attRoster.dl, attRoster.dlOverlaps)
    : pickFlankActor(attRoster.pureRightWings, attRoster.dr, attRoster.drOverlaps);
  const safeWinger = winger || pickRandom(attRoster.all);

  const oppFullback = isLeft
    ? (isHomeAtt ? defRoster.dr : defRoster.dl)
    : (isHomeAtt ? defRoster.dl : defRoster.dr);
  const safeOppFb = oppFullback || pickRandom(defRoster.dcs);

  const isAttackingWb = ['DL', 'DR', 'LB', 'RB', 'LWB', 'RWB'].includes(safeWinger.effectivePos) && safeWinger.duty === 'attack';
  const actionZone = isAttackingWb
    ? (isHomeAtt ? (isLeft ? 'd1' : 'd3') : (isLeft ? 'a3' : 'a1'))
    : secondZone;

  const flankNum = getBoxNumericalModifiers(attRoster, defRoster, actionZone, {
    mode: 'flank',
    isHomeAtt,
    minAttCount: 1
  });

  const rawWingInstr = safeWinger.instruction;
  let wingAction = ['high_cross', 'low_cross', 'dribble', 'through_ball', 'cut_inside', 'long_shot'].includes(rawWingInstr)
    ? rawWingInstr
    : 'high_cross';
  const wingLsSkill = safeWinger?.skills?.longShots || 0;
  if (wingAction !== 'long_shot' && wingLsSkill >= 8 && Math.random() < (wingLsSkill >= 9 ? 0.22 : 0.14)) {
    wingAction = 'long_shot';
  }
  const oppFbTight = safeOppFb?.instruction === 'tight_mark_winger' ? 1 : (safeOppFb?.instruction === 'aggressive_press' ? -1 : 0);
  const oppFbTack = safeOppFb?.instruction === 'aggressive_press' ? 1 : (safeOppFb?.instruction === 'tight_mark_winger' ? -1 : 0);
  const flankArea = formatPitchArea(actionZone, isHomeAtt);

  // B1. WINGER LONG SHOT (requires clean 2 vs 0 to score from distance!)
  if (wingAction === 'long_shot') {
    const boxDef = resolveBoxDefenseHelper(defRoster, 'standard');
    const lsDuel = resolveOpposed2SkillD12({
      attSkill1: safeWinger.skills.longShots,
      attSkill2: safeWinger.skills.decisions,
      defSkill1: safeOppFb.skills.marking,
      defSkill2: boxDef.gkHand,
      attMod: flankNum.attBonus + attMentalityMod + step2SkillBonus,
      defMod: flankNum.defBonus + defMentalityMod + oppFbTight + defTacklingMod
    });
    const isGoal = lsDuel.isCleanAttWin;
    const shotClass = isGoal ? { outcome: 'goal', isOnTarget: true, grantsCorner: false } : classifyNonGoalShot(lsDuel, false, true);
    const lsLog = isGoal
      ? {
        text: pickLine([
          `${midEventMin}' 🚀 GOAL! Cutting in from ${flankArea}, ${safeWinger.name} (${attTeamName}) curls a stunner past ${boxDef.gk?.name || 'the keeper'}!`,
          `${midEventMin}' 🚀 GOAL! Audacious effort from ${safeWinger.name} (${attTeamName}) — bent right into the far corner!`,
          `${midEventMin}' 🚀 GOAL! ${safeWinger.name} (${attTeamName}) lets fly from ${flankArea} and beats ${boxDef.gk?.name || 'the keeper'} all ends up!`
        ]),
        type: 'goal'
      }
      : buildMissOrSaveLog(midEventMin, safeWinger.name, safeOppFb.name, boxDef.gk?.name, shotClass.outcome, shotClass.grantsCorner, `from ${flankArea}`);

    steps.push({
      phase: 'WING LONG SHOT (D12)',
      rollSystem: 'd12_2skill',
      d12Breakdown: buildD12Breakdown(lsDuel, 'LSh', 'Dec', 'Mark', 'Hand'),
      zone: actionZone,
      attacker: safeWinger.name,
      attackerPlayer: safeWinger,
      attackerSlotId: safeWinger.slotId || null,
      attackerPos: safeWinger.effectivePos,
      attackerSkillName: 'LSh+Dec',
      attackerSkill: safeWinger.skills.longShots,
      attackerBonus: flankNum.attBonus + attMentalityMod + step2SkillBonus,
      attackerDie: lsDuel.attDie1,
      attackerTotal: lsDuel.attSuccesses,
      defender: `${safeOppFb.name} + ${boxDef.gk?.name || 'GK'}`,
      defenderPlayer: safeOppFb,
      defenderSlotId: safeOppFb.slotId || null,
      defenderPos: 'FB+GK',
      defenderSkillName: 'Mark+Hand',
      defenderSkill: safeOppFb.skills.marking,
      defenderBonus: flankNum.defBonus + defMentalityMod + oppFbTight + defTacklingMod,
      defenderDie: lsDuel.defDie,
      defenderTotal: lsDuel.defSuccesses,
      diff: lsDuel.diff,
      requiredDiff: 2,
      success: isGoal,
      stepLog: lsLog,
      summary: `${isGoal ? '🚀 GOAL!' : '🧤 SAVE!'} ${safeWinger.name} (${fmt2SkillRoll('LSh', lsDuel.attTarget1, lsDuel.attDie1, lsDuel.attHit1, 'Dec', lsDuel.attTarget2, lsDuel.attDie2, lsDuel.attHit2, lsDuel.attSuccesses)}) vs FB+GK (${fmt2SkillRoll('Mark', lsDuel.defTarget1, lsDuel.defDie1, lsDuel.defHit1, 'Hand', lsDuel.defTarget2, lsDuel.defDie2, lsDuel.defHit2, lsDuel.defSuccesses)})`
    });
    logs.push(lsLog);

    return baseReturn({
      minutesElapsed: 2,
      nextAttacker: defendingSide,
      isGoal,
      isShot: true,
      isOnTarget: shotClass.isOnTarget,
      shotOutcome: shotClass.outcome,
      cornerAwarded: shotClass.grantsCorner,
      scorer: isGoal ? safeWinger : null,
      assister: isGoal && midPasser?.name !== safeWinger.name ? midPasser : null
    });
  }

  // B2. WINGER DRIBBLE / CUT INSIDE (Dribbling + Acceleration vs Fullback Tackling + Acceleration!)
  if (wingAction === 'dribble' || wingAction === 'cut_inside') {
    const isCutInside = wingAction === 'cut_inside';
    const wingDuel = resolveOpposed2SkillD12({
      attSkill1: safeWinger.skills.dribbling,
      attSkill2: safeWinger.skills.acceleration,
      defSkill1: safeOppFb.skills.tackling,
      defSkill2: safeOppFb.skills.acceleration,
      attMod: flankNum.attBonus + attMentalityMod + step2SkillBonus,
      defMod: flankNum.defBonus + defMentalityMod + oppFbTack + defTacklingMod
    });

    const isTieRecycle = wingDuel.isTie && recycleCount < 2;
    const recyclePick = isTieRecycle ? pickHoldTargetHelper(attRoster, isHomeAtt ? 'b2' : 'c2', safeWinger, isHomeAtt) : null;

    const dribLog = wingDuel.attWon
      ? {
        text: isCutInside
          ? pickLine([
            `${midEventMin}' ⚡ ${safeWinger.name} (${attTeamName}) bursts inside off ${flankArea} past ${safeOppFb.name} straight into the box!`,
            `${midEventMin}' ⚡ Razor-sharp inverted run! ${safeWinger.name} (${attTeamName}) leaves ${safeOppFb.name} behind and drives at goal!`,
            `${midEventMin}' ⚡ ${safeWinger.name} (${attTeamName}) cuts sharply inside away from ${safeOppFb.name} into a prime shooting position!`
          ])
          : pickLine([
            `${midEventMin}' 🔥 Electric pace! ${safeWinger.name} (${attTeamName}) skins ${safeOppFb.name} down ${flankArea} and goes 1-on-1 with the keeper!`,
            `${midEventMin}' 🔥 ${safeWinger.name} (${attTeamName}) leaves ${safeOppFb.name} trailing in his wake and bears down on goal!`,
            `${midEventMin}' 🔥 Unstoppable acceleration from ${safeWinger.name} (${attTeamName}) past ${safeOppFb.name} into the penalty area!`
          ]),
        type: 'chance'
      }
      : (isTieRecycle && recyclePick
        ? {
          text: pickLine([
            `${midEventMin}' 🔄 ${safeOppFb.name} matches ${safeWinger.name}'s pace in ${flankArea} — ${safeWinger.name} checks back and recycles to ${recyclePick.player.name}.`,
            `${midEventMin}' 🔄 Even 1v1 battle on the flank; ${safeWinger.name} protects the ball and lays it inside to ${recyclePick.player.name}.`,
            `${midEventMin}' 🔄 ${safeOppFb.name} ushers ${safeWinger.name} away from the byline, forcing a reset back to ${recyclePick.player.name}.`
          ]),
          type: 'info'
        }
        : {
          text: pickLine([
            `${midEventMin}' ${safeOppFb.name} (${defTeamName}) wins a crisp 1-on-1 tackle against ${safeWinger.name} in ${flankArea}!`,
            `${midEventMin}' Strong defending! ${safeOppFb.name} (${defTeamName}) stays on his feet and strips ${safeWinger.name} out wide!`,
            `${midEventMin}' No way past — ${safeOppFb.name} (${defTeamName}) shuts the door on ${safeWinger.name} and reclaims possession!`
          ]),
          type: 'info'
        });

    steps.push({
      phase: isCutInside ? 'WINGER CUT INSIDE (D12)' : 'WING DRIBBLE 1v1 (D12)',
      rollSystem: 'd12_2skill',
      d12Breakdown: buildD12Breakdown(wingDuel, 'Drib', 'Acc', 'Tack', 'Acc'),
      zone: actionZone,
      attacker: safeWinger.name,
      attackerPlayer: safeWinger,
      attackerSlotId: safeWinger.slotId || null,
      attackerPos: safeWinger.effectivePos,
      attackerSkillName: 'Drib+Acc',
      attackerSkill: safeWinger.skills.dribbling,
      attackerBonus: flankNum.attBonus + attMentalityMod + step2SkillBonus,
      attackerDie: wingDuel.attDie1,
      attackerTotal: wingDuel.attSuccesses,
      defender: safeOppFb.name,
      defenderPlayer: safeOppFb,
      defenderSlotId: safeOppFb.slotId || null,
      defenderPos: safeOppFb.effectivePos,
      defenderSkillName: 'Tack+Acc',
      defenderSkill: safeOppFb.skills.tackling,
      defenderBonus: flankNum.defBonus + defMentalityMod + oppFbTack + defTacklingMod,
      defenderDie: wingDuel.defDie,
      defenderTotal: wingDuel.defSuccesses,
      diff: wingDuel.diff,
      requiredDiff: 1,
      success: wingDuel.attWon,
      stepLog: dribLog,
      summary: `${safeWinger.name} (${fmt2SkillRoll('Drib', wingDuel.attTarget1, wingDuel.attDie1, wingDuel.attHit1, 'Acc', wingDuel.attTarget2, wingDuel.attDie2, wingDuel.attHit2, wingDuel.attSuccesses)}) vs ${safeOppFb.name} (${fmt2SkillRoll('Tack', wingDuel.defTarget1, wingDuel.defDie1, wingDuel.defHit1, 'Acc', wingDuel.defTarget2, wingDuel.defDie2, wingDuel.defHit2, wingDuel.defSuccesses)})`
    });
    logs.push(dribLog);

    if (isTieRecycle && recyclePick) {
      return baseReturn({
        minutesElapsed: 2,
        nextAttacker: attackingSide,
        holdPossession: true,
        isHoldPossession: true,
        nextRecycleState: { side: attackingSide, zone: recyclePick.zone, player: recyclePick.player, count: recycleCount + 1 }
      });
    }

    if (!wingDuel.attWon) {
      return baseReturn({ minutesElapsed: 2, nextAttacker: defendingSide });
    }

    // Step 3: Winger finishes! Pure 1v1 vs GK on dribble (Handling + Decisions), or vs DC Marking + GK Handling on cut_inside
    zonePath.push(boxZone);
    const boxDef = resolveBoxDefenseHelper(defRoster, 'standard');
    const is1v1Gk = !isCutInside;
    const finDuel = resolveOpposed2SkillD12({
      attSkill1: safeWinger.skills.finishing,
      attSkill2: safeWinger.skills.decisions,
      defSkill1: is1v1Gk ? boxDef.gkHand : boxDef.dcSkillVal,
      defSkill2: is1v1Gk ? (boxDef.gk?.skills?.decisions ?? 5) : boxDef.gkHand,
      attMod: attMentalityMod + (is1v1Gk ? 0 : boxNum.attBonus),
      defMod: defMentalityMod + (is1v1Gk ? 0 : boxDef.dcInstrBonus + defTacklingMod + boxNum.defBonus)
    });
    const isGoal = finDuel.attWon;
    const shotClass = isGoal ? { outcome: 'goal', isOnTarget: true, grantsCorner: false } : classifyNonGoalShot(finDuel, is1v1Gk);
    const finLog = isGoal
      ? {
        text: pickLine([
          `${finishEventMin}' ⚽ GOAL! ${safeWinger.name} (${attTeamName}) keeps his cool and slots past ${boxDef.gk?.name || 'the keeper'}!`,
          `${finishEventMin}' ⚽ GOAL! Brilliant wing play capped off by ${safeWinger.name} (${attTeamName}) firing into the far corner!`,
          `${finishEventMin}' ⚽ GOAL! ${safeWinger.name} (${attTeamName}) cuts in and beats ${boxDef.gk?.name || 'the keeper'} with a ruthless finish!`
        ]),
        type: 'goal'
      }
      : buildMissOrSaveLog(finishEventMin, safeWinger.name, boxDef.dc?.name, boxDef.gk?.name, shotClass.outcome, shotClass.grantsCorner, 'from inside the area');

    steps.push({
      phase: is1v1Gk ? '1v1 vs GK FINISH (D12)' : 'CUT-INSIDE FINISH (D12)',
      rollSystem: 'd12_2skill',
      d12Breakdown: buildD12Breakdown(finDuel, 'Fin', 'Dec', is1v1Gk ? 'Hand' : boxDef.dcSkillLabel, is1v1Gk ? 'Dec' : 'Hand'),
      zone: boxZone,
      attacker: safeWinger.name,
      attackerPlayer: safeWinger,
      attackerSlotId: safeWinger.slotId || null,
      attackerPos: safeWinger.effectivePos,
      attackerSkillName: 'Fin+Dec',
      attackerSkill: safeWinger.skills.finishing,
      attackerBonus: attMentalityMod + (is1v1Gk ? 0 : boxNum.attBonus),
      attackerDie: finDuel.attDie1,
      attackerTotal: finDuel.attSuccesses,
      defender: is1v1Gk ? (boxDef.gk?.name || 'GK') : `${boxDef.dc?.name || 'DC'} + ${boxDef.gk?.name || 'GK'}`,
      defenderPlayer: is1v1Gk ? boxDef.gk : boxDef.dc,
      defenderSlotId: (is1v1Gk ? boxDef.gk?.slotId : boxDef.dc?.slotId) || null,
      defenderPos: is1v1Gk ? 'GK' : 'DC+GK',
      defenderSkillName: is1v1Gk ? 'Hand+Dec' : `${boxDef.dcSkillLabel}+Hand`,
      defenderSkill: is1v1Gk ? boxDef.gkHand : boxDef.dcSkillVal,
      defenderBonus: defMentalityMod + (is1v1Gk ? 0 : boxDef.dcInstrBonus + defTacklingMod + boxNum.defBonus),
      defenderDie: finDuel.defDie,
      defenderTotal: finDuel.defSuccesses,
      diff: finDuel.diff,
      requiredDiff: 1,
      success: isGoal,
      stepLog: finLog,
      summary: `${isGoal ? '⚽ GOAL!' : '🧤 SAVE!'} ${safeWinger.name} (${fmt2SkillRoll('Fin', finDuel.attTarget1, finDuel.attDie1, finDuel.attHit1, 'Dec', finDuel.attTarget2, finDuel.attDie2, finDuel.attHit2, finDuel.attSuccesses)}) vs ${is1v1Gk ? 'GK' : 'DC+GK'} (${fmt2SkillRoll(is1v1Gk ? 'Hand' : boxDef.dcSkillLabel, finDuel.defTarget1, finDuel.defDie1, finDuel.defHit1, is1v1Gk ? 'Dec' : 'Hand', finDuel.defTarget2, finDuel.defDie2, finDuel.defHit2, finDuel.defSuccesses)})`
    });
    logs.push(finLog);

    return baseReturn({
      minutesElapsed: 3,
      nextAttacker: defendingSide,
      isGoal,
      isShot: true,
      isOnTarget: shotClass.isOnTarget,
      shotOutcome: shotClass.outcome,
      cornerAwarded: shotClass.grantsCorner,
      scorer: isGoal ? safeWinger : null,
      assister: isGoal && midPasser?.name !== safeWinger.name ? midPasser : null
    });
  }

  // B3. WINGER THROUGH-BALL or CROSS (Through-Ball is pure 0/0 and requires clean 2 vs 0 for +2 bonus!)
  const isWingThroughBall = wingAction === 'through_ball';
  const isLowCross = wingAction === 'low_cross';
  const deliveryDuel = resolveOpposed2SkillD12({
    attSkill1: isWingThroughBall ? safeWinger.skills.passing : safeWinger.skills.crossing,
    attSkill2: safeWinger.skills.creativity,
    defSkill1: safeOppFb.skills.marking,
    defSkill2: safeOppFb.skills.decisions,
    attMod: flankNum.attBonus + attMentalityMod + step2SkillBonus + (isWingThroughBall ? 0 : STEP2_PASS_CROSS_ATT_INITIATIVE),
    defMod: flankNum.defBonus + defMentalityMod + oppFbTight + defTacklingMod + (isWingThroughBall ? 0 : STEP2_PASS_CROSS_DEF_INTERCEPT_MOD)
  });

  const deliverySucceeded = isWingThroughBall ? deliveryDuel.isCleanAttWin : deliveryDuel.attWon;
  const isTieRecycle = isWingThroughBall
    ? (deliveryDuel.diff === 1 && recycleCount < 2)
    : (deliveryDuel.isTie && recycleCount < 2);
  const recyclePick = isTieRecycle ? pickHoldTargetHelper(attRoster, isHomeAtt ? 'b2' : 'c2', safeWinger, isHomeAtt) : null;

  const delivLog = deliverySucceeded
    ? {
      text: isWingThroughBall
        ? pickLine([
          `${midEventMin}' 🗡️ ${safeWinger.name} (${attTeamName}) curls a diagonal through-ball off ${flankArea} right behind ${safeOppFb.name}!`,
          `${midEventMin}' 🗡️ Superb vision from ${safeWinger.name} (${attTeamName}), sliding a killer ball inside from ${flankArea}!`,
          `${midEventMin}' 🗡️ ${safeWinger.name} (${attTeamName}) splits the defence from ${flankArea} with a piercing pass!`
        ])
        : (isLowCross
          ? pickLine([
            `${midEventMin}' ${safeWinger.name} (${attTeamName}) whips a dangerous low cutback across the six-yard box past ${safeOppFb.name}!`,
            `${midEventMin}' Sharp driven cross from ${safeWinger.name} (${attTeamName}) in ${flankArea}, skimming across the face of goal!`,
            `${midEventMin}' ${safeWinger.name} (${attTeamName}) fires a fizzing low delivery into the danger zone!`
          ])
          : pickLine([
            `${midEventMin}' ${safeWinger.name} (${attTeamName}) floats a pinpoint high cross from ${flankArea} into the penalty area!`,
            `${midEventMin}' Hanging delivery from ${safeWinger.name} (${attTeamName}), arching over ${safeOppFb.name} toward the far post!`,
            `${midEventMin}' ${safeWinger.name} (${attTeamName}) bends an inviting aerial cross right into the mixer!`
          ])),
      type: 'chance'
    }
    : (isTieRecycle && recyclePick
      ? {
        text: pickLine([
          `${midEventMin}' 🔄 ${safeOppFb.name} closes down the crossing angle in ${flankArea} — ${safeWinger.name} keeps possession and lays it back to ${recyclePick.player.name}.`,
          `${midEventMin}' 🔄 Tight wide duel! ${safeWinger.name} holds the ball up and recycles to ${recyclePick.player.name}.`,
          `${midEventMin}' 🔄 No space to deliver from ${flankArea}, so ${safeWinger.name} resets the attack through ${recyclePick.player.name}.`
        ]),
        type: 'info'
      }
      : {
        text: pickLine([
          `${midEventMin}' ${safeOppFb.name} (${defTeamName}) blocks ${safeWinger.name}'s delivery from ${flankArea} and clears!`,
          `${midEventMin}' Well read by ${safeOppFb.name} (${defTeamName}), cutting out ${safeWinger.name}'s ball from ${flankArea}!`,
          `${midEventMin}' ${safeWinger.name}'s delivery from ${flankArea} is snuffed out cleanly by ${safeOppFb.name} (${defTeamName}).`
        ]),
        type: 'info'
      });

  steps.push({
    phase: isWingThroughBall ? 'WING THROUGH-BALL (D12)' : (isLowCross ? 'LOW CROSS (D12)' : 'HIGH CROSS (D12)'),
    rollSystem: 'd12_2skill',
    d12Breakdown: buildD12Breakdown(deliveryDuel, isWingThroughBall ? 'Pass' : 'Cross', 'Cre', 'Mark', 'Dec'),
    zone: actionZone,
    attacker: safeWinger.name,
    attackerPlayer: safeWinger,
    attackerSlotId: safeWinger.slotId || null,
    attackerPos: safeWinger.effectivePos,
    attackerSkillName: isWingThroughBall ? 'Pass+Cre' : 'Cross+Cre',
    attackerSkill: isWingThroughBall ? safeWinger.skills.passing : safeWinger.skills.crossing,
    attackerBonus: flankNum.attBonus + attMentalityMod + step2SkillBonus,
    attackerDie: deliveryDuel.attDie1,
    attackerTotal: deliveryDuel.attSuccesses,
    defender: safeOppFb.name,
    defenderPlayer: safeOppFb,
    defenderSlotId: safeOppFb.slotId || null,
    defenderPos: safeOppFb.effectivePos,
    defenderSkillName: 'Mark+Dec',
    defenderSkill: safeOppFb.skills.marking,
    defenderBonus: flankNum.defBonus + defMentalityMod + oppFbTight + defTacklingMod,
    defenderDie: deliveryDuel.defDie,
    defenderTotal: deliveryDuel.defSuccesses,
    diff: deliveryDuel.diff,
    requiredDiff: isWingThroughBall ? 2 : 1,
    success: deliverySucceeded,
    holdPossession: isTieRecycle,
    stepLog: delivLog,
    summary: `${safeWinger.name} (${fmt2SkillRoll(isWingThroughBall ? 'Pass' : 'Cross', deliveryDuel.attTarget1, deliveryDuel.attDie1, deliveryDuel.attHit1, 'Cre', deliveryDuel.attTarget2, deliveryDuel.attDie2, deliveryDuel.attHit2, deliveryDuel.attSuccesses)}) vs ${safeOppFb.name} (${fmt2SkillRoll('Mark', deliveryDuel.defTarget1, deliveryDuel.defDie1, deliveryDuel.defHit1, 'Dec', deliveryDuel.defTarget2, deliveryDuel.defDie2, deliveryDuel.defHit2, deliveryDuel.defSuccesses)})`
  });
  logs.push(delivLog);

  if (isTieRecycle && recyclePick) {
    return baseReturn({
      minutesElapsed: 2,
      nextAttacker: attackingSide,
      holdPossession: true,
      isHoldPossession: true,
      nextRecycleState: { side: attackingSide, zone: recyclePick.zone, player: recyclePick.player, count: recycleCount + 1 }
    });
  }

  if (!deliverySucceeded) {
    return baseReturn({ minutesElapsed: 2, nextAttacker: defendingSide });
  }

  // Step 3: Striker finishes the Cross or Wing Through-Ball!
  zonePath.push(boxZone);
  const strikerPool = attRoster.strikers.filter(p => p.name !== safeWinger.name);
  const striker = pickRandom(strikerPool.length > 0 ? strikerPool : attRoster.strikers) || safeWinger;
  const finishMode = isWingThroughBall ? 'through_ball' : (isLowCross ? 'low_cross' : 'high_cross');
  const boxDefMode = isWingThroughBall || isLowCross ? 'low_cross' : 'high_cross';
  const boxDef = resolveBoxDefenseHelper(defRoster, boxDefMode);
  const finProfile = getStrikerD12FinishProfile(striker, finishMode);
  const tbBonus = isWingThroughBall ? 2 : 0;

  const finDuel = resolveOpposed2SkillD12({
    attSkill1: finProfile.skill1,
    attSkill2: finProfile.skill2,
    defSkill1: boxDef.dcSkillVal,
    defSkill2: boxDef.gkHand,
    attMod: attMentalityMod + tbBonus + finProfile.instrBonus + boxNum.attBonus,
    defMod: defMentalityMod + boxDef.dcInstrBonus + defTacklingMod + boxNum.defBonus
  });
  const isGoal = finDuel.attWon;
  const shotClass = isGoal ? { outcome: 'goal', isOnTarget: true, grantsCorner: false } : classifyNonGoalShot(finDuel, false);
  const finLog = isGoal
    ? {
      text: isWingThroughBall
        ? pickLine([
          `${finishEventMin}' ⚽ GOAL! ${striker.name} sprints onto ${safeWinger.name}'s diagonal through-ball and fires cleanly past ${boxDef.gk?.name || 'the keeper'}!`,
          `${finishEventMin}' ⚽ GOAL! ${striker.name} times his run onto ${safeWinger.name}'s sweeping pass and drills it into the net!`,
          `${finishEventMin}' ⚽ GOAL! Deadly wide-to-central move — ${striker.name} meets ${safeWinger.name}'s through-ball and beats ${boxDef.gk?.name || 'the keeper'}!`
        ])
        : (isLowCross
          ? pickLine([
            `${finishEventMin}' ⚽ GOAL! ${safeWinger.name}'s low whipped cross finds ${striker.name} in space, who sweeps a clinical finish past ${boxDef.gk?.name || 'the keeper'}!`,
            `${finishEventMin}' ⚽ GOAL! Poacher's instinct! ${striker.name} darts ahead of ${boxDef.dc?.name || 'the defender'} to turn home ${safeWinger.name}'s low cutback!`,
            `${finishEventMin}' ⚽ GOAL! ${striker.name} meets ${safeWinger.name}'s driven cross first-time and rifles it past ${boxDef.gk?.name || 'the keeper'}!`
          ])
          : pickLine([
            `${finishEventMin}' ⚽ GOAL! Pinpoint high cross from ${safeWinger.name} finds ${striker.name}, who towers above ${boxDef.dc?.name || 'the defender'} to power a header past ${boxDef.gk?.name || 'the keeper'}!`,
            `${finishEventMin}' ⚽ GOAL! Towering leap from ${striker.name}! He rises highest onto ${safeWinger.name}'s cross and nods it cleanly into the net!`,
            `${finishEventMin}' ⚽ GOAL! Unstoppable header by ${striker.name}, glancing ${safeWinger.name}'s hanging cross beyond ${boxDef.gk?.name || 'the keeper'}!`
          ])),
      type: 'goal'
    }
    : buildMissOrSaveLog(finishEventMin, striker.name, boxDef.dc?.name, boxDef.gk?.name, shotClass.outcome, shotClass.grantsCorner, isLowCross || isWingThroughBall ? 'in the box' : 'with a header');

  steps.push({
    phase: isWingThroughBall ? 'THROUGH-BALL FINISH (D12)' : (isLowCross ? 'LOW CROSS FINISH (D12)' : 'HEADER FINISH (D12)'),
    rollSystem: 'd12_2skill',
    d12Breakdown: buildD12Breakdown(finDuel, finProfile.name1, finProfile.name2, boxDef.dcSkillLabel, 'Hand'),
    zone: boxZone,
    attacker: striker.name,
    attackerPlayer: striker,
    attackerSlotId: striker.slotId || null,
    attackerPos: striker.effectivePos,
    attackerSkillName: finProfile.skillLabel,
    attackerSkill: finProfile.skill1,
    attackerBonus: attMentalityMod + tbBonus + finProfile.instrBonus + boxNum.attBonus,
    attackerDie: finDuel.attDie1,
    attackerTotal: finDuel.attSuccesses,
    defender: `${boxDef.dc?.name || 'DC'} + ${boxDef.gk?.name || 'GK'}`,
    defenderPlayer: boxDef.dc || null,
    defenderSlotId: boxDef.dc?.slotId || null,
    defenderPos: 'DC+GK',
    defenderSkillName: `${boxDef.dcSkillLabel}+Hand`,
    defenderSkill: boxDef.dcSkillVal,
    defenderBonus: defMentalityMod + boxDef.dcInstrBonus + defTacklingMod + boxNum.defBonus,
    defenderDie: finDuel.defDie1,
    defenderTotal: finDuel.defSuccesses,
    diff: finDuel.diff,
    requiredDiff: 1,
    success: isGoal,
    stepLog: finLog,
    summary: `${isGoal ? '⚽ GOAL!' : '🧤 SAVE!'} ${striker.name} (${fmt2SkillRoll(finProfile.name1, finDuel.attTarget1, finDuel.attDie1, finDuel.attHit1, finProfile.name2, finDuel.attTarget2, finDuel.attDie2, finDuel.attHit2, finDuel.attSuccesses)}) vs ${boxDef.dc?.name || 'DC'}+${boxDef.gk?.name || 'GK'} (${fmt2SkillRoll(boxDef.dcSkillLabel, finDuel.defTarget1, finDuel.defDie1, finDuel.defHit1, 'Hand', finDuel.defTarget2, finDuel.defDie2, finDuel.defHit2, finDuel.defSuccesses)})`
  });
  logs.push(finLog);

  return baseReturn({
    minutesElapsed: 3,
    nextAttacker: defendingSide,
    isGoal,
    isShot: true,
    isOnTarget: shotClass.isOnTarget,
    shotOutcome: shotClass.outcome,
    cornerAwarded: shotClass.grantsCorner,
    scorer: isGoal ? striker : null,
    assister: isGoal && safeWinger.name !== striker.name ? safeWinger : null
  });
}
