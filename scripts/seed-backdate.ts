/**
 * DEVELOPMENT seed only (PLAN Q62). Spreads seeded tickets over the past months so reports and trends
 * look real. Tickets are created through the real services "now"; this rescales every timestamp of a
 * ticket so it starts `ageDays` ago and its history spans `spanDays`. History is append-only, so the
 * user triggers are switched off for the length of this one transaction (the seed connects as the
 * table owner). Nothing in the app may do this.
 */
import { sql } from 'drizzle-orm';
import { withSystem } from '@/server/db/system';

export interface Backdate {
  ticketId: string;
  ageDays: number;
  spanDays: number;
}

/** Table, the column that names the ticket, and its time columns. Later milestones add their tables. */
const TABLES: [table: string, ticketColumn: string, columns: string[]][] = [
  ['tickets', 'id', ['created_at', 'updated_at', 'closed_at', 'hold_since']],
  ['ticket_items', 'ticket_id', ['created_at', 'updated_at']],
  ['ticket_history', 'ticket_id', ['occurred_at']],
  ['inspections', 'ticket_id', ['created_at']],
  ['estimates', 'ticket_id', ['created_at']],
  ['estimate_lines', 'ticket_id', ['created_at']],
  ['handover_item_checks', 'ticket_id', ['created_at']],
  ['approvals', 'ticket_id', ['created_at']],
  ['repair_entries', 'ticket_id', ['created_at']],
  ['test_results', 'ticket_id', ['created_at']],
  ['handovers', 'ticket_id', ['created_at']],
  ['notes', 'ticket_id', ['created_at']],
  ['ticket_photos', 'ticket_id', ['created_at']],
  ['call_sessions', 'ticket_id', ['started_at', 'ended_at', 'created_at']],
  ['staff_alerts', 'ticket_id', ['created_at']],
  ['audit_log', 'entity_id', ['occurred_at']],
  ['events', 'aggregate_id', ['occurred_at', 'dispatched_at']],
];

/**
 * Times a person typed in (when the customer decided, when the item was collected) are a few hours away from
 * the row's own `created_at`. Stretching them with the ticket's factor would turn hours into centuries, so
 * they keep their real distance from the row's moved `created_at` instead.
 */
const TYPED_TIMES: Record<string, string[]> = {
  approvals: ['decided_at'],
  handovers: ['collected_at'],
};

export async function backdateTickets(list: Backdate[]): Promise<void> {
  if (list.length === 0) return;
  const tables = [...new Set(TABLES.map(([t]) => t)), 'customers'];
  await withSystem(async (tx) => {
    for (const t of tables) await tx.execute(sql.raw(`alter table ${t} disable trigger user`));
    for (const { ticketId, ageDays, spanDays } of list) {
      const [range] = await tx.execute<{ t0: string; t1: string }>(sql`
        select t.created_at::text as t0,
               greatest(t.created_at + interval '1 second', max(h.occurred_at))::text as t1
        from tickets t left join ticket_history h on h.ticket_id = t.id
        where t.id = ${ticketId} group by t.id`);
      if (!range) continue;
      const start = new Date(Date.now() - ageDays * 86_400_000).toISOString();
      const realSeconds = (Date.parse(range.t1) - Date.parse(range.t0)) / 1000;
      const factor = (spanDays * 86_400) / Math.max(realSeconds, 1);
      for (const [table, column, columns] of TABLES) {
        const sets = columns
          .map(
            (c) =>
              `${c} = case when ${c} is null then null else $start::timestamptz + (${c} - $t0::timestamptz) * $factor end`,
          )
          .concat(
            (TYPED_TIMES[table] ?? []).map(
              (c) =>
                `${c} = $start::timestamptz + (created_at - $t0::timestamptz) * $factor + (${c} - created_at)`,
            ),
          )
          .join(', ')
          .replaceAll('$start', `'${start}'`)
          .replaceAll('$t0', `'${range.t0}'`)
          .replaceAll('$factor', String(factor));
        await tx.execute(sql.raw(`update ${table} set ${sets} where ${column} = '${ticketId}'`));
      }
    }
    // A customer exists from their first ticket on.
    await tx.execute(sql`
      update customers c set created_at = f.first, updated_at = f.first
      from (select customer_id, min(created_at) as first from tickets group by customer_id) f
      where f.customer_id = c.id and f.first < c.created_at`);
    for (const t of tables) await tx.execute(sql.raw(`alter table ${t} enable trigger user`));
  });
}
