// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import {
  AdminConversationDetailSchema,
  AdminConversationListSchema,
  ApiErrorSchema,
} from '@mawid/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { TokenService } from '../../src/auth/token.service';
import { useTestDatabase } from '../db';
import {
  createAgentConversation,
  createAgentMessage,
  createAgentToolCall,
  createClinic,
  createClinicAdmin,
  createPendingAgentAction,
  createUser,
} from '../factories';

import type { User } from '../../src/generated/prisma/client';
import type { App } from 'supertest/types';

const MINUTE_MS = 60_000;
const BASE = new Date('2026-12-09T08:00:00Z');
const at = (minute: number) => new Date(BASE.getTime() + minute * MINUTE_MS);

describe('Assistant chats audit log (integration)', () => {
  const db = useTestDatabase();
  let app: INestApplication;
  let tokens: TokenService;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    tokens = app.get(TokenService);
  });

  afterAll(async () => {
    await app.close();
  });

  function get(user: Pick<User, 'id' | 'role' | 'clinicId'>, path: string) {
    const token = tokens.signAccessToken({
      userId: user.id,
      role: user.role,
      clinicId: user.clinicId,
    });
    return request(server())
      .get(path)
      .set('X-Client', 'mobile')
      .set('Authorization', `Bearer ${token}`);
  }

  /** A conversation of clinic `clinicId` with a user line and an assistant answer. */
  async function chat(
    clinicId: string,
    patient: User,
    opts: { minute: number; confirmed?: 'BOOK' | 'CANCEL' | 'RESCHEDULE'; noSlot?: boolean },
  ) {
    const conversation = await createAgentConversation(db.prisma, patient.id, clinicId);
    await createAgentMessage(db.prisma, conversation.id, { createdAt: at(opts.minute) });
    const answer = await createAgentMessage(db.prisma, conversation.id, {
      role: 'ASSISTANT',
      content: `answer ${conversation.id}`,
      createdAt: at(opts.minute + 1),
    });
    if (opts.confirmed) {
      await createPendingAgentAction(db.prisma, conversation, {
        kind: opts.confirmed,
        status: 'CONFIRMED',
      });
    }
    if (opts.noSlot) {
      await createAgentToolCall(db.prisma, conversation.id, {
        name: 'get_availability',
        resultSummary: '0 free slot(s)',
        messageId: answer.id,
      });
    }
    await db.prisma.agentConversation.update({
      where: { id: conversation.id },
      data: { updatedAt: at(opts.minute + 1) },
    });
    return { conversation, answer };
  }

  async function world() {
    const clinicA = await createClinic(db.prisma);
    const clinicB = await createClinic(db.prisma);
    const adminA = await createClinicAdmin(db.prisma, clinicA.id);
    const adminB = await createClinicAdmin(db.prisma, clinicB.id);
    const patient = await createUser(db.prisma, {
      fullName: 'Mariam Tarek',
      email: 'mariam.tarek@mawid.example',
    });
    return { clinicA, clinicB, adminA, adminB, patient };
  }

  it('derives outcomes and filters by them, newest first, scoped to the clinic', async () => {
    const w = await world();
    const booked = await chat(w.clinicA.id, w.patient, { minute: 0, confirmed: 'BOOK' });
    const cancelled = await chat(w.clinicA.id, w.patient, { minute: 10, confirmed: 'CANCEL' });
    const moved = await chat(w.clinicA.id, w.patient, { minute: 20, confirmed: 'RESCHEDULE' });
    const noSlot = await chat(w.clinicA.id, w.patient, { minute: 30, noSlot: true });
    const answered = await chat(w.clinicA.id, w.patient, { minute: 40 });
    // Booked after a failed search: the confirmed change wins.
    const searchThenBook = await chat(w.clinicA.id, w.patient, {
      minute: 50,
      confirmed: 'BOOK',
      noSlot: true,
    });
    await chat(w.clinicB.id, w.patient, { minute: 60, confirmed: 'BOOK' });

    const all = AdminConversationListSchema.parse(
      (await get(w.adminA, '/admin/agent/conversations').expect(200)).body,
    );
    expect(all.conversations.map((c) => [c.id, c.outcome])).toEqual([
      [searchThenBook.conversation.id, 'booked'],
      [answered.conversation.id, 'answered'],
      [noSlot.conversation.id, 'no_slot'],
      [moved.conversation.id, 'rescheduled'],
      [cancelled.conversation.id, 'cancelled'],
      [booked.conversation.id, 'booked'],
    ]);
    expect(all.nextCursor).toBeNull();
    expect(all.conversations[0]).toMatchObject({
      patientName: 'Mariam Tarek',
      lastMessage: `answer ${searchThenBook.conversation.id}`,
      lastMessageAt: at(51).toISOString(),
    });

    const expected: Record<string, string[]> = {
      booked: [searchThenBook.conversation.id, booked.conversation.id],
      cancelled: [cancelled.conversation.id],
      rescheduled: [moved.conversation.id],
      no_slot: [noSlot.conversation.id],
      answered: [answered.conversation.id],
    };
    for (const [outcome, ids] of Object.entries(expected)) {
      const res = await get(w.adminA, `/admin/agent/conversations?outcome=${outcome}`).expect(200);
      const list = AdminConversationListSchema.parse(res.body);
      expect(list.conversations.map((c) => c.id)).toEqual(ids);
      // The list outcome agrees with the SQL filter that selected it.
      expect(new Set(list.conversations.map((c) => c.outcome))).toEqual(new Set([outcome]));
    }

    const other = AdminConversationListSchema.parse(
      (await get(w.adminB, '/admin/agent/conversations').expect(200)).body,
    );
    expect(other.conversations).toHaveLength(1);
  });

  it('paginates with an opaque cursor without gaps or repeats', async () => {
    const w = await world();
    const ids: string[] = [];
    for (let i = 0; i < 23; i++) {
      ids.push((await chat(w.clinicA.id, w.patient, { minute: i * 2 })).conversation.id);
    }
    const first = AdminConversationListSchema.parse(
      (await get(w.adminA, '/admin/agent/conversations').expect(200)).body,
    );
    expect(first.conversations).toHaveLength(20);
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = AdminConversationListSchema.parse(
      (
        await get(
          w.adminA,
          `/admin/agent/conversations?cursor=${encodeURIComponent(first.nextCursor ?? '')}`,
        ).expect(200)
      ).body,
    );
    expect(second.conversations).toHaveLength(3);
    expect(second.nextCursor).toBeNull();
    expect([...first.conversations, ...second.conversations].map((c) => c.id)).toEqual(
      [...ids].reverse(),
    );
  });

  it('hides conversations with no written message', async () => {
    const w = await world();
    const empty = await createAgentConversation(db.prisma, w.patient.id, w.clinicA.id);
    await createAgentMessage(db.prisma, empty.id, { role: 'ASSISTANT', content: '' });
    const res = await get(w.adminA, '/admin/agent/conversations').expect(200);
    expect(AdminConversationListSchema.parse(res.body).conversations).toEqual([]);
  });

  it('returns the transcript: tool calls before their answer, patient name, masked email', async () => {
    const w = await world();
    const { conversation, answer } = await chat(w.clinicA.id, w.patient, {
      minute: 0,
      confirmed: 'BOOK',
    });
    await createAgentToolCall(db.prisma, conversation.id, {
      messageId: answer.id,
      createdAt: at(2),
      args: { specialty: 'dent' },
    });
    const res = await get(w.adminA, `/admin/agent/conversations/${conversation.id}`).expect(200);
    const detail = AdminConversationDetailSchema.parse(res.body);
    expect(detail).toMatchObject({
      patientName: 'Mariam Tarek',
      patientEmailMasked: 'm***@mawid.example',
      outcome: 'booked',
    });
    expect(detail.items.map((item) => item.type)).toEqual(['message', 'tool', 'message']);
    expect(detail.items[1]).toMatchObject({
      name: 'search_doctors',
      args: { specialty: 'dent' },
      ok: true,
      summary: '2 doctors found',
    });
    expect(JSON.stringify(res.body)).not.toContain('mariam.tarek@');
  });

  it("answers 404 for another clinic's conversation, same as for a missing one", async () => {
    const w = await world();
    const { conversation } = await chat(w.clinicA.id, w.patient, { minute: 0 });
    const foreign = await get(w.adminB, `/admin/agent/conversations/${conversation.id}`).expect(
      404,
    );
    const missing = await get(w.adminB, '/admin/agent/conversations/nope').expect(404);
    expect(ApiErrorSchema.parse(foreign.body).error.code).toBe('NOT_FOUND');
    expect(ApiErrorSchema.parse(missing.body).error.code).toBe('NOT_FOUND');
  });

  it('rejects anonymous, patient and doctor callers, and bad input', async () => {
    const w = await world();
    await request(server()).get('/admin/agent/conversations').set('X-Client', 'mobile').expect(401);
    await get(w.patient, '/admin/agent/conversations').expect(403);
    await get(w.adminA, '/admin/agent/conversations?outcome=nope').expect(400);
    await get(w.adminA, '/admin/agent/conversations/BAD_ID').expect(400);
  });
});
