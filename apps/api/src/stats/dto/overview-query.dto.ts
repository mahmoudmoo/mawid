import { OverviewQuerySchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class OverviewQueryDto extends createZodDto(OverviewQuerySchema) {}
