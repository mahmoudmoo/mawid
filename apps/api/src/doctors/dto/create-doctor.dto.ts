import { CreateDoctorSchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class CreateDoctorDto extends createZodDto(CreateDoctorSchema) {}
