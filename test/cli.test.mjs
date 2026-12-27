import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, readdir, rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';

test('SIGINT while polling stops the reader and removes its temporary cluster',
  {skip: Boolean(process.env.COMMITGAP_URL),timeout:30000}, async () => {
    const temp = await mkdtemp(join(tmpdir(),'cg-'));
    const child = spawn(process.execPath,['src/cli.mjs','--adapter','test/fixtures/await-interrupt.mjs'],{
      env:{...process.env,TMPDIR:temp},stdio:['ignore','ignore','pipe']
    });
    let log = '', sent = false;
    child.stderr.on('data',chunk => {
      log += chunk;
      if (!sent && log.includes('poll started')) {
        sent = true;
        child.kill('SIGINT');
      }
    });
    const [code] = await once(child,'close');
    assert.equal(code,130,log);
    assert.match(log,/Interrupted by SIGINT/);
    // Node or npm may also create their own caches in TMPDIR.
    const left = await readdir(temp);
    assert.deepEqual(left.filter(n=>n.startsWith('commitgap-')),[]);
    if (!left.length) await rmdir(temp);
  });
