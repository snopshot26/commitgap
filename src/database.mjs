import {execFile} from 'node:child_process';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {userInfo, tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';

const run = promisify(execFile);

// Each lab owns its cluster. Use a private Unix socket and OS peer authentication.
// If shutdown fails, leave the data directory intact for recovery.
export async function withDatabase(callback) {
  if (process.env.COMMITGAP_URL) {
    return callback({connectionString:process.env.COMMITGAP_URL});
  }
  const root = await mkdtemp(join(tmpdir(), 'commitgap-'));
  const data = join(root,'pg');
  let started = false;
  try {
    await run('initdb', ['-D',data,'--auth-local=peer','--auth-host=reject',
      '--encoding=UTF8','--no-locale','--no-sync']);
    const escaped = root.replaceAll("'", "''").replaceAll('\\', '\\\\');
    await writeFile(join(data,'postgresql.auto.conf'),
      "listen_addresses = ''\nunix_socket_directories = '" + escaped + "'\nport = 5432\n");
    await run('pg_ctl',['-D',data,'-l',join(root,'postgres.log'),'-w','start'], {detached:true});
    started = true;
    return await callback({host:root,user:userInfo().username,database:'postgres',port:5432,ssl:false});
  } catch (error) {
    if (error.code === 'ENOENT' && ['pg_ctl','initdb'].includes(error.path))
      throw Error('Add the PostgreSQL server bin directory to PATH, or set COMMITGAP_URL to a disposable database.');
    throw error;
  } finally {
    if (started) await run('pg_ctl',['-D',data,'-m','fast','-w','stop']);
    await rm(root, {recursive:true, force:true});
  }
}
