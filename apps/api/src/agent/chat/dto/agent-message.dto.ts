import { AgentMessageRequestSchema } from '@mawid/shared';

import { createZodDto } from '../../../common/validation/zod-dto';

export class AgentMessageDto extends createZodDto(AgentMessageRequestSchema) {}
