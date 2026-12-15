/**
 * Leagues the current-season collector knows about.
 *
 *   id            competition id, used in URLs (/serie-a/) and data-raw/<id>/
 *   name          as shown on the site
 *   article       Wikipedia article for a season, e.g. "2026–27 Serie A" (label is "2026–27")
 *   country       competition's country (display) and the default badge folder for its clubs
 *   badgeFolder   folder under public/badges/
 *   clubs         clubs per season, to sanity-check what the league table gave us
 */
export const LEAGUES = {
  'premier-league': { id: 'premier-league', name: 'Premier League', shortName: 'PL', country: 'England', badgeFolder: 'england', clubs: 20, article: (label) => `${label} Premier League` },
  'la-liga': { id: 'la-liga', name: 'La Liga', shortName: 'LaLiga', country: 'Spain', badgeFolder: 'spain', clubs: 20, article: (label) => `${label} La Liga` },
  'serie-a': { id: 'serie-a', name: 'Serie A', shortName: 'Serie A', country: 'Italy', badgeFolder: 'italy', clubs: 20, article: (label) => `${label} Serie A` },
  bundesliga: { id: 'bundesliga', name: 'Bundesliga', shortName: 'BL', country: 'Germany', badgeFolder: 'germany', clubs: 18, article: (label) => `${label} Bundesliga` },
  'ligue-1': { id: 'ligue-1', name: 'Ligue 1', shortName: 'L1', country: 'France', badgeFolder: 'france', clubs: 18, article: (label) => `${label} Ligue 1` },
};

/**
 * History settings for scripts/collect-history.mjs.
 *
 *   firstSeason    start year of the first season with fixed squad numbers (persistent numbers
 *                  for the whole season, instead of 1–11 for each match's starting line-up)
 *   articles       Wikipedia titles to try for a season's league article, best first
 *   clubsIn        clubs that season, to sanity-check the league table
 *
 * When squad numbers began (researched December 2026):
 *   Premier League 1993–94  The FA, for the 1993–94 FA Premier League (Wikipedia, "Squad number (association football)").
 *   Serie A        1995–96  The FIGC switched Serie A and Serie B to persistent squad numbers in 1995 (same article).
 *   La Liga        1995–96  First-team players numbered 1–25 since 1995–96 (same article).
 *   Bundesliga     1995–96  Fixed numbers for all players brought in with the three-points rule in 1995–96
 *                           (Ottmar Hitzfeld's "60 Jahre Bundesliga" column on bundesliga.com; the DFB's
 *                           Datencenter lists squad numbers from 1995–96).
 *   Ligue 1        1996–97  The LFP's "Noms, numéros, flocages" article on ligue1.com: numbers officially
 *                           assigned to players for a whole season from 1996–97 (then Division 1).
 */
export const HISTORY = {
  'premier-league': { firstSeason: 1993, articles: (label) => [`${label} Premier League`, `${label} FA Premier League`], clubsIn: (y) => (y <= 1994 ? 22 : 20) },
  'serie-a': { firstSeason: 1995, articles: (label) => [`${label} Serie A`], clubsIn: (y) => (y <= 2003 ? 18 : 20) },
  'la-liga': { firstSeason: 1995, articles: (label) => [`${label} La Liga`], clubsIn: (y) => (y <= 1996 ? 22 : 20) },
  bundesliga: { firstSeason: 1995, articles: (label) => [`${label} Bundesliga`], clubsIn: () => 18 },
  'ligue-1': {
    firstSeason: 1996,
    // Division 1 until 2001–02, Ligue 1 from 2002–03.
    articles: (label) => [`${label} Ligue 1`, `${label} French Division 1`, `${label} Division 1`],
    clubsIn: (y) => (y === 1996 ? 20 : y <= 2001 ? 18 : y <= 2022 ? 20 : 18),
  },
};

/**
 * Team ids for clubs whose Wikipedia display name doesn't slug to the id we want (the id matches
 * the badge file name in public/badges/<country>/). Anything not listed uses the slugged name.
 */
export const TEAM_ID_ALIASES = {
  'paris-saint-germain': 'psg',
  'real-betis': 'betis',
  'internazionale': 'inter-milan',
  'inter': 'inter-milan',
  'milan': 'ac-milan',
  'athletic-club': 'athletic-bilbao',
  'deportivo-alaves': 'alaves',
  'atletico': 'atletico-madrid',
  'celta': 'celta-vigo',
  'real-oviedo': 'oviedo',
  'verona': 'hellas-verona',
  'bayern': 'bayern-munich',
  'leverkusen': 'bayer-leverkusen',
  'dortmund': 'borussia-dortmund',
  'gladbach': 'borussia-monchengladbach',
  'monchengladbach': 'borussia-monchengladbach',
  'hamburg': 'hamburger-sv',
  'mainz-05': 'mainz',
  'hoffenheim-1899': 'hoffenheim',
  'olympique-de-marseille': 'marseille',
  'olympique-lyonnais': 'lyon',
  'stade-rennais': 'rennes',
  'stade-brestois': 'brest',
  'stade-brestois-29': 'brest',
};
