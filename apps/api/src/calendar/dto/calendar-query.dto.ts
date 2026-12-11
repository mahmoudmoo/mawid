import { CalendarQuerySchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class CalendarQueryDto extends createZodDto(CalendarQuerySchema) {}
