// A receipt models delivery inside PostgreSQL. External effects are outside the claim.
async function claim(client) {
  const {rows} = await client.query(`
    WITH claimed AS (
      INSERT INTO receipts (id)
      SELECT id FROM events
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    )
    SELECT id FROM claimed ORDER BY id
  `);
  return rows.map(row => row.id);
}

export async function createReader({client, strategy}) {
  if (strategy === 'ledger') return {poll: () => claim(client)};
  if (strategy !== 'cursor' && strategy !== 'memory') {
    throw new Error('Unknown strategy: ' + strategy);
  }

  const {rows} = await client.query('SELECT last_id FROM checkpoint WHERE singleton');
  let last = rows[0].last_id;
  const gaps = new Set(); // Only the checkpoint survives a reader restart.

  return {
    async poll() {
      const {rows} = strategy === 'cursor'
        ? await client.query('SELECT id FROM events WHERE id > $1 ORDER BY id', [last])
        : await client.query(
            'SELECT id FROM events WHERE id > $1 OR id = ANY($2::int[]) ORDER BY id',
            [last, [...gaps]]
          );

      let next = last;
      for (const {id} of rows) {
        if (strategy === 'memory') {
          // The fixture spans 40..42, so the only possible gap is 41.
          for (let skipped = next + 1; skipped < id; skipped++) gaps.add(skipped);
          gaps.delete(id);
        }
        next = Math.max(next, id);
      }
      if (next > last) {
        await client.query('UPDATE checkpoint SET last_id = $1 WHERE singleton', [next]);
        last = next;
      }
      return rows.map(row => row.id);
    }
  };
}
