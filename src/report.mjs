import {readFileSync} from 'node:fs';

export function render(report) {
  const html = readFileSync(new URL('./view.html',import.meta.url),'utf8');
  const marker = '/*REPORT*/';
  if (html.split(marker).length !== 2) throw Error('Expected one report placeholder');
  const payload = JSON.stringify(report).replaceAll('<','\\u003c');
  return html.replace(marker, () => payload);
}
