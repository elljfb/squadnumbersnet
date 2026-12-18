/**
 * Photos used in articles. All are from Wikimedia Commons under licences that allow commercial use
 * as long as the photographer is credited, so every entry needs author, licence and source.
 */
import type { ImageMetadata } from 'astro';
import abraham from '../assets/articles/tammy-abraham-chelsea.jpg';
import ballotta from '../assets/articles/marco-ballotta.jpg';
import beckham from '../assets/articles/david-beckham-free-kick.jpg';
import boulahrouz from '../assets/articles/khalid-boulahrouz.jpg';
import cassano from '../assets/articles/antonio-cassano-inter-99.jpg';
import donnarumma from '../assets/articles/gianluigi-donnarumma-milan-99.jpg';
import giggs from '../assets/articles/ryan-giggs-united.jpg';
import hasselbaink from '../assets/articles/jimmy-floyd-hasselbaink.jpg';
import ikeme from '../assets/articles/carl-ikeme-wolves.jpg';
import pellissier from '../assets/articles/sergio-pellissier-chievo.jpg';
import ruiPatricio from '../assets/articles/rui-patricio-portugal.jpg';
import saka from '../assets/articles/bukayo-saka-arsenal.jpg';
import sevens from '../assets/articles/ronaldo-shevchenko-sevens.jpg';
import terry from '../assets/articles/john-terry-chelsea.jpg';
import torres from '../assets/articles/fernando-torres-chelsea.jpg';
import totti from '../assets/articles/francesco-totti-roma.jpg';

export interface ArticleImage {
  src: ImageMetadata;
  alt: string;
  author: string;
  licence: string;
  licenceUrl: string;
  /** The photo's page on Wikimedia Commons. */
  source: string;
  /** Part of the photo to keep when it's cropped for cards and sharing (a sharp position). */
  focus?: 'top' | 'bottom' | 'left' | 'right' | 'center';
}

const commons = (file: string) => `https://commons.wikimedia.org/wiki/File:${file}`;
const cc = (code: 'by' | 'by-sa', version: string) => ({
  licence: `CC ${code.toUpperCase()} ${version}`,
  licenceUrl: `https://creativecommons.org/licenses/${code}/${version}/`,
});

const images = {
  torres: {
    src: torres,
    alt: 'Fernando Torres, in Chelsea blue, shields the ball from Arsenal defender Laurent Koscielny',
    author: 'Ronnie Macdonald',
    ...cc('by', '2.0'),
    source: commons('Fernando_Torres_%26_Laurent_Koscielny.jpg'),
  },
  hasselbaink: {
    src: hasselbaink,
    alt: 'Jimmy Floyd Hasselbaink looking down, with young supporters around him',
    author: 'Ben Sutherland',
    ...cc('by', '2.0'),
    source: commons('Jimmy_Floyd_Hasselbaink.jpg'),
  },
  boulahrouz: {
    src: boulahrouz,
    alt: 'Khalid Boulahrouz applauding in a dark blue Chelsea tracksuit',
    author: 'Mark Freeman',
    ...cc('by', '2.0'),
    source: commons('Boulahrouz_Chelsea.jpg'),
  },
  abraham: {
    src: abraham,
    alt: 'Tammy Abraham on the pitch in a white Chelsea away kit, with a 9 on his shorts',
    author: '@cfcunofficial (Chelsea Debs)',
    ...cc('by-sa', '2.0'),
    source: commons('Norwich_2_Chelsea_3_(48617180661).jpg'),
  },
  totti: {
    src: totti,
    alt: 'Francesco Totti about to strike the ball in a dark red Roma shirt, with a 10 on his shorts',
    author: 'Warrenfish',
    ...cc('by-sa', '3.0'),
    source: commons('Francesco_Totti_Chelsea_vs_AS-Roma_10AUG2013.jpg'),
    focus: 'top',
  },
  giggs: {
    src: giggs,
    alt: 'Ryan Giggs running in Manchester United red, with an 11 on his shorts',
    author: 'Gordon Flood',
    ...cc('by', '2.0'),
    source: commons('Ryan_Giggs_United.jpg'),
  },
  terry: {
    src: terry,
    alt: 'John Terry, with 26 on the back of his Chelsea shirt, watches the referee signal',
    author: 'Andrea Sartorati',
    ...cc('by', '2.0'),
    source: commons('John_Terry_Paul_Robinson_Mike_Jones_-_Chelsea_vs_Bolton_Wanderers.jpg'),
  },
  pellissier: {
    src: pellissier,
    alt: 'Sergio Pellissier, hands on hips, in a yellow Chievo kit with 31 on the shorts',
    author: 'Jon Candy, edited by Danyele',
    ...cc('by-sa', '2.0'),
    source: commons('Cardiff_City_FC_v_AC_ChievoVerona,_3_August_2013_-_Sergio_Pellissier_(edited).jpg'),
  },
  ruiPatricio: {
    src: ruiPatricio,
    alt: "Rui Patrício, in a black goalkeeper's shirt numbered 1, lines up next to Cristiano Ronaldo, number 7, for Portugal",
    author: 'Анна Нэсси',
    ...cc('by-sa', '3.0'),
    source: commons('Rui_Patr%C3%ADcio_%26_Cristiano_Ronaldo.jpg'),
  },
  ikeme: {
    src: ikeme,
    alt: 'Carl Ikeme in a dark Wolverhampton Wanderers goalkeeper kit',
    author: 'Æthelred',
    ...cc('by-sa', '3.0'),
    source: commons('Carl_Ikeme.jpg'),
  },
  ballotta: {
    src: ballotta,
    alt: 'Marco Ballotta in a Lazio tracksuit, speaking into a television microphone',
    author: 'Florian K',
    ...cc('by-sa', '3.0'),
    source: commons('Marco_Ballotta.JPG'),
  },
  sevens: {
    src: sevens,
    alt: "Cristiano Ronaldo of Manchester United faces Chelsea's Andriy Shevchenko, who holds the ball up and has 7 on his back",
    author: 'Sam & Emer',
    ...cc('by', '2.0'),
    source: commons('Cristiano_Ronaldo_and_Andriy_Shevchenko,_2007.jpg'),
  },
  beckham: {
    src: beckham,
    alt: 'David Beckham, in number 7, strikes a free kick towards a wall of players, seen from high in the stand',
    author: 'Paul Foster',
    ...cc('by-sa', '2.0'),
    source: commons('David_Beckham_taking_a_free_kick_-_geograph.org.uk_-_7626153.jpg'),
  },
  saka: {
    src: saka,
    alt: "Bukayo Saka, head and shoulders, in Arsenal's dark blue shirt",
    author: 'Chensiyuan',
    ...cc('by-sa', '4.0'),
    source: commons('1_bukayo_saka_arsenal_2025_(cropped).jpg'),
  },
  cassano: {
    src: cassano,
    alt: 'Antonio Cassano seen from behind in an Inter shirt with his name and the number 99',
    author: 'danheap77, edited by Danyele',
    ...cc('by', '2.0'),
    source: commons('Antonio_Cassano_-_Milan_Derby_-_February_2013.jpg'),
    focus: 'top',
  },
  donnarumma: {
    src: donnarumma,
    alt: 'Gianluigi Donnarumma in a gold Milan goalkeeper kit with 99 on the shorts',
    author: 'goatling',
    ...cc('by-sa', '2.0'),
    source: commons('Gianluigi_Donnarumma_ICC_2016.jpg'),
  },
} satisfies Record<string, ArticleImage>;

export type ArticleImageId = keyof typeof images;
export const articleImages: Record<ArticleImageId, ArticleImage> = images;
