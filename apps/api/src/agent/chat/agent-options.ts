import type { AgentActionCard, AgentAction, AgentOption, Locale } from '@mawid/shared';

/** A free slot as `get_availability` returns it. */
export interface ToolSlot {
  doctorId: string;
  doctorNameEn: string;
  doctorNameAr: string;
  startsAt: string;
}

/** `Sun 4:00 PM` / `الأحد 4:00 م`, in the clinic's zone with Latin digits (Standards §11). */
function slotLabel(startsAt: string, locale: Locale, timeZone: string): string {
  const format = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', {
    timeZone,
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  // Intl puts a narrow no-break space before AM/PM; a plain space is what people type back.
  return format.format(new Date(startsAt)).replace(/[\u202f\u00a0]/g, ' ');
}

/** Quick replies for the slots the model was shown, labelled for the patient's language. */
export function optionsFromSlots(
  slots: readonly ToolSlot[],
  locale: Locale,
  timeZone: string,
): AgentOption[] {
  return slots.map((slot) => {
    const doctor = locale === 'ar' ? slot.doctorNameAr : slot.doctorNameEn;
    return {
      doctorId: slot.doctorId,
      startsAt: slot.startsAt,
      label: `${doctor} · ${slotLabel(slot.startsAt, locale, timeZone)}`,
    };
  });
}

/** The confirm-card event for a proposal. */
export function actionCard(action: AgentAction): AgentActionCard {
  return {
    actionId: action.id,
    kind: action.kind,
    doctor: action.doctor,
    startsAt: action.startsAt,
    endsAt: action.endsAt,
    timeZone: action.timeZone,
    fee: action.doctor.feeEgp,
    expiresAt: action.expiresAt,
    booking: action.booking,
  };
}
