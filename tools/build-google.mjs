import { readFile, writeFile } from 'node:fs/promises';

const load = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const [html, css, javascript] = await Promise.all([
  load('../demo.html'),
  load('../styles.css'),
  load('../app.js'),
]);

const output = html
  .replace('<link rel="stylesheet" href="./styles.css">', () => '<style>\n' + css + '</style>')
  .replace('<script defer src="./app.js"></script>', '')
  .replace('Try the POS demo</h1>', 'Staff sign-in</h1>')
  .replace('Four-digit staff code</label>', 'Four-digit staff ID</label>')
  .replace(/^[ \t]*<p>Recording a shop sale\?.*?<\/p>\n/m, '')
  .replace('<button class="primary">Open demo</button>', '<button class="primary">Sign in</button>')
  .replace('</body>', () => '<script>\n' + javascript + '</script>\n</body>');
await writeFile(new URL('../google-sheets/Index.html', import.meta.url), output);
