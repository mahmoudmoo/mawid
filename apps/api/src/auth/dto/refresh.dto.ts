import { RefreshBodySchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

/** Body of refresh and logout: `{ refreshToken }` in bearer mode, empty in cookie mode. */
export class RefreshDto extends createZodDto(RefreshBodySchema) {}
