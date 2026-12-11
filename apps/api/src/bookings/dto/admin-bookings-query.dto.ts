import { AdminBookingsQuerySchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class AdminBookingsQueryDto extends createZodDto(AdminBookingsQuerySchema) {}
