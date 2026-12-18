/**
 * The list of articles, newest first. Each one's text is in src/pages/articles/<slug>.astro.
 * To add one: add an entry here, its photos to article-images.ts, and the page itself.
 */
import type { ArticleImageId } from './article-images';

export interface Article {
  slug: string;
  title: string;
  /** For breadcrumbs. */
  shortTitle: string;
  /** For search results and cards. */
  description: string;
  /** Opening line under the headline. */
  standfirst: string;
  image: ArticleImageId;
  caption: string;
  /** YYYY-MM-DD */
  published: string;
  /** Set when the text changes in a way readers should know about. */
  updated?: string;
  sources: { label: string; href: string }[];
}

const wiki = (title: string, page = title) => ({
  label: `Wikipedia: ${title}`,
  href: `https://en.wikipedia.org/wiki/${encodeURI(page.replaceAll(' ', '_'))}`,
});

export const articles: Article[] = [
  {
    slug: 'chelsea-number-9-curse',
    title: "Chelsea's number 9: the players behind the 'curse'",
    shortTitle: "Chelsea's number 9",
    description: "Every Chelsea number 9 since squad numbers began in 1993, and how three of the club's league titles came without one.",
    standfirst: 'Fourteen players have worn it since Jimmy Floyd Hasselbaink left. Only one lasted more than two seasons.',
    image: 'torres',
    caption: "Fernando Torres holds off Arsenal's Laurent Koscielny in April 2012.",
    published: '2026-12-18',
    sources: [
      { label: "Goal: Tuchel on Chelsea's 'cursed' number 9 shirt", href: 'https://www.goal.com/en/news/tuchel-chelsea-cursed-number-9-shirt/blt45649e7d5ec88a12' },
      { label: 'Yahoo Sport: "Nobody wants to touch it"', href: 'https://uk.sports.yahoo.com/news/nobody-wants-touch-cursed-chelsea-213011369.html' },
      { label: 'Chelsea FC: squad numbers for the 2026–27 season', href: 'https://www.chelseafc.com/en/news/article/chelsea-squad-numbers-confirmed-for-the-2026-27-season' },
      wiki('Chris Sutton'),
      wiki('Jimmy Floyd Hasselbaink'),
      wiki('Khalid Boulahrouz'),
      wiki('Steve Sidwell'),
      wiki('Fernando Torres'),
      wiki('Radamel Falcao'),
      wiki('Álvaro Morata'),
      wiki('Romelu Lukaku'),
      wiki('Pierre-Emerick Aubameyang'),
      wiki('Liam Delap'),
      wiki('João Pedro', 'João Pedro (footballer, born 2001)'),
      wiki('Chelsea F.C.'),
    ],
  },
  {
    slug: 'longest-squad-number-spells',
    title: 'One club, one number: the longest spells in the same shirt',
    shortTitle: 'One club, one number',
    description: "Giggs's 11, Totti's 10, Terry's 26: the players who kept one squad number at one club the longest, from 30 years of records.",
    standfirst: 'Ryan Giggs was Manchester United\'s number 11 for 21 seasons in a row. Nobody else in our records has matched that at any club.',
    image: 'totti',
    caption: 'Francesco Totti playing for Roma against Chelsea in Washington DC in August 2013.',
    published: '2026-12-18',
    sources: [
      wiki('Ryan Giggs'),
      wiki('Francesco Totti'),
      wiki('Javier Zanetti'),
      wiki('John Terry'),
      wiki('Alessandro Del Piero'),
      wiki('Paolo Maldini'),
      wiki('Sergio Pellissier'),
      wiki('Manuel Neuer'),
    ],
  },
  {
    slug: 'goalkeepers-outfield-numbers',
    title: 'The goalkeepers who wore outfield numbers',
    shortTitle: 'Goalkeepers in outfield numbers',
    description: 'A keeper in 10 because of a bet, another in 11 as a tribute: the goalkeepers who have worn numbers 2 to 11 in the top five leagues.',
    standfirst: 'One did it because of a bet. Another did it for a fellow goalkeeper with leukaemia. Most did it in Italy.',
    image: 'ruiPatricio',
    caption: 'Rui Patrício in the number 1 for Portugal at the 2018 World Cup, just before he joined Wolves and chose 11.',
    published: '2026-12-18',
    sources: [
      { label: 'Goal Italia: why Lupatelli wore number 10 at Chievo (in Italian)', href: 'https://www.goal.com/it/notizie/lupatelli-numero-10-perche-chievo/b7uulrmcpi93zh0ik5g0ve1x' },
      wiki('Cristiano Lupatelli'),
      wiki('Rui Patrício'),
      wiki('Carl Ikeme'),
      wiki('Luca Bucci'),
      wiki('Marco Ballotta'),
      wiki('Jonathan de Guzmán'),
      wiki('Edgar Davids'),
      wiki('Osvaldo Ardiles'),
      wiki('Squad number (association football)'),
    ],
  },
  {
    slug: 'number-7-became-a-forwards-shirt',
    title: "How the number 7 became a forward's shirt",
    shortTitle: "Number 7, the forward's shirt",
    description: 'In the 1990s about one number 7 in four was a forward. Now it is more than half. What 30 years of squad lists say about the change.',
    standfirst: 'It used to belong to a midfielder. Three decades of squad lists show when that stopped being true.',
    image: 'sevens',
    caption: 'Two number 7s, both forwards: Cristiano Ronaldo and Andriy Shevchenko in September 2007.',
    published: '2026-12-18',
    sources: [wiki('Squad number (association football)')],
  },
  {
    slug: 'why-serie-a-loves-99',
    title: 'Why Serie A is the home of the number 99',
    shortTitle: 'Serie A and the number 99',
    description: 'From Cassano to Donnarumma, most of the 99s in our records played in Italy. How it started, who wore it, and why England has not joined in.',
    standfirst: 'Every number from 1 to 99 has been worn in Serie A. No other big league uses the high ones as often.',
    image: 'cassano',
    caption: 'Antonio Cassano in 99 for Inter during the Milan derby of February 2013.',
    published: '2026-12-18',
    sources: [
      wiki('Squad number (association football)'),
      wiki('Antonio Cassano'),
      wiki('Gianluigi Donnarumma'),
      wiki('Iván Zamorano'),
      { label: 'AC Milan: where it all began for our number 99', href: 'https://www.acmilan.com/en/news/articles/history/2019-12-12/tbt-where-it-all-began-for-our-number-99' },
      { label: 'Goal Italia: why Donnarumma could not wear 99 at PSG (in Italian)', href: 'https://www.goal.com/it/notizie/donnarumma-al-psg-non-potra-avere-il-numero-99-e-vietato-dal-regolamento-della-ligue-1/snghy5lcgq6s1wmqdse4lrxi3' },
      { label: 'Goal Italia: Ligue 1 allows 99 (in Italian)', href: 'https://www.goal.com/it/notizie/donnarumma-maglia-99-autorizzati-numeri-ligue-1/bltc102d08a3f40f954' },
    ],
  },
];

export function getArticle(slug: string): Article {
  const article = articles.find((a) => a.slug === slug);
  if (!article) throw new Error(`No entry for article "${slug}" in src/lib/articles.ts`);
  return article;
}
