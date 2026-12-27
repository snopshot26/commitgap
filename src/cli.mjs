import {writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {runLab} from './lab.mjs';
import {render} from './report.mjs';

const help = `Usage: npm run lab -- [--out report.local.html | report.local.json]
                     [--adapter ./examples/reader.mjs] [--check]

Without --out, print JSON to stdout. Existing reports will not be overwritten.
--check returns exit code 1 on missing, duplicate or unexpected IDs.
Use local PostgreSQL binaries or set COMMITGAP_URL for a disposable test DB.`;

const controller = new AbortController();
for (const name of ['SIGINT','SIGTERM']) {
  process.on(name, () => {
    controller.abort(Error('Interrupted by ' + name));
    process.exitCode = name === 'SIGINT' ? 130 : 143;
  });
}

async function main() {
  const {values} = parseArgs({options:{
    out:{type:'string'}, adapter:{type:'string'}, check:{type:'boolean'},
    help:{type:'boolean',short:'h'}
  }});
  if (values.help) return console.log(help);
  if (values.out !== undefined && !/\.(json|html)$/.test(values.out))
    throw Error('Report name must end with .json or .html');
  if (values.adapter === '') throw Error('Expected the path to a reader module');
  const report = await runLab(values.adapter ? resolve(values.adapter) : undefined, controller.signal);
  controller.signal.throwIfAborted();
  if (values.out) {
    const content = values.out.endsWith('.html') ? render(report) : JSON.stringify(report,null,2)+'\n';
    await writeFile(values.out,content,{flag:'wx'});
    console.error('Wrote '+values.out);
  } else console.log(JSON.stringify(report,null,2));
  const failures = report.runs.filter(r=>r.missing.length || r.duplicates.length || r.unexpected.length);
  console.error(failures.length + ' of ' + report.runs.length + ' runs have delivery differences.');
  if (values.check && failures.length) process.exitCode = 1;
}

main().catch(err => {
  console.error('CommitGap: '+err.message);
  if (!controller.signal.aborted) process.exitCode = 2;
});
