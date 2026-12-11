import { ReplaceHoursSchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class ReplaceHoursDto extends createZodDto(ReplaceHoursSchema) {}
