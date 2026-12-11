import { MyBookingsQuerySchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class MyBookingsQueryDto extends createZodDto(MyBookingsQuerySchema) {}
