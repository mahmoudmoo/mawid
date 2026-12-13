import { GUARDS_METADATA } from '@nestjs/common/constants';

import { IS_PUBLIC_KEY } from '../../auth/decorators/public.decorator';
import { ROLES_KEY } from '../../auth/decorators/roles.decorator';
import { UserThrottlerGuard } from '../../bookings/user-throttler.guard';
import { AgentChatController } from './agent-chat.controller';
import { AgentMessageDto } from './dto/agent-message.dto';

import type { AgentChatService } from './agent-chat.service';
import type { SseResponse } from './sse';
import type { Response } from 'express';

const patient = { userId: 'p1', role: 'PATIENT' as const, clinicId: null };

function fakeResponse() {
  const chunks: string[] = [];
  const res: SseResponse = {
    writeHead: jest.fn(),
    flushHeaders: jest.fn(),
    write: (chunk: string) => chunks.push(chunk) > 0,
    end: jest.fn(),
    on: jest.fn(),
    off: jest.fn(),
    writableEnded: false,
  };
  return { res, chunks };
}

function setup() {
  const chat = {
    send: jest.fn().mockResolvedValue({
      // eslint-disable-next-line @typescript-eslint/require-await
      events: (async function* () {
        yield { event: 'done', data: { messageId: 'm1' } };
      })(),
    }),
    latest: jest.fn().mockResolvedValue({ conversation: null }),
  };
  return { chat, controller: new AgentChatController(chat as unknown as AgentChatService) };
}

describe('AgentChatController', () => {
  it('sends the validated message as the signed-in patient and streams the events', async () => {
    const { chat, controller } = setup();
    const { res, chunks } = fakeResponse();
    const body = Object.assign(new AgentMessageDto(), { text: 'Book me a dentist' });
    await controller.message(patient, body, res as unknown as Response);
    expect(chat.send).toHaveBeenCalledWith(patient, body, expect.any(AbortSignal));
    expect(chunks).toEqual(['event: done\ndata: {"messageId":"m1"}\n\n']);
  });

  it("returns the patient's latest conversation", async () => {
    const { chat, controller } = setup();
    await expect(controller.latest(patient)).resolves.toEqual({ conversation: null });
    expect(chat.latest).toHaveBeenCalledWith(patient);
  });

  it('is for patients only, throttles messages per user, and is never public', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AgentChatController)).toEqual(['PATIENT']);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, AgentChatController)).toBeUndefined();
    const message = Object.getOwnPropertyDescriptor(AgentChatController.prototype, 'message')
      ?.value as object;
    expect(Reflect.getMetadata(GUARDS_METADATA, message)).toEqual([UserThrottlerGuard]);
  });
});
