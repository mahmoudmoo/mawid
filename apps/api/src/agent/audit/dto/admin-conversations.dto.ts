import { AdminConversationParamsSchema, AdminConversationsQuerySchema } from '@mawid/shared';

import { createZodDto } from '../../../common/validation/zod-dto';

export class AdminConversationsQueryDto extends createZodDto(AdminConversationsQuerySchema) {}
export class AdminConversationParamsDto extends createZodDto(AdminConversationParamsSchema) {}
