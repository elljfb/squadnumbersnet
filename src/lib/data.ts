import { getCollection, type CollectionEntry } from 'astro:content';

export type Team = CollectionEntry<'teams'>['data'];
export type Player = CollectionEntry<'players'>['data'];
export type Season = CollectionEntry<'seasons'>['data'];
export type Competition = CollectionEntry<'competitions'>['data'];
export type Position = Player['position'];

/** One squad-number assignment with everything resolved, ready to render. */
export interface Assignment {
  number: number | null;
  status: 'squad' | 'loaned-out' | 'left';
  player: Player;
  team: Team;
  season: Season;
  competition: Competition;
  isCaptain: boolean;
  otherClub?: string;
  otherTeam?: Team;
}

export interface Squad {
  key: string;
  team: Team;
  season: Season;
  competition: Competition;
  asOf?: string;
  source?: string;
  verified: boolean;
  captain?: Player;
  squad: Assignment[];
  loanedOut: Assignment[];
  /** Left during the season. They wore their number for part of it. */
  left: Assignment[];
}

export interface LeagueSeason {
  id: string;
  competition: Competition;
  season: Season;
  teams: Team[];
  promoted: Team[];
  notes?: string;
}

interface Db {
  teams: Map<string, Team>;
  players: Map<string, Player>;
  seasons: Season[]; // newest first
  competitions: Map<string, Competition>;
  leagueSeasons: LeagueSeason[];
  squads: Squad[];
  byPlayer: Map<string, Assignment[]>;
  /** Ids of players who get their own page (see hasPlayerPage). */
  withPages: Set<string>;
  /** Ids of players who have worn a squad number at least once. */
  numbered: Set<string>;
}

let db: Promise<Db> | undefined;
let withPages: Set<string> | undefined;

/**
 * Whether a player has their own page. Synchronous so components can call it while rendering;
 * the data is always loaded by then (every page awaits a query first).
 */
export function hasPlayerPage(p: Player): boolean {
  if (!withPages) throw new Error('hasPlayerPage() called before the data was loaded');
  return withPages.has(p.id);
}

const POSITION_ORDER: Record<Position, number> = { GK: 0, DF: 1, MF: 2, FW: 3 };

/** Squad-list order: numbered players ascending, unnumbered last by position then name. */
export function byNumber(a: Assignment, b: Assignment): number {
  if (a.number !== null && b.number !== null) return a.number - b.number;
  if (a.number !== null) return -1;
  if (b.number !== null) return 1;
  return POSITION_ORDER[a.player.position] - POSITION_ORDER[b.player.position] || a.player.name.localeCompare(b.player.name);
}

async function load(): Promise<Db> {
  const [teamsC, playersC, seasonsC, compsC, lsC, squadsC] = await Promise.all([
    getCollection('teams'),
    getCollection('players'),
    getCollection('seasons'),
    getCollection('competitions'),
    getCollection('leagueSeasons'),
    getCollection('squads'),
  ]);

  const teams = new Map(teamsC.map((e) => [e.id, e.data]));
  const players = new Map(playersC.map((e) => [e.id, e.data]));
  const seasonMap = new Map(seasonsC.map((e) => [e.id, e.data]));
  const competitions = new Map(compsC.map((e) => [e.id, e.data]));
  for (const c of competitions.keys()) {
    if (RESERVED_ROOT_SEGMENTS.has(c)) throw new Error(`Competition id "${c}" clashes with a site section at /${c}/. Rename it.`);
  }
  const must = <T>(m: Map<string, T>, id: string, what: string): T => {
    const v = m.get(id);
    if (!v) throw new Error(`Unknown ${what}: ${id}`);
    return v;
  };

  const leagueSeasons: LeagueSeason[] = lsC.map(({ data }) => ({
    id: data.id,
    competition: must(competitions, data.competition.id, 'competition'),
    season: must(seasonMap, data.season.id, 'season'),
    teams: data.teams.map((t) => must(teams, t.id, 'team')).sort((a, b) => a.name.localeCompare(b.name)),
    promoted: data.promoted.map((t) => must(teams, t.id, 'team')),
    notes: data.notes,
  }));

  const byPlayer = new Map<string, Assignment[]>();
  const squads: Squad[] = squadsC.map(({ id, data }) => {
    const team = must(teams, data.team.id, 'team');
    const season = must(seasonMap, data.season.id, 'season');
    const competition = must(competitions, data.competition.id, 'competition');
    const all: Assignment[] = data.entries.map((e) => {
      const a: Assignment = {
        number: e.number,
        status: e.status,
        player: must(players, e.player.id, 'player'),
        team,
        season,
        competition,
        isCaptain: data.captain?.id === e.player.id,
        otherClub: e.otherClub,
        otherTeam: e.otherTeam ? must(teams, e.otherTeam.id, 'team') : undefined,
      };
      const list = byPlayer.get(a.player.id) ?? [];
      list.push(a);
      byPlayer.set(a.player.id, list);
      return a;
    });
    return {
      key: id,
      team,
      season,
      competition,
      asOf: data.asOf,
      source: data.source,
      verified: data.verified,
      captain: data.captain ? must(players, data.captain.id, 'player') : undefined,
      squad: all.filter((a) => a.status === 'squad').sort(byNumber),
      loanedOut: all.filter((a) => a.status === 'loaned-out').sort(byNumber),
      left: all.filter((a) => a.status === 'left').sort(byNumber),
    };
  });

  // Newest season first everywhere.
  for (const list of byPlayer.values()) {
    const rank = { squad: 0, left: 1, 'loaned-out': 2 } as const;
    list.sort((a, b) => b.season.startYear - a.season.startYear || rank[a.status] - rank[b.status]);
  }

  // Who gets a player page: anyone who has worn a number, and who either is in a current-season
  // squad or appears in two or more seasons. One-season players from past seasons, and players
  // never given a number, are still listed in squads but without a link.
  withPages = new Set<string>();
  const numberedIds = new Set<string>();
  for (const [playerId, list] of byPlayer) {
    const numbered = list.some((a) => a.number !== null);
    if (numbered) numberedIds.add(playerId);
    const seasons = new Set(list.map((a) => a.season.id)).size;
    const current = list.some((a) => a.season.current);
    if (numbered && (seasons >= 2 || current)) withPages.add(playerId);
  }

  return {
    teams,
    players,
    seasons: [...seasonMap.values()].sort((a, b) => b.startYear - a.startYear),
    competitions,
    leagueSeasons,
    squads,
    byPlayer,
    withPages,
    numbered: numberedIds,
  };
}

export const getDb = () => (db ??= load());

// ---- convenience queries ----------------------------------------------------

export async function allTeams() {
  return [...(await getDb()).teams.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Players who have worn a squad number at least once, A–Z. Players never given a number appear in squad lists only. */
export async function allPlayers() {
  const d = await getDb();
  return [...d.players.values()].filter((p) => d.numbered.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));
}

/** Players who get their own page, A–Z. */
export async function playersWithPages() {
  const d = await getDb();
  return [...d.players.values()].filter((p) => d.withPages.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));
}

export async function allSeasons() {
  return (await getDb()).seasons;
}

export async function currentSeason() {
  const seasons = await allSeasons();
  return seasons.find((s) => s.current) ?? seasons[0];
}

export async function leagueSeasonsFor(seasonId: string) {
  return (await getDb()).leagueSeasons
    .filter((ls) => ls.season.id === seasonId)
    .sort((a, b) => competitionOrder(a.competition, b.competition));
}

// ---- leagues ----------------------------------------------------------------

const competitionOrder = (a: Competition, b: Competition) =>
  a.country.localeCompare(b.country) || a.tier - b.tier || a.name.localeCompare(b.name);

/** All competitions, grouped by country then tier. */
export async function allCompetitions() {
  return [...(await getDb()).competitions.values()].sort(competitionOrder);
}

/** A competition's seasons, newest first. */
export async function seasonsOfLeague(competitionId: string) {
  return (await getDb()).leagueSeasons
    .filter((ls) => ls.competition.id === competitionId)
    .sort((a, b) => b.season.startYear - a.season.startYear);
}

/** The league season to show by default: the current season if the league has it, else its newest. */
export async function latestLeagueSeason(competitionId: string) {
  const list = await seasonsOfLeague(competitionId);
  return list.find((ls) => ls.season.current) ?? list[0];
}

/** Teams in the league's latest season, plus teams that played in earlier seasons we cover. */
export async function teamsOfLeague(competitionId: string) {
  const [latest, ...older] = await seasonsOfLeague(competitionId);
  const current = latest?.teams ?? [];
  const currentIds = new Set(current.map((t) => t.id));
  const former = new Map<string, { team: Team; lastSeason: Season }>();
  for (const ls of older) {
    for (const team of ls.teams) {
      if (!currentIds.has(team.id) && !former.has(team.id)) former.set(team.id, { team, lastSeason: ls.season });
    }
  }
  return { current, former: [...former.values()].sort((a, b) => a.team.name.localeCompare(b.team.name)) };
}

/** Every player in a league season's squads (including loaned out), one row each, A–Z. */
/** A league season's players A–Z, one row each, leaving out players who have never had a squad number. */
export async function playersOfLeagueSeason(competitionId: string, seasonId: string) {
  const { numbered } = await getDb();
  const squads = await squadsFor({ competition: competitionId, season: seasonId });
  const rows = new Map<string, Assignment>();
  for (const s of squads) {
    for (const a of [...s.squad, ...s.loanedOut, ...s.left]) {
      if (!numbered.has(a.player.id)) continue; // never had a number anywhere: not listed
      // A player on loan between two clubs in the same league: prefer the club they're playing for.
      const prev = rows.get(a.player.id);
      if (!prev || (prev.status !== 'squad' && a.status === 'squad')) rows.set(a.player.id, a);
    }
  }
  return [...rows.values()].sort((a, b) => a.player.name.localeCompare(b.player.name));
}

export async function squadsFor(filter: { season?: string; team?: string; competition?: string }) {
  return (await getDb()).squads
    .filter((s) =>
      (!filter.season || s.season.id === filter.season) &&
      (!filter.team || s.team.id === filter.team) &&
      (!filter.competition || s.competition.id === filter.competition))
    .sort((a, b) => b.season.startYear - a.season.startYear || a.team.name.localeCompare(b.team.name));
}

export async function playerHistory(playerId: string) {
  return (await getDb()).byPlayer.get(playerId) ?? [];
}

type SquadFilter = { season?: string; competition?: string };

/** Everyone who wore `number` in a squad that season (including those who left mid-season), newest season first. */
export async function wearersOf(number: number, filter: SquadFilter = {}) {
  return (await squadsFor(filter))
    .flatMap((s) => [...s.squad, ...s.left].filter((a) => a.number === number))
    .sort((a, b) =>
      b.season.startYear - a.season.startYear ||
      competitionOrder(a.competition, b.competition) ||
      a.team.name.localeCompare(b.team.name));
}

/** Every number worn by at least one squad player, ascending. */
export async function numbersInUse(filter: SquadFilter = {}) {
  const set = new Set<number>();
  for (const s of await squadsFor(filter)) for (const a of [...s.squad, ...s.left]) if (a.number !== null) set.add(a.number);
  return [...set].sort((a, b) => a - b);
}

// ---- URLs -------------------------------------------------------------------

type Id = { id: string } | string;
const id = (x: Id) => (typeof x === 'string' ? x : x.id);

/**
 * League pages live at the site root (/premier-league/). These top-level paths are
 * taken by other pages, so no competition id may use them (checked in load()).
 */
export const RESERVED_ROOT_SEGMENTS = new Set([
  'leagues', 'seasons', 'teams', 'players', 'numbers', 'search', 'articles',
  'about', 'contact', 'privacy', 'terms', '404', 'badges', '_astro',
]);

export const url = {
  home: () => '/',
  leagues: () => '/leagues/',
  league: (c: Id) => `/${id(c)}/`,
  leagueSeason: (c: Id, s: Id) => `/${id(c)}/${id(s)}/`,
  leagueTeams: (c: Id) => `/${id(c)}/teams/`,
  leaguePlayers: (c: Id) => `/${id(c)}/players/`,
  leagueNumbers: (c: Id) => `/${id(c)}/numbers/`,
  leagueNumber: (c: Id, n: number) => `/${id(c)}/numbers/${n}/`,
  seasons: () => '/seasons/',
  season: (s: Id) => `/seasons/${id(s)}/`,
  teams: () => '/teams/',
  team: (t: Id) => `/teams/${id(t)}/`,
  teamSeason: (t: Id, s: Id) => `/teams/${id(t)}/${id(s)}/`,
  players: () => '/players/',
  player: (p: Player) => `/players/${p.slug}-${p.id}/`,
  numbers: () => '/numbers/',
  number: (n: number) => `/numbers/${n}/`,
  playerSearchIndex: () => '/search/players.json',
};

export const playerParam = (p: Player) => `${p.slug}-${p.id}`;

export const POSITION_LABEL: Record<Position, string> = {
  GK: 'Goalkeeper',
  DF: 'Defender',
  MF: 'Midfielder',
  FW: 'Forward',
};

export function formatDate(iso?: string) {
  if (!iso) return undefined;
  return new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Pick black or white text for a given background colour. */
export function contrastText(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#0f172a' : '#ffffff';
}
