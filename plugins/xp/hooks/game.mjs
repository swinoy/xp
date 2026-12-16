#!/usr/bin/env node
// game.mjs: the game's hook (D39, D40). Claude Code runs it on six events, and it keeps score where the
// model never looks:
//
//   SessionStart           the status line (D43): statusline.mjs and game/titles.json copied into the
//                          plugin's data folder when they changed, which survives an update; notes older
//                          than two weeks pruned. It prints nothing: a session's start would hand it on
//   PreToolUse on Skill    a stage the model starts: a `skill` receipt in the quest's ledger
//   UserPromptExpansion    a stage you type: the same receipt, marked `typed`
//   PostToolUse            a `gh pr create` that opened a pull request, through Bash or PowerShell: a `pr`
//                          receipt, and a score waiting. And quest.mjs's `start` or `verdict`, through Bash:
//                          under Claude Code's sandbox the shell can't write your configuration folder, so
//                          the session's note and a refusal's note are written here, outside it, from the
//                          ledger the script just wrote (D53)
//   Stop                   a score waiting: the quest scored, the save written, and the level-complete card
//                          shown to you as the hook's `systemMessage`, which the model never sees (M1)
//   UserPromptSubmit       `/xp:stats`: blocked, with where you stand as its reason, so no model reads it
//                          (D44). And your very next prompt after a refusing verdict: `agree` scores the
//                          refusal and answers with a blocked prompt whose reason is the card, so no model
//                          turn runs (M2); anything else declines it
//
// IT FAILS OPEN. Whatever goes wrong, it exits 0 and the run goes on, unscored: it never blocks a tool,
// never answers with `additionalContext`, and never prints plain text, which on a prompt would reach the
// model. A blocked prompt comes back into your input box (M2), so `agree` answered twice shows the same
// card and changes nothing.
//
// ITS IDLE PATH RUNS NO GIT AND IMPORTS LITTLE (M7). Each event first looks for its own small file in your
// configuration folder, which quest.mjs and this hook write: which quest this session plays, or what waits
// for it. Only a quest in play loads the guard's command reader or the scorer.
//
// The `if` filters on the PostToolUse hooks only spare it most commands: Claude Code also runs it on a
// command the filter can't read (M4), so the command is read again here, the way the guard reads it.

import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { append, isSessionId, pendingFile, readJson, sessionFile, writeJson } from '../scripts/ledger.mjs';

/** Your Claude configuration folder, as facts.mjs finds it, without loading the facts reader. */
const configDir = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');

/** The skills a quest's score reads: xp's own stages, and the built-ins its stages call. */
const LOGGED = /^(?:xp:(?!quest$)[\w-]+|(?:[\w-]+:)?(?:code-review|simplify|security-review))$/;

/** How long, and how many turns' ends, a score waits for GitHub before it is dropped. */
const PATIENCE = { attempts: 10, days: 7 };

/** The plugin's own folder, and what the status line takes from it into the data folder (D43). */
const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..');
const STATUS_LINE = [['scripts/statusline.mjs', 'statusline.mjs'], ['game/titles.json', 'titles.json']];
/** A note older than this is a session long gone: a score waits a week at most (PATIENCE). */
const STALE_DAYS = 14;

/** At a session's start: the status line copied where it survives an update, when it changed; old notes pruned. */
function sessionStart(config, now = Date.now()) {
  const data = process.env.CLAUDE_PLUGIN_DATA;
  if (data) {
    const dir = join(data, 'statusline');
    for (const [from, to] of STATUS_LINE) {
      const text = readFileSync(join(PLUGIN, from));
      let current = null;
      try {
        current = readFileSync(join(dir, to));
      } catch {
        // not copied yet
      }
      if (current?.equals(text)) continue;
      mkdirSync(dir, { recursive: true });
      const part = join(dir, `${to}.${process.pid}.part`);
      writeFileSync(part, text);
      renameSync(part, join(dir, to));
    }
  }
  const before = now - STALE_DAYS * 86_400_000;
  for (const kind of ['sessions', 'pending']) {
    let names = [];
    try {
      names = readdirSync(join(config, 'xp', kind));
    } catch {
      continue;
    }
    for (const name of names.filter((n) => n.endsWith('.json'))) {
      const file = join(config, 'xp', kind, name);
      try {
        if (statSync(file).mtimeMs < before) rmSync(file, { force: true });
      } catch {
        // gone already
      }
    }
  }
}

/** The one way this hook writes to stdout: JSON whose keys the event allows, and nothing else. */
const ALLOWED = {
  Stop: ['systemMessage'],
  UserPromptSubmit: ['decision', 'reason', 'hookSpecificOutput', 'systemMessage'],
};
function answer(event, output) {
  const keys = Object.keys(output);
  if (!ALLOWED[event] || keys.some((k) => !ALLOWED[event].includes(k))) return;
  process.stdout.write(`${JSON.stringify(output)}\n`);
}

/** A stage started, by the model or typed: one `skill` receipt in the ledger of the quest this session plays. */
function logStage(payload, config) {
  const skill = payload.hook_event_name === 'PreToolUse' ? payload.tool_input?.skill : payload.expansion_type === 'slash_command' ? payload.command_name : null;
  if (typeof skill !== 'string' || !LOGGED.test(skill)) return;
  const note = readJson(sessionFile(config, payload.session_id));
  if (!note?.ledger || !note.quest) return;
  append(note.ledger, { kind: 'skill', quest: note.quest, session: payload.session_id, skill, via: payload.hook_event_name === 'PreToolUse' ? 'tool' : 'typed' });
}

/** The commands that change folder, in bash and in PowerShell, whose aliases PowerShell spells many ways. */
const CHANGE_FOLDER = new Set(['cd', 'chdir', 'pushd', 'set-location', 'sl', 'push-location']);

/**
 * The `gh pr create` in a command line, as words, with the folder a folder change before it moved to.
 * `dialect` is `powershell` for the PowerShell tool, whose chains and quotes the guard's reader also knows.
 */
async function prCreate(command, dialect = 'bash') {
  if (!/\bgh\b[\s\S]*\bpr\b[\s\S]*\bcreate\b/i.test(command)) return null;
  const { commandsIn } = await import('./guard.mjs');
  let dir = null;
  for (let words of commandsIn(command, dialect)) {
    while (words.length && /^[A-Za-z_]\w*=/.test(words[0])) words = words.slice(1);
    if (words[0] === '&' || words[0] === '.') words = words.slice(1); // PowerShell's call operators
    const prog = (words[0] ?? '').split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');
    if (CHANGE_FOLDER.has(prog)) {
      const named = words.findIndex((w, i) => i > 0 && /^-(?:path|literalpath)$/i.test(w));
      const to = named > 0 ? words[named + 1] : words.slice(1).find((w) => !w.startsWith('-'));
      if (to) dir = to;
    }
    if (prog === 'gh' && words[1] === 'pr' && words[2] === 'create') return { words: words.slice(3), dir };
  }
  return null;
}

/** The folder a folder change named, from the session's own: on Windows, Git Bash's drive folder at the root read as that drive. */
function folderOf(cwd, dir) {
  const native = process.platform === 'win32' && /^\/[A-Za-z](?:\/|$)/.test(dir) ? `${dir[1]}:${dir.slice(2) || '/'}` : dir;
  return resolve(cwd ?? '.', native);
}

/** A flag's value in a command's words: `--head x`, `--head=x`, or its short form. */
function flag(words, long, short) {
  for (let i = 0; i < words.length; i++) {
    if (words[i] === long || words[i] === short) return words[i + 1] ?? null;
    if (words[i].startsWith(`${long}=`)) return words[i].slice(long.length + 1);
  }
  return null;
}

/** A pull request `gh pr create` opened: a `pr` receipt for its quest, and a score waiting for the turn's end. */
async function recordPr(payload, config) {
  const command = payload.tool_input?.command;
  if (typeof command !== 'string') return;
  const created = await prCreate(command, payload.tool_name === 'PowerShell' ? 'powershell' : 'bash');
  if (!created) return;
  const url = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/(\d+)/.exec(String(payload.tool_response?.stdout ?? ''));
  if (!url) return; // no pull request was opened, or nothing says which
  const { fold, placeOf, questByBranch, read } = await import('../scripts/ledger.mjs');
  const session = payload.session_id;
  const note = readJson(sessionFile(config, session));
  let ledger = note?.ledger ?? null;
  let common = note?.common ?? null;
  let branch = flag(created.words, '--head', '-H');
  if (!ledger || !branch) {
    const place = (created.dir && placeOf(folderOf(payload.cwd, created.dir))) || placeOf(payload.cwd ?? '.');
    if (!place) return;
    ledger ??= place.ledger;
    common ??= place.common;
    branch ??= place.branch;
  }
  const quests = fold(read(ledger));
  const quest = (note?.quest && quests.get(note.quest) && !quests.get(note.quest).ended ? quests.get(note.quest) : null) ?? questByBranch(quests, branch);
  if (!quest) return;
  // A pull request in another repo than the quest's isn't the quest's, whatever the session played.
  const [, owner, name] = /github\.com\/([\w.-]+)\/([\w.-]+)\/pull\//.exec(url[0]);
  if (quest.repo !== `github:${owner}/${name}`.toLowerCase()) return;
  const pr = { number: Number(url[1]), url: url[0], branch, base: flag(created.words, '--base', '-B') };
  // The class the quest played, for the card: the session's, else the one named for the quest, else the ranger.
  const played = note?.quest === quest.id && typeof note.class === 'string' ? note.class : (quest.class ?? null);
  append(ledger, { kind: 'pr', quest: quest.id, session, branch, number: pr.number, url: pr.url, base: pr.base });
  writeJson(pendingFile(config, session, 'score'), { v: 1, kind: 'score', session, quest: quest.id, ledger, common, pr, class: played, at: new Date().toISOString(), attempts: 0 });
}

/**
 * After quest.mjs's `start` or `verdict` through Bash: the notes the script writes in your configuration
 * folder, written here where it couldn't, as under Claude Code's sandbox (D53). quest.mjs builds them from
 * the ledger it just wrote, never from a file the shell wrote, and leaves a note the script wrote alone.
 */
async function noteQuest(payload, config) {
  const command = payload.tool_input?.command;
  if (payload.tool_name !== 'Bash' || typeof command !== 'string' || !/\bquest\.mjs\b/.test(command)) return;
  const { parse } = await import('./shell.mjs');
  const { callIn, noteAfter } = await import('../scripts/quest.mjs');
  const call = callIn(parse(command, 'bash').commands.map((c) => ({ words: c.words, docs: c.redirects.filter((r) => r.doc).map((r) => r.doc.body) })));
  if (!call) return;
  const from = call.dir ? folderOf(payload.cwd, call.dir) : (payload.cwd ?? '.');
  noteAfter({ ...call, root: folderOf(from, call.root ?? '.'), session: payload.session_id, stdout: String(payload.tool_response?.stdout ?? '') }, { config });
}

/** At the turn's end, a score waiting: scored, saved, and the card shown; a failed `gh` waits for the next end. */
async function scorePending(payload, config) {
  const file = pendingFile(config, payload.session_id, 'score');
  const pending = readJson(file);
  if (!pending) return;
  const { Retry, scoreTurnIn } = await import('../scripts/save.mjs');
  try {
    const { card } = scoreTurnIn(pending, { config });
    rmSync(file, { force: true });
    rmSync(sessionFile(config, payload.session_id), { force: true });
    answer('Stop', { systemMessage: card });
  } catch (err) {
    const attempts = (pending.attempts ?? 0) + 1;
    const old = Date.now() - Date.parse(pending.at ?? 0) > PATIENCE.days * 86_400_000;
    if (err instanceof Retry && attempts < PATIENCE.attempts && !old) {
      writeJson(file, { ...pending, attempts });
      answer('Stop', { systemMessage: `xp: the quest's card waits (${err.message}); it is tried again when the next turn ends.` });
      return;
    }
    rmSync(file, { force: true });
    answer('Stop', { systemMessage: `xp: this quest couldn't be scored (${err?.message ?? String(err)}), so it goes unscored.` });
  }
}

const AGREE = /^\s*agree\s*$/i;
/** `/xp:stats`, typed as the prompt: the hook answers it, so no model ever reads where you stand (D44). */
const STATS = /^\s*\/xp:stats(?:\s|$)/;

/** A prompt the hook answers itself: blocked, with `reason` shown to you, and no model turn. */
const block = (reason) => answer('UserPromptSubmit', { decision: 'block', reason, hookSpecificOutput: { hookEventName: 'UserPromptSubmit', suppressOriginalPrompt: true } });

/** `/xp:stats`: where you stand, read from the save file. A refusal waiting for its answer waits on. */
async function answerStats(config) {
  const { statsText } = await import('../scripts/save.mjs');
  try {
    block(statsText(config));
  } catch (err) {
    block(`xp: your stats can't be shown (${err?.message ?? String(err)}).`);
  }
}

/** Your very next prompt after a refusing verdict: `agree` scores it and shows the card; anything else declines. */
async function answerRefusal(payload, config) {
  const file = pendingFile(config, payload.session_id, 'refusal');
  const note = readJson(file);
  if (!note) return;
  const agreed = AGREE.test(String(payload.prompt ?? ''));
  if (note.state === 'answered') {
    // `agree` again, back from the input box: the same card, and nothing changes. Anything else moves on.
    if (!agreed) return rmSync(file, { force: true });
    const { cardFor } = await import('../scripts/save.mjs');
    const card = cardFor(note.quest, { config });
    return card ? block(card) : rmSync(file, { force: true });
  }
  if (!agreed) {
    rmSync(file, { force: true });
    return append(note.ledger, { kind: 'declined', quest: note.quest, session: payload.session_id });
  }
  const { scoreRefusal } = await import('../scripts/save.mjs');
  try {
    const { card } = scoreRefusal(note, { config });
    writeJson(file, { ...note, state: 'answered' });
    rmSync(sessionFile(config, payload.session_id), { force: true });
    block(card);
  } catch (err) {
    rmSync(file, { force: true });
    answer('UserPromptSubmit', { systemMessage: `xp: the refusal couldn't be scored (${err?.message ?? String(err)}).` });
  }
}

async function main() {
  let payload;
  try {
    payload = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    return; // nothing it can read: it fails open
  }
  if (!isSessionId(payload?.session_id)) return;
  const config = configDir();
  switch (payload.hook_event_name) {
    case 'SessionStart':
      return sessionStart(config);
    case 'PreToolUse':
    case 'UserPromptExpansion':
      return logStage(payload, config);
    case 'PostToolUse':
      try {
        await noteQuest(payload, config);
      } catch {
        // It fails open, and a pull request in the same command is still read.
      }
      return recordPr(payload, config);
    case 'Stop':
      return scorePending(payload, config);
    case 'UserPromptSubmit':
      return STATS.test(String(payload.prompt ?? '')) ? answerStats(config) : answerRefusal(payload, config);
    default:
      return undefined;
  }
}

try {
  await main();
} catch {
  // It fails open: a scoring error never stops a run.
}
process.exitCode = 0;
