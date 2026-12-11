import { LinkUserSchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class LinkUserDto extends createZodDto(LinkUserSchema) {}
