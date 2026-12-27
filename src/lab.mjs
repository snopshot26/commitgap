import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {openWorker} from './worker.mjs';
import {withDatabase} from './database.mjs';

export function compare(committed, delivered) {
  const seen = new Set(), repeated = new Set();
  for (const id of delivered) {
    if (seen.has(id)) repeated.add(id);
    seen.add(id);
  }
  return {
    missing:committed.filter(id => !seen.has(id)),
    duplicates:[...repeated],
    unexpected:[...seen].filter(id => !committed.includes(id))
  };
}

export async function experiment(config, {strategy, restart, outcome, adapter}, signal) {
  signal?.throwIfAborted();
  const schema = 'cg_' + randomUUID().replaceAll('-','');
  const connect = () => new pg.Client({...config,connectionTimeoutMillis:5000});
  const a = connect(), b = connect();
  let reader, created = false;
  const events = [], delivered = [];
  const log = (lane,message,ids=[]) => events.push({lane,message,ids});
  const start = () => openWorker({config,schema,strategy,adapter},signal);
  async function poll(number) {
    const ids = await reader.poll();
    log('reader','Poll '+number,ids);
    delivered.push(...ids);
  }
  try {
    await b.connect();
    await b.query('CREATE SCHEMA '+schema);
    created = true;
    await b.query('SET search_path TO '+schema);
    await b.query(`
      CREATE TABLE events(id int GENERATED ALWAYS AS IDENTITY (START WITH 41) PRIMARY KEY);
      CREATE TABLE receipts(id int PRIMARY KEY);
      CREATE TABLE checkpoint(singleton boolean PRIMARY KEY, last_id int NOT NULL);
      INSERT INTO checkpoint VALUES (true,40);
    `);
    await a.connect();
    await a.query('SET search_path TO '+schema);
    const insert = async client => (await client.query('INSERT INTO events DEFAULT VALUES RETURNING id')).rows[0].id;
    await a.query('BEGIN');
    const late = await insert(a);
    log('A','Insert '+late,[late]);
    const early = await insert(b); // Autocommit finishes before the first poll.
    log('B','Commit '+early,[early]);
    reader = await start();
    await poll(1);
    if (restart) {
      await reader.stop();
      reader = await start();
    }
    log('reader',restart ? 'Restart' : 'Keep running');
    await a.query(outcome === 'commit' ? 'COMMIT' : 'ROLLBACK');
    log('A',(outcome === 'commit' ? 'Commit ' : 'Roll back ')+late,[late]);
    await poll(2);
    // A dequeue reader can remove messages as it claims them. The producer's
    // acknowledged writes, not the remaining rows, define expected delivery.
    const committed = outcome === 'commit' ? [late, early] : [early];
    return {strategy,restart,outcome,events,committed,delivered,...compare(committed,delivered)};
  } finally {
    try {
      await reader?.stop();
    } finally {
      await a.end();
      try {
        if (created) await b.query('DROP SCHEMA '+schema+' CASCADE');
      } finally { await b.end(); }
    }
  }
}

export function runLab(adapter, signal) {
  return withDatabase(async config => {
    const runs = [];
    for (const strategy of adapter ? ['custom'] : ['cursor','memory','ledger'])
      for (const outcome of ['commit','rollback'])
        for (const restart of [false,true])
          runs.push(await experiment(config,{strategy,outcome,restart,adapter},signal));
    return {version:1,runs};
  });
}
