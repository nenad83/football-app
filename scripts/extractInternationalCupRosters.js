/**
 * ==============================================================================
 * INTERNATIONAL CUP AUTHENTIC ROSTER EXTRACTOR (1-10 Skills)
 * ==============================================================================
 * Extracts authentic 23-man national team squads directly from CM 01/02
 * database archives (F:/Igri/CM Data/YYYY.zip) for all World Cup, Euro, and
 * Copa America tournaments in src/data/cups/.
 *
 * 3-Tier Authentic Pipeline:
 *  - Tier 1: Direct extraction from F:/Igri/CM Data/<cupYear>.zip (all players
 *            of that nationality in the full CM database, with real CA & 1-10 skills).
 *  - Tier 2: If a nation has < 23 players in <cupYear>, supplements with real
 *            CM players of that nationality from adjacent seasons (year+1 / year-1).
 *  - Tier 3: Optional curated historical name+position lists in
 *            scripts/data/internationalCupFallbacks.json with peer-calibrated
 *            1-10 skills sampled from real same-position CM players of similar rating.
 *
 * USAGE:
 *   node scripts/extractInternationalCupRosters.js --cup ita90
 *   node scripts/extractInternationalCupRosters.js --cup ita90,fra98
 *   node scripts/extractInternationalCupRosters.js --all
 *   node scripts/extractInternationalCupRosters.js --cup ita90 --dry-run
 * ==============================================================================
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const CUPS_SRC_DIR = path.join(ROOT_DIR, 'src', 'data', 'cups');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'data', 'cups', 'rosters');
const CM_DATA_BASE = 'F:/Igri/CM Data';
const CM_CACHE_BASE = path.join(ROOT_DIR, 'node_modules', '.cm_cache');
const OFFICIAL_SQUADS_DIR = path.join(ROOT_DIR, 'scripts', 'data', 'officialCupSquads');
const FALLBACK_NAMES_PATH = path.join(ROOT_DIR, 'scripts', 'data', 'internationalCupFallbacks.json');

// ---------------------------------------------------------------------------
// 1. CLI ARGS
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
function getArg(flag, defaultValue = null) {
  const idx = args.indexOf(flag);
  return (idx !== -1 && idx + 1 < args.length) ? args[idx + 1] : defaultValue;
}
const hasFlag = (flag) => args.includes(flag);

const cupArg = getArg('--cup', null);
const runAll = hasFlag('--all');
const isDryRun = hasFlag('--dry-run');

if (!cupArg && !runAll) {
  console.log(`
INTERNATIONAL CUP ROSTER EXTRACTOR
Usage:
  node scripts/extractInternationalCupRosters.js --cup ita90
  node scripts/extractInternationalCupRosters.js --cup ita90,fra98
  node scripts/extractInternationalCupRosters.js --all
  node scripts/extractInternationalCupRosters.js --cup ita90 --dry-run
`);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// 2. CUP DISCOVERY & YEAR RESOLUTION
// ---------------------------------------------------------------------------
function resolveCupYear(cupId) {
  const m = String(cupId || '').match(/(\d{2,4})$/);
  if (!m) return 1998;
  const num = parseInt(m[1], 10);
  if (num >= 1900) return num;
  return num >= 70 ? 1900 + num : 2000 + num;
}

function discoverAllCups() {
  const list = [];
  for (const sub of ['wc', 'ec', 'cam']) {
    const dir = path.join(CUPS_SRC_DIR, sub);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.json')) continue;
      const cupId = f.replace(/\.json$/i, '');
      list.push({
        cupId,
        type: sub,
        year: resolveCupYear(cupId),
        filePath: path.join(dir, f)
      });
    }
  }
  return list.sort((a, b) => a.year - b.year || a.cupId.localeCompare(b.cupId));
}

// ---------------------------------------------------------------------------
// 3. HISTORICAL NATION ALIASES (Cup Team Name -> CM nation.dat names)
// ---------------------------------------------------------------------------
function normalizeKey(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function getNationAliasesForCupTeam(teamName, cupYear) {
  const norm = normalizeKey(teamName);
  const aliases = new Set([norm]);

  const map = {
    westgermany: ['germany', 'westgermany'],
    germany: ['germany', 'westgermany'],
    netherlands: ['holland', 'netherlands'],
    holland: ['holland', 'netherlands'],
    unitedstates: ['usa', 'unitedstates'],
    usa: ['usa', 'unitedstates'],
    repofireland: ['ireland', 'republicofireland', 'repofireland', 'eire'],
    republicofireland: ['ireland', 'republicofireland', 'repofireland', 'eire'],
    ireland: ['ireland', 'republicofireland', 'repofireland', 'eire'],
    southkorea: ['southkorea', 'korearepublic', 'korea'],
    korearepublic: ['southkorea', 'korearepublic', 'korea'],
    northkorea: ['northkorea', 'koreadpr'],
    ivorycoast: ['ivorycoast', 'cotedivoire'],
    cotedivoire: ['ivorycoast', 'cotedivoire'],
    unitedarabemirates: ['uae', 'unitedarabemirates'],
    uae: ['uae', 'unitedarabemirates'],
    bosniaherzegovina: ['bosnia', 'bosniaherzegovina', 'bosniaandherzegovina'],
    bosniaandherzegovina: ['bosnia', 'bosniaherzegovina', 'bosniaandherzegovina'],
    trinidadtobago: ['trinidadtobago', 'trinidadandtobago'],
    trinidadandtobago: ['trinidadtobago', 'trinidadandtobago'],
    czechia: ['czechrepublic', 'czechia'],
    czechrepublic: ['czechrepublic', 'czechia'],
    czechoslovakia: ['czechoslovakia', 'czechrepublic', 'slovakia'],
    sovietunion: ['ussr', 'sovietunion', 'russia', 'ukraine', 'belarus', 'georgia', 'lithuania', 'armenia', 'uzbekistan', 'latvia'],
    cis: ['ussr', 'sovietunion', 'russia', 'ukraine', 'belarus', 'georgia'],
    serbiamontenegro: ['serbiamontenegro', 'serbiaandmontenegro', 'yugoslavia', 'serbia', 'montenegro'],
    serbiaandmontenegro: ['serbiamontenegro', 'serbiaandmontenegro', 'yugoslavia', 'serbia', 'montenegro'],
    fryugoslavia: ['yugoslavia', 'serbia', 'montenegro', 'serbiamontenegro'],
    turkiye: ['turkey', 'turkiye'],
    turkey: ['turkey', 'turkiye'],
    northmacedonia: ['macedonia', 'fyrmacedonia', 'northmacedonia'],
    chinapr: ['china', 'chinapr'],
    china: ['china', 'chinapr'],
    drcongo: ['drcongo', 'congodr', 'zaire'],
    zaire: ['zaire', 'drcongo', 'congodr'],
    iriran: ['iran', 'iriran'],
    iran: ['iran', 'iriran'],
    saudiarabia: ['saudiarabia', 'ksa'],
    northernireland: ['northernireland', 'nireland']
  };

  if (norm === 'yugoslavia') {
    if (cupYear <= 1991) {
      ['yugoslavia', 'serbia', 'croatia', 'bosnia', 'bosniaherzegovina', 'slovenia', 'macedonia', 'montenegro'].forEach((a) => aliases.add(a));
    } else {
      ['yugoslavia', 'serbia', 'montenegro', 'serbiamontenegro'].forEach((a) => aliases.add(a));
    }
  } else if (map[norm]) {
    map[norm].forEach((a) => aliases.add(a));
  }

  return Array.from(aliases);
}

// ---------------------------------------------------------------------------
// 4. CM 01/02 BINARY PARSER (reusing verified extractCMSquads10 offsets)
// ---------------------------------------------------------------------------
function getGeneralPosition(pos) {
  if (!pos) return 'MF';
  const p = pos.trim().toUpperCase();
  if (p === 'GK' || p === 'GOALKEEPER') return 'GK';
  if (['DF', 'DEFENDER', 'CB', 'LB', 'RB', 'SW', 'DL', 'DR', 'DC', 'LWB', 'RWB'].includes(p)) return 'DF';
  if (['MF', 'MIDFIELDER', 'CM', 'DM', 'AM', 'LM', 'RM', 'DMC', 'AMC', 'MC', 'ML', 'MR', 'AML', 'AMR'].includes(p)) return 'MF';
  if (['FW', 'FORWARD', 'ST', 'CF', 'SC', 'LW', 'RW', 'LF', 'RF', 'STRIKER', 'WINGER'].includes(p)) return 'FW';
  return 'MF';
}

function getRating10(currentAbility) {
  const ca = parseInt(currentAbility, 10) || 50;
  if (ca >= 170) return 10;
  if (ca >= 155) return 9;
  if (ca >= 140) return 8;
  if (ca >= 125) return 7;
  if (ca >= 110) return 6;
  if (ca >= 95) return 5;
  if (ca >= 80) return 4;
  if (ca >= 65) return 3;
  if (ca >= 50) return 2;
  return 1;
}

function findDatDir(dir, depth = 3) {
  if (!fs.existsSync(dir)) return null;
  if (fs.existsSync(path.join(dir, 'staff.dat')) && fs.existsSync(path.join(dir, 'nation.dat'))) {
    return dir;
  }
  if (depth <= 0) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const found = findDatDir(path.join(dir, entry.name), depth - 1);
      if (found) return found;
    }
  }
  return null;
}

function ensureCMSeasonExtracted(seasonYear) {
  const yrStr = String(seasonYear);
  const cacheDir = path.join(CM_CACHE_BASE, yrStr);
  let datDir = findDatDir(cacheDir, 3);
  if (datDir) return datDir;

  // Check unzipped folder directly in CM_DATA_BASE
  const directDir = findDatDir(path.join(CM_DATA_BASE, yrStr), 2);
  if (directDir) return directDir;

  const zipPath = path.join(CM_DATA_BASE, `${yrStr}.zip`);
  if (!fs.existsSync(zipPath)) return null;

  console.log(`   📦 Extracting ${yrStr}.zip into cache...`);
  fs.mkdirSync(cacheDir, { recursive: true });
  execSync(`powershell -Command "Expand-Archive -Path '${zipPath}' -DestinationPath '${cacheDir}' -Force"`, { stdio: 'pipe' });
  return findDatDir(cacheDir, 3);
}

const loadedSeasonCache = new Map();

function loadSeasonPlayersByNation(cmYear, targetCupYear) {
  const cacheKey = `${cmYear}_${targetCupYear}`;
  if (loadedSeasonCache.has(cacheKey)) return loadedSeasonCache.get(cacheKey);

  const cmDir = ensureCMSeasonExtracted(cmYear);
  if (!cmDir) return null;

  const t0 = Date.now();
  const fnBuf = fs.readFileSync(path.join(cmDir, 'first_names.dat'));
  const snBuf = fs.readFileSync(path.join(cmDir, 'second_names.dat'));
  const cnBuf = fs.readFileSync(path.join(cmDir, 'common_names.dat'));
  const clubBuf = fs.readFileSync(path.join(cmDir, 'club.dat'));
  const staffBuf = fs.readFileSync(path.join(cmDir, 'staff.dat'));
  const idxBuf = fs.readFileSync(path.join(cmDir, 'index.dat'));
  const natBuf = fs.readFileSync(path.join(cmDir, 'nation.dat'));

  const readStringTable = (buf, id) => {
    if (id <= 0) return '';
    const off = id * 60;
    if (off + 60 > buf.length) return '';
    let end = off;
    while (end < off + 60 && buf[end] !== 0) end++;
    return buf.toString('latin1', off, end).trim();
  };

  const NAT_REC_LEN = 290;
  const nationById = new Map();
  const numNations = Math.floor(natBuf.length / NAT_REC_LEN);
  for (let i = 0; i < numNations; i++) {
    const off = i * NAT_REC_LEN;
    let end = off + 4;
    while (end < off + 4 + 52 && natBuf[end] !== 0) end++;
    const name = natBuf.toString('latin1', off + 4, end).trim();
    if (name) nationById.set(i, name);
  }

  const CLUB_REC_LEN = 581;
  const numClubs = Math.floor(clubBuf.length / CLUB_REC_LEN);
  const clubShortById = new Map();
  for (let i = 0; i < numClubs; i++) {
    const off = i * CLUB_REC_LEN;
    const id = clubBuf.readInt32LE(off);
    const shortName = clubBuf.slice(off + 56, off + 86).toString('latin1').replace(/\0.*$/, '').trim();
    if (shortName) clubShortById.set(id, shortName);
  }

  let STAFF_REC_LEN = 110;
  if (staffBuf.length >= 157 * 2 && staffBuf.readInt32LE(157) === 1) STAFF_REC_LEN = 157;
  else if (staffBuf.length >= 110 * 2 && staffBuf.readInt32LE(110) === 1) STAFF_REC_LEN = 110;

  const indexEntries = Math.floor(idxBuf.length / 67);
  let staffCount = 0;
  let playerCount = 0;
  for (let i = 0; i < indexEntries; i++) {
    const off = i * 67;
    const name = idxBuf.slice(off + 8, off + 50).toString('latin1').replace(/\0.*$/, '').trim();
    const count = idxBuf.readInt32LE(off + 63);
    if (name === 'staff.dat') {
      if (!staffCount) staffCount = count;
      else if (!playerCount && count > 50000) playerCount = count;
    }
  }
  if (!staffCount) staffCount = Math.floor(staffBuf.length / (STAFF_REC_LEN + 70));
  if (!playerCount) playerCount = 140000;

  const PLAYER_REC_LEN = 70;
  const staffBlockBytes = staffCount * STAFF_REC_LEN;
  let playerBlockOffset = -1;
  for (let cand = staffBlockBytes; cand < staffBuf.length - 1000; cand += 1) {
    if (
      staffBuf.readInt32LE(cand) === 0 &&
      staffBuf.readInt32LE(cand + PLAYER_REC_LEN) === 1 &&
      staffBuf.readInt32LE(cand + PLAYER_REC_LEN * 2) === 2 &&
      staffBuf.readInt32LE(cand + PLAYER_REC_LEN * 3) === 3
    ) {
      playerBlockOffset = cand;
      break;
    }
  }
  if (playerBlockOffset === -1) {
    playerBlockOffset = (STAFF_REC_LEN === 157) ? 28613922 : 21058266;
  }

  const playerPtrOffset = (STAFF_REC_LEN === 157) ? 0x91 : 0x61;
  const playersByNatNorm = new Map();
  const allPlayers = [];
  const ageShift = targetCupYear - cmYear;

  for (let i = 0; i < staffCount; i++) {
    const sOff = i * STAFF_REC_LEN;
    if (sOff + STAFF_REC_LEN > staffBuf.length) break;

    const playerPtr = staffBuf.readInt32LE(sOff + playerPtrOffset);
    if (playerPtr < 0 || playerPtr >= playerCount) continue;

    const pOffset = playerBlockOffset + playerPtr * 70;
    if (pOffset + 70 > staffBuf.length) continue;

    const natId = staffBuf.readInt32LE(sOff + 0x1A);
    const natName = nationById.get(natId);
    if (!natName) continue;

    const currentAbility = staffBuf.readInt16LE(pOffset + 0x05);
    if (currentAbility <= 0) continue;

    const fnId = staffBuf.readInt32LE(sOff + 0x04);
    const snId = staffBuf.readInt32LE(sOff + 0x08);
    const cnId = staffBuf.readInt32LE(sOff + 0x0C);
    const common = readStringTable(cnBuf, cnId);
    const fn = readStringTable(fnBuf, fnId);
    const sn = readStringTable(snBuf, snId);
    const fullNameStr = `${fn} ${sn}`.trim();
    const name = common || fullNameStr;
    if (!name || name.length < 2) continue;

    const birthYear = staffBuf.readInt16LE(sOff + 0x12);
    const refYear = cmYear > 2001 ? 2001 : cmYear;
    const rawAge = birthYear > 1900 ? (refYear - birthYear) + ageShift : -1;
    if (rawAge > 0 && (rawAge < 17 || rawAge > 41)) continue;
    const age = (rawAge >= 17 && rawAge <= 41) ? rawAge : 25;

    // Positions
    const isGK = staffBuf.readInt8(pOffset + 0x0F) >= 15;
    const isDF = staffBuf.readInt8(pOffset + 0x11) >= 15;
    const isDM = staffBuf.readInt8(pOffset + 0x12) >= 15;
    const isMF = staffBuf.readInt8(pOffset + 0x13) >= 15;
    const isAM = staffBuf.readInt8(pOffset + 0x14) >= 15;
    const isFW = staffBuf.readInt8(pOffset + 0x15) >= 15;
    const right = staffBuf.readInt8(pOffset + 0x17) >= 14;
    const left = staffBuf.readInt8(pOffset + 0x18) >= 14;
    const centre = staffBuf.readInt8(pOffset + 0x19) >= 14;

    const positions = [];
    if (isGK) positions.push('GK');
    if (isDF) {
      if (centre) positions.push('DC');
      if (left) positions.push('DL');
      if (right) positions.push('DR');
      if (!centre && !left && !right) positions.push('DC');
    }
    if (isDM) positions.push('DMC');
    if (isMF) {
      if (centre) positions.push('MC');
      if (left) positions.push('ML');
      if (right) positions.push('MR');
      if (!centre && !left && !right) positions.push('MC');
    }
    if (isAM) {
      if (centre) positions.push('AMC');
      if (left) positions.push('AML');
      if (right) positions.push('AMR');
      if (!centre && !left && !right) positions.push('AMC');
    }
    if (isFW) {
      if (centre) positions.push('ST', 'CF');
      if (left) positions.push('LW');
      if (right) positions.push('RW');
      if (!centre && !left && !right) positions.push('ST');
    }

    const uniquePositions = Array.from(new Set(positions));
    if (uniquePositions.length === 0) uniquePositions.push('MC');

    const primaryPos = uniquePositions[0];
    const dept = getGeneralPosition(primaryPos);
    const rating = getRating10(currentAbility);

    const scaleCM20To10 = (rawVal, fallback10) => {
      if (rawVal >= 1 && rawVal <= 20) return Math.max(1, Math.min(10, Math.round(rawVal / 2)));
      return Math.max(1, Math.min(10, Math.round(fallback10)));
    };

    const rawAcceleration = staffBuf.readUInt8(pOffset + 27 + 0);
    const rawCrossing     = staffBuf.readUInt8(pOffset + 27 + 8);
    const rawDecisions    = staffBuf.readUInt8(pOffset + 27 + 9);
    const rawDribbling    = staffBuf.readUInt8(pOffset + 27 + 11);
    const rawFinishing    = staffBuf.readUInt8(pOffset + 27 + 12);
    const rawHandling     = staffBuf.readUInt8(pOffset + 27 + 15);
    const rawHeading      = staffBuf.readUInt8(pOffset + 27 + 16);
    const rawLongShots    = staffBuf.readUInt8(pOffset + 27 + 22);
    const rawMarking      = staffBuf.readUInt8(pOffset + 27 + 23);
    const rawPassing      = staffBuf.readUInt8(pOffset + 27 + 28);
    const rawTackling     = staffBuf.readUInt8(pOffset + 27 + 35);
    const rawCreativity   = staffBuf.readUInt8(pOffset + 27 + 40);

    const isWide = ['ML', 'MR', 'AML', 'AMR', 'DL', 'DR', 'LW', 'RW'].includes(primaryPos);
    const skills = {
      passing:      scaleCM20To10(rawPassing,      dept === 'MF' ? rating : (dept === 'GK' ? Math.max(2, rating - 3) : Math.max(3, rating - 1))),
      marking:      scaleCM20To10(rawMarking,      dept === 'DF' ? rating : (primaryPos === 'DMC' ? rating : (dept === 'MF' ? Math.max(3, rating - 2) : Math.max(1, rating - 4)))),
      tackling:     scaleCM20To10(rawTackling,     dept === 'DF' ? rating : (primaryPos === 'DMC' ? rating : (dept === 'MF' ? Math.max(3, rating - 1) : Math.max(1, rating - 4)))),
      dribbling:    scaleCM20To10(rawDribbling,    (dept === 'FW' || isWide || primaryPos === 'AMC') ? rating : (dept === 'MF' ? Math.max(3, rating - 1) : Math.max(2, rating - 3))),
      crossing:     scaleCM20To10(rawCrossing,     isWide ? rating : (dept === 'MF' || dept === 'FW' ? Math.max(3, rating - 2) : Math.max(2, rating - 3))),
      heading:      scaleCM20To10(rawHeading,      (primaryPos === 'DC' || primaryPos === 'ST' || primaryPos === 'CF') ? rating : Math.max(3, rating - 2)),
      finishing:    scaleCM20To10(rawFinishing,    dept === 'FW' ? rating : (primaryPos === 'AMC' ? Math.max(4, rating - 1) : (dept === 'MF' ? Math.max(3, rating - 2) : Math.max(1, rating - 4)))),
      longShots:    scaleCM20To10(rawLongShots,    (primaryPos === 'AMC' || primaryPos === 'MC' || dept === 'FW') ? Math.max(4, rating - 1) : Math.max(2, rating - 3)),
      acceleration: scaleCM20To10(rawAcceleration, (dept === 'FW' || isWide) ? rating : (dept === 'GK' ? Math.max(2, rating - 3) : Math.max(3, rating - 1))),
      decisions:    scaleCM20To10(rawDecisions,    Math.max(3, rating - (dept === 'GK' ? 1 : 0))),
      creativity:   scaleCM20To10(rawCreativity,   (primaryPos === 'AMC' || primaryPos === 'MC' || isWide) ? rating : (dept === 'FW' ? Math.max(3, rating - 1) : Math.max(2, rating - 3))),
      handling:     scaleCM20To10(rawHandling,     dept === 'GK' ? rating : 1)
    };

    const rawLeftFoot  = staffBuf.readUInt8(pOffset + 27 + 21);
    const rawRightFoot = staffBuf.readUInt8(pOffset + 27 + 32);
    let foot;
    if (rawLeftFoot > 0 || rawRightFoot > 0) {
      if (rawLeftFoot >= 15 && rawRightFoot >= 15) foot = 'Either';
      else if (rawLeftFoot >= 15) foot = 'Left';
      else if (rawRightFoot >= 15) foot = 'Right';
      else if (rawLeftFoot > rawRightFoot) foot = 'Left';
      else if (rawRightFoot > rawLeftFoot) foot = 'Right';
    }

    const ownClubId = staffBuf.readInt32LE(sOff + 0x39);
    const clubName = clubShortById.get(ownClubId) || undefined;

    const playerObj = {
      name,
      ...(fullNameStr && fullNameStr !== name ? { fullName: fullNameStr } : {}),
      position: primaryPos,
      positions: uniquePositions,
      rating,
      skills,
      age,
      nationality: natName,
      ...(foot ? { foot } : {}),
      ...(clubName ? { club: clubName } : {}),
      currentAbility
    };

    const natNorm = normalizeKey(natName);
    if (!playersByNatNorm.has(natNorm)) playersByNatNorm.set(natNorm, []);
    playersByNatNorm.get(natNorm).push(playerObj);
    allPlayers.push(playerObj);
  }

  console.log(`   ⚡ Parsed CM ${cmYear} DB: ${allPlayers.length} players across ${playersByNatNorm.size} nations (${((Date.now() - t0) / 1000).toFixed(2)}s)`);
  const result = { playersByNatNorm, allPlayers };
  loadedSeasonCache.set(cacheKey, result);
  return result;
}

// ---------------------------------------------------------------------------
// 5. BALANCED 23-MAN NATIONAL TEAM SELECTION & PEER-CALIBRATED FALLBACKS
// ---------------------------------------------------------------------------
function selectNationalSquad23(candidates) {
  // Prefer players actively attached to a club when enough candidates exist
  const withClub = candidates.filter((p) => Boolean(p.club));
  const poolToUse = withClub.length >= 26 ? withClub : candidates;
  const sorted = [...poolToUse].sort((a, b) => (b.currentAbility || 0) - (a.currentAbility || 0));
  const squad = [];
  const used = new Set();

  const add = (p) => {
    if (!p) return false;
    const key = normalizeKey(p.name);
    if (used.has(key)) return false;
    used.add(key);
    squad.push(p);
    return true;
  };

  const gks = sorted.filter((p) => p.position === 'GK');
  const dcs = sorted.filter((p) => p.position === 'DC' || p.position === 'SW');
  const dls = sorted.filter((p) => p.position === 'DL' || (p.positions || []).includes('DL'));
  const drs = sorted.filter((p) => p.position === 'DR' || (p.positions || []).includes('DR'));
  const defs = sorted.filter((p) => getGeneralPosition(p.position) === 'DF');
  const mids = sorted.filter((p) => getGeneralPosition(p.position) === 'MF');
  const fws = sorted.filter((p) => getGeneralPosition(p.position) === 'FW');

  // 3 GKs
  gks.slice(0, 3).forEach(add);

  // Positional defense core: 2 DL, 2 DR, 4 DC (up to 8 DEF)
  dls.slice(0, 2).forEach(add);
  drs.slice(0, 2).forEach(add);
  dcs.slice(0, 4).forEach(add);
  for (const d of defs) {
    if (squad.filter((x) => getGeneralPosition(x.position) === 'DF').length >= 8) break;
    add(d);
  }

  // 8 MIDs
  let midCount = 0;
  for (const m of mids) {
    if (midCount >= 8) break;
    if (add(m)) midCount++;
  }

  // 4 FWs
  let fwCount = 0;
  for (const f of fws) {
    if (fwCount >= 4) break;
    if (add(f)) fwCount++;
  }

  // Fill remaining slots up to 23 with best available outfielders
  for (const p of sorted) {
    if (squad.length >= 23) break;
    if (p.position === 'GK' && squad.filter((x) => x.position === 'GK').length >= 3) continue;
    add(p);
  }

  // Clean internal-only fields if desired, keep currentAbility for UI/engine parity
  return squad.slice(0, 23);
}

/**
 * Generates authentic 1-10 skills for a real historical player (Tier 3 fallback)
 * by sampling real CM players of the exact same position & target rating tier.
 */
function synthesizePeerCalibratedPlayer(entry, teamName, targetRating, peerPool) {
  const pos = entry.position || 'MC';
  const dept = getGeneralPosition(pos);
  const clampedRating = Math.max(2, Math.min(9, Math.round(entry.rating || targetRating)));

  // Find real players in the same position & close rating
  const peers = peerPool.filter(
    (p) => p.position === pos && Math.abs((p.rating || 5) - clampedRating) <= 1
  );
  const fallbackPeers = peers.length > 0
    ? peers
    : peerPool.filter((p) => getGeneralPosition(p.position) === dept && Math.abs((p.rating || 5) - clampedRating) <= 1);

  let skills;
  if (fallbackPeers.length > 0) {
    const sample = fallbackPeers[Math.floor(Math.random() * fallbackPeers.length)];
    skills = { ...sample.skills };
  } else {
    const isWide = ['ML', 'MR', 'AML', 'AMR', 'DL', 'DR', 'LW', 'RW'].includes(pos);
    skills = {
      passing: dept === 'MF' ? clampedRating : Math.max(2, clampedRating - 1),
      marking: dept === 'DF' || pos === 'DMC' ? clampedRating : Math.max(1, clampedRating - 3),
      tackling: dept === 'DF' || pos === 'DMC' ? clampedRating : Math.max(1, clampedRating - 3),
      dribbling: dept === 'FW' || isWide || pos === 'AMC' ? clampedRating : Math.max(2, clampedRating - 2),
      crossing: isWide ? clampedRating : Math.max(2, clampedRating - 2),
      heading: pos === 'DC' || pos === 'ST' ? clampedRating : Math.max(2, clampedRating - 2),
      finishing: dept === 'FW' ? clampedRating : Math.max(1, clampedRating - 3),
      longShots: pos === 'AMC' || dept === 'FW' ? Math.max(3, clampedRating - 1) : Math.max(2, clampedRating - 2),
      acceleration: dept === 'FW' || isWide ? clampedRating : (dept === 'GK' ? Math.max(2, clampedRating - 3) : Math.max(2, clampedRating - 1)),
      decisions: Math.max(3, clampedRating - (dept === 'GK' ? 1 : 0)),
      creativity: pos === 'AMC' || pos === 'MC' || isWide ? clampedRating : (dept === 'FW' ? Math.max(3, clampedRating - 1) : Math.max(2, clampedRating - 3)),
      handling: dept === 'GK' ? clampedRating : 1
    };
  }

  return {
    name: entry.name,
    position: pos,
    positions: entry.positions || [pos],
    rating: clampedRating,
    skills,
    age: entry.age || 25,
    nationality: teamName,
    ...(entry.club ? { club: entry.club } : {}),
    currentAbility: clampedRating * 15 + 35,
    source: 'historical_calibrated'
  };
}

function tokenizeName(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !['de', 'da', 'do', 'dos', 'das', 'del', 'la', 'el', 'van', 'von', 'di', 'le', 'al'].includes(t));
}

function posCompatible(cmPlayer, officialPos) {
  if (!officialPos) return true;
  const g = getGeneralPosition(cmPlayer.position);
  if (g === officialPos) return true;
  if (Array.isArray(cmPlayer.positions) && cmPlayer.positions.some((p) => getGeneralPosition(p) === officialPos)) return true;
  // Wingers / AMCs often listed as MF in FIFA or FW in CM (and vice versa)
  if ((officialPos === 'MF' && g === 'FW') || (officialPos === 'FW' && g === 'MF')) return true;
  return false;
}

function findOfficialPlayerInPool(officialEntry, nationPool, allPlayersIndex, usedKeys) {
  const targetNames = [officialEntry.name, officialEntry.altName].filter(Boolean);
  const targetNorms = targetNames.map(normalizeKey).filter(Boolean);
  const targetTokensList = targetNames.map(tokenizeName).filter((t) => t.length > 0);
  const offPos = officialEntry.pos || null;

  const pickBest = (matches) => {
    const unused = matches.filter((p) => !usedKeys.has(normalizeKey(p.name)));
    if (unused.length === 0) return null;
    const posMatch = unused.filter((p) => posCompatible(p, offPos));
    const list = posMatch.length > 0 ? posMatch : unused;
    return list.sort((a, b) => (b.currentAbility || 0) - (a.currentAbility || 0))[0];
  };

  // Pass 1: Exact normalized match on name or fullName in nationPool
  const exactNation = nationPool.filter((p) => {
    const pNorms = [normalizeKey(p.name), normalizeKey(p.fullName)].filter(Boolean);
    return targetNorms.some((tn) => pNorms.includes(tn));
  });
  const m1 = pickBest(exactNation);
  if (m1) return m1;

  // Pass 2: Token subset match (handles middle names / "Mac Allister" vs "MacAllister" / "Papu Gomez" vs "Alejandro Gomez")
  const tokenMatches = nationPool.filter((p) => {
    const pTokens = new Set([...tokenizeName(p.name), ...tokenizeName(p.fullName)]);
    if (pTokens.size === 0) return false;
    return targetTokensList.some((tTokens) => {
      if (tTokens.length === 1) {
        return pTokens.has(tTokens[0]) && tTokens[0].length >= 4;
      }
      const first = tTokens[0];
      const last = tTokens[tTokens.length - 1];
      const hasLast = pTokens.has(last);
      const hasFirst = pTokens.has(first) || Array.from(pTokens).some((pt) => pt[0] === first[0]);
      return hasLast && hasFirst;
    });
  });
  const m2 = pickBest(tokenMatches);
  if (m2) return m2;

  // Pass 3: Exact surname match + same exact general position (unique or highest CA)
  if (offPos) {
    const surnameMatches = nationPool.filter((p) => {
      if (getGeneralPosition(p.position) !== offPos) return false;
      const pToks = tokenizeName(p.name);
      const pLast = pToks[pToks.length - 1];
      return pLast && pLast.length >= 4 && targetTokensList.some((tToks) => tToks[tToks.length - 1] === pLast);
    });
    const m3 = pickBest(surnameMatches);
    if (m3) return m3;
  }

  // Pass 4: Exact match across ALL players in DB (catches dual-nationals like Jorginho, Deco, Pepe, Camoranesi)
  for (const tn of targetNorms) {
    const globalList = allPlayersIndex.get(tn);
    if (globalList && globalList.length > 0) {
      const m4 = pickBest(globalList);
      if (m4) return m4;
    }
  }

  return null;
}

function findOfficialTeamSquad(officialCupData, teamName, cupYear) {
  if (!officialCupData) return null;
  const aliases = getNationAliasesForCupTeam(teamName, cupYear);
  for (const [k, list] of Object.entries(officialCupData)) {
    if (aliases.includes(normalizeKey(k))) return list;
  }
  return null;
}

function defaultSubPosForOfficial(pos, indexInDept) {
  if (pos === 'GK') return 'GK';
  if (pos === 'DF') return ['DC', 'DL', 'DR', 'DC', 'DC', 'DL', 'DR', 'DC'][indexInDept % 8];
  if (pos === 'MF') return ['MC', 'DMC', 'ML', 'MR', 'AMC', 'MC', 'AML', 'AMR'][indexInDept % 8];
  return ['ST', 'CF', 'ST', 'LW', 'RW'][indexInDept % 5];
}

// ---------------------------------------------------------------------------
// 6. MAIN CUP EXTRACTION
// ---------------------------------------------------------------------------
function extractCup(cupInfo, fallbackCatalog) {
  console.log(`\n==================================================================`);
  console.log(`🏆 Extracting ${cupInfo.cupId.toUpperCase()} (${cupInfo.type.toUpperCase()} ${cupInfo.year})`);
  console.log(`==================================================================`);

  const teams = JSON.parse(fs.readFileSync(cupInfo.filePath, 'utf8'));
  const primaryCmYear = Math.max(1987, Math.min(2026, cupInfo.year));
  const primaryDb = loadSeasonPlayersByNation(primaryCmYear, cupInfo.year);
  if (!primaryDb) {
    console.error(`❌ Could not load CM DB for ${primaryCmYear}`);
    return;
  }

  // Build fast global name index on primaryDb for dual-national fallback matching
  const globalNameIndex = new Map();
  for (const p of primaryDb.allPlayers) {
    for (const k of [normalizeKey(p.name), normalizeKey(p.fullName)]) {
      if (!k) continue;
      if (!globalNameIndex.has(k)) globalNameIndex.set(k, []);
      globalNameIndex.get(k).push(p);
    }
  }

  const officialPath = path.join(OFFICIAL_SQUADS_DIR, `${cupInfo.cupId}.json`);
  const officialCupData = fs.existsSync(officialPath)
    ? JSON.parse(fs.readFileSync(officialPath, 'utf8'))
    : null;
  if (officialCupData) {
    console.log(`   📜 Using official tournament squad lists from ${path.relative(ROOT_DIR, officialPath)}`);
  }

  const output = {};
  const summary = {
    officialMatchedPlayers: 0,
    officialCalibratedPlayers: 0,
    full23: 0,
    tier2Supplemented: 0,
    tier3Needed: []
  };

  for (const team of teams) {
    const aliases = getNationAliasesForCupTeam(team.name, cupInfo.year);
    const bestByKey = new Map();

    const collectFromDb = (db) => {
      if (!db) return;
      for (const a of aliases) {
        const list = db.playersByNatNorm.get(a) || [];
        for (const p of list) {
          const k = `${normalizeKey(p.name)}|${getGeneralPosition(p.position)}`;
          const prev = bestByKey.get(k);
          if (!prev || (p.currentAbility || 0) > (prev.currentAbility || 0)) {
            bestByKey.set(k, p);
          }
        }
      }
    };

    // Tier 1: Primary year DB
    collectFromDb(primaryDb);
    const tier1Count = bestByKey.size;

    const officialList = findOfficialTeamSquad(officialCupData, team.name, cupInfo.year);

    if (officialList && officialList.length >= 11) {
      // Load adjacent CM years so we maximize exact CM matches for every official player
      for (const delta of [1, -1]) {
        const adjYear = primaryCmYear + delta;
        if (adjYear < 1987 || adjYear > 2026) continue;
        collectFromDb(loadSeasonPlayersByNation(adjYear, cupInfo.year));
      }
      const pool = Array.from(bestByKey.values());

      const usedKeys = new Set();
      const deptIdx = { GK: 0, DF: 0, MF: 0, FW: 0 };
      const avgLegacy = ((team.attack || 3) + (team.midfield || 3) + (team.defense || 3)) / 3;
      const targetRating = Math.max(3, Math.min(8, Math.round(avgLegacy * 1.6)));
      const squad = [];

      for (const offPlayer of officialList) {
        const matched = findOfficialPlayerInPool(offPlayer, pool, globalNameIndex, usedKeys);
        if (matched) {
          usedKeys.add(normalizeKey(matched.name));
          squad.push({
            ...matched,
            name: offPlayer.name,
            ...(offPlayer.age ? { age: offPlayer.age } : {}),
            ...(offPlayer.club ? { club: offPlayer.club } : {}),
            ...(offPlayer.squadNumber ? { squadNumber: offPlayer.squadNumber } : {}),
            nationality: team.name
          });
          summary.officialMatchedPlayers++;
        } else {
          const d = offPlayer.pos || 'MF';
          const subPos = defaultSubPosForOfficial(d, deptIdx[d] || 0);
          deptIdx[d] = (deptIdx[d] || 0) + 1;
          const peerPool = pool.length >= 15 ? pool : primaryDb.allPlayers;
          const synth = synthesizePeerCalibratedPlayer(
            {
              name: offPlayer.name,
              position: subPos,
              positions: [subPos],
              age: offPlayer.age || 25,
              club: offPlayer.club
            },
            team.name,
            targetRating,
            peerPool
          );
          if (offPlayer.squadNumber) synth.squadNumber = offPlayer.squadNumber;
          squad.push(synth);
          summary.officialCalibratedPlayers++;
        }
      }

      output[team.name] = squad;
      summary.full23++;
      continue;
    }

    // Fallback (e.g. world26 or cup without official squad file): Tier 1 + Tier 2 CM selection
    if (bestByKey.size < 23) {
      for (const delta of [1, -1, 2, -2]) {
        if (bestByKey.size >= 26) break;
        const adjYear = primaryCmYear + delta;
        if (adjYear < 1987 || adjYear > 2026) continue;
        const adjDb = loadSeasonPlayersByNation(adjYear, cupInfo.year);
        collectFromDb(adjDb);
      }
    }
    const pool = Array.from(bestByKey.values());

    let squad = selectNationalSquad23(pool);

    // Tier 3: Optional curated historical real names + peer-calibrated skills
    const curatedList = fallbackCatalog?.[cupInfo.cupId]?.[team.name] || null;
    if (squad.length < 23 && Array.isArray(curatedList) && curatedList.length > 0) {
      const avgLegacy = ((team.attack || 3) + (team.midfield || 3) + (team.defense || 3)) / 3;
      const targetRating = Math.max(3, Math.min(8, Math.round(avgLegacy * 1.6)));
      const existingNames = new Set(squad.map((p) => normalizeKey(p.name)));
      for (const entry of curatedList) {
        if (squad.length >= 23) break;
        if (existingNames.has(normalizeKey(entry.name))) continue;
        squad.push(synthesizePeerCalibratedPlayer(entry, team.name, targetRating, primaryDb.allPlayers));
        existingNames.add(normalizeKey(entry.name));
      }
    }

    output[team.name] = squad;

    if (squad.length >= 23 && tier1Count >= 23) {
      summary.full23++;
    } else if (squad.length >= 23) {
      summary.tier2Supplemented++;
    } else {
      summary.tier3Needed.push(`${team.name} (${squad.length}/23 real CM players)`);
    }
  }

  console.log(`📊 ${cupInfo.cupId.toUpperCase()} Coverage (${teams.length} teams):`);
  if (officialCupData) {
    const tot = summary.officialMatchedPlayers + summary.officialCalibratedPlayers;
    const pct = tot > 0 ? ((summary.officialMatchedPlayers / tot) * 100).toFixed(1) : '0.0';
    console.log(`   📜 Official Squad Players: ${tot} total | ✅ Direct CM Skill Match: ${summary.officialMatchedPlayers} (${pct}%) | 🎯 Peer-Calibrated: ${summary.officialCalibratedPlayers}`);
  } else {
    console.log(`   ✅ Full 23 from Tier 1 (${primaryCmYear}): ${summary.full23}`);
    console.log(`   🔄 Full 23 with Tier 2 (adjacent years): ${summary.tier2Supplemented}`);
    if (summary.tier3Needed.length > 0) {
      console.log(`   ⚠️ Needs Tier 3 curated historical names (${summary.tier3Needed.length}):`);
      summary.tier3Needed.forEach((line) => console.log(`      - ${line}`));
    }
  }

  if (!isDryRun) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const outPath = path.join(OUT_DIR, `${cupInfo.cupId}.json`);
    fs.writeFileSync(outPath, JSON.stringify(output, null, 2), 'utf8');
    console.log(`   💾 Saved ${outPath} (${(fs.statSync(outPath).size / 1024).toFixed(1)} KB)`);
  }
}

const allCups = discoverAllCups();
const fallbackCatalog = fs.existsSync(FALLBACK_NAMES_PATH)
  ? JSON.parse(fs.readFileSync(FALLBACK_NAMES_PATH, 'utf8'))
  : {};

const selectedCups = runAll
  ? allCups
  : cupArg.split(',').map((s) => s.trim().toLowerCase()).map((id) => allCups.find((c) => c.cupId.toLowerCase() === id)).filter(Boolean);

if (selectedCups.length === 0) {
  console.error(`❌ No matching cups found for: ${cupArg}`);
  process.exit(1);
}

for (const cup of selectedCups) {
  extractCup(cup, fallbackCatalog);
}
