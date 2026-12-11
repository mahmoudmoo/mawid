import { UpdateDoctorSchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class UpdateDoctorDto extends createZodDto(UpdateDoctorSchema) {}
