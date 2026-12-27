import pg from 'pg';
import {pathToFileURL} from 'node:url';

let client, reader;
process.on('message', async request => {
  try {
    if (request.init) {
      const {config, schema, strategy, adapter} = request.init;
      client = new pg.Client({...config,connectionTimeoutMillis:5000});
      client.on('error', () => process.exit(1));
      await client.connect();
      await client.query('SET search_path TO ' + schema);
      const mod = adapter ? await import(pathToFileURL(adapter)) : await import('./strategies.mjs');
      reader = await mod.createReader({client,strategy});
      if (typeof reader?.poll !== 'function') throw Error('Reader must provide poll()');
      process.send({ready:true});
    } else if (request.poll) {
      const output = await reader.poll();
      const ids = Array.isArray(output) ? Array.from(output) : null;
      if (!Array.isArray(ids) || !ids.every(Number.isSafeInteger))
        throw Error('poll() must return an array of integer IDs');
      process.send({ids});
    }
  } catch (error) {
    process.send({error:String(error.message || error)});
  }
});
process.on('disconnect', () => process.exit(0));
