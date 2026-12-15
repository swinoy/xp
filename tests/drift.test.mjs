// The drift check, scripts/drift.mjs (D24): each derived skill's footer pin, compared with the upstream
// folder it was copied from. It reaches GitHub, so here it runs against a stand-in on the loopback, both
// ways: a pin with nothing new under its folder passes, and one whose folder moved on fails and names
// the files. Then the repo's own footers are read offline, so a footer edited out of shape goes red here
// rather than in next week's run.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { PLUGIN, REPO } from './lib/repo.mjs';

const SCRIPT = join(REPO, 'scripts', 'drift.mjs');
const PIN = '5beb35b040e3de97e54fa9e386d7e42d15c295c2';
const NEWER = '9f0e1d2c3b4a59687766554433221100ffeeddcc';
const FOLDER = 'skills/engineering/tdd';
const footer = (folderLink = `tree/${PIN}/${FOLDER}`) =>
  `_Derived from [mattpocock/skills@5beb35b](https://github.com/mattpocock/skills/${folderLink}) (\`tdd\`). MIT licence._\n`;

const made = [];
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A plugin folder holding one skill whose SKILL.md ends with `text`. */
function pluginWith(text) {
  const root = mkdtempSync(join(tmpdir(), 'xp-drift-'));
  made.push(root);
  mkdirSync(join(root, 'skills', 'test-first'), { recursive: true });
  writeFileSync(join(root, 'skills', 'test-first', 'SKILL.md'), `---\nname: test-first\n---\n\n# Test first\n\n---\n${text}`);
  return root;
}

/** Runs the script against `api` and resolves with its status and output; spawn keeps the server answering. */
function drift(args, api) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, DRIFT_GITHUB_API: api ?? 'http://127.0.0.1:9', GH_TOKEN: '', GITHUB_TOKEN: '' };
    const child = spawn(process.execPath, [SCRIPT, ...args], { env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', reject);
    child.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

describe('drift.mjs against a GitHub stand-in', () => {
  let server;
  let api;
  /** What the stand-in answers: the newest commit under the folder, and the compare answer's files. */
  let upstream;
  const asked = [];

  before(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url, 'http://x');
      const path = url.pathname.slice(1); // without its leading slash
      asked.push(path);
      const send = (code, body) => {
        res.writeHead(code, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      if (upstream.fail) return send(500, { message: 'down' });
      if (path === 'repos/mattpocock/skills') return send(200, { default_branch: 'main' });
      if (path === 'repos/mattpocock/skills/commits') {
        assert.equal(url.searchParams.get('path'), FOLDER);
        assert.equal(url.searchParams.get('sha'), 'main');
        return send(200, upstream.newest ? [{ sha: upstream.newest }] : []);
      }
      if (path === `repos/mattpocock/skills/compare/${PIN}...${NEWER}`) {
        return send(200, { status: upstream.status ?? 'ahead', total_commits: 4, files: upstream.files });
      }
      return send(404, { message: 'not found' });
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    api = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => server.close());

  it('CONTROL: a folder that moved past its pin fails, naming each file that changed under it', async () => {
    upstream = { newest: NEWER, files: [{ filename: `${FOLDER}/SKILL.md`, status: 'modified' }, { filename: 'README.md', status: 'modified' }, { filename: `${FOLDER}/tests.md`, previous_filename: `${FOLDER}/old.md`, status: 'renamed' }] };
    const r = await drift(['--root', pluginWith(footer())], api);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /DRIFT skills\/test-first\/SKILL\.md:\d+ {2}mattpocock\/skills@5beb35b {2}skills\/engineering\/tdd: 2 files changed under it between the pin and 9f0e1d2/);
    assert.match(r.stdout, /modified {2}skills\/engineering\/tdd\/SKILL\.md/);
    assert.match(r.stdout, /renamed {3}skills\/engineering\/tdd\/old\.md -> skills\/engineering\/tdd\/tests\.md/);
    assert.doesNotMatch(r.stdout, /README\.md/);
    assert.match(r.stdout, /drift: FAIL, 1 of 1 pins have moved upstream/);
  });

  it('passes a pin that is still the newest commit under its folder', async () => {
    upstream = { newest: PIN, files: [] };
    const r = await drift(['--root', pluginWith(footer())], api);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /ok {4}skills\/test-first\/SKILL\.md:\d+ .*the pin is its newest commit/);
    assert.match(r.stdout, /drift: PASS, all 1 pin current/);
  });

  it("passes a pin made after the folder's newest change", async () => {
    upstream = { newest: NEWER, status: 'behind', files: [] };
    const r = await drift(['--root', pluginWith(footer())], api);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /its newest change, 9f0e1d2, is older than the pin/);
  });

  it('passes a newer commit that changed only files outside the folder', async () => {
    upstream = { newest: NEWER, files: [{ filename: 'skills/engineering/other/SKILL.md', status: 'modified' }] };
    const r = await drift(['--root', pluginWith(footer())], api);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /nothing under it changed since the pin/);
  });

  it('fails a folder no commit touches any more', async () => {
    upstream = { newest: null, files: [] };
    const r = await drift(['--root', pluginWith(footer())], api);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /moved or was removed upstream/);
  });

  it('fails a compare list long enough to be cut, since a change under the folder can not be ruled out', async () => {
    upstream = { newest: NEWER, files: Array.from({ length: 300 }, (_, i) => ({ filename: `elsewhere/${i}.md` })) };
    const r = await drift(['--root', pluginWith(footer())], api);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /may be cut/);
  });

  it('exits 2 when GitHub answers with an error: a check that cannot look fails', async () => {
    upstream = { fail: true };
    const r = await drift(['--root', pluginWith(footer())], api);
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /drift: could not run: GitHub answered 500/);
  });

  it('asks GitHub nothing with --offline', async () => {
    upstream = { newest: NEWER, files: [] };
    asked.length = 0;
    const r = await drift(['--offline', '--root', pluginWith(footer())], api);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /info {2}skills\/test-first\/SKILL\.md:\d+ {2}mattpocock\/skills@5beb35b {2}skills\/engineering\/tdd {2}\(not compared: offline\)/);
    assert.deepEqual(asked, []);
  });
});

describe('drift.mjs refuses to check nothing', () => {
  it('exits 2 when no footer is found', async () => {
    const r = await drift(['--offline', '--root', pluginWith('_Written for xp._\n')]);
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /a check of nothing is not a pass/);
  });

  it('exits 2 on a footer that links no upstream folder', async () => {
    const r = await drift(['--offline', '--root', pluginWith(footer('commit/5beb35b'))]);
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /links no upstream folder/);
  });

  it('exits 2 on a footer whose text and link name different commits', async () => {
    const r = await drift(['--offline', '--root', pluginWith(footer(`tree/1234567890abcdef1234567890abcdef12345678/${FOLDER}`))]);
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /names 5beb35b but links 1234567890abcdef/);
  });

  it('exits 2 on an unknown argument', async () => {
    const r = await drift(['--fast']);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /unknown argument --fast\nusage: /);
  });
});

describe("this repo's footers", () => {
  // Each derived skill, the upstream folder its footer must point at once the skill ships (D24), and the
  // commit it was last brought up to: a pin moves only after upstream's change was read and anything worth
  // having ported by hand.
  const DERIVED = {
    'test-first': { folder: 'skills/engineering/tdd', pin: '5bcbaba' },
    diagnose: { folder: 'skills/engineering/diagnosing-bugs', pin: '5beb35b' },
  };

  it('are each read, with the folder they were copied from, at the pinned commit', async () => {
    const r = await drift(['--offline']);
    const shipped = Object.keys(DERIVED).filter((s) => existsSync(join(PLUGIN, 'skills', s, 'SKILL.md')));
    assert.ok(shipped.length > 0, 'no derived skill ships yet, so there is no footer to read');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    for (const s of shipped) {
      const { folder, pin } = DERIVED[s];
      assert.match(r.stdout, new RegExp(`info {2}skills/${s}/SKILL\\.md:\\d+ {2}mattpocock/skills@${pin} {2}${folder} `), `${s}'s footer`);
    }
    assert.match(r.stdout, new RegExp(`^drift: ${shipped.length} pins? under plugins/xp`));
  });
});
