import { DoctorListQuerySchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class DoctorListQueryDto extends createZodDto(DoctorListQuerySchema) {}
