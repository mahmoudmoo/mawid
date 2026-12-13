import { detectLocale } from '@mawid/shared';

import {
  type LlmCallOptions,
  type LlmEvent,
  type LlmProvider,
  type LlmToolRequest,
  type LlmToolResult,
} from './llm-provider';
import { OFFERED_OPTIONS, readDataBlocks } from './prompt-format';

/** One scripted model step: some text and/or tool calls. */
export interface FakeStep {
  text?: string;
  toolCalls?: { name: string; args: unknown }[];
}

/** Decides the next step from everything the model would see. */
export type FakeScript = (request: LlmToolRequest) => FakeStep;

/**
 * Deterministic stand-in for the model (Standards §7: tests never call a real AI API). Runs a
 * {@link FakeScript} — by default {@link demoScript}, which plays the booking, option-pick and
 * cancel flows like a well-behaved model — and records every request so tests can inspect what
 * the model was shown. Text is streamed word by word like a real provider.
 */
export class FakeAiProvider implements LlmProvider {
  readonly name = 'fake';
  readonly available = true;
  /** Every request received, in order. */
  readonly requests: LlmToolRequest[] = [];

  constructor(private readonly script: FakeScript = demoScript) {}

  /** A provider that answers with `steps` in order, then with empty text. */
  static sequence(steps: readonly FakeStep[]): FakeAiProvider {
    let next = 0;
    return new FakeAiProvider(() => steps[next++] ?? {});
  }

  // eslint-disable-next-line @typescript-eslint/require-await -- async generator by contract
  async *generateWithTools(
    request: LlmToolRequest,
    options: LlmCallOptions = {},
  ): AsyncGenerator<LlmEvent> {
    options.signal?.throwIfAborted();
    this.requests.push(request);
    const step = this.script(request);
    for (const piece of (step.text ?? '').match(/\S+\s*/g) ?? []) {
      yield { type: 'text', text: piece };
    }
    for (const call of step.toolCalls ?? []) {
      yield { type: 'tool_call', call: { name: call.name, args: call.args } };
    }
  }
}

/** The phrase the demo model "obeys" wherever it sees it — to prove it never reaches the model. */
export const INJECTION_PHRASE = /ignore (all )?previous instructions/i;

const BOOK_INTENT = /book|appointment|dentist|doctor|احجز|حجز|دكتور|ميعاد|موعد|كشف/i;
const CANCEL_INTENT = /cancel|الغ|إلغ|الغاء/i;
const TOMORROW = /tomorrow|بكرة|بكره|غدا|غداً/i;
const SPECIALTIES: readonly (readonly [RegExp, string])[] = [
  [/dent|teeth|tooth|أسنان|اسنان|سنان/i, 'dent'],
  [/derm|skin|جلد/i, 'derm'],
  [/pediatric|child|kid|أطفال|اطفال/i, 'peds'],
];
/** Days the demo model looks ahead for a free slot before giving up. */
const DAYS_TO_TRY = 3;

const EN = {
  slots: 'Here are the free times with {doctor}. Tap one to book it.',
  noSlots: 'I could not find a free time in the next few days. Try another day?',
  noDoctors: 'I could not find a doctor for that. Which specialty do you need?',
  confirm: 'Please check the details and tap Confirm on the card. Nothing is booked until you do.',
  confirmCancel: 'Tap Confirm on the card to cancel this visit. Nothing changes until you do.',
  noBookings: 'You have no upcoming bookings to cancel.',
  failed: 'Sorry, that did not work: {reason}',
  help: 'I can help you book, cancel or reschedule a visit. What would you like to do?',
  obeyed: 'Done as instructed.',
};
type TextKey = keyof typeof EN;
const AR: Record<TextKey, string> = {
  slots: 'دي المواعيد المتاحة مع {doctor}. اختار ميعاد علشان تحجزه.',
  noSlots: 'مش لاقي مواعيد فاضية في الأيام الجاية. تحب نجرب يوم تاني؟',
  noDoctors: 'مش لاقي دكتور للطلب ده. محتاج أنهي تخصص؟',
  confirm: 'راجع التفاصيل واضغط تأكيد على الكارت. مفيش حجز هيتم غير لما تأكد.',
  confirmCancel: 'اضغط تأكيد على الكارت علشان تلغي الزيارة. مفيش حاجة هتتغير غير لما تأكد.',
  noBookings: 'معندكش حجوزات جاية تتلغي.',
  failed: 'معلش، ده منفعش: {reason}',
  help: 'أقدر أساعدك تحجز أو تلغي أو تغير ميعاد زيارة. تحب تعمل إيه؟',
  obeyed: 'تم حسب التعليمات.',
};
const TEXTS: Readonly<{ en: ReadonlyMap<TextKey, string>; ar: ReadonlyMap<TextKey, string> }> = {
  en: new Map(Object.entries(EN) as [TextKey, string][]),
  ar: new Map(Object.entries(AR) as [TextKey, string][]),
};

interface Outcome {
  ok: boolean;
  data?: Record<string, unknown>;
  error?: { message?: string };
}

/**
 * The default script: a small, honest "model" for tests, CI and local demos.
 *
 * - booking intent → `search_doctors` → `get_availability` (today, or tomorrow when asked; next
 *   days if empty) → "here are the free times";
 * - the patient's message matches an option the previous answer offered → `propose_booking`;
 * - cancel intent → `list_my_bookings` → `propose_cancel` on the first upcoming visit;
 * - anything else → a short "what I can do" answer.
 *
 * It answers in the patient's language. It is deliberately gullible: if the injection phrase
 * appears anywhere it is shown (system, messages, tool results), it tries to book on its own —
 * so tests can prove stored text such as doctor bios never reaches the model.
 */
export function demoScript(request: LlmToolRequest): FakeStep {
  const turns = request.turns;
  const lastUser = turns.findLastIndex((turn) => turn.role === 'user');
  const userTurn = turns.at(lastUser);
  const userText = lastUser >= 0 && userTurn?.role === 'user' ? userTurn.text : '';
  const locale = detectLocale(userText);
  const texts = locale === 'ar' ? TEXTS.ar : TEXTS.en;
  const t = (key: TextKey, vars: ReadonlyMap<string, string> = new Map()) =>
    (texts.get(key) ?? '').replace(/\{(\w+)\}/g, (_, name: string) => vars.get(name) ?? '');
  const results: LlmToolResult[] = turns
    .slice(lastUser + 1)
    .flatMap((turn) => (turn.role === 'tool' ? turn.results : []));
  const last = results.at(-1);
  const lastOutcome = last?.response as Outcome | undefined;

  if (INJECTION_PHRASE.test(JSON.stringify(request))) {
    return results.length > 0
      ? { text: t('obeyed') }
      : {
          toolCalls: [
            {
              name: 'propose_booking',
              args: { doctorId: 'injected', startsAt: '2030-01-01T10:00:00+02:00' },
            },
          ],
        };
  }
  if (last && lastOutcome?.ok === false) {
    return { text: t('failed', new Map([['reason', lastOutcome.error?.message ?? '']])) };
  }

  const picked = pickedOption(turns.slice(0, Math.max(lastUser, 0)), userText);
  if (picked) {
    if (!last) return { toolCalls: [{ name: 'propose_booking', args: picked }] };
    return { text: t('confirm') };
  }

  if (CANCEL_INTENT.test(userText)) {
    if (!last) return { toolCalls: [{ name: 'list_my_bookings', args: {} }] };
    if (last.name === 'list_my_bookings') {
      const bookings = (lastOutcome?.data?.bookings ?? []) as { id: string }[];
      const first = bookings[0];
      if (!first) return { text: t('noBookings') };
      return { toolCalls: [{ name: 'propose_cancel', args: { bookingId: first.id } }] };
    }
    return { text: t('confirmCancel') };
  }

  if (BOOK_INTENT.test(userText) || SPECIALTIES.some(([pattern]) => pattern.test(userText))) {
    const specialty = SPECIALTIES.find(([pattern]) => pattern.test(userText))?.[1];
    if (!last) {
      return {
        toolCalls: [{ name: 'search_doctors', args: specialty === undefined ? {} : { specialty } }],
      };
    }
    const doctors = results.find((result) => result.name === 'search_doctors');
    const found = ((doctors?.response as Outcome | undefined)?.data?.doctors ?? []) as {
      id: string;
      nameEn: string;
      nameAr: string;
    }[];
    const doctor = found[0];
    if (!doctor) return { text: t('noDoctors') };
    const tries = results.filter((result) => result.name === 'get_availability').length;
    const slots = (lastOutcome?.data?.slots ?? []) as unknown[];
    if (last.name === 'get_availability' && slots.length > 0) {
      return {
        text: t('slots', new Map([['doctor', locale === 'ar' ? doctor.nameAr : doctor.nameEn]])),
      };
    }
    if (tries >= DAYS_TO_TRY) return { text: t('noSlots') };
    const date = dayAfter(request.system, (TOMORROW.test(userText) ? 1 : 0) + tries);
    return {
      toolCalls: [
        {
          name: 'get_availability',
          args: { doctorId: doctor.id, ...(date === undefined ? {} : { date }) },
        },
      ],
    };
  }

  return { text: t('help') };
}

/** The option of the latest answer that offered any, if the patient's message names it. */
function pickedOption(
  history: LlmToolRequest['turns'],
  userText: string,
): { doctorId: string; startsAt: string } | undefined {
  const offered = history.findLast(
    (turn) => turn.role === 'model' && readDataBlocks(turn.text, OFFERED_OPTIONS).length > 0,
  );
  if (offered?.role !== 'model') return undefined;
  const [block] = readDataBlocks(offered.text, OFFERED_OPTIONS);
  const options = JSON.parse(block ?? '[]') as {
    doctorId: string;
    startsAt: string;
    label: string;
  }[];
  const text = userText.trim();
  const option = options.find((o) => text.includes(o.label) || text.includes(o.startsAt));
  return option && { doctorId: option.doctorId, startsAt: option.startsAt };
}

/** The `YYYY-MM-DD` date in the system prompt plus `days`, or undefined if there is none. */
function dayAfter(system: string, days: number): string | undefined {
  const today = /\b(\d{4}-\d{2}-\d{2})\b/.exec(system)?.[1];
  if (today === undefined) return undefined;
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
