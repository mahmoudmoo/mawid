import { CreateBookingSchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class CreateBookingDto extends createZodDto(CreateBookingSchema) {}
