import { DoctorBookingsQuerySchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class DoctorBookingsQueryDto extends createZodDto(DoctorBookingsQuerySchema) {}
