/* Zero-dependency build: src/ → docs/ (the GitHub Pages root), plus a generated docs/sw.js.
   - src/public/**  is copied to the site root (index.html, manifest, icons, 404.html, favicons).
   - every other src/** directory is copied as it is (app/, core/, ui/, screens/, styles/): no bundler, the browser loads the ES modules directly.
   - docs/sw.js gets the precache list and a content-hash cache version.
   Usage: node scripts/build.mjs [--check]   (npm run build / npm run build:check)
   --check builds into a temporary directory and fails if docs/ is not identical, so CI can catch a forgotten build. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'src');
const KEEP = new Set(['CNAME', 'README.md', '.nojekyll']);   // hand-maintained files that live in docs/
const NO_PRECACHE = new Set(['404.html']);                    // served by GitHub Pages for unknown paths only

const walk = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name)).split(path.sep).join('/')]);
const destOf = rel => (rel.startsWith('public/') ? rel.slice('public/'.length) : rel);

/** Build into `out` (keeping its KEEP files) and return a summary. */
export function build(out) {
  fs.mkdirSync(out, { recursive: true });
  for (const name of fs.readdirSync(out)) if (!KEEP.has(name)) fs.rmSync(path.join(out, name), { recursive: true, force: true });

  const sources = walk(SRC).sort();
  const files = sources.map(destOf);
  if (new Set(files).size !== files.length) throw new Error('a src/public file collides with a file in another src directory');
  sources.forEach(rel => {
    const to = path.join(out, destOf(rel));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(SRC, rel), to);
  });
  fs.writeFileSync(path.join(out, '.nojekyll'), '');

  /* The version changes exactly when any shipped byte (or the worker template) changes. */
  const template = fs.readFileSync(path.join(root, 'scripts', 'sw.template.js'), 'utf8');
  const hash = crypto.createHash('sha256').update(template);
  sources.forEach(rel => hash.update(destOf(rel)).update(fs.readFileSync(path.join(SRC, rel))));
  const version = hash.digest('hex').slice(0, 10);
  const precache = ['./', ...files.filter(f => !NO_PRECACHE.has(f)).map(f => './' + f)];
  fs.writeFileSync(path.join(out, 'sw.js'), template.replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(precache, null, 2)));
  return { files: files.length, precached: precache.length - 1, version };
}

/** Every file under `dir` (relative path → bytes), ignoring the hand-maintained ones. */
const snapshot = dir => new Map(walk(dir).filter(f => !KEEP.has(f)).map(f => [f, fs.readFileSync(path.join(dir, f)).toString('base64')]));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const DOCS = path.join(root, 'docs');
  if (process.argv.includes('--check')) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'deviator-build-'));
    build(tmp);
    const want = snapshot(tmp), have = snapshot(DOCS);
    const diff = [...new Set([...want.keys(), ...have.keys()])].filter(f => want.get(f) !== have.get(f));
    fs.rmSync(tmp, { recursive: true, force: true });
    if (diff.length) { console.error(`docs/ is out of date (${diff.length} files differ, e.g. ${diff.slice(0, 5).join(', ')}). Run: npm run build`); process.exit(1); }
    console.log('docs/ is up to date');
  } else {
    const r = build(DOCS);
    console.log(`docs/ built: ${r.files} files, ${r.precached} precached, version ${r.version}`);
  }
}
