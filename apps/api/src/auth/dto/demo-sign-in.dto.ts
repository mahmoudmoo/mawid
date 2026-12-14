import { DemoSignInSchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class DemoSignInDto extends createZodDto(DemoSignInSchema) {}
