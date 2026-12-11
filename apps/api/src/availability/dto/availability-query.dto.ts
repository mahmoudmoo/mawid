import { AvailabilityQuerySchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class AvailabilityQueryDto extends createZodDto(AvailabilityQuerySchema) {}
