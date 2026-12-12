import { readFile, writeFile } from 'node:fs/promises';

const load = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [html, css, javascript] = await Promise.all([
  load('../site/index.html'),
  load('../site/styles.css'),
  load('../site/app.js'),
]);

const output = html
  .replace('<link rel="stylesheet" href="./styles.css">', () => '<style>\n' + css + '</style>')
  .replace('<script defer src="./app.js"></script>', '')
  .replace('</body>', () => '<script>\n' + javascript + '</script>\n</body>');
await writeFile(new URL('../google-sheets/Index.html', import.meta.url), output);
