import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { describe, expect, it } from 'vitest';
import * as schema from '@/db/schema';

const removeTestJob = fs.readFileSync(path.join(process.cwd(), 'drizzle', '0006_remove_test_job.sql'), 'utf8');
const removeTestJob1002 = fs.readFileSync(path.join(process.cwd(), 'drizzle', '0008_remove_test_job_1002.sql'), 'utf8');

/** En egen databas med alla migreringar och ett jobb #1001 som i produktion. */
async function databaseWithJob1001(customerName: string, status: schema.JobStatus) {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  const [customer] = await db.insert(schema.customers).values({ name: customerName, email: 'test@example.com', phone: '+46700000009' }).returning();
  const [property] = await db
    .insert(schema.properties)
    .values({ customerId: customer.id, street: 'Testvägen 1', postalCode: '17757', city: 'Järfälla', propertyType: 'house' })
    .returning();
  const [job] = await db
    .insert(schema.jobs)
    .values({ customerId: customer.id, propertyId: property.id, status, windowCount: 15, cleaningSides: 'all', riktprisOre: 150000 })
    .returning();
  expect(job.id).toBe(1001);
  await db.insert(schema.jobEvents).values({ jobId: job.id, type: 'created', message: 'test' });
  await db.insert(schema.messages).values({ channel: 'sms', recipient: '+46700000009', body: 'x', kind: 'admin_new_job', jobId: job.id });
  return { db, customer, property };
}

describe('migreringen som tar bort testjobbet', () => {
  it('tar bort TestPersons avbokade #1001 och låter nästa jobb bli #1001 igen', async () => {
    const { db, customer, property } = await databaseWithJob1001('TestPerson', 'cancelled');
    await db.execute(sql.raw(removeTestJob));
    expect(await db.select().from(schema.jobs)).toHaveLength(0);
    expect(await db.select().from(schema.jobEvents)).toHaveLength(0);
    expect(await db.select().from(schema.messages)).toHaveLength(0);
    expect((await db.select().from(schema.properties)).find((p) => p.id === property.id)).toBeUndefined();
    expect((await db.select().from(schema.customers)).find((c) => c.id === customer.id)).toBeUndefined();

    const [newCustomer] = await db.insert(schema.customers).values({ name: 'Riktig kund', email: 'r@example.com', phone: '+46700000010' }).returning();
    const [newProperty] = await db
      .insert(schema.properties)
      .values({ customerId: newCustomer.id, street: 'Gatan 2', postalCode: '16830', city: 'Bromma', propertyType: 'house' })
      .returning();
    const [next] = await db
      .insert(schema.jobs)
      .values({ customerId: newCustomer.id, propertyId: newProperty.id, windowCount: 10, cleaningSides: 'all', riktprisOre: 100000 })
      .returning();
    expect(next.id).toBe(1001);
  });

  it('rör inte #1001 om det är ett riktigt jobb', async () => {
    const { db } = await databaseWithJob1001('Anna Andersson', 'booked');
    await db.execute(sql.raw(removeTestJob));
    const rows = await db.select().from(schema.jobs);
    expect(rows.map((j) => j.id)).toEqual([1001]);
    expect(await db.select().from(schema.jobEvents)).toHaveLength(1);
  });
});

describe('migreringen som tar bort testjobbet #1002', () => {
  type Db = Awaited<ReturnType<typeof databaseWithJob1001>>['db'];

  async function addJob(db: Db, customerName: string, status: schema.JobStatus = 'new') {
    const [customer] = await db.insert(schema.customers).values({ name: customerName, email: 'k@example.com', phone: '+46700000011' }).returning();
    const [property] = await db
      .insert(schema.properties)
      .values({ customerId: customer.id, street: 'Gatan 3', postalCode: '16830', city: 'Bromma', propertyType: 'house' })
      .returning();
    const [job] = await db
      .insert(schema.jobs)
      .values({ customerId: customer.id, propertyId: property.id, status, windowCount: 16, cleaningSides: 'all', riktprisOre: 100000 })
      .returning();
    await db.insert(schema.jobEvents).values({ jobId: job.id, type: 'created', message: 'test' });
    await db.insert(schema.messages).values({ channel: 'sms', recipient: '+46700000011', body: 'x', kind: 'admin_new_job', jobId: job.id });
    return job.id;
  }

  const jobIds = async (db: Db) => (await db.select().from(schema.jobs)).map((j) => j.id).sort();

  it('tar bort TEST, behåller #1001 och låter nästa jobb bli #1002', async () => {
    const { db } = await databaseWithJob1001('Anna Andersson', 'invoiced');
    expect(await addJob(db, 'TEST')).toBe(1002);
    await db.execute(sql.raw(removeTestJob1002));
    expect(await jobIds(db)).toEqual([1001]);
    expect(await db.select().from(schema.jobEvents)).toHaveLength(1);
    expect(await db.select().from(schema.messages)).toHaveLength(1);
    expect((await db.select().from(schema.customers)).map((c) => c.name)).toEqual(['Anna Andersson']);
    expect(await db.select().from(schema.properties)).toHaveLength(1);
    expect(await addJob(db, 'Riktig kund')).toBe(1002);
  });

  it('rör inte #1002 om det är ett riktigt jobb', async () => {
    const { db } = await databaseWithJob1001('Anna Andersson', 'invoiced');
    await addJob(db, 'Riktig kund');
    await db.execute(sql.raw(removeTestJob1002));
    expect(await jobIds(db)).toEqual([1001, 1002]);
    expect(await addJob(db, 'Nästa kund')).toBe(1003);
  });

  it('återanvänder inget nummer om ett riktigt jobb redan har kommit efter testet', async () => {
    const { db } = await databaseWithJob1001('Anna Andersson', 'invoiced');
    await addJob(db, 'TEST');
    expect(await addJob(db, 'Riktig kund')).toBe(1003);
    await db.execute(sql.raw(removeTestJob1002));
    expect(await jobIds(db)).toEqual([1001, 1003]);
    expect(await addJob(db, 'Nästa kund')).toBe(1004);
  });
});
