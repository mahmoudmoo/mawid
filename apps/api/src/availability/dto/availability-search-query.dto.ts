import { AvailabilitySearchQuerySchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class AvailabilitySearchQueryDto extends createZodDto(AvailabilitySearchQuerySchema) {}
