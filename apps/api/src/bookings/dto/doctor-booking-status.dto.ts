import { DoctorBookingStatusSchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class DoctorBookingStatusDto extends createZodDto(DoctorBookingStatusSchema) {}
