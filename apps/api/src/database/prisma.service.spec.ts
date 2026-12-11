import { type AppConfigService } from '../config/app-config.service';
import { createPrismaClient, DEFAULT_POOL, prismaClientOptions } from './prisma-client';
import { PrismaService } from './prisma.service';

const URL = 'postgresql://user:pass@localhost:5432/db';

describe('prismaClientOptions', () => {
  it('configures the pg driver adapter', () => {
    expect(prismaClientOptions(URL).adapter).toBeDefined();
  });

  it('bounds the pool wait by default (pg alone would wait forever)', () => {
    expect(DEFAULT_POOL).toEqual({ max: 10, connectionTimeoutMillis: 10_000 });
  });
});

describe('createPrismaClient', () => {
  it('returns a Prisma client without connecting', async () => {
    const client = createPrismaClient(URL);

    expect(typeof client.$queryRaw).toBe('function');
    await client.$disconnect();
  });
});

describe('PrismaService', () => {
  const settings = new Map<string, unknown>([
    ['DATABASE_URL', URL],
    ['DATABASE_POOL_MAX', 3],
    ['DATABASE_POOL_TIMEOUT_MS', 500],
  ]);
  const get = jest.fn((key: string) => settings.get(key));
  const config = { get } as unknown as AppConfigService;

  it('reads DATABASE_URL and the pool settings from config', () => {
    const service = new PrismaService(config);

    expect(typeof service.$queryRaw).toBe('function');
    expect(get).toHaveBeenCalledWith('DATABASE_URL');
    expect(get).toHaveBeenCalledWith('DATABASE_POOL_MAX');
    expect(get).toHaveBeenCalledWith('DATABASE_POOL_TIMEOUT_MS');
  });

  it('disconnects when the Nest module is destroyed (graceful shutdown)', async () => {
    const service = new PrismaService(config);
    const disconnect = jest.spyOn(service, '$disconnect').mockResolvedValue();

    await service.onModuleDestroy();

    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
