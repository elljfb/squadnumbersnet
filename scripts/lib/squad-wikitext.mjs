/**
 * Pull squad lists out of a Wikipedia club-season article.
 *
 * Squads on Wikipedia are written with the football squad templates:
 *
 *   ==First-team squad==
 *   {{Fs start}}
 *   {{Fs player|no=1|nat=ENG|pos=GK|name=[[David Seaman]]}}
 *   {{Fs player|no=4|nat=ENG|pos=MF|name=[[Paul Davis (footballer born 1961)|Paul Davis]]|other=captain}}
 *   {{Fs end}}
 *   ===Left club during season===
 *   {{Fs player|no=15|nat=SWE|pos=MF|name=[[Anders Limpar]]|other=to [[Everton F.C.|Everton]]}}
 *
 * Each player template is classified by the heading it sits under (first team, out on loan,
 * left during season, or reserves/academy, which we skip).
 */
import { nationalityFrom } from './nationalities.mjs';

const PLAYER_TEMPLATE = /^(?:fs player|fs2 player|football squad player|football squad player2|fb si player|fb siassists player)$/i;
/** Statistics templates: same fields, but they sit under "Statistics"/"Appearances" headings. */
const STATS_TEMPLATE = /^(?:efs player2?|extended football squad player2?)$/i;

/** GK/DF/MF/FW from anything Wikipedia uses: "DF", "CB", "LW", "Defender", "D"… */
export function toPosition(raw) {
  const p = raw.trim().toUpperCase();
  if (/^(GK|G|GOALKEEPER)\b/.test(p)) return 'GK';
  if (/^(DF|D|DEF|DEFENDER|CB|LB|RB|LWB|RWB|WB|SW|FB)\b/.test(p)) return 'DF';
  if (/^(MF|M|MID|MIDFIELDER|CM|DM|CDM|AM|CAM|LM|RM|WM)\b/.test(p)) return 'MF';
  if (/^(FW|F|FWD|FORWARD|ST|CF|SS|LW|RW|W|WINGER|STRIKER)\b/.test(p)) return 'FW';
  return undefined;
}

/** Remove references, comments and formatting templates that get in the way. */
export function stripNoise(s) {
  return s
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*\/>/gi, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/\{\{\s*(?:efn|refn|sfn|cn|citation needed)[^{}]*\}\}/gi, '');
}

/** Find every top-level {{…}} template, with its offset. Handles nesting. */
export function* templates(text) {
  let depth = 0;
  let start = -1;
  for (let i = 0; i < text.length - 1; i++) {
    if (text[i] === '{' && text[i + 1] === '{') {
      if (depth === 0) start = i;
      depth++;
      i++;
    } else if (text[i] === '}' && text[i + 1] === '}' && depth > 0) {
      depth--;
      i++;
      if (depth === 0) yield { index: start, body: text.slice(start + 2, i - 1) };
    }
  }
}

/** Split "name|a=1|b=[[x|y]]" on top-level pipes into { _name, a, b, 1, 2… }. */
export function params(body) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue; }
    if ((two === '}}' || two === ']]') && depth > 0) { depth--; cur += two; i++; continue; }
    if (body[i] === '|' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += body[i];
  }
  parts.push(cur);
  const out = { _name: parts.shift().trim() };
  let positional = 1;
  for (const p of parts) {
    const eq = p.indexOf('=');
    // An "=" inside a link or template belongs to the value, not a key.
    if (eq > 0 && !/[[{]/.test(p.slice(0, eq))) out[p.slice(0, eq).trim().toLowerCase()] = p.slice(eq + 1).trim();
    else out[String(positional++)] = p.trim();
  }
  return out;
}

/** "[[Article (dab)|Shown]]" -> { name: "Shown", wiki: "Article (dab)" }, also {{sortname}} and plain text. */
export function parseName(raw) {
  // Markers next to the name ({{dagger}}, {{efn}}…) aren't part of it; keep only {{sortname}}.
  // Nor is a captain marker, "([[Captain (association football)|c]])", or an image such as a flag.
  let s = raw
    .replace(/\(?[\s']*\[\[\s*captain\b[^\]]*\]\][\s']*\)?/gi, '')
    .replace(/\[\[\s*(?:file|image|fichier|immagine)\s*:[^\]]*\]\]/gi, '')
    .replace(/\{\{(?!\s*sort\s*name)[^{}]*\}\}/gi, '').trim();
  const sortname = s.match(/^\{\{\s*sort\s*name\s*\|([\s\S]*)\}\}$/i);
  if (sortname) {
    const p = params('sortname|' + sortname[1]);
    const name = [p['1'], p['2']].filter(Boolean).join(' ');
    const wiki = p['3'] || (p.dab ? `${name} (${p.dab})` : p.nolink ? undefined : name);
    return { name: clean(name), wiki: wiki && clean(wiki) };
  }
  const link = s.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
  if (link) return { name: clean(link[2] ?? link[1]).replace(/[†‡*]+/g, "").trim(), wiki: clean(link[1]) };
  return { name: clean(s).replace(/[†‡*]+/g, "").replace(/\s*\(\s*\)?\s*$/, '').trim(), wiki: undefined };
}

/** Plain text of a wikitext fragment. */
export function clean(s) {
  return s
    .replace(/\{\{\s*(?:tooltip|abbr|abbrlink|hover title)\s*\|([^|{}]*)[^{}]*\}\}/gi, '$1')
    .replace(/\{\{\s*(?:sort|nts|ntsh)\s*\|[^|{}]*\|([^|{}]*)\}\}/gi, '$1')
    .replace(/\{\{\s*sort\s*name\s*\|([^|{}]*)\|([^|{}]*)[^{}]*\}\}/gi, '$1 $2')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/'{2,}/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The club named in an "other" note, e.g. "on loan from [[Chelsea F.C.|Chelsea]]" -> { club, wiki }. */
function clubIn(other) {
  const link = other.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
  if (link) return { club: clean(link[2] ?? link[1]), wiki: link[1].trim() };
  const m = clean(other).match(/(?:from|to)\s+(.+)$/i);
  return m ? { club: m[1].trim(), wiki: undefined } : undefined;
}

/** Split a table row line into cells and drop each cell's leading attributes (style="…" |). */
function cellsOf(line) {
  const body = line.replace(/^[|!]/, '');
  const raw = [];
  let depth = 0, cur = '';
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue; }
    if ((two === '}}' || two === ']]') && depth > 0) { depth--; cur += two; i++; continue; }
    if (depth === 0 && (two === '||' || two === '!!')) { raw.push(cur); cur = ''; i++; continue; }
    cur += body[i];
  }
  raw.push(cur);
  return raw.map((c) => {
    // "attr=x | content": the attribute part has no links/templates and contains "=".
    let d = 0;
    for (let i = 0; i < c.length; i++) {
      const two = c.slice(i, i + 2);
      if (two === '{{' || two === '[[') { d++; i++; continue; }
      if ((two === '}}' || two === ']]') && d > 0) { d--; i++; continue; }
      if (d === 0 && c[i] === '|') return /=/.test(c.slice(0, i)) ? c.slice(i + 1) : c;
    }
    return c;
  });
}

const colspanOf = (rawHeaderCell) => Number(rawHeaderCell.match(/colspan\s*=\s*"?(\d+)/i)?.[1] ?? 1);

/** Read players from the first wikitable under a squad-ish heading that has number and name columns. */
function parseTables(text, headings, warnings) {
  const out = [];
  // {{football season player stats|number=yes}} opens a table whose columns are No. | Pos. | Name (with flag).
  const statsTables = [...text.matchAll(/^\{\{\s*football season player stats\s*\|([^}]*)\}\}\s*\n([\s\S]*?)^\|\}/gim)]
    .filter((m) => /number\s*=\s*yes/i.test(m[1]))
    .map((m) => ({ index: m.index, 1: '!No.\n!Pos.\n!Name\n|-\n' + m[2], fixed: true }));
  const tables = [...statsTables, ...text.matchAll(/^\{\|[^\n]*\n([\s\S]*?)^\|\}/gm)];
  for (const m of tables) {
    const heading = headings.filter((h) => h.index < m.index).at(-1)?.text ?? '';
    if (!m.fixed && (!/squad|player|first[- ]team|appearances|roster|statistics/i.test(heading) || classifyHeading(heading) === 'skip')) continue;

    const rowsRaw = m[1].split(/^\|-.*$/m).map((r) => r.split('\n').filter((l) => /^[|!]/.test(l) && !/^\|\+/.test(l)));
    // Header: the first row made of "!" cells. Track column positions through colspans.
    const headerRow = rowsRaw.find((r) => r.length && r.every((l) => l.startsWith('!')));
    if (!headerRow) continue;
    const cols = [];
    for (const line of headerRow) {
      const rawCells = line.replace(/^!/, '').split('!!');
      for (const rc of rawCells) {
        const [text] = cellsOf('!' + rc).map(clean);
        for (let k = 0; k < colspanOf(rc); k++) cols.push(text.toLowerCase());
      }
    }
    const iNo = cols.findIndex((c) => /^(no\.?|№|#|number|squad number|squad no\.?)$/.test(c));
    const iName = cols.findIndex((c) => /^(name|player|players)$/.test(c));
    const iPos = cols.findIndex((c) => /^pos/.test(c));
    const iNat = cols.findIndex((c) => /^nat/.test(c));
    if (iNo < 0 || iName < 0) continue;

    let groupPosition; // tables that group players under "Goalkeepers", "Defenders"… rows instead of a column
    for (const r of rowsRaw) {
      if (r === headerRow || !r.length) continue;
      if (r.every((l) => l.startsWith('!') && !/scope\s*=\s*"?row/.test(l))) {
        const label = clean(r.map((l) => cellsOf(l).join(' ')).join(' ')).toLowerCase();
        groupPosition = /goalkeep/.test(label) ? 'GK' : /defend/.test(label) ? 'DF' : /midfield/.test(label) ? 'MF' : /forward|striker|attack/.test(label) ? 'FW' : groupPosition;
        continue;
      }
      const cells = r.flatMap(cellsOf);
      const nameCell = cells[iName] ?? '';
      const { name, wiki } = parseName(nameCell.replace(/\{\{\s*(?:flagicon|flag icon|flag|flagu|flagcountry|fb|flagathlete)\s*\|[^{}]*\}\}/gi, ''));
      if (!name || /^total/i.test(name)) continue;
      const flag = ((iNat >= 0 ? cells[iNat] : '') + nameCell).match(/\{\{\s*(?:flagicon|flag icon|flag|flagu|flagcountry|fb|flagathlete)\s*\|\s*([^|}]+)/i);
      const [nationality, natOk] = nationalityFrom(flag?.[1] ?? clean(iNat >= 0 ? cells[iNat] ?? '' : ''));
      const no = clean(cells[iNo] ?? '').replace(/[^\d]/g, '');
      const posRaw = clean(iPos >= 0 ? cells[iPos] ?? '' : '');
      const position = toPosition(posRaw) ?? (iPos < 0 || !posRaw ? groupPosition : undefined);
      if (!position) { warnings.push(`table row for ${name}: no usable position "${posRaw}", skipped`); continue; }
      out.push({
        section: 'squad',
        number: no && Number(no) >= 1 && Number(no) <= 99 ? Number(no) : null,
        name, wiki, position, nationality, natOk, captain: false,
      });
    }
    if (out.length) break;
  }
  // Same player twice in one table (e.g. a sub-total row): keep the first.
  const seen = new Set();
  return out.filter((r) => { const k = (r.wiki ?? r.name).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}

function classifyHeading(h) {
  if (/\bII\b|\bB\b$/.test(h)) return 'skip'; // "Bayern Munich II", "Barcelona B": reserve sides
  if (/reserve|academy|youth|under[- ]?\d|\bu-?\d{2}\b|development|women|ladies|elite|b team|junior|campus|second team|captains|primavera|retired|notable|former|famous|hall of fame|records?\b|internationals|world cup|award/i.test(h)) return 'skip';
  // "Other players (under contract)": fringe players. Kept only if they have a squad number.
  if (/other players|under contract/i.test(h)) return 'other';
  if (/left|depart|released|sold|transferred|outgoing|exits?\b|players? out\b/i.test(h)) return 'left';
  if (/loan/i.test(h)) return 'loaned-out';
  if (/squad|players|first[- ]team|current team|roster/i.test(h)) return 'squad';
  return undefined;
}

/**
 * @returns {{ rows: Row[], captain?: string, warnings: string[] }}
 * Row: { section, number, name, wiki, position, nationality, natOk, loanClub?, loanClubWiki?, captain }
 */
export function parseSquads(wikitext) {
  const text = stripNoise(wikitext);
  const headings = [...text.matchAll(/^(={2,6})\s*(.*?)\s*\1\s*$/gm)].map((m) => ({ index: m.index, level: m[1].length, text: clean(m[2]) }));
  const warnings = [];

  /** Section for a player template at `index`: nearest heading that classifies, walking up the outline. */
  const sectionAt = (index) => {
    const before = headings.filter((h) => h.index < index);
    let level = Infinity;
    for (let i = before.length - 1; i >= 0; i--) {
      const h = before[i];
      if (h.level >= level) continue; // a sibling or deeper heading isn't a parent
      level = h.level;
      const c = classifyHeading(h.text);
      if (c) return c;
    }
    return undefined;
  };

  const rows = [];
  const seen = new Set();
  for (const t of templates(text)) {
    const p = params(t.body);
    const isStats = STATS_TEMPLATE.test(p._name);
    if (!PLAYER_TEMPLATE.test(p._name) && !isStats) continue;
    if (/^fb si/i.test(p._name)) { p.name ??= p.p; p.no ??= p.n; p.nat ??= p.nb; }
    let section = sectionAt(t.index) ?? (isStats ? 'squad' : undefined);
    if (!section || section === 'skip') continue;
    if (section === 'other') {
      if (!/\d/.test(clean(p.no ?? ''))) continue;
      section = 'squad';
    }

    const { name, wiki } = parseName(p.name ?? '');
    if (!name) continue;
    const key = (wiki ?? name).toLowerCase() + '|' + section;
    if (seen.has(key)) continue;
    seen.add(key);

    const no = clean(p.no ?? '').replace(/[^\d]/g, '');
    const number = no ? Number(no) : null;
    if (number !== null && (number < 1 || number > 99)) { warnings.push(`ignored number "${p.no}" for ${name}`); }
    const [nationality, natOk] = nationalityFrom(clean(p.nat ?? ''));
    const position = toPosition(clean(p.pos ?? ''));
    if (!position) { warnings.push(`unknown position "${p.pos}" for ${name}, skipped`); continue; }

    const other = p.other ?? '';
    const row = {
      section,
      number: number !== null && number >= 1 && number <= 99 ? number : null,
      name,
      wiki,
      position,
      nationality,
      natOk,
      captain: /captain/i.test(clean(other)) && !/vice|third|fourth|deputy/i.test(clean(other)),
    };
    // "on loan from X" on a first-team row = loaned in; "to X" on a left/loan row = destination.
    if ((section === 'squad' && /loan/i.test(other)) || section !== 'squad') {
      const c = clubIn(other);
      if (c) { row.loanClub = c.club; row.loanClubWiki = c.wiki; }
    }
    rows.push(row);
  }

  // Older articles often have no squad templates, only a "Squad statistics" table with a number column.
  if (!rows.some((r) => r.section === 'squad')) {
    const fromTables = parseTables(text, headings, warnings);
    if (fromTables.length) {
      warnings.push(`no squad templates; read ${fromTables.length} players from a statistics table`);
      rows.push(...fromTables);
    }
  }

  // Someone listed in both the first team and a left/loan section: keep the first-team row.
  const inSquad = new Set(rows.filter((r) => r.section === 'squad').map((r) => (r.wiki ?? r.name).toLowerCase()));
  const final = rows.filter((r) => r.section === 'squad' || !inSquad.has((r.wiki ?? r.name).toLowerCase()));

  return { rows: final, captain: final.find((r) => r.captain && r.section === 'squad')?.name, warnings };
}
