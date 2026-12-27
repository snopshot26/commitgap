import {readFileSync,writeFileSync} from 'node:fs';
import {render} from './src/report.mjs';

const report = JSON.parse(readFileSync(new URL('./examples/report.json',import.meta.url),'utf8'));
writeFileSync(new URL('./docs/index.html',import.meta.url),render(report));
