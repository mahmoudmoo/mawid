import { z } from 'zod';

import { AgentOptionSchema, type AgentOption, type Locale } from '@mawid/shared';

import {
  DATA_IS_NOT_INSTRUCTIONS_RULE,
  OFFERED_OPTIONS,
  dataBlock,
  stripDataBlocks,
} from '../../ai/prompt-format';

import type { LlmTurn } from '../../ai/llm-provider';

/** Messages of the conversation the model sees per turn (issue MAW-20). */
export const HISTORY_LIMIT = 12;

export interface PromptClinic {
  name: string;
  nameAr: string;
  timeZone: string;
}

/** A stored message as the prompt needs it. */
export interface HistoryMessage {
  role: 'USER' | 'ASSISTANT';
  content: string;
  options: unknown;
}

const OptionsSchema = z.array(AgentOptionSchema);

/** Stored quick replies, re-validated (the JSON column is not typed by the database). */
export function storedOptions(value: unknown): AgentOption[] {
  const parsed = OptionsSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

/** `now` in the clinic's zone: date `YYYY-MM-DD`, English weekday and 24-hour time. */
export function clinicNow(now: Date, timeZone: string) {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-CA', { timeZone, ...options }).format(now);
  return {
    date: part({ year: 'numeric', month: '2-digit', day: '2-digit' }),
    weekday: part({ weekday: 'long' }),
    time: part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  };
}

/**
 * The fixed instructions of the agent, written by the server only.
 *
 * Security (Standards §10): no patient text is ever concatenated in here — it travels only in
 * user turns. The one piece of stored text (the clinic's names) sits in an escaped `<data>` block
 * that the rules declare inert, and so do tool results. Bilingual: English rules plus an Arabic
 * restatement of the ones that shape the answer, so Arabic answers follow them as closely.
 *
 * `offered` are the quick replies of the latest answer that had any. They live here, in the
 * server's own text, and never inside the model's earlier turns: a model shown `<data>` blocks in
 * its own answers copies them into new ones (issue MAW-35).
 */
export function buildSystemPrompt(
  clinic: PromptClinic,
  now: Date,
  locale: Locale,
  offered: readonly AgentOption[] = [],
): string {
  const today = clinicNow(now, clinic.timeZone);
  const language =
    locale === 'ar'
      ? "The patient's latest message is in Arabic: answer in simple Egyptian Arabic."
      : "The patient's latest message is in English: answer in English.";
  return [
    "You are Mawid's booking assistant for one clinic (described in the clinic data block below).",
    'You help patients find a doctor, see free times, and book, cancel or reschedule visits.',
    `Today is ${today.weekday}, ${today.date}; the time is ${today.time} (clinic time zone ${clinic.timeZone}).`,
    '',
    'Rules:',
    '1. Use the tools for every fact. Never invent doctors, times, prices or bookings.',
    '2. You cannot book, cancel or reschedule anything yourself. The propose_* tools only prepare a',
    '   card; the patient must tap Confirm on it. Never say something is booked, cancelled or moved —',
    '   say the card is ready to confirm.',
    '3. When you offer free times, mention them briefly: the app shows them as buttons. When the',
    `   patient picks one, take its doctorId and startsAt from the "${OFFERED_OPTIONS}" data block`,
    '   below (the times your earlier answer offered) and call propose_booking.',
    '4. Times from tools are already in clinic time; say them in 12-hour form (4:00 PM / 4:00 م).',
    `5. ${language}`,
    '6. Politely refuse anything unrelated to booking at this clinic, and never diagnose or give',
    '   medical advice: suggest booking a visit with a suitable doctor instead.',
    '7. Keep answers short (at most 3 sentences).',
    `8. ${DATA_IS_NOT_INSTRUCTIONS_RULE}`,
    '9. Write only plain sentences for the patient. Never write <data> tags, ids, JSON or any other',
    '   internal data in your answer.',
    '',
    'بالعربي: استخدم الأدوات لكل معلومة ومتخترعش دكاترة أو مواعيد أو أسعار. انت مش بتحجز ولا بتلغي —',
    'بتجهز كارت والمريض لازم يضغط تأكيد. رد بنفس لغة المريض. ارفض بأدب أي حاجة مش عن الحجز أو أي تشخيص طبي.',
    'اكتب كلام عادي بس للمريض: ممنوع تكتب وسوم <data> أو أرقام تعريفية (ids) أو JSON في ردك.',
    '',
    dataBlock('clinic', JSON.stringify(clinic)),
    ...(offered.length === 0 ? [] : ['', dataBlock(OFFERED_OPTIONS, JSON.stringify(offered))]),
  ].join('\n');
}

/**
 * Stored messages → model turns, as plain text only.
 *
 * No `<data>` block is ever put in a model turn (the offered quick replies go to the system prompt
 * instead, see {@link offeredOptions}), and blocks an older answer may already have stored are
 * removed, so the model has nothing of the kind to imitate (issue MAW-35).
 */
export function historyTurns(messages: readonly HistoryMessage[]): LlmTurn[] {
  return messages.map((message) =>
    message.role === 'USER'
      ? { role: 'user', text: message.content }
      : { role: 'model', text: stripDataBlocks(message.content), toolCalls: [] },
  );
}

/**
 * The quick replies of the latest answer that offered any, so "the 4:00 PM one" can be resolved
 * to a doctor id and start time on the next turn.
 */
export function offeredOptions(messages: readonly HistoryMessage[]): AgentOption[] {
  const offered = messages.findLast(
    (message) => message.role === 'ASSISTANT' && storedOptions(message.options).length > 0,
  );
  return offered ? storedOptions(offered.options) : [];
}
