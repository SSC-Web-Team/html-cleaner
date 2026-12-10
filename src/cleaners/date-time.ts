import { SHOW_TEXT } from '../utils/constants.ts';
import type { ContentLanguage } from './foreign-language.ts';

const MONTHS_EN = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
const MONTHS_FR = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

const NBSP = '\u00A0';
const pad = (n: number | string) => String(n).padStart(2, '0');
const stripAccents = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '');

// Unaccented spellings (fevrier, aout, decembre) are accepted too
const monthNumber = (month: string, months: string[]) =>
  months.map(stripAccents).indexOf(stripAccents(month.toLowerCase())) + 1;

const monthNames = (months: string[]) => [...months, ...months.map(stripAccents)].join('|');

const PERIOD = '[ap]\\.?m\\.?';
const HOUR_12 = '(?:1[0-2]|0?[1-9])';

const to24Hours = (hour: string, period = '') => {
  let hours = Number(hour);

  if (/^p/i.test(period) && hours < 12) {
    hours += 12;
  } else if (/^a/i.test(period) && hours === 12) {
    hours = 0;
  }

  return hours;
};

const normalizePeriod = (period: string) => {
  if (!period) return period;
  return /^p/i.test(period) ? 'pm' : 'am';
};

type Rule = {
  regex: RegExp;
  format: (match: RegExpMatchArray) => { dateTime: string; text: string };
};

const rules: Rule[] = [
  // English date: "September 30, 2026"
  {
    regex: new RegExp(`\\b(${monthNames(MONTHS_EN)})\\s+(\\d{1,2})(,?)\\s+(\\d{4})\\b`, 'gi'),
    format: ([, month, day, comma, year]) => ({
      dateTime: `${year}-${pad(monthNumber(month, MONTHS_EN))}-${pad(day)}`,
      text: `${month}${NBSP}${day}${comma} ${year}`,
    }),
  },
  // French date: "30 septembre 2026" / "1er septembre 2026"
  {
    regex: new RegExp(`\\b(\\d{1,2})(er)?\\s+(${monthNames(MONTHS_FR)})\\s+(\\d{4})\\b`, 'gi'),
    format: ([, day, er = '', month, year]) => ({
      dateTime: `${year}-${pad(monthNumber(month, MONTHS_FR))}-${pad(day)}`,
      text: `${day}${er}${NBSP}${month} ${year}`,
    }),
  },
  // English date without a year: "October 26"
  {
    regex: new RegExp(`\\b(${monthNames(MONTHS_EN)})\\s+(\\d{1,2})\\b`, 'gi'),
    format: ([, month, day]) => ({
      dateTime: `${pad(monthNumber(month, MONTHS_EN))}-${pad(day)}`,
      text: `${month}${NBSP}${day}`,
    }),
  },
  // First hour of an English time range, which shares the period of the end time: "1" in "1 to 2 pm"
  {
    regex: new RegExp(
      `\\b(${HOUR_12})(?=\\s+(?:to|and|-|–)\\s+${HOUR_12}(?::\\d{2})?\\s?(${PERIOD})(?!\\w))`,
      'gi',
    ),
    format: ([, hour, period]) => ({
      dateTime: `${pad(to24Hours(hour, period))}:00`,
      text: `${hour} ${normalizePeriod(period)}`,
    }),
  },
  // English time: "3:30 p.m."
  {
    regex: new RegExp(`\\b(\\d{1,2}):(\\d{2})(?:\\s?(${PERIOD}))?(?!\\w)`, 'gi'),
    format: ([_text, hour, minutes, period]) => ({
      dateTime: `${pad(to24Hours(hour, period))}:${minutes}`,
      text: period ? `${hour}:${minutes} ${normalizePeriod(period)}` : _text,
    }),
  },
  // English time without minutes: "2 pm"
  {
    regex: new RegExp(`(?<![\\d:])\\b(${HOUR_12})\\s?(${PERIOD})(?!\\w)`, 'gi'),
    format: ([_text, hour, period]) => ({
      dateTime: `${pad(to24Hours(hour, period))}:00`,
      text: `${hour} ${normalizePeriod(period)}`,
    }),
  },
  // French time: "15 h 30" / "15h30" / "15 h"
  {
    regex: /\b(\d{1,2})\s*h(?:\s*(\d{2}))?\b/gi,
    format: ([, hour, minutes]) => ({
      dateTime: `${pad(hour)}:${minutes ?? '00'}`,
      text: minutes ? `${hour}${NBSP}h${NBSP}${minutes}` : `${hour}${NBSP}h`,
    }),
  },
  // English month and year without day: "January 2027"
  {
    regex: new RegExp(`\\b(${monthNames(MONTHS_EN)})\\s+(\\d{4})\\b`, 'gi'),
    format: ([, month, year]) => ({
      dateTime: `${year}-${pad(monthNumber(month, MONTHS_EN))}`,
      text: `${month}${NBSP}${year}`,
    }),
  },
  // French month and year without day: "janvier 2027"
  {
    regex: new RegExp(`\\b(${monthNames(MONTHS_FR)})\\s+(\\d{4})\\b`, 'gi'),
    format: ([, month, year]) => ({
      dateTime: `${year}-${pad(monthNumber(month, MONTHS_FR))}`,
      text: `${month}${NBSP}${year}`,
    }),
  },
  // Number and unit words (e.g., "93 days", "25 GB", "93 jours", "25 Go"): matches digit(s) followed by common units
  {
    regex:
      /\b(\d+)\s+(days?|weeks?|months?|years?|hours?|minutes?|seconds?|gb|mb|kb|tb|pb|jours?|semaines?|mois|années?|heures?|minutes?|secondes?|go|mo|ko|to|po)\b/gi,
    format: ([, number, unit]) => ({
      dateTime: '',
      text: `${number}${NBSP}${unit}`,
    }),
  },
];

function getTextNodes(document: Document): Text[] {
  const walker = document.createTreeWalker(document.body, SHOW_TEXT);
  const textNodes: Text[] = [];
  let node: Node | null;

  while ((node = walker.nextNode())) {
    textNodes.push(node as Text);
  }

  return textNodes;
}

export function addDateTimeTags(document: Document, _language: ContentLanguage = 'en'): void {
  rules.forEach(({ regex, format }) => {
    getTextNodes(document).forEach((textNode) => {
      // Skip text that is already tagged
      if (textNode.parentElement?.closest('time')) {
        return;
      }

      const matches = [...textNode.data.matchAll(regex)];

      if (matches.length === 0) {
        return;
      }

      const fragment = document.createDocumentFragment();
      let lastIndex = 0;

      matches.forEach((match) => {
        const { dateTime, text: formattedText } = format(match);

        fragment.append(textNode.data.slice(lastIndex, match.index));

        if (dateTime) {
          const time = document.createElement('time');
          time.className = 'nowrap';
          time.setAttribute('datetime', dateTime);
          time.textContent = formattedText;
          fragment.append(time);
        } else {
          fragment.append(formattedText);
        }

        lastIndex = match.index + match[0].length;
      });

      fragment.append(textNode.data.slice(lastIndex));
      textNode.replaceWith(fragment);
    });
  });
}
