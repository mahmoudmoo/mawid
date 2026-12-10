import { useTestDatabase } from '../db';

describe('migrations (integration)', () => {
  const db = useTestDatabase();

  it('create every model table on an empty database', async () => {
    const rows = await db.prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`;

    expect(rows.map((row) => row.tablename)).toEqual([
      'AgentConversation',
      'AgentMessage',
      'AgentToolCall',
      'AuthIdentity',
      'Booking',
      'Clinic',
      'Doctor',
      'Notification',
      'PendingAgentAction',
      'RateLimitBucket',
      'RefreshToken',
      'Specialty',
      'TimeOff',
      'User',
      'WorkingHours',
      '_prisma_migrations',
    ]);
  });

  it('enable btree_gist', async () => {
    const rows = await db.prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname = 'btree_gist'`;

    expect(rows).toHaveLength(1);
  });

  it('create the booking exclusion constraint on CONFIRMED rows only', async () => {
    const rows = await db.prisma.$queryRaw<{ definition: string }[]>`
      SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
      WHERE conname = 'booking_no_overlap'`;

    expect(rows[0]?.definition).toMatch(/^EXCLUDE USING gist/);
    expect(rows[0]?.definition).toContain(`tstzrange("startsAt", "endsAt", '[)'::text) WITH &&`);
    expect(rows[0]?.definition).toContain(`WHERE ((status = 'CONFIRMED'::"BookingStatus"))`);
  });

  it('index bookings by doctor, patient and clinic start time', async () => {
    const rows = await db.prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE tablename = 'Booking' ORDER BY indexname`;

    expect(rows.map((row) => row.indexname)).toEqual(
      expect.arrayContaining([
        'Booking_clinicId_startsAt_idx',
        'Booking_doctorId_startsAt_idx',
        'Booking_patientId_startsAt_idx',
        'Booking_patientId_idempotencyKey_key',
        'booking_no_overlap',
      ]),
    );
  });

  it('store every instant as timestamptz', async () => {
    const rows = await db.prisma.$queryRaw<{ table_name: string; column_name: string }[]>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND data_type = 'timestamp without time zone'
        AND table_name <> '_prisma_migrations'`;

    expect(rows).toEqual([]);
  });
});
