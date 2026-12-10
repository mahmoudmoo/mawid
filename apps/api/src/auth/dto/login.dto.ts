import { LoginSchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class LoginDto extends createZodDto(LoginSchema) {}
