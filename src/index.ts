import beautify from 'js-beautify';
import { JSDOM } from 'jsdom';

import { cleanAttributes } from './cleaners/attributes.ts';
import { cleanElements } from './cleaners/elements.ts';
import { cleanFormatting } from './cleaners/formatting.ts';
import { addDateTimeTags } from './cleaners/date-time.ts';
import { unwrapOutlookSafeLinks } from './cleaners/outlook-safe-links.ts';
import { cleanFrenchTypography } from './cleaners/french-typography.ts';
import { removeHomepageUtmCodes } from './cleaners/utm-codes.ts';
import { rewriteCanadaLinks } from './cleaners/canada-links.ts';
import { addTableOfContents } from './cleaners/toc.ts';
import { addFootnotes } from './cleaners/footnotes.ts';
import { applyEmphasisActions, type EmphasisAction } from './cleaners/emphasis.ts';
import {
  findForeignLanguageOccurrences,
  type ForeignLanguageOccurrence,
  wrapForeignLanguageOccurrences,
} from './cleaners/foreign-language.ts';
import type { ContentLanguage } from './cleaners/foreign-language.ts';

export type { ContentLanguage };
export type ContentPlatform = 'myssc' | 'canada';

export function getForeignLanguageWords(
  html: string,
  language: ContentLanguage,
): ForeignLanguageOccurrence[] {
  const { document } = new JSDOM(html).window;

  return findForeignLanguageOccurrences(document, language);
}

export function addForeignLanguageSpans(
  html: string,
  language: ContentLanguage,
  selectedOccurrences: number[],
): string {
  const { document } = new JSDOM(html).window;

  wrapForeignLanguageOccurrences(document, language, selectedOccurrences);

  return formatDocument(document);
}

export function cleanHtml(
  html: string,
  language: ContentLanguage = 'en',
  platform: ContentPlatform = 'myssc',
  emphasisActions: EmphasisAction[] = [],
): string {
  // Simple text-based cleanup
  html = html.trim();

  // Parse HTML
  const dom = new JSDOM(html);
  const { document } = dom.window;

  // Run cleanup modules
  unwrapOutlookSafeLinks(document);
  if (platform === 'canada') {
    rewriteCanadaLinks(document);
  }
  removeHomepageUtmCodes(document);
  cleanAttributes(document);
  cleanElements(document);
  cleanFormatting(document);
  addDateTimeTags(document, language);

  if (language === 'fr') {
    cleanFrenchTypography(document);
  }

  applyEmphasisActions(document, emphasisActions);

  const result = document.body?.innerHTML ?? '';

  const formatted = beautify.html(result, {
    indent_size: 2,
    max_preserve_newlines: 1,
    preserve_newlines: true,
    wrap_line_length: 0,
  });

  return addBlockSpacing(formatted);
}

export function generateToc(
  html: string,
  language: ContentLanguage = 'en',
  platform: ContentPlatform = 'myssc',
): string {
  const { document } = new JSDOM(html.trim()).window;

  addDateTimeTags(document, language);
  addTableOfContents(document, language, platform);

  return formatDocument(document);
}

// Returns null when the HTML contains no footnotes to convert
export function generateFootnotes(
  html: string,
  language: ContentLanguage = 'en',
  platform: ContentPlatform = 'myssc',
): string | null {
  const { document } = new JSDOM(html.trim()).window;

  addDateTimeTags(document, language);

  if (!addFootnotes(document, language, platform)) {
    return null;
  }

  // The serializer leaves < and > raw in attributes; the MySSC+ component expects them escaped
  return formatDocument(document).replace(
    /data-text="([^"]*)"/g,
    (_, value: string) => `data-text="${value.replace(/</g, '&lt;').replace(/>/g, '&gt;')}"`,
  );
}

function formatDocument(document: Document): string {
  const formatted = beautify.html(document.body?.innerHTML ?? '', {
    indent_size: 2,
    max_preserve_newlines: 1,
    preserve_newlines: true,
    wrap_line_length: 0,
  });

  return addBlockSpacing(formatted);
}

const tagsWithSpacing = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'div',
  'table',
]);
const voidTags = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

function addBlockSpacing(html: string): string {
  const openTags: { name: string; hasParagraph: boolean }[] = [];
  const lines = html.split('\n');
  const formattedLines: string[] = [];

  lines.forEach((line) => {
    const firstTag = line.match(/^\s*<([a-z][\w:-]*)\b[^>]*>/i);
    const firstTagName = firstTag?.[1].toLowerCase();
    let cell: (typeof openTags)[number] | undefined;

    for (let index = openTags.length - 1; index >= 0; index--) {
      if (openTags[index].name === 'td') {
        cell = openTags[index];
        break;
      }
    }

    const isFirstParagraphInCell = firstTagName === 'p' && cell !== undefined && !cell.hasParagraph;
    const isFirstChildOfParent =
      openTags.length > 0 &&
      formattedLines[formattedLines.length - 1]?.match(/^\s*<[a-z][\w:-]*\b[^>]*>\s*$/i);

    if (
      isFirstParagraphInCell ||
      (firstTagName &&
        tagsWithSpacing.has(firstTagName) &&
        !openTags.some((tag) => tag.name === 'ul') &&
        !isFirstChildOfParent)
    ) {
      if (isFirstParagraphInCell && cell) {
        cell.hasParagraph = true;
      } else if (formattedLines.length > 0 && formattedLines[formattedLines.length - 1] !== '') {
        formattedLines.push('');
      }
    }

    for (const [, closing, tagName] of line.matchAll(/<(\/)?([a-z][\w:-]*)\b[^>]*>/gi)) {
      const name = tagName.toLowerCase();

      if (closing) {
        let index = -1;

        for (let currentIndex = openTags.length - 1; currentIndex >= 0; currentIndex--) {
          if (openTags[currentIndex].name === name) {
            index = currentIndex;
            break;
          }
        }

        if (index !== -1) {
          openTags.length = index;
        }
      } else if (!voidTags.has(name)) {
        openTags.push({ name, hasParagraph: false });
      }
    }

    formattedLines.push(line);
  });

  return formattedLines.join('\n');
}
