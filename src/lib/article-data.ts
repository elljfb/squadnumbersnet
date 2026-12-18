/**
 * Figures for the articles, worked out from the squad data at build time so the tables
 * stay right when squads are corrected or a new season is added.
 */
import { getDb, type Assignment, type Player, type Position, type Season, type Team } from './data';

/** Every number worn (players out on loan didn't wear theirs), oldest season first. */
export async function wornNumbers(): Promise<(Assignment & { number: number })[]> {
  const { squads } = await getDb();
  return squads
    .flatMap((s) => [...s.squad, ...s.left])
    .filter((a): a is Assignment & { number: number } => a.number !== null)
    .sort((a, b) => a.season.startYear - b.season.startYear);
}

export interface Spell {
  player: Player;
  team: Team;
  number: number;
  first: Season;
  last: Season;
  seasons: number;
  /** Still wearing it in the current season. */
  active: boolean;
}

/** Player, club and number combinations by how many seasons we have recorded, longest first. */
export async function longestSpells(minSeasons: number): Promise<Spell[]> {
  const groups = new Map<string, Assignment[]>();
  for (const a of await wornNumbers()) {
    const key = `${a.player.id}|${a.team.id}|${a.number}`;
    const list = groups.get(key);
    if (list) list.push(a);
    else groups.set(key, [a]);
  }
  return [...groups.values()]
    .map((list) => ({
      player: list[0].player,
      team: list[0].team,
      number: list[0].number!,
      first: list[0].season,
      last: list.at(-1)!.season,
      seasons: new Set(list.map((a) => a.season.id)).size,
      active: list.at(-1)!.season.current,
    }))
    .filter((s) => s.seasons >= minSeasons)
    .sort((a, b) => b.seasons - a.seasons || a.first.startYear - b.first.startYear || a.player.name.localeCompare(b.player.name));
}

/** Goalkeepers listed in one of the outfield numbers, 2 to 11: one row per player, club and number. */
export async function keepersInOutfieldNumbers() {
  const rows = new Map<string, { player: Player; team: Team; number: number; seasons: Season[] }>();
  for (const a of await wornNumbers()) {
    if (a.player.position !== 'GK' || a.number < 2 || a.number > 11) continue;
    const key = `${a.player.id}|${a.team.id}|${a.number}`;
    const row = rows.get(key);
    if (row) row.seasons.push(a.season);
    else rows.set(key, { player: a.player, team: a.team, number: a.number, seasons: [a.season] });
  }
  return [...rows.values()];
}

export const ERAS = [
  { label: '1993–2003', from: 1993, to: 2002 },
  { label: '2003–2011', from: 2003, to: 2010 },
  { label: '2011–2019', from: 2011, to: 2018 },
  { label: '2019–2027', from: 2019, to: 2026 },
];

export interface EraShare {
  label: string;
  total: number;
  /** Whole-number percentages. */
  share: Record<Position, number>;
}

/** Who wore a number in each era, by position. */
export async function positionsByEra(number: number, competition?: string): Promise<EraShare[]> {
  const rows = (await wornNumbers()).filter((a) => a.number === number && (!competition || a.competition.id === competition));
  return ERAS.map(({ label, from, to }) => {
    const inEra = rows.filter((a) => a.season.startYear >= from && a.season.startYear <= to);
    const pct = (p: Position) => Math.round((100 * inEra.filter((a) => a.player.position === p).length) / (inEra.length || 1));
    return { label, total: inEra.length, share: { GK: pct('GK'), DF: pct('DF'), MF: pct('MF'), FW: pct('FW') } };
  });
}

/** Share of a league's squad numbers that are `min` or higher, as a percentage, between two seasons. */
export async function highNumberShare(competition: string, min: number, from: number, to: number) {
  const rows = (await wornNumbers()).filter((a) => a.competition.id === competition && a.season.startYear >= from && a.season.startYear <= to);
  return (100 * rows.filter((a) => a.number >= min).length) / (rows.length || 1);
}

/** "2018–19 to 2020–21", "2006–07" or "2001–02 and 2002–03". */
export function seasonList(seasons: Season[]): string {
  if (seasons.length === 1) return seasons[0].label;
  if (seasons.length === 2) return `${seasons[0].label} and ${seasons[1].label}`;
  return `${seasons[0].label} to ${seasons.at(-1)!.label}`;
}
