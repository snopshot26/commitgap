// Use only in CommitGap's disposable schema. Removing a row and handing it
// off to an external service would require a separate delivery guarantee.
export async function createReader({client}) {
  return {
    async poll() {
      const {rows} = await client.query('DELETE FROM events RETURNING id');
      return rows.map(row => row.id);
    }
  };
}
