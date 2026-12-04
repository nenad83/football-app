// src/data/neutralVenues.js
// Historical Neutral Venues & Tournament Host Stadiums Registry (1984–2026)
// Covers:
//  - UEFA Champions League / European Cup Finals (1987/88 – 2026/27)
//  - UEFA Cup / Europa League Finals (1987/88 – 2026/27)
//  - UEFA Conference League Finals (2021/22 – 2026/27)
//  - Copa Libertadores & Copa Sudamericana Finals (1988 – 2026)
//  - Domestic Cup Finals (real national stadiums by country & era)
//  - World Cup (1986–2026), Euro Cup (1984–2024), Copa América (1989–2024)

function parseSeasonStartYear(season) {
  if (typeof season === 'number') return season;
  const match = String(season || '').match(/(\d{4})/);
  return match ? parseInt(match[1], 10) : 2004;
}

function hashSeed(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normalizeTeamName(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ============================================================================
// 1. UEFA CHAMPIONS LEAGUE / EUROPEAN CUP FINALS (keyed by season start year)
//    e.g. "2004" = 2004/05 Final (Istanbul, May 2005)
// ============================================================================
export const UCL_FINAL_VENUES = {
  1987: { name: 'Neckarstadion', city: 'Stuttgart', capacity: 68000 },
  1988: { name: 'Camp Nou', city: 'Barcelona', capacity: 97000 },
  1989: { name: 'Praterstadion', city: 'Vienna', capacity: 57500 },
  1990: { name: 'Stadio San Nicola', city: 'Bari', capacity: 56000 },
  1991: { name: 'Wembley Stadium', city: 'London', capacity: 70827 },
  1992: { name: 'Olympiastadion', city: 'Munich', capacity: 64400 },
  1993: { name: 'Olympic Stadium', city: 'Athens', capacity: 70000 },
  1994: { name: 'Ernst-Happel-Stadion', city: 'Vienna', capacity: 49730 },
  1995: { name: 'Stadio Olimpico', city: 'Rome', capacity: 70000 },
  1996: { name: 'Olympiastadion', city: 'Munich', capacity: 59000 },
  1997: { name: 'Amsterdam Arena', city: 'Amsterdam', capacity: 48500 },
  1998: { name: 'Camp Nou', city: 'Barcelona', capacity: 90245 },
  1999: { name: 'Stade de France', city: 'Saint-Denis', capacity: 80000 },
  2000: { name: 'San Siro', city: 'Milan', capacity: 79000 },
  2001: { name: 'Hampden Park', city: 'Glasgow', capacity: 50499 },
  2002: { name: 'Old Trafford', city: 'Manchester', capacity: 63215 },
  2003: { name: 'Arena AufSchalke', city: 'Gelsenkirchen', capacity: 53053 },
  2004: { name: 'Atatürk Olympic Stadium', city: 'Istanbul', capacity: 69000 },
  2005: { name: 'Stade de France', city: 'Saint-Denis', capacity: 79610 },
  2006: { name: 'Olympic Stadium', city: 'Athens', capacity: 63000 },
  2007: { name: 'Luzhniki Stadium', city: 'Moscow', capacity: 67310 },
  2008: { name: 'Stadio Olimpico', city: 'Rome', capacity: 62467 },
  2009: { name: 'Santiago Bernabéu', city: 'Madrid', capacity: 73490 },
  2010: { name: 'Wembley Stadium', city: 'London', capacity: 87695 },
  2011: { name: 'Allianz Arena', city: 'Munich', capacity: 62500 },
  2012: { name: 'Wembley Stadium', city: 'London', capacity: 86298 },
  2013: { name: 'Estádio da Luz', city: 'Lisbon', capacity: 60976 },
  2014: { name: 'Olympiastadion', city: 'Berlin', capacity: 70442 },
  2015: { name: 'San Siro', city: 'Milan', capacity: 71942 },
  2016: { name: 'Principality Stadium', city: 'Cardiff', capacity: 65842 },
  2017: { name: 'NSC Olimpiyskiy', city: 'Kyiv', capacity: 61561 },
  2018: { name: 'Estadio Metropolitano', city: 'Madrid', capacity: 63272 },
  2019: { name: 'Estádio da Luz', city: 'Lisbon', capacity: 64642 },
  2020: { name: 'Estádio do Dragão', city: 'Porto', capacity: 50033 },
  2021: { name: 'Stade de France', city: 'Saint-Denis', capacity: 75000 },
  2022: { name: 'Atatürk Olympic Stadium', city: 'Istanbul', capacity: 71412 },
  2023: { name: 'Wembley Stadium', city: 'London', capacity: 86212 },
  2024: { name: 'Allianz Arena', city: 'Munich', capacity: 64500 },
  2025: { name: 'Puskás Aréna', city: 'Budapest', capacity: 67215 },
  2026: { name: 'Estadio Metropolitano', city: 'Madrid', capacity: 70460 }
};

// ============================================================================
// 2. UEFA CUP / EUROPA LEAGUE FINALS (keyed by season start year)
//    Real single-leg neutral venues from 1997/98 onward; iconic neutral venues
//    provided for earlier single-leg Finals in-game as well.
// ============================================================================
export const UEL_FINAL_VENUES = {
  1987: { name: 'Praterstadion', city: 'Vienna', capacity: 55000 },
  1988: { name: 'De Kuip', city: 'Rotterdam', capacity: 51177 },
  1989: { name: 'Parc des Princes', city: 'Paris', capacity: 47929 },
  1990: { name: 'Olympiastadion', city: 'Munich', capacity: 63000 },
  1991: { name: 'Estadio Vicente Calderón', city: 'Madrid', capacity: 54907 },
  1992: { name: 'Stade Vélodrome', city: 'Marseille', capacity: 55000 },
  1993: { name: 'Heysel Stadium', city: 'Brussels', capacity: 50000 },
  1994: { name: 'Estádio da Luz', city: 'Lisbon', capacity: 60000 },
  1995: { name: 'De Kuip', city: 'Rotterdam', capacity: 51177 },
  1996: { name: 'Parken Stadium', city: 'Copenhagen', capacity: 38065 },
  1997: { name: 'Parc des Princes', city: 'Paris', capacity: 44700 },
  1998: { name: 'Luzhniki Stadium', city: 'Moscow', capacity: 61000 },
  1999: { name: 'Parken Stadium', city: 'Copenhagen', capacity: 38919 },
  2000: { name: 'Westfalenstadion', city: 'Dortmund', capacity: 48050 },
  2001: { name: 'De Kuip', city: 'Rotterdam', capacity: 45611 },
  2002: { name: 'Estadio Olímpico de Sevilla', city: 'Seville', capacity: 52972 },
  2003: { name: 'Ullevi', city: 'Gothenburg', capacity: 39000 },
  2004: { name: 'Estádio José Alvalade', city: 'Lisbon', capacity: 47085 },
  2005: { name: 'Philips Stadion', city: 'Eindhoven', capacity: 33100 },
  2006: { name: 'Hampden Park', city: 'Glasgow', capacity: 47602 },
  2007: { name: 'City of Manchester Stadium', city: 'Manchester', capacity: 43878 },
  2008: { name: 'Şükrü Saracoğlu Stadium', city: 'Istanbul', capacity: 37357 },
  2009: { name: 'Volksparkstadion', city: 'Hamburg', capacity: 49000 },
  2010: { name: 'Aviva Stadium', city: 'Dublin', capacity: 45391 },
  2011: { name: 'Arena Națională', city: 'Bucharest', capacity: 52347 },
  2012: { name: 'Amsterdam Arena', city: 'Amsterdam', capacity: 46163 },
  2013: { name: 'Juventus Stadium', city: 'Turin', capacity: 33120 },
  2014: { name: 'Stadion Narodowy', city: 'Warsaw', capacity: 45000 },
  2015: { name: 'St. Jakob-Park', city: 'Basel', capacity: 34429 },
  2016: { name: 'Friends Arena', city: 'Solna', capacity: 46961 },
  2017: { name: 'Parc Olympique Lyonnais', city: 'Lyon', capacity: 55768 },
  2018: { name: 'Baku Olympic Stadium', city: 'Baku', capacity: 51370 },
  2019: { name: 'RheinEnergieStadion', city: 'Cologne', capacity: 46000 },
  2020: { name: 'Stadion Gdańsk', city: 'Gdańsk', capacity: 41620 },
  2021: { name: 'Ramón Sánchez Pizjuán', city: 'Seville', capacity: 38842 },
  2022: { name: 'Puskás Aréna', city: 'Budapest', capacity: 61476 },
  2023: { name: 'Aviva Stadium', city: 'Dublin', capacity: 47135 },
  2024: { name: 'San Mamés', city: 'Bilbao', capacity: 52000 },
  2025: { name: 'Beşiktaş Park', city: 'Istanbul', capacity: 42590 },
  2026: { name: 'Deutsche Bank Park', city: 'Frankfurt', capacity: 58000 }
};

// ============================================================================
// 3. UEFA CONFERENCE LEAGUE FINALS (2021/22 – 2026/27)
// ============================================================================
export const UECL_FINAL_VENUES = {
  2021: { name: 'Arena Kombëtare', city: 'Tirana', capacity: 19597 },
  2022: { name: 'Fortuna Arena', city: 'Prague', capacity: 17363 },
  2023: { name: 'Agia Sophia Stadium', city: 'Athens', capacity: 26842 },
  2024: { name: 'Wrocław Stadium', city: 'Wrocław', capacity: 42771 },
  2025: { name: 'Red Bull Arena', city: 'Leipzig', capacity: 47069 },
  2026: { name: 'Beşiktaş Park', city: 'Istanbul', capacity: 42590 }
};

// ============================================================================
// 4. CONMEBOL COPA LIBERTADORES & SUDAMERICANA FINALS
//    Exact real neutral venues from 2019 onward + iconic SA venues for earlier
//    single-leg Finals in-game.
// ============================================================================
export const LIBERTADORES_FINAL_VENUES = {
  2019: { name: 'Estadio Monumental', city: 'Lima', capacity: 80093 },
  2020: { name: 'Estádio do Maracanã', city: 'Rio de Janeiro', capacity: 78838 },
  2021: { name: 'Estadio Centenario', city: 'Montevideo', capacity: 60235 },
  2022: { name: 'Estadio Monumental Isidro Romero Carbo', city: 'Guayaquil', capacity: 59283 },
  2023: { name: 'Estádio do Maracanã', city: 'Rio de Janeiro', capacity: 78838 },
  2024: { name: 'Estadio Más Monumental', city: 'Buenos Aires', capacity: 84567 },
  2025: { name: 'Estadio Monumental', city: 'Lima', capacity: 80093 },
  2026: { name: 'Estadio Centenario', city: 'Montevideo', capacity: 60235 }
};

const SA_NEUTRAL_POOL = [
  { name: 'Estadio Centenario', city: 'Montevideo', capacity: 60235 },
  { name: 'Estadio Nacional', city: 'Santiago', capacity: 48665 },
  { name: 'Estadio Defensores del Chaco', city: 'Asunción', capacity: 42354 },
  { name: 'Estadio Monumental', city: 'Lima', capacity: 80093 },
  { name: 'Estadio El Campín', city: 'Bogotá', capacity: 39512 },
  { name: 'Estádio do Maracanã', city: 'Rio de Janeiro', capacity: 78838 }
];

export const SUDAMERICANA_FINAL_VENUES = {
  2019: { name: 'Estadio General Pablo Rojas', city: 'Asunción', capacity: 45000 },
  2020: { name: 'Estadio Mario Alberto Kempes', city: 'Córdoba', capacity: 57000 },
  2021: { name: 'Estadio Centenario', city: 'Montevideo', capacity: 60235 },
  2022: { name: 'Estadio Mario Alberto Kempes', city: 'Córdoba', capacity: 57000 },
  2023: { name: 'Estadio Domingo Burgueño', city: 'Maldonado', capacity: 30152 },
  2024: { name: 'Estadio General Pablo Rojas', city: 'Asunción', capacity: 45000 },
  2025: { name: 'Estadio Ramón Tahuichi Aguilera', city: 'Santa Cruz', capacity: 38000 },
  2026: { name: 'Estadio Metropolitano Roberto Meléndez', city: 'Barranquilla', capacity: 46692 }
};

// ============================================================================
// 5. DOMESTIC CUP FINAL NATIONAL STADIUMS (by country & era)
// ============================================================================
export function getDomesticCupFinalVenue(country, season) {
  const c = String(country || '').toLowerCase();
  const yr = parseSeasonStartYear(season);

  switch (c) {
    case 'england':
      if (yr >= 2000 && yr <= 2005) {
        return { name: 'Millennium Stadium', city: 'Cardiff', capacity: 73931 };
      }
      return { name: 'Wembley Stadium', city: 'London', capacity: yr >= 2006 ? 90000 : 80000 };
    case 'germany':
      return { name: 'Olympiastadion', city: 'Berlin', capacity: 74475 };
    case 'france':
      return yr >= 1997
        ? { name: 'Stade de France', city: 'Saint-Denis', capacity: 80698 }
        : { name: 'Parc des Princes', city: 'Paris', capacity: 48527 };
    case 'italy':
      return { name: 'Stadio Olimpico', city: 'Rome', capacity: 70634 };
    case 'spain':
      return yr >= 2019
        ? { name: 'Estadio de La Cartuja', city: 'Seville', capacity: 57619 }
        : { name: 'Estadio Vicente Calderón', city: 'Madrid', capacity: 54907 };
    case 'netherlands':
      return { name: 'De Kuip', city: 'Rotterdam', capacity: 51177 };
    case 'portugal':
      return { name: 'Estádio Nacional (Jamor)', city: 'Oeiras', capacity: 37593 };
    case 'scotland':
      return { name: 'Hampden Park', city: 'Glasgow', capacity: 51866 };
    case 'belgium':
      return { name: 'King Baudouin Stadium', city: 'Brussels', capacity: 50093 };
    case 'sweden':
      return yr >= 2013
        ? { name: 'Friends Arena', city: 'Solna', capacity: 50000 }
        : { name: 'Råsunda Stadium', city: 'Solna', capacity: 36608 };
    case 'denmark':
      return { name: 'Parken Stadium', city: 'Copenhagen', capacity: 38065 };
    case 'russia':
    case 'ussr':
      return { name: 'Luzhniki Stadium', city: 'Moscow', capacity: 78011 };
    case 'ukraine':
      return { name: 'NSC Olimpiyskiy', city: 'Kyiv', capacity: 70050 };
    case 'serbia':
    case 'yugoslavia':
    case 'fr_yugoslavia':
      return { name: 'Stadion Rajko Mitić', city: 'Belgrade', capacity: 51755 };
    case 'croatia':
      return { name: 'Stadion Maksimir', city: 'Zagreb', capacity: 35123 };
    case 'argentina':
      return { name: 'Estadio Mario Alberto Kempes', city: 'Córdoba', capacity: 57000 };
    case 'brazil':
      return { name: 'Estádio do Maracanã', city: 'Rio de Janeiro', capacity: 78838 };
    case 'colombia':
      return { name: 'Estadio El Campín', city: 'Bogotá', capacity: 39512 };
    case 'mexico':
      return { name: 'Estadio Azteca', city: 'Mexico City', capacity: 87523 };
    case 'usa':
      return { name: 'Audi Field', city: 'Washington, D.C.', capacity: 20000 };
    default:
      return null;
  }
}

// ============================================================================
// 6. INTERNATIONAL TOURNAMENTS (World Cup, Euro Cup, Copa América)
//    Real host nation(s), Final stadium, and authentic tournament host venues.
// ============================================================================
export const INTERNATIONAL_TOURNAMENT_VENUES = {
  // --- WORLD CUPS ---
  mex86: {
    hosts: ['mexico'],
    final: { name: 'Estadio Azteca', city: 'Mexico City', capacity: 114600 },
    venues: [
      { name: 'Estadio Azteca', city: 'Mexico City', capacity: 114600 },
      { name: 'Estadio Jalisco', city: 'Guadalajara', capacity: 66193 },
      { name: 'Estadio Universitario', city: 'Monterrey', capacity: 43780 },
      { name: 'Estadio Cuauhtémoc', city: 'Puebla', capacity: 46416 },
      { name: 'Estadio Olímpico Universitario', city: 'Mexico City', capacity: 72212 }
    ]
  },
  ita90: {
    hosts: ['italy'],
    final: { name: 'Stadio Olimpico', city: 'Rome', capacity: 73603 },
    venues: [
      { name: 'Stadio Olimpico', city: 'Rome', capacity: 73603 },
      { name: 'San Siro', city: 'Milan', capacity: 74559 },
      { name: 'Stadio San Paolo', city: 'Naples', capacity: 74090 },
      { name: 'Stadio delle Alpi', city: 'Turin', capacity: 67411 },
      { name: 'Stadio San Nicola', city: 'Bari', capacity: 56875 }
    ]
  },
  usa94: {
    hosts: ['united states', 'usa'],
    final: { name: 'Rose Bowl', city: 'Pasadena', capacity: 94194 },
    venues: [
      { name: 'Rose Bowl', city: 'Pasadena', capacity: 94194 },
      { name: 'Giants Stadium', city: 'East Rutherford', capacity: 75338 },
      { name: 'Soldier Field', city: 'Chicago', capacity: 63117 },
      { name: 'Cotton Bowl', city: 'Dallas', capacity: 63998 },
      { name: 'Stanford Stadium', city: 'Stanford', capacity: 80906 }
    ]
  },
  fra98: {
    hosts: ['france'],
    final: { name: 'Stade de France', city: 'Saint-Denis', capacity: 80000 },
    venues: [
      { name: 'Stade de France', city: 'Saint-Denis', capacity: 80000 },
      { name: 'Stade Vélodrome', city: 'Marseille', capacity: 60000 },
      { name: 'Parc des Princes', city: 'Paris', capacity: 48275 },
      { name: 'Stade de Gerland', city: 'Lyon', capacity: 41275 },
      { name: 'Stade Félix-Bollaert', city: 'Lens', capacity: 41275 }
    ]
  },
  korjap02: {
    hosts: ['south korea', 'korea republic', 'japan'],
    final: { name: 'International Stadium Yokohama', city: 'Yokohama', capacity: 72327 },
    venues: [
      { name: 'International Stadium Yokohama', city: 'Yokohama', capacity: 72327 },
      { name: 'Seoul World Cup Stadium', city: 'Seoul', capacity: 66704 },
      { name: 'Saitama Stadium 2002', city: 'Saitama', capacity: 63700 },
      { name: 'Daegu Stadium', city: 'Daegu', capacity: 66422 },
      { name: 'Nagai Stadium', city: 'Osaka', capacity: 50000 }
    ]
  },
  ger06: {
    hosts: ['germany'],
    final: { name: 'Olympiastadion', city: 'Berlin', capacity: 72000 },
    venues: [
      { name: 'Olympiastadion', city: 'Berlin', capacity: 72000 },
      { name: 'Allianz Arena', city: 'Munich', capacity: 66000 },
      { name: 'Westfalenstadion', city: 'Dortmund', capacity: 65000 },
      { name: 'Gottlieb-Daimler-Stadion', city: 'Stuttgart', capacity: 52000 },
      { name: 'Arena AufSchalke', city: 'Gelsenkirchen', capacity: 52000 }
    ]
  },
  rsa10: {
    hosts: ['south africa'],
    final: { name: 'Soccer City', city: 'Johannesburg', capacity: 84490 },
    venues: [
      { name: 'Soccer City', city: 'Johannesburg', capacity: 84490 },
      { name: 'Cape Town Stadium', city: 'Cape Town', capacity: 64100 },
      { name: 'Moses Mabhida Stadium', city: 'Durban', capacity: 62760 },
      { name: 'Ellis Park Stadium', city: 'Johannesburg', capacity: 55686 },
      { name: 'Loftus Versfeld Stadium', city: 'Pretoria', capacity: 42858 }
    ]
  },
  bra14: {
    hosts: ['brazil'],
    final: { name: 'Estádio do Maracanã', city: 'Rio de Janeiro', capacity: 74738 },
    venues: [
      { name: 'Estádio do Maracanã', city: 'Rio de Janeiro', capacity: 74738 },
      { name: 'Arena Corinthians', city: 'São Paulo', capacity: 63321 },
      { name: 'Estádio Mineirão', city: 'Belo Horizonte', capacity: 58170 },
      { name: 'Estádio Nacional Mané Garrincha', city: 'Brasília', capacity: 69349 },
      { name: 'Estádio Castelão', city: 'Fortaleza', capacity: 60342 }
    ]
  },
  rus18: {
    hosts: ['russia'],
    final: { name: 'Luzhniki Stadium', city: 'Moscow', capacity: 78011 },
    venues: [
      { name: 'Luzhniki Stadium', city: 'Moscow', capacity: 78011 },
      { name: 'Saint Petersburg Stadium', city: 'Saint Petersburg', capacity: 64468 },
      { name: 'Fisht Olympic Stadium', city: 'Sochi', capacity: 44287 },
      { name: 'Kazan Arena', city: 'Kazan', capacity: 42873 },
      { name: 'Spartak Stadium', city: 'Moscow', capacity: 44190 }
    ]
  },
  qat22: {
    hosts: ['qatar'],
    final: { name: 'Lusail Stadium', city: 'Lusail', capacity: 88966 },
    venues: [
      { name: 'Lusail Stadium', city: 'Lusail', capacity: 88966 },
      { name: 'Al Bayt Stadium', city: 'Al Khor', capacity: 68895 },
      { name: 'Khalifa International Stadium', city: 'Al Rayyan', capacity: 45857 },
      { name: 'Education City Stadium', city: 'Al Rayyan', capacity: 44667 },
      { name: 'Al Janoub Stadium', city: 'Al Wakrah', capacity: 44325 }
    ]
  },
  world26: {
    hosts: ['united states', 'usa', 'mexico', 'canada'],
    final: { name: 'MetLife Stadium', city: 'East Rutherford', capacity: 82500 },
    venues: [
      { name: 'MetLife Stadium', city: 'East Rutherford', capacity: 82500 },
      { name: 'Estadio Azteca', city: 'Mexico City', capacity: 87523 },
      { name: 'SoFi Stadium', city: 'Los Angeles', capacity: 70240 },
      { name: 'AT&T Stadium', city: 'Dallas', capacity: 80000 },
      { name: 'BC Place', city: 'Vancouver', capacity: 54500 },
      { name: 'BMO Field', city: 'Toronto', capacity: 45736 }
    ]
  },

  // --- EURO CUPS ---
  fra84: {
    hosts: ['france'],
    final: { name: 'Parc des Princes', city: 'Paris', capacity: 47368 },
    venues: [
      { name: 'Parc des Princes', city: 'Paris', capacity: 47368 },
      { name: 'Stade Vélodrome', city: 'Marseille', capacity: 55000 },
      { name: 'Stade de Gerland', city: 'Lyon', capacity: 51860 },
      { name: 'Stade Geoffroy-Guichard', city: 'Saint-Étienne', capacity: 48274 }
    ]
  },
  ger88: {
    hosts: ['west germany', 'germany'],
    final: { name: 'Olympiastadion', city: 'Munich', capacity: 72308 },
    venues: [
      { name: 'Olympiastadion', city: 'Munich', capacity: 72308 },
      { name: 'Rheinstadion', city: 'Düsseldorf', capacity: 68400 },
      { name: 'Waldstadion', city: 'Frankfurt', capacity: 61000 },
      { name: 'Volksparkstadion', city: 'Hamburg', capacity: 61200 }
    ]
  },
  swe92: {
    hosts: ['sweden'],
    final: { name: 'Ullevi', city: 'Gothenburg', capacity: 44000 },
    venues: [
      { name: 'Ullevi', city: 'Gothenburg', capacity: 44000 },
      { name: 'Råsunda Stadium', city: 'Solna', capacity: 40000 },
      { name: 'Malmö Stadion', city: 'Malmö', capacity: 30000 },
      { name: 'Idrottsparken', city: 'Norrköping', capacity: 23000 }
    ]
  },
  eng96: {
    hosts: ['england'],
    final: { name: 'Wembley Stadium', city: 'London', capacity: 76567 },
    venues: [
      { name: 'Wembley Stadium', city: 'London', capacity: 76567 },
      { name: 'Old Trafford', city: 'Manchester', capacity: 55000 },
      { name: 'Anfield', city: 'Liverpool', capacity: 42730 },
      { name: 'Villa Park', city: 'Birmingham', capacity: 40310 },
      { name: 'St James\' Park', city: 'Newcastle', capacity: 36649 }
    ]
  },
  nld00: {
    hosts: ['netherlands', 'belgium'],
    final: { name: 'De Kuip', city: 'Rotterdam', capacity: 51177 },
    venues: [
      { name: 'De Kuip', city: 'Rotterdam', capacity: 51177 },
      { name: 'Amsterdam Arena', city: 'Amsterdam', capacity: 52140 },
      { name: 'King Baudouin Stadium', city: 'Brussels', capacity: 50122 },
      { name: 'Philips Stadion', city: 'Eindhoven', capacity: 33500 }
    ]
  },
  por04: {
    hosts: ['portugal'],
    final: { name: 'Estádio da Luz', city: 'Lisbon', capacity: 65647 },
    venues: [
      { name: 'Estádio da Luz', city: 'Lisbon', capacity: 65647 },
      { name: 'Estádio do Dragão', city: 'Porto', capacity: 52000 },
      { name: 'Estádio José Alvalade', city: 'Lisbon', capacity: 52000 },
      { name: 'Estádio Municipal de Braga', city: 'Braga', capacity: 30154 }
    ]
  },
  aut08: {
    hosts: ['austria', 'switzerland'],
    final: { name: 'Ernst-Happel-Stadion', city: 'Vienna', capacity: 51428 },
    venues: [
      { name: 'Ernst-Happel-Stadion', city: 'Vienna', capacity: 51428 },
      { name: 'St. Jakob-Park', city: 'Basel', capacity: 42500 },
      { name: 'Stade de Suisse', city: 'Bern', capacity: 32000 },
      { name: 'Stadion Wals-Siezenheim', city: 'Salzburg', capacity: 31000 }
    ]
  },
  polukr12: {
    hosts: ['poland', 'ukraine'],
    final: { name: 'NSC Olimpiyskiy', city: 'Kyiv', capacity: 64640 },
    venues: [
      { name: 'NSC Olimpiyskiy', city: 'Kyiv', capacity: 64640 },
      { name: 'Stadion Narodowy', city: 'Warsaw', capacity: 56070 },
      { name: 'Donbass Arena', city: 'Donetsk', capacity: 49400 },
      { name: 'PGE Arena', city: 'Gdańsk', capacity: 39150 }
    ]
  },
  fra16: {
    hosts: ['france'],
    final: { name: 'Stade de France', city: 'Saint-Denis', capacity: 80000 },
    venues: [
      { name: 'Stade de France', city: 'Saint-Denis', capacity: 80000 },
      { name: 'Stade Vélodrome', city: 'Marseille', capacity: 67394 },
      { name: 'Parc Olympique Lyonnais', city: 'Lyon', capacity: 59186 },
      { name: 'Parc des Princes', city: 'Paris', capacity: 48712 },
      { name: 'Stade Pierre-Mauroy', city: 'Lille', capacity: 50186 }
    ]
  },
  eur20: {
    hosts: [],
    final: { name: 'Wembley Stadium', city: 'London', capacity: 90000 },
    venues: [
      { name: 'Wembley Stadium', city: 'London', capacity: 90000 },
      { name: 'Stadio Olimpico', city: 'Rome', capacity: 70634 },
      { name: 'Allianz Arena', city: 'Munich', capacity: 70000 },
      { name: 'Johan Cruyff Arena', city: 'Amsterdam', capacity: 54990 },
      { name: 'Puskás Aréna', city: 'Budapest', capacity: 67215 },
      { name: 'Estadio de La Cartuja', city: 'Seville', capacity: 57619 }
    ]
  },
  eur24: {
    hosts: ['germany'],
    final: { name: 'Olympiastadion', city: 'Berlin', capacity: 71000 },
    venues: [
      { name: 'Olympiastadion', city: 'Berlin', capacity: 71000 },
      { name: 'Allianz Arena', city: 'Munich', capacity: 66000 },
      { name: 'BVB Stadion Dortmund', city: 'Dortmund', capacity: 62000 },
      { name: 'Frankfurt Arena', city: 'Frankfurt', capacity: 47000 },
      { name: 'Stuttgart Arena', city: 'Stuttgart', capacity: 51000 }
    ]
  },

  // --- COPA AMÉRICA ---
  bra89: {
    hosts: ['brazil'],
    final: { name: 'Estádio do Maracanã', city: 'Rio de Janeiro', capacity: 132743 },
    venues: [
      { name: 'Estádio do Maracanã', city: 'Rio de Janeiro', capacity: 132743 },
      { name: 'Estádio Fonte Nova', city: 'Salvador', capacity: 60000 },
      { name: 'Estádio Serra Dourada', city: 'Goiânia', capacity: 50000 },
      { name: 'Estádio do Arruda', city: 'Recife', capacity: 60000 }
    ]
  },
  chi91: {
    hosts: ['chile'],
    final: { name: 'Estadio Nacional', city: 'Santiago', capacity: 70000 },
    venues: [
      { name: 'Estadio Nacional', city: 'Santiago', capacity: 70000 },
      { name: 'Estadio Municipal de Concepción', city: 'Concepción', capacity: 35000 },
      { name: 'Estadio Sausalito', city: 'Viña del Mar', capacity: 25000 }
    ]
  },
  ecu93: {
    hosts: ['ecuador'],
    final: { name: 'Estadio Monumental Isidro Romero Carbo', city: 'Guayaquil', capacity: 59932 },
    venues: [
      { name: 'Estadio Monumental Isidro Romero Carbo', city: 'Guayaquil', capacity: 59932 },
      { name: 'Estadio Olímpico Atahualpa', city: 'Quito', capacity: 40948 },
      { name: 'Estadio George Capwell', city: 'Guayaquil', capacity: 25000 }
    ]
  },
  uru95: {
    hosts: ['uruguay'],
    final: { name: 'Estadio Centenario', city: 'Montevideo', capacity: 65235 },
    venues: [
      { name: 'Estadio Centenario', city: 'Montevideo', capacity: 65235 },
      { name: 'Estadio Domingo Burgueño', city: 'Maldonado', capacity: 25000 },
      { name: 'Estadio Parque Artigas', city: 'Paysandú', capacity: 25000 }
    ]
  },
  bol97: {
    hosts: ['bolivia'],
    final: { name: 'Estadio Hernando Siles', city: 'La Paz', capacity: 46000 },
    venues: [
      { name: 'Estadio Hernando Siles', city: 'La Paz', capacity: 46000 },
      { name: 'Estadio Ramón Tahuichi Aguilera', city: 'Santa Cruz', capacity: 38000 },
      { name: 'Estadio Félix Capriles', city: 'Cochabamba', capacity: 32000 }
    ]
  },
  par99: {
    hosts: ['paraguay'],
    final: { name: 'Estadio Defensores del Chaco', city: 'Asunción', capacity: 40759 },
    venues: [
      { name: 'Estadio Defensores del Chaco', city: 'Asunción', capacity: 40759 },
      { name: 'Estadio Feliciano Cáceres', city: 'Luque', capacity: 25000 },
      { name: 'Estadio Antonio Oddone Sarubbi', city: 'Ciudad del Este', capacity: 28000 }
    ]
  },
  col01: {
    hosts: ['colombia'],
    final: { name: 'Estadio El Campín', city: 'Bogotá', capacity: 48600 },
    venues: [
      { name: 'Estadio El Campín', city: 'Bogotá', capacity: 48600 },
      { name: 'Estadio Metropolitano Roberto Meléndez', city: 'Barranquilla', capacity: 60000 },
      { name: 'Estadio Atanasio Girardot', city: 'Medellín', capacity: 52000 },
      { name: 'Estadio Pascual Guerrero', city: 'Cali', capacity: 45625 }
    ]
  },
  per04: {
    hosts: ['peru'],
    final: { name: 'Estadio Nacional', city: 'Lima', capacity: 45574 },
    venues: [
      { name: 'Estadio Nacional', city: 'Lima', capacity: 45574 },
      { name: 'Estadio Monumental de la UNSA', city: 'Arequipa', capacity: 40000 },
      { name: 'Estadio Garcilaso', city: 'Cusco', capacity: 42056 }
    ]
  },
  ven07: {
    hosts: ['venezuela'],
    final: { name: 'Estadio José Pachencho Romero', city: 'Maracaibo', capacity: 40000 },
    venues: [
      { name: 'Estadio José Pachencho Romero', city: 'Maracaibo', capacity: 40000 },
      { name: 'Estadio Polideportivo de Pueblo Nuevo', city: 'San Cristóbal', capacity: 38755 },
      { name: 'Estadio Olímpico de la UCV', city: 'Caracas', capacity: 24900 }
    ]
  },
  arg11: {
    hosts: ['argentina'],
    final: { name: 'Estadio Monumental', city: 'Buenos Aires', capacity: 65921 },
    venues: [
      { name: 'Estadio Monumental', city: 'Buenos Aires', capacity: 65921 },
      { name: 'Estadio Ciudad de La Plata', city: 'La Plata', capacity: 53000 },
      { name: 'Estadio Mario Alberto Kempes', city: 'Córdoba', capacity: 57000 },
      { name: 'Estadio Malvinas Argentinas', city: 'Mendoza', capacity: 40268 }
    ]
  },
  chl15: {
    hosts: ['chile'],
    final: { name: 'Estadio Nacional', city: 'Santiago', capacity: 48665 },
    venues: [
      { name: 'Estadio Nacional', city: 'Santiago', capacity: 48665 },
      { name: 'Estadio Monumental David Arellano', city: 'Santiago', capacity: 47347 },
      { name: 'Estadio Ester Roa', city: 'Concepción', capacity: 30448 },
      { name: 'Estadio Sausalito', city: 'Viña del Mar', capacity: 22340 }
    ]
  },
  usa16: {
    hosts: ['united states', 'usa'],
    final: { name: 'MetLife Stadium', city: 'East Rutherford', capacity: 82566 },
    venues: [
      { name: 'MetLife Stadium', city: 'East Rutherford', capacity: 82566 },
      { name: 'Rose Bowl', city: 'Pasadena', capacity: 92542 },
      { name: 'Soldier Field', city: 'Chicago', capacity: 63500 },
      { name: 'NRG Stadium', city: 'Houston', capacity: 71795 },
      { name: 'Levi\'s Stadium', city: 'Santa Clara', capacity: 68500 }
    ]
  },
  bra19: {
    hosts: ['brazil'],
    final: { name: 'Estádio do Maracanã', city: 'Rio de Janeiro', capacity: 74738 },
    venues: [
      { name: 'Estádio do Maracanã', city: 'Rio de Janeiro', capacity: 74738 },
      { name: 'Estádio do Morumbi', city: 'São Paulo', capacity: 67428 },
      { name: 'Estádio Mineirão', city: 'Belo Horizonte', capacity: 58170 },
      { name: 'Arena do Grêmio', city: 'Porto Alegre', capacity: 55662 }
    ]
  },
  bra21: {
    hosts: ['brazil'],
    final: { name: 'Estádio do Maracanã', city: 'Rio de Janeiro', capacity: 78838 },
    venues: [
      { name: 'Estádio do Maracanã', city: 'Rio de Janeiro', capacity: 78838 },
      { name: 'Estádio Nacional Mané Garrincha', city: 'Brasília', capacity: 69349 },
      { name: 'Estádio Olímpico Nilton Santos', city: 'Rio de Janeiro', capacity: 46931 },
      { name: 'Arena Pantanal', city: 'Cuiabá', capacity: 44097 }
    ]
  },
  cop24: {
    hosts: ['united states', 'usa'],
    final: { name: 'Hard Rock Stadium', city: 'Miami Gardens', capacity: 65326 },
    venues: [
      { name: 'Hard Rock Stadium', city: 'Miami Gardens', capacity: 65326 },
      { name: 'Mercedes-Benz Stadium', city: 'Atlanta', capacity: 71000 },
      { name: 'MetLife Stadium', city: 'East Rutherford', capacity: 82566 },
      { name: 'AT&T Stadium', city: 'Arlington', capacity: 80000 },
      { name: 'SoFi Stadium', city: 'Inglewood', capacity: 70240 }
    ]
  }
};

/**
 * Checks if either national team is a host nation for an international tournament.
 */
export function isHostNationMatch(cupId, homeName, awayName) {
  const tourney = INTERNATIONAL_TOURNAMENT_VENUES[cupId];
  if (!tourney || !Array.isArray(tourney.hosts) || tourney.hosts.length === 0) {
    return { isHostHome: false, isHostAway: false, anyHost: false };
  }
  const hNorm = normalizeTeamName(homeName);
  const aNorm = normalizeTeamName(awayName);
  const isHostHome = tourney.hosts.some((host) => hNorm === host || hNorm.includes(host));
  const isHostAway = tourney.hosts.some((host) => aNorm === host || aNorm.includes(host));
  return { isHostHome, isHostAway, anyHost: isHostHome || isHostAway };
}

/**
 * Resolves the match venue (neutral or club home) for any mode in the game.
 * Returns:
 * {
 *   name: string,
 *   city: string,
 *   capacity: number,
 *   isNeutral: boolean,
 *   badgeLabel: string | null   // e.g. "NEUTRAL VENUE" | "HOST NATION" | null
 * }
 */
export function resolveMatchVenue({
  isLeague = false,
  isEurope = false,
  isTournament = false,
  leagueState = null,
  tournamentState = null,
  homeTeamName = '',
  awayTeamName = '',
  homeStadium = null
}) {
  // 1. INTERNATIONAL TOURNAMENTS (World Cup, Euro Cup, Copa América)
  if (isTournament && tournamentState) {
    const cupId = tournamentState.cupId;
    const stage = tournamentState.stage || 'groups';
    const tourney = INTERNATIONAL_TOURNAMENT_VENUES[cupId];
    if (tourney) {
      let chosen = tourney.final;
      if (stage !== 'final') {
        const pool = tourney.venues && tourney.venues.length > 0 ? tourney.venues : [tourney.final];
        const idx = hashSeed(`${cupId}_${stage}_${tournamentState.currentRound || 1}_${homeTeamName}_${awayTeamName}`) % pool.length;
        chosen = pool[idx];
      }
      const hostInfo = isHostNationMatch(cupId, homeTeamName, awayTeamName);
      return {
        name: chosen.name,
        city: chosen.city,
        capacity: chosen.capacity,
        isNeutral: !hostInfo.anyHost,
        badgeLabel: hostInfo.anyHost ? 'HOST NATION' : 'NEUTRAL VENUE'
      };
    }
    return {
      name: homeStadium?.name || '',
      city: '',
      capacity: homeStadium?.capacity || homeStadium?.seating || 55000,
      isNeutral: true,
      badgeLabel: 'NEUTRAL VENUE'
    };
  }

  // 2. CONTINENTAL CUP FINALS (CL / UEL / UECL / Libertadores / Sudamericana)
  //    Note: CONCACAF Champions Cup Finals stay at the higher-seeded finalist's home stadium!
  if (isEurope && leagueState) {
    const currentEvent = leagueState.calendar ? leagueState.calendar[leagueState.calendarIndex] : null;
    if (currentEvent && currentEvent.stage === 'final') {
      const region = leagueState.region || 'europe';
      if (region !== 'north_america') {
        const yr = parseSeasonStartYear(leagueState.season);
        const comp = leagueState.europeanCup || 'cl';
        let venue = null;

        if (region === 'south_america') {
          if (comp === 'uefa') {
            venue = SUDAMERICANA_FINAL_VENUES[yr] || SA_NEUTRAL_POOL[yr % SA_NEUTRAL_POOL.length];
          } else {
            venue = LIBERTADORES_FINAL_VENUES[yr] || SA_NEUTRAL_POOL[yr % SA_NEUTRAL_POOL.length];
          }
        } else {
          if (comp === 'uecl') {
            venue = UECL_FINAL_VENUES[yr] || UECL_FINAL_VENUES[2025];
          } else if (comp === 'uefa') {
            venue = UEL_FINAL_VENUES[yr] || UEL_FINAL_VENUES[2025];
          } else {
            venue = UCL_FINAL_VENUES[yr] || UCL_FINAL_VENUES[2025];
          }
        }

        if (venue) {
          return {
            name: venue.name,
            city: venue.city,
            capacity: venue.capacity,
            isNeutral: true,
            badgeLabel: 'NEUTRAL VENUE'
          };
        }
      }
    }
  }

  // 3. DOMESTIC CUP FINALS (Real national stadiums like Wembley, Olympiastadion Berlin, Stade de France...)
  if (isLeague && leagueState) {
    const currentEvent = leagueState.calendar ? leagueState.calendar[leagueState.calendarIndex] : null;
    if (
      currentEvent &&
      (currentEvent.type === 'domestic_cup' || currentEvent.isDomesticCup) &&
      currentEvent.stage === 'final'
    ) {
      const cupVenue = getDomesticCupFinalVenue(leagueState.country, leagueState.season);
      if (cupVenue) {
        return {
          name: cupVenue.name,
          city: cupVenue.city,
          capacity: cupVenue.capacity,
          isNeutral: true,
          badgeLabel: 'NEUTRAL VENUE'
        };
      }
    }
  }

  // 4. DEFAULT: Club's own home stadium (League, League Playoffs, CONCACAF Final, 2-leg ties)
  return {
    name: homeStadium?.name || '',
    city: '',
    capacity: homeStadium?.capacity || homeStadium?.seating || 0,
    isNeutral: false,
    badgeLabel: null
  };
}
