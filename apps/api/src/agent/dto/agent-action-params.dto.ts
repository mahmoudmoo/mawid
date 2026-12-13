import { AgentActionParamsSchema } from '@mawid/shared';

import { createZodDto } from '../../common/validation/zod-dto';

export class AgentActionParamsDto extends createZodDto(AgentActionParamsSchema) {}
