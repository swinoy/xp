// The guards, plugins/xp/hooks/guard.mjs (D35), proven both ways on planted commands: every destructive
// command is denied in every spelling, every push and merge asks, and the near misses (a message that
// mentions `rm -rf`, a dry run, a safe delete) stay silent. Then edits on real worktrees, the hook run end
// to end as Claude Code runs it, and its registration in hooks.json.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

import { PLUGIN, commitAll, fixtureRepo, git, readJson } from './lib/repo.mjs';

const GUARD = join(PLUGIN, 'hooks', 'guard.mjs');
const guard = await import(pathToFileURL(GUARD).href);
const verdict = (command, dialect = 'bash') => guard.decideCommand(command, dialect)?.decision ?? 'silent';
const b64 = (s) => Buffer.from(s, 'utf16le').toString('base64');

const DENY = {
  bash: [
    // force pushes, in every flag position and spelling
    'git push --force', 'git push -f origin main', 'git push origin main --force', 'git push origin main -f',
    'git push --force-with-lease', 'git push --force-with-lease=main:abc123', 'git push origin --force-if-includes --force-with-lease',
    'git push -fu origin feat', 'git push -uf origin feat', 'git push origin +main', 'git push origin +HEAD:refs/heads/main', 'git push --mirror',
    // the earlier list's known gaps: git's own options before the subcommand
    'git -C . push --force', 'git -C ../other push -f', 'git -c core.x=y push -f', 'git --no-pager push --force', 'git --git-dir=.git push -f',
    // skipping hooks
    'git push --no-verify', 'git commit --no-verify -m "x"', 'git commit -n -m x', 'git commit -nm x', 'git commit -anm "x"',
    'git commit -am "x" --no-verify', 'git merge --no-verify feat', 'git rebase --no-verify main',
    // throwing work away
    'git reset --hard', 'git reset HEAD~1 --hard', 'git -C sub reset --hard origin/main', 'git clean -f', 'git clean -fd', 'git clean -xdf',
    'git clean -e "*.log" --force', 'git branch -D feat', 'git branch --delete --force feat', 'git branch -df feat', 'git checkout .',
    'git checkout -- .', 'git checkout HEAD~1 -- .', 'git restore .', 'git restore --worktree .', 'git restore -SW .', 'git restore --source=HEAD~2 :/',
    'rm -rf dist', 'rm -fr dist', 'rm -r -f dist', 'rm -Rf dist', 'rm --recursive --force dist', 'rm -rfv dist',
    // wherever a shell would run it
    'cd x && git push -f', 'git status; git push --force', 'echo hi | git push -f', 'npm test || git reset --hard', '(cd sub && git clean -fd)',
    'git status\ngit push -f', 'git push \\\n  --force origin main', 'if true; then { git reset --hard; }; fi',
    'bash -c "git push --force"', "sh -c 'rm -rf build'", 'bash -lc "git push -f"', 'bash --login -c "git push -f"', 'sh -o pipefail -c "git push -f"',
    'echo $(git push -f)', 'echo "$(git reset --hard)"', 'echo `git push -f`', 'x=$(echo "$(git clean -fd)")',
    'cat <<EOF\n$(git push -f)\nEOF', 'eval "git push -f"', 'cmd /c "git push -f"', 'cmd.exe /C git reset --hard',
    'pwsh -Command "git push --force"', 'powershell -NoProfile -Command Remove-Item -Recurse -Force dist', 'powershell git push -f',
    `pwsh -NoProfile -EncodedCommand ${b64('git push --force')}`,
    // behind a wrapper, a variable or a path
    'FOO=1 git push -f', 'env GIT_X=1 git push --force', 'sudo rm -rf /', 'sudo -u root rm -rf /srv', 'timeout 10 git push -f',
    'timeout -s KILL 10 git push -f', 'nohup git push -f &', 'xargs rm -rf', 'command git push -f', '".\\Program Files\\Git\\cmd\\git.exe" push -f',
    'git.exe push -f', 'git push "--force"',
  ],
  powershell: [
    'git push --force', '& git push -f', "& '.\\Program Files\\Git\\cmd\\git.exe' push --force", 'git status; git reset --hard',
    'Remove-Item -Recurse -Force dist', 'Remove-Item dist -Recurse -Force', 'remove-item -r -fo dist', 'rm -r -fo dist', 'ri -rec -force x',
    'Remove-Item -Recurse:$true -Force x', 'rmdir -Recurse -Force x', 'Get-ChildItem | ForEach-Object { git push -f }',
    'if ($x) { git clean -fd }', 'iex "git push -f"', 'Invoke-Expression "git reset --hard"', 'git commit -m "a `"quoted`" msg" --no-verify',
    '$out = $(git push -f)', 'git push `\n  --force',
  ],
};

const ASK = {
  bash: [
    'git push', 'git push origin feat', 'git push -u origin feat', 'git -C . push', 'git push --delete origin old', 'git push origin :old',
    'git push --no-force', 'cd x && git push', 'gh pr merge 12', 'gh pr merge --squash 3', 'gh api -X PUT repos/o/r/pulls/3/merge',
    'bash -c "git push origin feat"',
  ],
  powershell: ['git push origin HEAD', '& git push -u origin feat', 'gh pr merge 4 --merge'],
};

const SILENT = {
  bash: [
    'git status', 'git commit -m "explain rm -rf and git push --force"', "git commit -m 'git reset --hard'", 'git commit -m "-n is fine"',
    'git commit -mn', 'git commit -F - <<\'EOF\'\nfix: stop rm -rf\ngit push --force is denied\nEOF', 'git commit -m "$(cat <<\'EOF\'\nfix (the) thing :)\nrm -rf x\nEOF\n)"',
    'echo "git push --force"', "echo 'rm -rf /'", 'printf "%s\\n" "git reset --hard"', 'git log --oneline -5 # then git push -f',
    'git reset --soft HEAD~1', 'git reset HEAD file.txt', 'git clean -n', 'git clean -nd', 'git clean --dry-run', 'git branch -d feat',
    'git branch -f feat HEAD', 'git checkout main', 'git checkout -b feat', 'git checkout -b .', 'git checkout ./src/app.js', 'git checkout -- src/app.js',
    'git checkout .gitignore', 'git restore --staged .', 'git restore -S .', 'git restore src/app.js', 'git tag -m "--no-verify" v1', 'git fetch --force',
    'git pull --ff-only', 'git stash push -m "force"', 'rm -r dist', 'rm -f file.txt', 'rm file.txt', 'rm -- -rf', 'grep -rf patterns.txt .',
    'npm run push', 'gh pr view 12', 'gh pr create --draft', 'gh pr checkout 3', 'gh api repos/o/r/pulls/3', 'bash script.sh', 'sh ./deploy.sh --force',
    'pwsh -File ./x.ps1', 'cat <<< "git push -f"', 'git log --format="%H %s"', 'git -C sub status',
  ],
  powershell: [
    'git status', 'Remove-Item -Recurse dist', 'Remove-Item -Force file.txt', 'Get-ChildItem -Recurse -Force', 'git commit -m "rm -rf is denied"',
    "Write-Output 'git push --force'", '# git push --force', '<# git reset --hard #> git status', "$m = @'\ngit push --force\n'@\ngit status",
    'git log -1; Write-Host done',
  ],
};

describe('the guard reads commands as words', () => {
  it('splits chains and substitutions, and takes quotes off', () => {
    assert.deepEqual(guard.commandsIn('cd "my dir" && git push -f; echo `date`'), [['cd', 'my dir'], ['git', 'push', '-f'], ['date'], ['echo', '`…`']]);
    assert.deepEqual(guard.commandsIn("git commit -m 'it''s'", 'powershell'), [['git', 'commit', '-m', "it's"]]);
    assert.deepEqual(guard.commandsIn('git commit -m "$(cat <<\'EOF\'\nbody ) with a paren\nEOF\n)"'), [['cat'], ['git', 'commit', '-m', '$(…)']]);
  });

  it('fails closed on a command nested deeper than it reads', () => {
    let deep = 'git status';
    for (let i = 0; i < 10; i++) deep = `bash -c ${JSON.stringify(deep)}`;
    assert.throws(() => guard.decideCommand(deep), /nests more than 8 levels deep/);
  });
});

describe('the guard, on planted commands', () => {
  for (const [dialect, list] of Object.entries(DENY)) {
    it(`denies every destructive command, in ${dialect} (${list.length} planted)`, () => {
      const missed = list.filter((c) => verdict(c, dialect) !== 'deny');
      assert.deepEqual(missed, [], 'these destructive commands were not denied');
    });
  }
  for (const [dialect, list] of Object.entries(ASK)) {
    it(`asks before every push and merge, in ${dialect} (${list.length} planted)`, () => {
      const wrong = list.filter((c) => verdict(c, dialect) !== 'ask').map((c) => `${c} -> ${verdict(c, dialect)}`);
      assert.deepEqual(wrong, []);
    });
  }
  for (const [dialect, list] of Object.entries(SILENT)) {
    it(`stays silent on the near misses, in ${dialect} (${list.length} planted)`, () => {
      const wrong = list.filter((c) => verdict(c, dialect) !== 'silent').map((c) => `${c} -> ${verdict(c, dialect)}`);
      assert.deepEqual(wrong, []);
    });
  }

  it("covers every command in mattpocock/skills' git-guardrails-claude-code list, asking where it blocks a push", () => {
    // That list (skills/misc/git-guardrails-claude-code) blocks all of these; xp asks on a plain push instead.
    const theirs = { 'git push': 'ask', 'git push --force': 'deny', 'git reset --hard': 'deny', 'git clean -fd': 'deny', 'git clean -f': 'deny', 'git branch -D x': 'deny', 'git checkout .': 'deny', 'git restore .': 'deny' };
    for (const [command, expected] of Object.entries(theirs)) assert.equal(verdict(command), expected, command);
  });

  it('names what it denies and why, and that only the user can run it', () => {
    const answer = guard.decideCommand('git -C . push -fu origin main');
    assert.equal(answer.decision, 'deny');
    assert.match(answer.reason, /denies a force push.*Rule 4.*only the user can run it/);
    assert.match(guard.decideCommand('git push origin feat').reason, /asks before every push: the push waits for your typed OK/);
  });
});

describe('the guard, on edits inside protected paths', () => {
  const base = mkdtempSync(join(tmpdir(), 'xp-guard-'));
  after(() => rmSync(base, { recursive: true, force: true }));
  const FACTS = ['---', 'gate: npm test', 'base_branch: main', 'queue: open', 'protected_paths:', '  - .env*', '  - .github/workflows/**', '  - secrets/', '  - /config.json', 'backlog: none', '---', ''].join('\n');
  const repo = fixtureRepo('xp-guard-repo-');
  after(() => rmSync(repo, { recursive: true, force: true }));
  mkdirSync(join(repo, '.claude'));
  writeFileSync(join(repo, '.claude', 'xp.md'), FACTS);
  commitAll(repo, 'facts');
  const worktree = join(base, 'worktree');
  git(repo, 'worktree', 'add', '-q', '-b', 'feat/x', worktree, 'main');
  const edit = (root, rel, extra = {}, platform = 'linux') => guard.decide({ tool_name: 'Write', tool_input: { file_path: join(root, ...rel.split('/')), content: 'x' }, ...extra }, platform)?.decision ?? 'silent';

  it('asks for a file a glob covers, and stays silent for the rest', () => {
    for (const rel of ['.env', '.env.local', 'src/.env.test', '.github/workflows/ci.yml', 'secrets/key.pem', 'app/secrets/deep/x', 'config.json']) {
      assert.equal(edit(repo, rel), 'ask', rel);
    }
    for (const rel of ['src/app.js', 'docs/.github/workflows/x.yml', 'app/config.json', 'environment.md', 'secrets.md']) assert.equal(edit(repo, rel), 'silent', rel);
  });

  it("reads a worktree's own facts, so a quest's edits there are guarded too", () => {
    assert.equal(edit(worktree, '.env'), 'ask');
    assert.equal(edit(worktree, 'src/app.js'), 'silent');
  });

  it('matches without regard to case where the file system does, and with it elsewhere', () => {
    assert.equal(edit(repo, '.ENV', {}, 'win32'), 'ask');
    assert.equal(edit(repo, '.ENV', {}, 'darwin'), 'ask');
    assert.equal(edit(repo, '.ENV', {}, 'linux'), 'silent');
  });

  it('reads every path an edit names: MultiEdit edits, a notebook, a relative path against the cwd', () => {
    assert.equal(guard.decide({ tool_name: 'MultiEdit', tool_input: { file_path: join(repo, 'a.js'), edits: [{ file_path: join(repo, '.env') }] } })?.decision, 'ask');
    assert.equal(guard.decide({ tool_name: 'NotebookEdit', tool_input: { notebook_path: join(repo, 'secrets', 'n.ipynb') } })?.decision, 'ask');
    assert.equal(guard.decide({ tool_name: 'Edit', tool_input: { file_path: '.env.local' }, cwd: repo })?.decision, 'ask');
  });

  it('stays silent outside a repo and in a repo with no facts, and asks on every edit where the facts are refused', () => {
    const plain = join(base, 'plain');
    mkdirSync(plain);
    assert.equal(edit(plain, '.env'), 'silent');
    const bare = fixtureRepo('xp-guard-nofacts-');
    const broken = fixtureRepo('xp-guard-broken-');
    after(() => [bare, broken].forEach((d) => rmSync(d, { recursive: true, force: true })));
    assert.equal(edit(bare, '.env'), 'silent');
    mkdirSync(join(broken, '.claude'));
    writeFileSync(join(broken, '.claude', 'xp.md'), FACTS.replace('queue: open', 'queue: soon'));
    const answer = guard.decide({ tool_name: 'Write', tool_input: { file_path: join(broken, 'src', 'a.js') } });
    assert.equal(answer?.decision, 'ask');
    assert.match(answer.reason, /can't read this repo's protected paths \(.*`queue` must be/);
  });

  it('asks before every edit to a facts file, whatever the protected paths say, and names which (D45)', () => {
    const open = fixtureRepo('xp-guard-open-');
    after(() => rmSync(open, { recursive: true, force: true }));
    mkdirSync(join(open, '.claude'));
    writeFileSync(join(open, '.claude', 'xp.md'), FACTS.replace(/protected_paths:\n(?: {2}- .*\n)+/, 'protected_paths: none\n'));
    commitAll(open, 'facts that protect nothing');
    assert.equal(edit(open, '.env'), 'silent', 'CONTROL: these facts protect nothing');
    const factsAnswer = guard.decide({ tool_name: 'Edit', tool_input: { file_path: join(open, '.claude', 'xp.md') } });
    assert.equal(factsAnswer?.decision, 'ask');
    assert.match(factsAnswer.reason, /every edit to \.claude\/xp\.md: setup writes the facts/);
    const cloneAnswer = guard.decide({ tool_name: 'Write', tool_input: { file_path: join(open, '.git', 'xp', 'facts.md') } });
    assert.equal(cloneAnswer?.decision, 'ask');
    assert.match(cloneAnswer.reason, /every edit to this clone's facts/);
    assert.equal(edit(worktree, '.claude/xp.md'), 'ask', "a worktree's own copy asks too");
    assert.equal(edit(open, '.CLAUDE/XP.md', {}, 'win32'), 'ask');
    for (const rel of ['docs/xp.md', '.claude/xp.md.bak', '.claude/sub/xp.md', 'notes/xp/facts.md', '.claude/XP.md']) assert.equal(edit(open, rel), 'silent', rel);
  });

  it("reads the clone's facts in a worktree whose branch holds none, so its edits are guarded too", () => {
    const clone = fixtureRepo('xp-guard-clone-');
    after(() => rmSync(clone, { recursive: true, force: true }));
    writeFileSync(join(clone, 'README.md'), 'x\n');
    commitAll(clone, 'no facts committed');
    const wt = join(base, 'clone-worktree');
    git(clone, 'worktree', 'add', '-q', '-b', 'feat/y', wt, 'main');
    assert.equal(edit(wt, '.env'), 'silent', 'CONTROL: no facts anywhere yet');
    mkdirSync(join(clone, '.git', 'xp'));
    writeFileSync(join(clone, '.git', 'xp', 'facts.md'), FACTS);
    assert.equal(edit(wt, '.env'), 'ask');
    assert.equal(edit(clone, 'secrets/key.pem'), 'ask');
    assert.equal(edit(wt, 'src/app.js'), 'silent');
  });

  it('CONTROL: the globs follow the documented dialect', () => {
    const covers = (glob, path) => guard.globCovers(glob, path.split('/'), 'linux');
    assert.ok(covers('**/*.pem', 'key.pem') && covers('**/*.pem', 'a/b/key.pem'), '**/ also matches no folder at all');
    assert.ok(covers('src/*.js', 'src/a.js') && !covers('src/*.js', 'src/lib/a.js'), '* stays inside one folder');
    assert.ok(covers('a?c', 'abc') && !covers('a?c', 'abbc'), '? is one character');
    assert.ok(covers('build', 'build/out/x.js'), 'a folder covers everything under it');
    assert.ok(covers('./.env', '.env') && covers('docs/', 'docs/a.md'));
    assert.ok(!covers('*a*a*a*a*a*a*a*a*b', 'a'.repeat(60)), 'and a hostile glob answers at once');
  });
});

describe('the guard, run as Claude Code runs it', () => {
  const run = (stdin) => spawnSync(process.execPath, [GUARD], { input: stdin, encoding: 'utf8', timeout: 60_000 });

  it('prints a PreToolUse deny for a destructive command, an ask for a push, and nothing otherwise', () => {
    const deny = run(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git push --force origin main' } }));
    assert.equal(deny.status, 0, deny.stderr);
    assert.deepEqual(Object.keys(JSON.parse(deny.stdout).hookSpecificOutput), ['hookEventName', 'permissionDecision', 'permissionDecisionReason']);
    assert.equal(JSON.parse(deny.stdout).hookSpecificOutput.hookEventName, 'PreToolUse');
    assert.equal(JSON.parse(deny.stdout).hookSpecificOutput.permissionDecision, 'deny');
    const ask = run(JSON.stringify({ tool_name: 'PowerShell', tool_input: { command: 'git push origin feat' } }));
    assert.equal(JSON.parse(ask.stdout).hookSpecificOutput.permissionDecision, 'ask');
    const quiet = run(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git status' } }));
    assert.equal(quiet.status, 0, quiet.stderr);
    assert.equal(quiet.stdout, '');
  });

  it('fails closed: exit 2, which blocks the call, on input it cannot read', () => {
    for (const stdin of ['not json', JSON.stringify({ tool_name: 'Bash', tool_input: {} }), '']) {
      const r = run(stdin);
      assert.equal(r.status, 2, `${JSON.stringify(stdin)}: ${r.stdout}`);
      assert.match(r.stderr, /could not check this call .* so it blocks it/);
      assert.equal(r.stdout, '');
    }
  });
});

describe('hooks.json registers the guard', () => {
  const config = readJson(join(PLUGIN, 'hooks', 'hooks.json'));
  // The guard's own entries; the game's hook shares the PreToolUse event (tests/game-hook.test.mjs).
  const entries = config.hooks.PreToolUse.filter((e) => e.hooks.some((h) => h.args?.some((a) => a.split('/').slice(-2).join('/') === 'hooks/guard.mjs')));

  it('before every shell command and every edit, in exec form, failing closed', () => {
    assert.deepEqual(entries.map((e) => e.matcher), ['Bash|PowerShell', 'Write|Edit|MultiEdit|NotebookEdit']);
    for (const entry of entries) {
      assert.equal(entry.hooks.length, 1);
      const [hook] = entry.hooks;
      assert.equal(hook.type, 'command');
      assert.equal(hook.command, 'node', 'exec form: the program alone in command, no shell');
      assert.deepEqual(hook.args, ['${CLAUDE_PLUGIN_ROOT}/hooks/guard.mjs']);
      assert.equal(hook.onFailure, 'block', 'a guard that fails must block, not let the call through');
      assert.ok(hook.timeout > 0 && hook.timeout <= 30);
    }
  });

  it('points at the guard that is there', () => {
    const [path] = entries[0].hooks[0].args;
    assert.ok(readFileSync(join(PLUGIN, path.replace('${CLAUDE_PLUGIN_ROOT}/', '')), 'utf8').includes('PreToolUse'));
  });
});
