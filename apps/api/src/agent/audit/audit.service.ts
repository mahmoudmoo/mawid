import { Injectable, NotFoundException } from '@nestjs/common';

import {
  ADMIN_CONVERSATIONS_PAGE_SIZE,
  ErrorCode,
  type AdminConversationDetail,
  type AdminConversationList,
  type AdminConversationsQuery,
  type AdminTranscriptItem,
  type AgentOutcome,
} from '@mawid/shared';

import { stripDataBlocks } from '../../ai/prompt-format';
import { requireClinicId } from '../../auth/clinic-scope';
import { maskEmail } from '../../common/logging/mask-email';
import { NO_SLOTS_SUMMARY } from '../tools/get-availability.tool';
import { deriveOutcome } from './agent-outcome';
import {
  AgentAuditRepository,
  type ConversationDetailRow,
  type ConversationListRow,
} from './audit.repository';

import type { AuthPrincipal } from '../../auth/principal';

const PREVIEW_LENGTH = 140;

/** Cursor = `updatedAt` (ms) and id of the last row of a page. Opaque to clients. */
function encodeCursor(row: { updatedAt: Date; id: string }): string {
  return Buffer.from(`${row.updatedAt.getTime()}|${row.id}`).toString('base64url');
}

/** `null` for a malformed cursor: the caller answers 400-equivalent by starting from the top. */
function decodeCursor(cursor: string): { updatedAt: Date; id: string } | null {
  const [time, id] = Buffer.from(cursor, 'base64url').toString().split('|');
  const ms = Number(time);
  if (!id || !Number.isInteger(ms) || !/^[a-z0-9]{1,64}$/.test(id)) return null;
  const updatedAt = new Date(ms);
  return Number.isNaN(updatedAt.getTime()) ? null : { updatedAt, id };
}

/**
 * What a stored message showed the patient. Answers stored before MAW-35 may hold an echoed
 * `<data>` block (ids, raw JSON); the patient's own words are shown exactly as typed.
 */
function visibleText(message: { role: 'USER' | 'ASSISTANT'; content: string } | undefined): string {
  if (!message) return '';
  return message.role === 'USER' ? message.content : stripDataBlocks(message.content);
}

function preview(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > PREVIEW_LENGTH ? `${flat.slice(0, PREVIEW_LENGTH - 1)}…` : flat;
}

/** The list query already narrowed `toolCalls` to empty searches, so any row means "no slot". */
function listOutcome(row: ConversationListRow): AgentOutcome {
  return deriveOutcome({
    confirmedKinds: row.pendingActions.map((action) => action.kind),
    foundNoSlot: row.toolCalls.length > 0,
  });
}

function detailOutcome(row: ConversationDetailRow): AgentOutcome {
  return deriveOutcome({
    confirmedKinds: row.pendingActions.map((action) => action.kind),
    foundNoSlot: row.toolCalls.some(
      (call) =>
        call.name === 'get_availability' && call.ok && call.resultSummary === NO_SLOTS_SUMMARY,
    ),
  });
}

/**
 * The clinic's audit view of the assistant chats (MAW-22). Read-only; everything is scoped to the
 * admin's clinic from the session, so another clinic's chats are simply not found.
 */
@Injectable()
export class AgentAuditService {
  constructor(private readonly repo: AgentAuditRepository) {}

  async list(
    principal: AuthPrincipal,
    query: AdminConversationsQuery,
  ): Promise<AdminConversationList> {
    const clinicId = requireClinicId(principal);
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows = await this.repo.list({
      clinicId,
      ...(query.outcome === undefined ? {} : { outcome: query.outcome }),
      ...(after ? { after } : {}),
    });
    const page = rows.slice(0, ADMIN_CONVERSATIONS_PAGE_SIZE);
    const last = page.at(-1);
    return {
      conversations: page.map((row) => ({
        id: row.id,
        patientName: row.patient.fullName,
        outcome: listOutcome(row),
        lastMessage: preview(visibleText(row.messages[0])),
        lastMessageAt: (row.messages[0]?.createdAt ?? row.updatedAt).toISOString(),
      })),
      nextCursor: rows.length > page.length && last ? encodeCursor(last) : null,
    };
  }

  async get(principal: AuthPrincipal, id: string): Promise<AdminConversationDetail> {
    const clinicId = requireClinicId(principal);
    const row = await this.repo.findOne(id, clinicId);
    if (!row) {
      throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Conversation not found' });
    }
    return {
      id: row.id,
      patientName: row.patient.fullName,
      patientEmailMasked: maskEmail(row.patient.email),
      outcome: detailOutcome(row),
      items: interleave(row),
    };
  }
}

/**
 * Messages and tool calls in the order things happened. A tool call belongs before the assistant
 * message it was made for (the answer row is created first, so its timestamp is earlier than its
 * own tool calls'); a call whose answer is gone is placed by time.
 */
function interleave(row: ConversationDetailRow): AdminTranscriptItem[] {
  const messageIds = new Set(row.messages.map((message) => message.id));
  const toolItem = (call: ConversationDetailRow['toolCalls'][number]): AdminTranscriptItem => ({
    type: 'tool',
    id: call.id,
    name: call.name,
    args: isRecord(call.args) ? call.args : {},
    ok: call.ok,
    summary: call.resultSummary,
    latencyMs: call.latencyMs,
    createdAt: call.createdAt.toISOString(),
  });
  const orphans = row.toolCalls.filter(
    (call) => !call.messageId || !messageIds.has(call.messageId),
  );
  const items: AdminTranscriptItem[] = [];
  for (const message of row.messages) {
    const belonging = row.toolCalls.filter((call) => call.messageId === message.id);
    const earlierOrphans = orphans.filter(
      (call) => call.createdAt < message.createdAt && !items.some((item) => item.id === call.id),
    );
    items.push(...earlierOrphans.map(toolItem), ...belonging.map(toolItem), {
      type: 'message',
      id: message.id,
      role: message.role === 'USER' ? 'user' : 'assistant',
      content: visibleText(message),
      createdAt: message.createdAt.toISOString(),
    });
  }
  const placed = new Set(items.map((item) => item.id));
  items.push(...orphans.filter((call) => !placed.has(call.id)).map(toolItem));
  return items;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
