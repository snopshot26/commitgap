// Global state survives reinstantiation of a reader, but never a new process.
const seen = new Set();
export function createReader({client}) {
  return {async poll() {
    const {rows} = await client.query('SELECT id FROM events ORDER BY id');
    const fresh = rows.map(row=>row.id).filter(id=>!seen.has(id));
    for(const id of fresh) seen.add(id);
    return fresh;
  }};
}
