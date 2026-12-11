import { AdminCreateBookingSchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class AdminCreateBookingDto extends createZodDto(AdminCreateBookingSchema) {}
