// The lab provides a connected client and a fresh schema for each scenario.
export async function createReader({client}) {
  return {
    async poll() {
      // Claim visible IDs in one statement. Only new receipts count as deliveries.
      // This does not cover side effects outside PostgreSQL.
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
  };
}
