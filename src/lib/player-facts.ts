/**
 * What the squad lists say about one player: which numbers, for how long, who had the shirt before and
 * after, how usual the number is for the position, and where the player ranks.
 *
 * Every sentence depends on the data having something to say, so pages differ in content and not only in names.
 * Wording rules, because some older La Liga and Ligue 1 squads are missing:
 * - Never call a number "unused" or a player "the first" to wear it.
 * - Rankings and totals are always "in our records".
 * - Don't use he/she: we don't hold that.
 */
import { getDb, hasPlayerPage, url, POSITION_LABEL, type Assignment, type Competition, type Player, type Position, type Season, type Team } from './data';

export interface Holder {
  player: Player;
  season: Season;
  /** Wore it in the season next to the spell, so the shirt passed straight on. */
  adjacent: boolean;
  /** Seasons they wore this shirt at this club, in our records. */
  seasons: number;
}
/** An unbroken run in one club's shirt. Seasons we hold no squad for don't break it. */
export interface Spell {
  team: Team;
  number: number;
  seasons: Season[]; // oldest first
  before: Holder[];
  after: Holder[];
}
export interface NumberTotal { number: number; seasons: number; teams: Team[] }
export interface TeamMate { player: Player; seasons: number; teams: Team[] }
export interface PlayerFacts {
  spells: Spell[]; // oldest first
  seasons: number;
  numbers: NumberTotal[]; // most worn first
  /** Paragraphs of HTML. */
  career: string[];
  rarity: string[];
  records: string[];
  mates: TeamMate[];
  /** Seasons between the player's first and last at a club where that squad is missing from our records. */
  missing: { team: Team; season: Season }[];
  /** Whether the page says enough to be worth a place in search results. */
  indexable: boolean;
}

interface Run { player: Player; team: Team; number: number; competition: Competition; seasons: number }
interface Index {
  seasonByYear: Map<number, Season>;
  /** "team|year" for every squad we hold. */
  held: Set<string>;
  /** "team|year" for every team in a league season we cover, whether or not we hold the squad. */
  took: Set<string>;
  /** "team|year" -> the squad. */
  rosters: Map<string, Assignment[]>;
  /** "team#number" -> year -> who wore it. */
  shirts: Map<string, Map<number, Assignment[]>>;
  /** "team#number" -> player id -> seasons. */
  shirtTotals: Map<string, Map<string, number>>;
  /** Player id -> the seasons that count as wearing a number. */
  worn: Map<string, Assignment[]>;
  /** "competition#number" -> player id -> player. */
  leagueNumbers: Map<string, Map<string, Player>>;
  /** Competition id -> every player's seasons in one number at one club. */
  leagueRuns: Map<string, Run[]>;
  numbersPerPlayer: number[];
  clubsPerPlayer: number[];
  /** Season counts of the players who have only ever worn one number. */
  oneNumber: number[];
}

const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
const yearOf = (a: Assignment) => a.season.startYear;
const distinct = <T>(items: T[]) => [...new Set(items)];

let index: Promise<Index> | undefined;
async function build(): Promise<Index> {
  const db = await getDb();
  const ix: Index = {
    seasonByYear: new Map(db.seasons.map((s) => [s.startYear, s])),
    held: new Set(), took: new Set(), rosters: new Map(), shirts: new Map(), shirtTotals: new Map(), worn: new Map(),
    leagueNumbers: new Map(), leagueRuns: new Map(), numbersPerPlayer: [], clubsPerPlayer: [], oneNumber: [],
  };
  for (const ls of db.leagueSeasons) for (const t of ls.teams) ix.took.add(`${t.id}|${ls.season.startYear}`);
  for (const s of db.squads) {
    const key = `${s.team.id}|${s.season.startYear}`;
    ix.held.add(key);
    ix.rosters.set(key, s.squad);
    for (const a of [...s.squad, ...s.left]) {
      if (a.number === null) continue;
      const shirt = `${s.team.id}#${a.number}`;
      if (!ix.shirts.has(shirt)) ix.shirts.set(shirt, new Map());
      push(ix.shirts.get(shirt)!, s.season.startYear, a);
    }
  }

  for (const [id, list] of db.byPlayer) {
    const numbered = list.filter((a) => a.number !== null && a.status !== 'loaned-out');
    // A player who left during the season and whose number went to someone else hardly wore it that season.
    // Leave it out, unless it's all we have of them in that shirt.
    const worn = numbered.filter((a) => {
      if (a.status !== 'left') return true;
      const passedOn = ix.shirts.get(`${a.team.id}#${a.number}`)!.get(yearOf(a))!.some((b) => b.player.id !== id && b.status === 'squad');
      return !passedOn || !numbered.some((b) => b !== a && b.team.id === a.team.id && b.number === a.number);
    });
    if (!worn.length) continue;
    ix.worn.set(id, worn);
    const numbers = distinct(worn.map((a) => a.number)).length;
    ix.numbersPerPlayer.push(numbers);
    ix.clubsPerPlayer.push(distinct(worn.map((a) => a.team.id)).length);
    if (numbers === 1) ix.oneNumber.push(distinct(worn.map(yearOf)).length);

    const perShirt = new Map<string, Assignment[]>();
    for (const a of worn) {
      push(perShirt, `${a.team.id}#${a.number}`, a);
      const key = `${a.competition.id}#${a.number}`;
      if (!ix.leagueNumbers.has(key)) ix.leagueNumbers.set(key, new Map());
      ix.leagueNumbers.get(key)!.set(id, a.player);
    }
    for (const [shirt, rows] of perShirt) {
      const seasons = distinct(rows.map(yearOf)).length;
      if (!ix.shirtTotals.has(shirt)) ix.shirtTotals.set(shirt, new Map());
      ix.shirtTotals.get(shirt)!.set(id, seasons);
      const { player, team, number, competition } = rows[0];
      push(ix.leagueRuns, competition.id, { player, team, number: number!, competition, seasons });
    }
  }
  return ix;
}

// ---- wording ----------------------------------------------------------------

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const num = (n: number) => WORDS[n] ?? n.toLocaleString('en-GB');
const plural = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? '' : 's'}`;
const listOf = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
const capital = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const ordinal = (n: number) => ORDINALS[n] ?? `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const percent = (a: number, b: number) => `${Math.round((a / b) * 100)}%`;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const club = (t: Team) => `<a href="${url.team(t)}">${esc(t.name)}</a>`;
const clubs = (ts: Team[]) => listOf(ts.map(club));
const person = (p: Player) => (hasPlayerPage(p) ? `<a href="${url.player(p)}">${esc(p.name)}</a>` : esc(p.name));
const people = (hs: Holder[]) => listOf(hs.map((h) => person(h.player)));
const league = (c: Competition) => (c.id === 'premier-league' || c.id === 'bundesliga' ? `the ${c.name}` : c.name);
const noun = (p: Position, n = 1) => POSITION_LABEL[p].toLowerCase() + (n === 1 ? '' : 's');

/** "2006–07 to 2009–10", or one season. */
export const spanLabel = (seasons: Season[]) => (seasons.length === 1 ? seasons[0].label : `${seasons[0].label} to ${seasons.at(-1)!.label}`);

// ---- facts ------------------------------------------------------------------

export async function playerFacts(player: Player): Promise<PlayerFacts> {
  const ix = await (index ??= build());
  const worn = ix.worn.get(player.id) ?? [];
  const spells = spellsOf(ix, player, worn);
  const years = distinct(worn.map(yearOf)).sort((a, b) => a - b);
  const oldestFirst = [...worn].reverse();
  const teams = distinct(oldestFirst.map((a) => a.team));
  const numbers: NumberTotal[] = distinct(worn.map((a) => a.number!)) // newest first, so ties keep the latest on top
    .map((number) => {
      const rows = oldestFirst.filter((a) => a.number === number);
      return { number, seasons: distinct(rows.map(yearOf)).length, teams: distinct(rows.map((a) => a.team)) };
    })
    .sort((a, b) => b.seasons - a.seasons);

  const missing: PlayerFacts['missing'] = [];
  for (const team of teams) {
    const ys = worn.filter((a) => a.team === team).map(yearOf);
    for (let y = Math.min(...ys); y < Math.max(...ys); y++) {
      if (ix.took.has(`${team.id}|${y}`) && !ix.held.has(`${team.id}|${y}`)) missing.push({ team, season: ix.seasonByYear.get(y)! });
    }
  }

  // Three seasons give a page a history to tell. Newer players count if they're in a squad now and we can say
  // who had their shirt before, because "who wears number 9 now?" is what people look up.
  const hasNewShirt = spells.some((s) => s.seasons.at(-1)!.current && s.before.length > 0);

  return {
    spells,
    seasons: years.length,
    numbers,
    career: careerText(ix, player, worn, spells, years, numbers, teams),
    rarity: rarityText(ix, player, worn, numbers),
    records: recordsText(ix, player, numbers, teams, years.length),
    mates: await teamMates(ix, player),
    missing,
    indexable: years.length >= 3 || hasNewShirt,
  };
}

function spellsOf(ix: Index, player: Player, worn: Assignment[]): Spell[] {
  const spells: Spell[] = [];
  const shirts = new Map<string, Assignment[]>();
  for (const a of worn) push(shirts, `${a.team.id}#${a.number}`, a);
  for (const [shirt, rows] of shirts) {
    const { team } = rows[0];
    const history = ix.shirts.get(shirt)!;
    const runs: number[][] = [];
    for (const y of distinct(rows.map(yearOf)).sort((a, b) => a - b)) {
      const run = runs.at(-1);
      let joined = run !== undefined;
      if (run) for (let gap = run.at(-1)! + 1; gap < y; gap++) if (ix.held.has(`${team.id}|${gap}`)) joined = false;
      if (joined) run!.push(y); else runs.push([y]);
    }
    /** Who else had the shirt that season; those who kept it, if any did. */
    const others = (y: number) => {
      const wearers = (history.get(y) ?? []).filter((a) => a.player.id !== player.id);
      const kept = wearers.filter((a) => a.status === 'squad');
      return kept.length ? kept : wearers;
    };
    const holders = (year: number | undefined, edge: number): Holder[] => year === undefined ? [] : others(year).slice(0, 2).map((a) => ({
      player: a.player, season: a.season, adjacent: Math.abs(year - edge) <= 1, seasons: ix.shirtTotals.get(shirt)?.get(a.player.id) ?? 1,
    }));
    const known = [...history.keys()].sort((a, b) => a - b).filter((y) => others(y).length);
    for (const run of runs) {
      const first = run[0], last = run.at(-1)!;
      // Someone else can take the number in the season the player leaves.
      const leftDuring = rows.some((a) => yearOf(a) === last && a.status === 'left');
      spells.push({
        team,
        number: rows[0].number!,
        seasons: run.map((y) => ix.seasonByYear.get(y)!),
        before: holders(known.filter((y) => y < first).at(-1), first),
        after: holders(known.find((y) => y > last || (leftDuring && y === last)), last),
      });
    }
  }
  return spells.sort((a, b) => a.seasons[0].startYear - b.seasons[0].startYear || a.seasons.at(-1)!.startYear - b.seasons.at(-1)!.startYear);
}

function careerText(ix: Index, player: Player, worn: Assignment[], spells: Spell[], years: number[], numbers: NumberTotal[], teams: Team[]): string[] {
  if (!worn.length) return [];
  const out: string[] = [];
  const name = esc(player.name);
  const first = ix.seasonByYear.get(years[0])!;
  const last = ix.seasonByYear.get(years.at(-1)!)!;
  const leagues = distinct([...worn].reverse().map((a) => a.competition));
  const main = numbers[0];

  if (years.length > 1) {
    const joint = numbers.filter((n) => n.seasons === main.seasons);
    const where = teams.length === 1 ? club(teams[0]) : plural(teams.length, 'club');
    const when = last.current ? `from ${first.label} to now` : `between ${first.label} and ${last.label}`;
    out.push(`${name} ${last.current ? 'has had' : 'had'} a squad number in ${plural(years.length, 'season')} of our records ${when}, with ${where} in ${listOf(leagues.map(league))}. ` + (
      numbers.length === 1 ? `It has been number ${main.number} every time${teams.length > 1 ? `, at ${clubs(main.teams)}` : ''}.`
        : joint.length === 1 ? `The number worn most is ${main.number}, for ${plural(main.seasons, 'season')}${teams.length > 1 ? ` at ${clubs(main.teams)}` : ''}.`
          : joint.length <= 4 ? `No number stands out: ${listOf(joint.map((n) => String(n.number)))} were each worn for ${plural(main.seasons, 'season')}.`
            : `No number stands out, with ${num(numbers.length)} different ones worn.`));
  }

  const told = spells.filter((s) => s.before.length || s.after.length)
    .sort((a, b) => b.seasons.length - a.seasons.length || b.seasons[0].startYear - a.seasons[0].startYear)[0];
  if (told) out.push(lineageText(ix, name, told));

  // Number changes while staying at a club.
  const changes: string[] = [];
  for (const team of teams) {
    const own = spells.filter((s) => s.team === team);
    own.slice(1).forEach((b, i) => {
      const a = own[i];
      if (a.number !== b.number && b.seasons[0].startYear - a.seasons.at(-1)!.startYear === 1) changes.push(`from ${a.number} to ${b.number} at ${club(team)} in ${b.seasons[0].label}`);
    });
  }
  if (changes.length === 1) out.push(`The number changed without a move: ${changes[0]}.`);
  else if (changes.length <= 4 && changes.length) out.push(`The number changed ${changes.length === 2 ? 'twice' : `${num(changes.length)} times`} without a move: ${listOf(changes)}.`);
  else if (changes.length) out.push(`The number changed ${num(changes.length)} times without a move, most recently ${changes.at(-1)}.`);
  return out;
}

/** The story of one shirt: who had it before, who got it next, and how many have worn it. */
function lineageText(ix: Index, name: string, { team, number, seasons, before, after }: Spell): string {
  const ongoing = seasons.at(-1)!.current;
  const bits: string[] = [];
  const [b] = before;
  if (before.length === 2) bits.push(`Before ${name}, two players had number ${number} at ${club(team)} in ${b.season.label}: ${people(before)}`);
  else if (b?.adjacent) bits.push(`At ${club(team)}, ${name} took over the number ${number} shirt from ${person(b.player)}${b.seasons > 1 ? `, who wore it for ${plural(b.seasons, 'season')}` : ` in ${seasons[0].label}`}`);
  else if (b) bits.push(`${name} had number ${number} at ${club(team)} from ${seasons[0].label}. The last player we have in it before then is ${person(b.player)}, in ${b.season.label}`);

  const [a] = after;
  if (a && !ongoing) {
    const shirt = before.length ? 'the shirt' : `the number ${number} shirt at ${club(team)}`;
    if (before.length === 1 && after.length === 1 && a.player === b.player) bits.push(`Afterwards it went back to ${esc(a.player.name)}${a.adjacent ? '' : `, in ${a.season.label}`}`);
    else if (a.adjacent) bits.push(`${capital(shirt)} then went to ${people(after)}`);
    else bits.push(`The next we have in ${before.length ? 'it' : shirt} ${after.length > 1 ? 'are' : 'is'} ${people(after)}, in ${a.season.label}`);
  }
  const total = ix.shirtTotals.get(`${team.id}#${number}`)!.size;
  if (total >= 4) bits.push(`${capital(num(total))} players have worn ${number} for the club in our records`);
  return bits.join('. ') + '.';
}

function rarityText(ix: Index, player: Player, worn: Assignment[], numbers: NumberTotal[]): string[] {
  if (!numbers.length) return [];
  const out: string[] = [];
  const name = esc(player.name);
  const pos = player.position;
  /** How a number splits by position, in the league where this player wore it most. */
  const splitOf = (n: number) => {
    const rows = worn.filter((a) => a.number === n);
    const tally = new Map<Competition, number>();
    for (const a of rows) tally.set(a.competition, (tally.get(a.competition) ?? 0) + 1);
    const comp = [...tally].sort((a, b) => b[1] - a[1])[0][0];
    const players = [...ix.leagueNumbers.get(`${comp.id}#${n}`)!.values()];
    const ranked = (['GK', 'DF', 'MF', 'FW'] as Position[])
      .map((p) => ({ p, n: players.filter((x) => x.position === p).length }))
      .sort((a, b) => b.n - a.n);
    const total = players.length;
    const same = ranked.find((r) => r.p === pos)!.n;
    return { n, comp, total, same, ranked, teams: distinct(rows.map((a) => a.team)), odd: total >= 25 && same / total <= 0.08 };
  };

  const main = splitOf(numbers[0].number);
  if (main.total >= 25) {
    const [top, second] = main.ranked;
    const wearers = `the ${num(main.total)} players to wear <a href="${url.leagueNumber(main.comp, main.n)}">number ${main.n} in ${league(main.comp)}</a> in our records`;
    if (main.odd) {
      out.push(`Not at all. Of ${wearers}, ${main.same === 1 ? `${name} is the only ${noun(pos)}` : `only ${num(main.same)} are ${noun(pos, 2)}`}. ${percent(top.n, main.total)} are ${noun(top.p, 2)}.`);
    } else if (top.p === pos && top.n / main.total >= 0.6) {
      out.push(`Yes. ${percent(top.n, main.total)} of ${wearers} are ${noun(pos, 2)}.`);
    } else {
      const usual = top.p === pos ? `${capital(noun(pos, 2))} wear it more than anyone else, but not by much` : second.p === pos ? `It’s worn ${top.n - second.n < main.total * 0.08 ? 'slightly ' : ''}more by ${noun(top.p, 2)}` : 'It’s more common in other positions';
      out.push(`${top.p === pos && top.n - second.n > main.total * 0.15 ? `${capital(noun(pos, 2))} wear it more than anyone else` : usual}. Of ${wearers}, ${percent(top.n, main.total)} are ${noun(top.p, 2)} and ${percent(second.n, main.total)} are ${noun(second.p, 2)}${pos !== top.p && pos !== second.p ? `. ${capital(noun(pos, 2))} make up ${percent(main.same, main.total)}` : ''}.`);
    }
  }
  // A low number worn out of position is what people remember, even if it wasn't the main one.
  const odd = numbers.slice(1).filter((n) => n.number <= 11).map((n) => splitOf(n.number)).filter((s) => s.odd).sort((a, b) => a.same / a.total - b.same / b.total)[0];
  if (odd) {
    out.push(`Number ${odd.n} at ${clubs(odd.teams)} was ${main.odd ? 'just as unusual' : 'the unusual one'}. ${odd.same === 1 ? `No other ${noun(pos)} has` : `Only ${num(odd.same)} ${noun(pos, 2)} have`} worn <a href="${url.leagueNumber(odd.comp, odd.n)}">${odd.n} in ${league(odd.comp)}</a> in our records, against ${num(odd.ranked[0].n)} ${noun(odd.ranked[0].p, odd.ranked[0].n)}.`);
  }
  return out;
}

function recordsText(ix: Index, player: Player, numbers: NumberTotal[], teams: Team[], seasons: number): string[] {
  const out: string[] = [];
  const name = esc(player.name);

  // Longest in the shirt at the club.
  const longest = numbers
    .flatMap((n) => n.teams.map((team) => {
      const totals = ix.shirtTotals.get(`${team.id}#${n.number}`)!;
      return { number: n.number, team, wearers: totals.size, mine: totals.get(player.id)!, next: Math.max(0, ...[...totals].filter(([id]) => id !== player.id).map(([, v]) => v)) };
    }))
    .filter((s) => s.mine >= 4 && s.mine > s.next && s.wearers >= 3)
    .sort((a, b) => b.mine - a.mine);
  if (longest.length) {
    const [a, b] = longest;
    out.push(`Nobody in our records has worn number ${a.number} at ${club(a.team)} for longer: ${plural(a.mine, 'season')}, against ${num(a.next)} for the next longest.${b ? ` The same goes for number ${b.number} at ${club(b.team)}, with ${plural(b.mine, 'season')}.` : ''}`);
  }

  // Place among everyone who kept one number at one club in the league.
  const best = (numbers[0]?.seasons ?? 0) < 8 ? undefined : [...ix.leagueRuns.values()].flatMap((runs) => {
    const mine = runs.filter((r) => r.player.id === player.id).sort((a, b) => b.seasons - a.seasons)[0];
    if (!mine || mine.seasons < 8) return [];
    return [{ mine, rank: 1 + runs.filter((r) => r.seasons > mine.seasons).length, joint: runs.filter((r) => r.seasons === mine.seasons).length > 1 }];
  }).filter((r) => r.rank <= 15).sort((a, b) => a.rank - b.rank)[0];
  if (best) {
    const { mine, rank, joint } = best;
    out.push(`${capital(plural(mine.seasons, 'season'))} in number ${mine.number} at ${club(mine.team)} is the ${joint ? 'joint ' : ''}${rank === 1 ? 'longest' : `${ordinal(rank)}-longest`} anyone has kept one number at one club in ${league(mine.competition)} in our records.`);
  }

  const atLeast = (pool: number[], n: number) => pool.filter((x) => x >= n).length;
  if (numbers.length >= 6) {
    const k = atLeast(ix.numbersPerPlayer, numbers.length);
    out.push(k === 1 ? `No player in our records has worn more different numbers: ${num(numbers.length)}.` : `${name} is one of ${num(k)} players in our records to have worn ${num(numbers.length)} or more different numbers.`);
  }
  if (teams.length >= 6) {
    const k = atLeast(ix.clubsPerPlayer, teams.length);
    out.push(k === 1 ? `Nobody in our records has had a number at more clubs: ${num(teams.length)}.` : `Only ${num(k)} players in our records have had a number at ${num(teams.length)} or more clubs, ${name} among them.`);
  }
  if (numbers.length === 1 && seasons >= 8) {
    const k = atLeast(ix.oneNumber, seasons);
    out.push(k === 1 ? `Nobody else in our records has gone ${num(seasons)} seasons without wearing a second number.` : `${name} is one of ${num(k)} players in our records with ${num(seasons)} or more seasons and only ever one number.`);
  }
  const portable = numbers.filter((n) => n.teams.length >= 3).sort((a, b) => b.teams.length - a.teams.length)[0];
  if (portable) out.push(`${name} has worn number ${portable.number} at ${num(portable.teams.length)} clubs: ${clubs(portable.teams)}.`);
  return out;
}

/** Players in the same squad for the most seasons. */
async function teamMates(ix: Index, player: Player): Promise<TeamMate[]> {
  const mates = new Map<string, { player: Player; years: Set<number>; teams: Set<Team> }>();
  for (const a of (await getDb()).byPlayer.get(player.id) ?? []) {
    if (a.status !== 'squad') continue;
    for (const b of ix.rosters.get(`${a.team.id}|${yearOf(a)}`) ?? []) {
      if (b.player.id === player.id) continue;
      const m = mates.get(b.player.id) ?? { player: b.player, years: new Set<number>(), teams: new Set<Team>() };
      m.years.add(yearOf(a));
      m.teams.add(a.team);
      mates.set(b.player.id, m);
    }
  }
  return [...mates.values()]
    .map((m) => ({ player: m.player, seasons: m.years.size, teams: [...m.teams] }))
    .filter((m) => m.seasons >= 3)
    .sort((a, b) => b.seasons - a.seasons || a.player.name.localeCompare(b.player.name))
    .slice(0, 6);
}
