/* Zero-dependency build: copy src/ into docs/ (the GitHub Pages root) and generate docs/sw.js with the precache list
   and a content-hash cache version. No bundler: the browser loads the ES modules as they are.
   Usage: node scripts/build.mjs   (npm run build) */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'src'), DOCS = path.join(root, 'docs');
const KEEP = new Set(['CNAME', 'README.md', '.nojekyll']);   // hand-maintained files that live in docs/
const NO_PRECACHE = new Set(['404.html']);

const walk = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name)).split(path.sep).join('/')]);

/* 1. Clear previous output (but keep CNAME and friends), then copy src/ verbatim. */
fs.mkdirSync(DOCS, { recursive: true });
for (const name of fs.readdirSync(DOCS)) if (!KEEP.has(name)) fs.rmSync(path.join(DOCS, name), { recursive: true, force: true });
const files = walk(SRC).sort();
for (const rel of files) {
  fs.mkdirSync(path.dirname(path.join(DOCS, rel)), { recursive: true });
  fs.copyFileSync(path.join(SRC, rel), path.join(DOCS, rel));
}
fs.writeFileSync(path.join(DOCS, '.nojekyll'), '');

/* 2. Service worker: the version changes exactly when any shipped byte (or the worker template) changes. */
const template = fs.readFileSync(path.join(root, 'scripts', 'sw.template.js'), 'utf8');
const hash = crypto.createHash('sha256').update(template);
for (const rel of files) hash.update(rel).update(fs.readFileSync(path.join(SRC, rel)));
const version = hash.digest('hex').slice(0, 10);
const precache = ['./', ...files.filter(f => !NO_PRECACHE.has(f)).map(f => './' + f)];
fs.writeFileSync(path.join(DOCS, 'sw.js'), template.replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(precache, null, 2)));

console.log(`docs/ built: ${files.length} files, ${precache.length - 1} precached, version ${version}`);
