import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {compare,runLab} from '../src/lab.mjs';
import {render} from '../src/report.mjs';

test('detect omission, repeated delivery and phantom IDs separately', () => {
  assert.deepEqual(compare([41,42],[42,42,42,43]),
    {missing:[41],duplicates:[42],unexpected:[43]});
});

test('all twelve cases execute on PostgreSQL and reproduce the published report',async () => {
  const report = await runLab();
  assert.equal(report.runs.length,12);
  assert.equal(new Set(report.runs.map(r=>[r.strategy,r.restart,r.outcome].join('/'))).size,12);
  for (const r of report.runs) {
    const late = r.outcome === 'commit';
    const missed = late && (r.strategy === 'cursor' || (r.strategy === 'memory' && r.restart));
    assert.deepEqual(r.committed,late ? [41,42] : [42]);
    assert.deepEqual(r.delivered,late && !missed ? [42,41] : [42]);
    assert.deepEqual(r.missing,missed ? [41] : []);
    assert.deepEqual(r.duplicates,[]);
    assert.deepEqual(r.unexpected,[]);
    assert.deepEqual(r.events[2].ids,[42]);
    assert.equal(r.events[3].message,r.restart ? 'Restart' : 'Keep running');
  }
  assert.deepEqual(report,JSON.parse(readFileSync(new URL('../examples/report.json',import.meta.url),'utf8')));
});

test('user adapter receives the same real schedule and loses process memory on restart',async () => {
  const path=fileURLToPath(new URL('./fixtures/process.mjs',import.meta.url));
  const {runs}=await runLab(path);
  assert.equal(runs.length,4);
  for(const r of runs) {
    assert.deepEqual(r.duplicates,r.restart ? [42] : []);
    assert.deepEqual(r.missing,[]);
  }
});

test('HTML report guards its inline data boundary', () => {
  const html = render({version:1, runs:[], label:'</script><b>test</b>'});
  assert.ok(html.includes('\\u003c/script>'));
  assert.ok(!html.includes('/*REPORT*/'));
});

test('sparse adapter results cannot masquerade as legitimate deliveries', async () => {
  const path = fileURLToPath(new URL('./fixtures/invalid.mjs',import.meta.url));
  await assert.rejects(runLab(path), /array of integer IDs/);
});

test('dequeue and silent discard have different verdicts even when both empty the table', async () => {
  for (const [adapter, discard] of [['../examples/dequeue.mjs', false], ['./fixtures/drop.mjs', true]]) {
    const {runs} = await runLab(fileURLToPath(new URL(adapter, import.meta.url)));
    assert.equal(runs.length, 4);
    for (const run of runs) {
      const expected = run.outcome === 'commit' ? [41, 42] : [42];
      assert.deepEqual(run.committed, expected);
      assert.deepEqual(run.unexpected, []);
      assert.deepEqual(run.missing, discard ? expected : []);
    }
  }
});
