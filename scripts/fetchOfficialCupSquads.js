/**
 * ==============================================================================
 * OFFICIAL HISTORICAL CUP SQUAD FETCHER (Wikipedia MediaWiki API)
 * ==============================================================================
 * Fetches the official tournament 23/26-man squad lists (exact names, positions,
 * shirt numbers, ages, and clubs) from Wikipedia's structured squad pages and
 * saves them to scripts/data/officialCupSquads/<cupId>.json.
 *
 * USAGE:
 *   node scripts/fetchOfficialCupSquads.js --cup qat22,ita90
 *   node scripts/fetchOfficialCupSquads.js --all
 * ==============================================================================
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'scripts', 'data', 'officialCupSquads');

const WIKI_PAGES = {
  // FIFA World Cup
  mex86: '1986_FIFA_World_Cup_squads',
  ita90: '1990_FIFA_World_Cup_squads',
  usa94: '1994_FIFA_World_Cup_squads',
  fra98: '1998_FIFA_World_Cup_squads',
  korjap02: '2002_FIFA_World_Cup_squads',
  ger06: '2006_FIFA_World_Cup_squads',
  rsa10: '2010_FIFA_World_Cup_squads',
  bra14: '2014_FIFA_World_Cup_squads',
  rus18: '2018_FIFA_World_Cup_squads',
  qat22: '2022_FIFA_World_Cup_squads',

  // UEFA Euro
  fra84: 'UEFA_Euro_1984_squads',
  ger88: 'UEFA_Euro_1988_squads',
  swe92: 'UEFA_Euro_1992_squads',
  eng96: 'UEFA_Euro_1996_squads',
  nld00: 'UEFA_Euro_2000_squads',
  por04: 'UEFA_Euro_2004_squads',
  aut08: 'UEFA_Euro_2008_squads',
  polukr12: 'UEFA_Euro_2012_squads',
  fra16: 'UEFA_Euro_2016_squads',
  eur20: 'UEFA_Euro_2020_squads',
  eur24: 'UEFA_Euro_2024_squads',

  // Copa America
  bra89: '1989_Copa_América_squads',
  chi91: '1991_Copa_América_squads',
  ecu93: '1993_Copa_América_squads',
  uru95: '1995_Copa_América_squads',
  bol97: '1997_Copa_América_squads',
  par99: '1999_Copa_América_squads',
  col01: '2001_Copa_América_squads',
  per04: '2004_Copa_América_squads',
  ven07: '2007_Copa_América_squads',
  arg11: '2011_Copa_América_squads',
  chl15: '2015_Copa_América_squads',
  usa16: 'Copa_América_Centenario_squads',
  bra19: '2019_Copa_América_squads',
  bra21: '2021_Copa_América_squads',
  cop24: '2024_Copa_América_squads'
};

const args = process.argv.slice(2);
function getArg(flag, defaultValue = null) {
  const idx = args.indexOf(flag);
  return (idx !== -1 && idx + 1 < args.length) ? args[idx + 1] : defaultValue;
}
const cupArg = getArg('--cup', null);
const runAll = args.includes('--all');

if (!cupArg && !runAll) {
  console.log('Usage: node scripts/fetchOfficialCupSquads.js --cup qat22,ita90  OR  --all');
  process.exit(0);
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'RetroFootballManagerApp/1.0 (local historical squad builder)',
        'Accept': 'application/json'
      }
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchJson(res.headers.location).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
      }
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
  });
}

function cleanWikiText(raw) {
  if (!raw) return '';
  let s = String(raw);
  // Remove HTML comments and refs
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');
  s = s.replace(/<ref[^/>]*\/>/gi, '');
  // Extract display text from {{sortname|First|Last|...}}
  s = s.replace(/\{\{sortname\|([^|{}]+)\|([^|{}]+)(?:\|[^{}]*)?\}\}/gi, '$1 $2');
  // Remove simple templates like {{captain}}, {{c}}, {{note|...}}
  s = s.replace(/\{\{[^{}]*\}\}/g, '');
  // Replace [[Target|Display]] -> Display, [[Target]] -> Target
  s = s.replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '$2');
  s = s.replace(/\[\[([^\]]+)\]\]/g, '$1');
  // Strip bold/italic/parens like (captain)
  s = s.replace(/'''?/g, '');
  s = s.replace(/\((?:captain|c|vice-captain|vc)\)/gi, '');
  s = s.replace(/&nbsp;/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

function extractWikiLinkTarget(raw) {
  if (!raw) return '';
  const m = String(raw).match(/\[\[([^|\]]+)(?:\|[^\]]+)?\]\]/);
  if (!m) return '';
  // Remove disambiguation suffix like "(footballer)" or "(footballer, born 1998)"
  return m[1].replace(/\s*\([^)]*\)\s*$/, '').trim();
}

function parseAgeFromField(raw, cupYear) {
  if (!raw) return null;
  // {{birth date and age2|2022|11|20|1987|6|24}} or {{birth date and age|1987|6|24}}
  const m2 = raw.match(/birth date and age2?\|(\d{4})\|(\d{1,2})\|(\d{1,2})\|(\d{4})/i);
  if (m2) {
    const a = parseInt(m2[1], 10) - parseInt(m2[4], 10);
    if (a >= 16 && a <= 45) return a;
  }
  const m1 = raw.match(/birth date[^|]*\|(\d{4})/i);
  if (m1) {
    const a = cupYear - parseInt(m1[1], 10);
    if (a >= 16 && a <= 45) return a;
  }
  const mYear = raw.match(/\b(19\d{2}|20[0-1]\d)\b/);
  if (mYear) {
    const a = cupYear - parseInt(mYear[1], 10);
    if (a >= 16 && a <= 45) return a;
  }
  return null;
}

/**
 * Splits a MediaWiki template's top-level `|key=val` arguments cleanly,
 * ignoring pipes inside nested `{{...}}` or `[[...]]`.
 */
function parseTemplateParams(body) {
  const params = {};
  let depthCurly = 0;
  let depthSquare = 0;
  let current = '';
  const parts = [];

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    const next = body[i + 1];
    if (ch === '{' && next === '{') { depthCurly++; current += '{{'; i++; continue; }
    if (ch === '}' && next === '}' && depthCurly > 0) { depthCurly--; current += '}}'; i++; continue; }
    if (ch === '[' && next === '[') { depthSquare++; current += '[['; i++; continue; }
    if (ch === ']' && next === ']' && depthSquare > 0) { depthSquare--; current += ']]'; i++; continue; }
    if (ch === '|' && depthCurly === 0 && depthSquare === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current) parts.push(current);

  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx > 0) {
      const k = part.slice(0, eqIdx).trim().toLowerCase();
      const v = part.slice(eqIdx + 1).trim();
      params[k] = v;
    }
  }
  return params;
}

function parseSquadsWikitext(wikitext, cupYear) {
  const squads = {};
  let currentTeam = null;

  // Walk line by line (templates can span multiple lines, so join multi-line {{nat fs ...}} blocks first)
  const lines = wikitext.split(/\r?\n/);
  let inTemplate = false;
  let templateBuf = '';

  const flushTemplate = (tplText) => {
    if (!currentTeam) return;
    const inner = tplText.replace(/^\{\{/, '').replace(/\}\}$/, '');
    const firstPipe = inner.indexOf('|');
    if (firstPipe === -1) return;
    const tplName = inner.slice(0, firstPipe).trim().toLowerCase().replace(/\s+/g, ' ');
    if (!/^nat fs (?:g |o )?player$/.test(tplName)) return;

    const params = parseTemplateParams(inner.slice(firstPipe + 1));
    const rawName = params.name || '';
    const name = cleanWikiText(rawName);
    if (!name || name.length < 2) return;

    const altName = extractWikiLinkTarget(rawName);
    const posRaw = cleanWikiText(params.pos || '').toUpperCase();
    const pos = ['GK', 'DF', 'MF', 'FW'].includes(posRaw)
      ? posRaw
      : (posRaw.includes('GK') ? 'GK' : (posRaw.includes('DF') ? 'DF' : (posRaw.includes('FW') ? 'FW' : 'MF')));
    const noNum = parseInt(cleanWikiText(params.no || ''), 10);
    const age = parseAgeFromField(params.age || '', cupYear);
    const club = cleanWikiText(params.club || '');

    if (!squads[currentTeam]) squads[currentTeam] = [];
    squads[currentTeam].push({
      name,
      ...(altName && altName !== name ? { altName } : {}),
      pos,
      ...(noNum > 0 && noNum < 100 ? { squadNumber: noNum } : {}),
      ...(age ? { age } : {}),
      ...(club ? { club } : {})
    });
  };

  for (const line of lines) {
    // Team heading: === Argentina === or == Argentina ==
    const headingMatch = line.match(/^(={2,4})\s*([^=]+?)\s*\1\s*$/);
    if (headingMatch && !inTemplate) {
      const title = cleanWikiText(headingMatch[2]);
      const lower = title.toLowerCase();
      if (
        !lower.startsWith('group ') &&
        !lower.includes('statistics') &&
        !lower.includes('player representation') &&
        !lower.includes('references') &&
        !lower.includes('external links') &&
        !lower.includes('notes') &&
        !lower.includes('see also') &&
        !lower.includes('coaches') &&
        !lower.includes('age') &&
        !lower.includes('average') &&
        !lower.includes('footnotes')
      ) {
        currentTeam = title;
      }
      continue;
    }

    // Track {{nat fs ... player ...}} templates (single-line or multi-line)
    if (!inTemplate && /\{\{\s*nat fs (?:g |o )?player\b/i.test(line)) {
      const startIdx = line.search(/\{\{\s*nat fs (?:g |o )?player\b/i);
      templateBuf = line.slice(startIdx);
      let opens = (templateBuf.match(/\{\{/g) || []).length;
      let closes = (templateBuf.match(/\}\}/g) || []).length;
      if (opens <= closes) {
        flushTemplate(templateBuf);
        templateBuf = '';
      } else {
        inTemplate = true;
      }
    } else if (inTemplate) {
      templateBuf += ' ' + line;
      let opens = (templateBuf.match(/\{\{/g) || []).length;
      let closes = (templateBuf.match(/\}\}/g) || []).length;
      if (opens <= closes) {
        flushTemplate(templateBuf);
        templateBuf = '';
        inTemplate = false;
      }
    }
  }

  // Keep only sections that actually contain >= 11 players
  const cleaned = {};
  for (const [team, list] of Object.entries(squads)) {
    if (list.length >= 11) {
      cleaned[team] = list;
    }
  }
  return cleaned;
}

function resolveCupYear(cupId) {
  const m = String(cupId || '').match(/(\d{2,4})$/);
  if (!m) return 1998;
  const n = parseInt(m[1], 10);
  return n >= 1900 ? n : (n >= 70 ? 1900 + n : 2000 + n);
}

async function fetchCup(cupId) {
  const pageTitle = WIKI_PAGES[cupId];
  if (!pageTitle) {
    console.warn(`⚠️ No Wikipedia mapping for cupId: ${cupId}`);
    return false;
  }
  const url = `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(pageTitle)}&prop=wikitext&format=json&redirects=1`;
  process.stdout.write(`🌐 Fetching ${cupId} (${pageTitle})... `);
  const json = await fetchJson(url);
  const wikitext = json?.parse?.wikitext?.['*'];
  if (!wikitext) {
    console.log(`❌ No wikitext returned`);
    return false;
  }
  const cupYear = resolveCupYear(cupId);
  const squads = parseSquadsWikitext(wikitext, cupYear);
  const teamCount = Object.keys(squads).length;
  const totalPlayers = Object.values(squads).reduce((s, arr) => s + arr.length, 0);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const outPath = path.join(OUT_DIR, `${cupId}.json`);
  fs.writeFileSync(outPath, JSON.stringify(squads, null, 2), 'utf8');
  console.log(`✅ ${teamCount} teams, ${totalPlayers} players -> ${path.relative(ROOT_DIR, outPath)}`);
  return true;
}

(async () => {
  const targets = runAll
    ? Object.keys(WIKI_PAGES)
    : cupArg.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

  for (const id of targets) {
    try {
      await fetchCup(id);
    } catch (err) {
      console.log(`❌ Error for ${id}: ${err.message}`);
    }
    // Polite delay between Wikipedia API requests
    if (targets.length > 1) {
      await new Promise((r) => setTimeout(r, 350));
    }
  }
})();
