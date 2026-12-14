import { NotificationParamsSchema, NotificationsQuerySchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class NotificationsQueryDto extends createZodDto(NotificationsQuerySchema) {}
export class NotificationParamsDto extends createZodDto(NotificationParamsSchema) {}
