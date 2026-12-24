// What a release depends on. A module missing from a hand-written list would
// otherwise only show up as a blank page for somebody who is offline.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { APP_VERSION } from '../js/version.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const exists = (path) => existsSync(new URL(`../${path}`, import.meta.url));
const sw = read('sw.js');
const listed = [...sw.match(/FILES = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
const workflow = read('.github/workflows/pages.yml');
const copied = workflow.match(/cp -r (.*?) _site/)[1].split(' ');

test('the version is the same everywhere', () => {
  assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/);
  assert.equal(JSON.parse(read('package.json')).version, APP_VERSION);
});

test('the offline copy holds every file', () => {
  const code = readdirSync(new URL('../js', import.meta.url), { recursive: true }).map((f) => `js/${f.replaceAll('\\', '/')}`).filter((f) => f.endsWith('.js'));
  assert.deepEqual(code.filter((f) => !listed.includes(f)), [], 'missing from sw.js');
  assert.deepEqual(listed.filter((f) => f !== './' && !exists(f)), [], 'listed but not there');
  const css = readdirSync(new URL('../css', import.meta.url)).map((f) => `css/${f}`);
  const pages = readdirSync(new URL('..', import.meta.url)).filter((f) => f.endsWith('.html'));
  assert.deepEqual([...css, ...pages].filter((f) => !listed.includes(f)), [], 'missing from sw.js');
  for (const { src } of JSON.parse(read('manifest.webmanifest')).icons) assert.ok(listed.includes(src), src);
});

test('publishing copies everything, and stamps the build', () => {
  assert.deepEqual([...listed, 'sw.js'].map((f) => f.split('/')[0]).filter((f) => f !== '.' && !copied.includes(f)), []);
  assert.match(sw, /const BUILD = 'dev';/);
  assert.ok(workflow.includes("s/const BUILD = 'dev'/"));
});

test('the picture shown when the link is shared exists and gets published', () => {
  const image = read('index.html').match(/og:image" content="https:\/\/[^/]+\/[^/]+\/([^"]+)"/)[1];
  assert.ok(exists(image), image);
  assert.ok(copied.includes(image.split('/')[0]) || workflow.includes(`cp ${image} _site/`), image);
});
