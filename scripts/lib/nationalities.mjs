/**
 * Wikipedia's football squad templates give nationality as a FIFA-style code (ENG, FRA, IRL…)
 * or occasionally as a country name. Map both to the country names used elsewhere on the site.
 */
export const NATIONALITY_CODES = {
  COM: 'Comoros', IDN: 'Indonesia', NIG: 'Niger', LIT: 'Lithuania',
  AFG: 'Afghanistan', ALB: 'Albania', ALG: 'Algeria', AND: 'Andorra', ANG: 'Angola', ARG: 'Argentina',
  ARM: 'Armenia', AUS: 'Australia', AUT: 'Austria', AZE: 'Azerbaijan', BAR: 'Barbados', BDI: 'Burundi',
  BEL: 'Belgium', BEN: 'Benin', BER: 'Bermuda', BFA: 'Burkina Faso', BIH: 'Bosnia and Herzegovina',
  BLR: 'Belarus', BOL: 'Bolivia', BRA: 'Brazil', BUL: 'Bulgaria', CAN: 'Canada', CGO: 'Congo',
  CHA: 'Chad', CHI: 'Chile', CHN: 'China', CIV: 'Ivory Coast', CMR: 'Cameroon', COD: 'DR Congo',
  COL: 'Colombia', CPV: 'Cape Verde', CRC: 'Costa Rica', CRO: 'Croatia', CUW: 'Curaçao', CYP: 'Cyprus',
  CZE: 'Czech Republic', DEN: 'Denmark', DOM: 'Dominican Republic', ECU: 'Ecuador', EGY: 'Egypt',
  ENG: 'England', EQG: 'Equatorial Guinea', ESP: 'Spain', EST: 'Estonia', ETH: 'Ethiopia', FIN: 'Finland',
  FRA: 'France', FRO: 'Faroe Islands', GAB: 'Gabon', GAM: 'Gambia', GEO: 'Georgia', GER: 'Germany',
  GHA: 'Ghana', GIB: 'Gibraltar', GLP: 'Guadeloupe', GNB: 'Guinea-Bissau', GRE: 'Greece', GRN: 'Grenada',
  GUF: 'French Guiana', GUI: 'Guinea', GUY: 'Guyana', HAI: 'Haiti', HON: 'Honduras', HUN: 'Hungary',
  IRL: 'Republic of Ireland', IRN: 'Iran', IRQ: 'Iraq', ISL: 'Iceland', ISR: 'Israel', ITA: 'Italy',
  JAM: 'Jamaica', JOR: 'Jordan', JPN: 'Japan', KAZ: 'Kazakhstan', KEN: 'Kenya', KOR: 'South Korea',
  KOS: 'Kosovo', KSA: 'Saudi Arabia', LBR: 'Liberia', LBY: 'Libya', LIE: 'Liechtenstein', LTU: 'Lithuania',
  LUX: 'Luxembourg', LVA: 'Latvia', MAD: 'Madagascar', MAR: 'Morocco', MDA: 'Moldova', MEX: 'Mexico',
  MKD: 'North Macedonia', MLI: 'Mali', MLT: 'Malta', MNE: 'Montenegro', MOZ: 'Mozambique', MRI: 'Mauritius',
  MSR: 'Montserrat', MTN: 'Mauritania', MTQ: 'Martinique', NED: 'Netherlands', NGA: 'Nigeria',
  NIR: 'Northern Ireland', NOR: 'Norway', NZL: 'New Zealand', OMA: 'Oman', PAN: 'Panama', PAR: 'Paraguay',
  PER: 'Peru', PHI: 'Philippines', POL: 'Poland', POR: 'Portugal', PUR: 'Puerto Rico', QAT: 'Qatar',
  ROU: 'Romania', RSA: 'South Africa', RUS: 'Russia', RWA: 'Rwanda', SCO: 'Scotland', SEN: 'Senegal',
  SKN: 'Saint Kitts and Nevis', SLE: 'Sierra Leone', SLV: 'El Salvador', SMR: 'San Marino', SRB: 'Serbia',
  SUI: 'Switzerland', SUR: 'Suriname', SVK: 'Slovakia', SVN: 'Slovenia', SWE: 'Sweden', SYR: 'Syria',
  TAN: 'Tanzania', TOG: 'Togo', TRI: 'Trinidad and Tobago', TUN: 'Tunisia', TUR: 'Turkey', UAE: 'United Arab Emirates',
  UGA: 'Uganda', UKR: 'Ukraine', URU: 'Uruguay', USA: 'United States', UZB: 'Uzbekistan', VEN: 'Venezuela',
  WAL: 'Wales', ZAM: 'Zambia', ZIM: 'Zimbabwe',
  // Historical states that appear in 1990s squads.
  YUG: 'Yugoslavia', FRY: 'FR Yugoslavia', SCG: 'Serbia and Montenegro', TCH: 'Czechoslovakia', URS: 'Soviet Union', CIS: 'CIS',
  FRG: 'West Germany', ZAI: 'Zaire',
  // Other codes seen in older articles (outdated FIFA codes, ISO codes, typos).
  ATG: 'Antigua and Barbuda', ANT: 'Netherlands Antilles', BAN: 'Bangladesh', BRB: 'Barbados', CTA: 'Central African Republic',
  CUB: 'Cuba', INA: 'Indonesia', LCA: 'Saint Lucia', PAK: 'Pakistan', THA: 'Thailand', VIN: 'Saint Vincent and the Grenadines',
  SRI: 'Sri Lanka', IRE: 'Republic of Ireland', ROM: 'Romania', SLO: 'Slovenia', LAT: 'Latvia', DRC: 'DR Congo', PRC: 'China',
  NGR: 'Nigeria', SER: 'Serbia', HRV: 'Croatia', HND: 'Honduras', SPA: 'Spain', DEU: 'Germany', PRT: 'Portugal', DNK: 'Denmark',
  CRI: 'Costa Rica', SWI: 'Switzerland', MRT: 'Mauritania', CHL: 'Chile', CUR: 'Curaçao', KVX: 'Kosovo', NMK: 'North Macedonia',
};

/**
 * ISO 3166 alpha-3 codes, used by Italian Wikipedia's squad templates ({{Bandiera|DEU}}). Only codes
 * that differ from FIFA's are listed, and none of them is a different country's FIFA code.
 */
const ISO_CODES = {
  DZA: 'Algeria', AGO: 'Angola', BGD: 'Bangladesh', BGR: 'Bulgaria', BHR: 'Bahrain', BRN: 'Bahrain', CAF: 'Central African Republic',
  CHE: 'Switzerland', COG: 'Congo', CYM: 'Cayman Islands', DEU: 'Germany', DNK: 'Denmark', HTI: 'Haiti', GRD: 'Grenada', KNA: 'Saint Kitts and Nevis', ABW: 'Aruba',
  GIN: 'Guinea', GMB: 'Gambia', GNQ: 'Equatorial Guinea', GRC: 'Greece', GTM: 'Guatemala', HRV: 'Croatia', LBN: 'Lebanon',
  LKA: 'Sri Lanka', MDG: 'Madagascar', MUS: 'Mauritius', MWI: 'Malawi', MYS: 'Malaysia', NER: 'Niger', NLD: 'Netherlands',
  PRT: 'Portugal', PRY: 'Paraguay', SAU: 'Saudi Arabia', SLB: 'Solomon Islands', SVN: 'Slovenia', TCD: 'Chad', TGO: 'Togo',
  TTO: 'Trinidad and Tobago', TZA: 'Tanzania', URY: 'Uruguay', VCT: 'Saint Vincent and the Grenadines', VNM: 'Vietnam',
  ZAF: 'South Africa', ZMB: 'Zambia', ZWE: 'Zimbabwe', ARE: 'United Arab Emirates', MNG: 'Mongolia', KGZ: 'Kyrgyzstan',
  // Italian Wikipedia's codes for historical and UK states.
  NAM: 'Namibia', SAF: 'South Africa', PHL: 'Philippines', KHM: 'Cambodia', LIB: 'Lebanon', JAP: 'Japan', PLE: 'Palestine',
  ROK: 'South Korea', TJK: 'Tajikistan', GPE: 'Guadeloupe', GDL: 'Guadeloupe', GYF: 'French Guiana', NCL: 'New Caledonia', CAR: 'Central African Republic', REU: 'Réunion', PSE: 'Palestine', TKM: 'Turkmenistan',
  JUG: 'Yugoslavia', SUN: 'Soviet Union', CSK: 'Czechoslovakia', SCG: 'Serbia and Montenegro', DDR: 'East Germany',
  GBR: 'United Kingdom', 'GB-ENG': 'England', 'GB-SCT': 'Scotland', 'GB-WLS': 'Wales', 'GB-NIR': 'Northern Ireland',
  SCT: 'Scotland', WLS: 'Wales',
  MLD: 'Moldova', FAR: 'Faroe Islands', SOM: 'Somalia', MCO: 'Monaco', MAC: 'Macau', PRK: 'North Korea', RDC: 'DR Congo', HOL: 'Netherlands',
  NZ: 'New Zealand',
};

/** Country names as French and Italian Wikipedia write them, where they differ from English. */
const FOREIGN_NAMES = {
  Allemagne: 'Germany', Angleterre: 'England', Algérie: 'Algeria', Argentine: 'Argentina', Belgique: 'Belgium', Brésil: 'Brazil',
  Cameroun: 'Cameroon', "Côte d'Ivoire": 'Ivory Coast', Croatie: 'Croatia', Danemark: 'Denmark', Écosse: 'Scotland', Espagne: 'Spain',
  'États-Unis': 'United States', Guinée: 'Guinea', Hongrie: 'Hungary', Italie: 'Italy', Maroc: 'Morocco', 'Pays-Bas': 'Netherlands',
  Pologne: 'Poland', Roumanie: 'Romania', Russie: 'Russia', Sénégal: 'Senegal', Suède: 'Sweden', Suisse: 'Switzerland', Tunisie: 'Tunisia',
  Yougoslavie: 'Yugoslavia', 'Pays de Galles': 'Wales', Irlande: 'Republic of Ireland', 'Irlande du Nord': 'Northern Ireland',
  Norvège: 'Norway', Grèce: 'Greece', Turquie: 'Turkey', Bulgarie: 'Bulgaria', Australie: 'Australia', Colombie: 'Colombia',
  'Côte d’Ivoire': 'Ivory Coast', 'Bosnie-Herzégovine': 'Bosnia and Herzegovina', Pérou: 'Peru', Nigéria: 'Nigeria', Haïti: 'Haiti', Bénin: 'Benin',
  'République tchèque': 'Czech Republic', Tchéquie: 'Czech Republic', Slovaquie: 'Slovakia', Slovénie: 'Slovenia', Autriche: 'Austria',
  Égypte: 'Egypt', Équateur: 'Ecuador', Chili: 'Chile', Mexique: 'Mexico', Japon: 'Japan', 'Corée du Sud': 'South Korea',
  Géorgie: 'Georgia', Arménie: 'Armenia', Islande: 'Iceland', Finlande: 'Finland', Lituanie: 'Lithuania', Lettonie: 'Latvia',
  Estonie: 'Estonia', Ukraine: 'Ukraine', Biélorussie: 'Belarus', Serbie: 'Serbia', Monténégro: 'Montenegro', Macédoine: 'North Macedonia',
  'Macédoine du Nord': 'North Macedonia', Albanie: 'Albania', Chypre: 'Cyprus', Israël: 'Israel', Libye: 'Libya', Mauritanie: 'Mauritania',
  'Guinée-Bissau': 'Guinea-Bissau', 'Guinée équatoriale': 'Equatorial Guinea', 'Cap-Vert': 'Cape Verde', Gambie: 'Gambia',
  'République démocratique du Congo': 'DR Congo', 'RD Congo': 'DR Congo', 'Afrique du Sud': 'South Africa', Zambie: 'Zambia',
  Namibie: 'Namibia', Comores: 'Comoros', 'Centrafrique': 'Central African Republic', 'République centrafricaine': 'Central African Republic',
  Tchad: 'Chad', Éthiopie: 'Ethiopia', Ouganda: 'Uganda', Uruguay: 'Uruguay', Paraguay: 'Paraguay', Venezuela: 'Venezuela',
  Bolivie: 'Bolivia', Jamaïque: 'Jamaica', Canada: 'Canada', Australie: 'Australia', 'Nouvelle-Zélande': 'New Zealand', Chine: 'China',
  Iran: 'Iran', Irak: 'Iraq', Syrie: 'Syria', Liban: 'Lebanon', Jordanie: 'Jordan', Arabie: 'Saudi Arabia', 'Arabie saoudite': 'Saudi Arabia',
  'Trinité-et-Tobago': 'Trinidad and Tobago', Martinique: 'Martinique', Guadeloupe: 'Guadeloupe', Guyane: 'French Guiana',
  Madagascar: 'Madagascar', Maurice: 'Mauritius', Togo: 'Togo', Mali: 'Mali', Niger: 'Niger', Ghana: 'Ghana', Gabon: 'Gabon',
  Congo: 'Congo', Angola: 'Angola', Burundi: 'Burundi', Rwanda: 'Rwanda', Kenya: 'Kenya', Burkina: 'Burkina Faso',
  Germania: 'Germany', Inghilterra: 'England', Francia: 'France', Spagna: 'Spain', Brasile: 'Brazil', Olanda: 'Netherlands',
  Italia: 'Italy', Grecia: 'Greece', Libia: 'Libya', 'Serbia e Montenegro': 'Serbia and Montenegro',
  'République Démocratique du Congo': 'DR Congo', 'République du Congo': 'Congo', "République d'Irlande": 'Republic of Ireland',
  'République fédérale de Yougoslavie': 'FR Yugoslavia', 'Nouvelle-Calédonie': 'New Caledonia', Vénézuéla: 'Venezuela',
  'Serbie-et-Monténégro': 'Serbia and Montenegro', Bretagne: 'France',
  'Paesi Bassi': 'Netherlands', Svizzera: 'Switzerland', Svezia: 'Sweden', Danimarca: 'Denmark', Argentina: 'Argentina',
};

const NAME_ALIASES = {
  'Ireland': 'Republic of Ireland', "Côte d'Ivoire": 'Ivory Coast', 'Cote d\'Ivoire': 'Ivory Coast',
  'Czechia': 'Czech Republic', 'Democratic Republic of the Congo': 'DR Congo', 'Türkiye': 'Turkey',
  'Korea Republic': 'South Korea', 'USA': 'United States', 'The Gambia': 'Gambia',
  'Holland': 'Netherlands', 'Congo DR': 'DR Congo', 'Bosnia': 'Bosnia and Herzegovina', 'Macedonia': 'North Macedonia',
  'Republic of Kosovo': 'Kosovo', 'Guinea Bissau': 'Guinea-Bissau', 'Turkiye': 'Turkey', 'brasil': 'Brazil',
};

/** Returns [countryName, recognised]. Unrecognised values are passed through for the report. */
export function nationalityFrom(value) {
  // Italian Wikipedia gives a period for historical flags: "GEO 1990-2004", "COD 1997-2003".
  const v = value.trim().replace(/^([A-Z]{3})\s+\d{4}(?:\s*-\s*\d{4})?$/, '$1').replace(/^(\p{L}{4,})\s+\d{4}(?:\s*-\s*\d{4})?$/u, '$1'); // also "Libia 1977-2011"
  if (NATIONALITY_CODES[v.toUpperCase()]) return [NATIONALITY_CODES[v.toUpperCase()], true];
  if (ISO_CODES[v.toUpperCase()]) return [ISO_CODES[v.toUpperCase()], true];
  if (NAME_ALIASES[v]) return [NAME_ALIASES[v], true];
  if (FOREIGN_NAMES[v]) return [FOREIGN_NAMES[v], true];
  if (Object.values(NATIONALITY_CODES).includes(v)) return [v, true];
  // A full country name we don't list (e.g. "Sri Lanka") is fine as it is. Only unknown short codes need attention.
  if (v.length > 3 && /^[A-Z][a-zA-Z .'-]+$/.test(v)) return [v, true];
  return [v || 'Unknown', false];
}
