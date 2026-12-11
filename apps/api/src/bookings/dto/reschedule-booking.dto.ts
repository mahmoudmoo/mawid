import { RescheduleBookingSchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class RescheduleBookingDto extends createZodDto(RescheduleBookingSchema) {}
