import {
  createAgentConversation,
  createAgentMessage,
  createAgentToolCall,
  createAuthIdentity,
  createBooking,
  createClinic,
  createClinicAdmin,
  createDoctor,
  createNotification,
  createPendingAgentAction,
  createRefreshToken,
  createTimeOff,
  createUser,
  createWorkingHours,
} from '.';
import { useTestDatabase } from '../db';

describe('test factories (integration)', () => {
  const db = useTestDatabase();

  it('create valid, related rows for every model', async () => {
    const clinic = await createClinic(db.prisma);
    const admin = await createClinicAdmin(db.prisma, clinic.id);
    const patient = await createUser(db.prisma);
    const doctor = await createDoctor(db.prisma, clinic.id);
    const hours = await createWorkingHours(db.prisma, doctor.id);
    const timeOff = await createTimeOff(db.prisma, doctor.id);
    const booking = await createBooking(db.prisma, doctor, patient.id);
    const identity = await createAuthIdentity(db.prisma, patient.id);
    const token = await createRefreshToken(db.prisma, patient.id);
    const notification = await createNotification(db.prisma, patient.id);
    const conversation = await createAgentConversation(db.prisma, patient.id, clinic.id);
    const message = await createAgentMessage(db.prisma, conversation.id);
    const toolCall = await createAgentToolCall(db.prisma, conversation.id, {
      messageId: message.id,
    });
    const action = await createPendingAgentAction(db.prisma, conversation);

    expect(clinic.timeZone).toBe('Africa/Cairo');
    expect(admin).toMatchObject({ role: 'CLINIC_ADMIN', clinicId: clinic.id });
    expect(patient).toMatchObject({ role: 'PATIENT', clinicId: null });
    expect(patient.email).toMatch(/^user-\d+@test\.example$/);
    expect(doctor).toMatchObject({
      clinicId: clinic.id,
      visitMinutes: 30,
      acceptingBookings: true,
    });
    expect(hours).toMatchObject({ weekday: 0, startMinute: 960, endMinute: 1200 });
    expect(timeOff.endsAt > timeOff.startsAt).toBe(true);
    expect(booking).toMatchObject({
      clinicId: clinic.id,
      doctorId: doctor.id,
      patientId: patient.id,
      status: 'CONFIRMED',
      needsReschedule: false,
    });
    expect(booking.endsAt.getTime() - booking.startsAt.getTime()).toBe(30 * 60_000);
    expect(identity).toMatchObject({ userId: patient.id, provider: 'GOOGLE' });
    expect(token.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(notification).toMatchObject({ userId: patient.id, readAt: null });
    expect(message).toMatchObject({ conversationId: conversation.id, role: 'USER' });
    expect(toolCall).toMatchObject({ messageId: message.id, ok: true });
    expect(action).toMatchObject({ patientId: patient.id, kind: 'BOOK', status: 'PENDING' });
  });

  it('give every row unique values and default bookings non-overlapping slots', async () => {
    const clinic = await createClinic(db.prisma);
    const doctor = await createDoctor(db.prisma, clinic.id);
    const [first, second] = await Promise.all([createUser(db.prisma), createUser(db.prisma)]);

    const bookings = await Promise.all([
      createBooking(db.prisma, doctor, first.id),
      createBooking(db.prisma, doctor, second.id),
    ]);

    expect(first.email).not.toBe(second.email);
    expect(bookings[0].startsAt.getTime()).not.toBe(bookings[1].startsAt.getTime());
    expect(bookings[0].code).not.toBe(bookings[1].code);
  });

  it('link a refresh token to the one that replaced it', async () => {
    const user = await createUser(db.prisma);
    const next = await createRefreshToken(db.prisma, user.id);
    const old = await createRefreshToken(db.prisma, user.id, {
      familyId: next.familyId,
      revokedAt: new Date(),
      replacedById: next.id,
    });

    await expect(
      db.prisma.refreshToken.findUniqueOrThrow({
        where: { id: old.id },
        include: { replacedBy: true },
      }),
    ).resolves.toMatchObject({ replacedBy: { id: next.id } });
  });
});
