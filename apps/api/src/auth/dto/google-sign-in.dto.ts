import { GoogleSignInSchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class GoogleSignInDto extends createZodDto(GoogleSignInSchema) {}
