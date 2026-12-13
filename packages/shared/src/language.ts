import type { Locale } from './auth';

/** Share of Arabic letters among all letters above which a message counts as Arabic. */
export const ARABIC_LETTER_SHARE = 0.3;

const ARABIC_LETTER = /\p{Script=Arabic}/u;
const LETTER = /\p{L}/u;

/**
 * The language of a chat message, so the agent answers in it (Arabic in → Arabic out).
 *
 * Counts letters only, so digits, times and emoji do not tip the balance; a mixed message such as
 * "عايز dentist بكرة" is Arabic. Returns `fallback` when the text has no letters at all ("16:00").
 */
export function detectLocale(text: string, fallback: Locale = 'en'): Locale {
  let letters = 0;
  let arabic = 0;
  for (const char of text) {
    if (!LETTER.test(char)) continue;
    letters++;
    if (ARABIC_LETTER.test(char)) arabic++;
  }
  if (letters === 0) return fallback;
  return arabic / letters >= ARABIC_LETTER_SHARE ? 'ar' : 'en';
}
