import { UpdateMeSchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class UpdateMeDto extends createZodDto(UpdateMeSchema) {}
