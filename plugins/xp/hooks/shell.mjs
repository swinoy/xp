// shell.mjs: reads a command line the way its shell would, for xp's guard (D35, D50). It runs nothing.
//
// A LINE BECOMES SIMPLE COMMANDS. Each has its words, with the quotes taken off; its redirections, which are
// not words, so `>/dev/null git push` runs git and `git 2>/dev/null push` runs `git push`; and what feeds
// its standard input: a here-document's body, a here-string, or the command before it in a pipe. Every
// command the line runs is read: each one in a `&&`, `||`, `;` or `|` chain, inside `$(...)`, backticks,
// `<(...)`, an arithmetic `$(( ))` and a here-document's substitutions, and a pipe or a chain carries on past
// the end of a line, as it does in bash and PowerShell.
//
// Three dialects, each with its own quotes, escapes and comments: bash (the Bash and Monitor tools),
// PowerShell, and cmd (the script `cmd /c` runs). It is no full parser: where it stops short it says so in
// `limits`, and the guard asks.

export const MAX_DEPTH = 8;

/** The upstream of a command piped from a group, `(a; b) | sh`, whose output can't be known. */
export const PIPED_GROUP = 'group';

const DEEP = `the command nests more than ${MAX_DEPTH} levels deep`;

/**
 * The commands `line` runs, and where the reading stopped short. Each command is
 * `{ words, quoted, bare, subs, redirects, literals, procs, level, sep, upstream, grouped }`: `quoted[i]` says
 * whether a part of word i was quoted, `bare[i]` whether it holds a `$` outside quotes, where bash splits what
 * a variable holds, and `subs[i]` the commands of the substitutions in it, read while it was written; a redirect is `{ op, fd, target, dup, doc }`, `doc.body` a here-document's
 * text; `literals` holds the bodies of PowerShell here-strings, and `procs` the commands of each `<(...)`
 * in its words, in order; `sep` is the operator before the command at its level (in PowerShell `&` is the
 * call operator), `upstream` the command a `|` feeds it from, and `grouped` says it runs inside `( )` or a
 * substitution.
 */
export function parse(line, dialect = 'bash') {
  const commands = [];
  const limits = [];
  const src = String(line ?? '');
  if (dialect === 'cmd') lexCmd(src, commands);
  else lex(dialect === 'powershell' ? psPlain(src) : src, 0, dialect, 0, commands, false, limits);
  return { commands, limits };
}

/** The simple commands `line` runs, each as its words. */
export function commandsIn(line, dialect = 'bash') {
  return parse(line, dialect).commands.map((c) => c.words);
}

/** PowerShell reads typographic quotes and dashes, and Unicode spaces, as their plain kin. */
const psPlain = (s) =>
  s
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, ' ')
    .replace(/[\u2013\u2014\u2015]/g, '-')
    .replace(/[\u201c\u201d\u201e]/g, '"')
    .replace(/[\u2018\u2019\u201a\u201b]/g, "'");

const fresh = (level) => ({ words: [], quoted: [], bare: [], subs: [], redirects: [], literals: [], procs: [], level, sep: null, upstream: null, grouped: false });

/**
 * Reads `src` from `start`, adding each simple command to `out`, and returns where it stopped: the end,
 * or just past the `)` that closes a `$(` when `inSub` is set.
 */
function lex(src, start, dialect, depth, out, inSub, limits) {
  if (depth > MAX_DEPTH) {
    if (!limits.includes(DEEP)) limits.push(DEEP);
    return src.length;
  }
  const ps = dialect === 'powershell';
  let cmd = fresh(depth);
  let word = null;
  let quoted = false;
  let bare = false; // a `$` outside quotes in this word
  let wordFrom = out.length; // the first command read while this word was written: its substitutions'
  let redirect = null; // a redirection whose target word comes next
  let sep = null;
  let last = null; // the last command this level ended, which a `|` feeds from
  let afterGroup = false;
  let parens = 0;
  let caseDepth = 0; // inside `case ... esac`, where a `)` ends a pattern, not a substitution
  let pendingOp = false; // a `|`, `&&` or `||` still waiting for its command, which may come on the next line
  let pending = []; // here-documents opened on this line, read once it ends
  const add = (s, q = false) => {
    word = (word ?? '') + s;
    if (q) quoted = true;
    pendingOp = false;
  };
  const endWord = () => {
    if (word === null) return;
    if (redirect) {
      redirect.target = word;
      cmd.redirects.push(redirect);
      redirect = null;
    } else {
      if (!ps && !quoted && cmd.words.length === 0) {
        if (word === 'case') caseDepth++;
        else if (word === 'esac') caseDepth = Math.max(0, caseDepth - 1);
      }
      cmd.words.push(word);
      cmd.quoted.push(quoted);
      cmd.bare.push(bare);
      cmd.subs.push(out.slice(wordFrom).filter((x) => x.level === depth + 1));
    }
    word = null;
    quoted = false;
    bare = false;
  };
  const endCommand = () => {
    endWord();
    if (redirect) cmd.redirects.push(redirect); // one with no target, which the shell refuses
    redirect = null;
    if (cmd.words.length || cmd.redirects.length || cmd.literals.length) {
      cmd.sep = sep;
      cmd.grouped = parens > 0 || inSub; // inside `( )` or a substitution: a `cd` there doesn't outlast it
      if (sep === '|') cmd.upstream = afterGroup ? PIPED_GROUP : last;
      out.push(cmd);
      last = cmd;
      afterGroup = false;
    }
    cmd = fresh(depth);
  };
  const separate = (s) => {
    endCommand();
    sep = s;
    pendingOp = s === '|' || s === '&&' || s === '||';
  };
  let i = start;
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];
    if (word === null) wordFrom = out.length;
    if (c === '\n') {
      if (!(pendingOp && word === null && !redirect && !cmd.words.length && !cmd.redirects.length)) separate('\n');
      i = pending.length ? hereDocs(src, i + 1, pending, depth, out, limits) : i + 1;
      pending = [];
    } else if (c === ' ' || c === '\t' || c === '\r') {
      endWord();
      i++;
    } else if (c === '#' && word === null) {
      while (i < src.length && src[i] !== '\n') i++; // a comment, to the end of the line
    } else if (ps && c === '<' && next === '#') {
      const end = src.indexOf('#>', i + 2); // a PowerShell block comment
      i = end === -1 ? src.length : end + 2;
    } else if (c === ';') {
      separate(';');
      i++;
    } else if (c === '|') {
      if (next === '|') {
        separate('||');
        i += 2;
      } else {
        separate('|');
        i += !ps && next === '&' ? 2 : 1; // `|&` pipes standard error too
      }
    } else if (c === '&' && next === '&') {
      separate('&&');
      i += 2;
    } else if (!ps && c === '&' && next === '>') {
      endWord(); // `&>` and `&>>`: both streams to a file
      const append = src[i + 2] === '>';
      redirect = { op: append ? '&>>' : '&>', fd: null, target: null };
      pendingOp = false;
      i += append ? 3 : 2;
    } else if (c === '&') {
      separate('&'); // in bash a background job; in PowerShell the call operator
      pendingOp = false;
      i++;
    } else if (!ps && c === '$' && next === '(' && src[i + 2] === '(') {
      add('$((…))');
      i = arithmetic(src, i + 3, depth, out, limits);
    } else if (c === '$' && next === '(') {
      add('$(…)');
      i = lex(src, i + 2, dialect, depth + 1, out, true, limits);
    } else if (!ps && (c === '<' || c === '>') && next === '(') {
      add(`${c}(…)`); // a process substitution: its commands are read, and kept for a shell that runs its output
      const from = out.length;
      i = lex(src, i + 2, dialect, depth + 1, out, true, limits);
      cmd.procs.push(out.slice(from).filter((x) => x.level === depth + 1));
    } else if (ps && (c === '(' || (c === '@' && next === '(' && word === null))) {
      add(c === '@' ? '@(…)' : '(…)'); // PowerShell has no subshell: `( )` and `@( )` are expressions, read as the commands they run
      i = lex(src, c === '@' ? i + 2 : i + 1, dialect, depth + 1, out, true, limits);
    } else if (c === '(' && next === '(' && word === null && (cmd.words.length === 0 || cmd.words[0] === 'for')) {
      i = arithmetic(src, i + 2, depth, out, limits); // an arithmetic command, `(( n = 1 << 2 ))`: no here-document in it
    } else if (c === '(') {
      endCommand();
      parens++;
      i++;
    } else if (c === ')') {
      if (!ps && caseDepth > 0 && parens === 0) {
        endCommand(); // the end of a `case` pattern
        i++;
        continue;
      }
      endCommand();
      i++;
      if (parens === 0 && inSub) return i;
      parens = Math.max(0, parens - 1);
      afterGroup = true;
    } else if (c === '{' && word === null && (ps || /\s/.test(next ?? ' '))) {
      endCommand(); // bash's `{` opens a group only as a word of its own, so `{}` and `{a,b}` stay words
      i++;
    } else if (c === '}' && (word === null || (ps && word.split('{').length <= word.split('}').length))) {
      endCommand(); // PowerShell's `}` closes a script block right after a word, except one that opened a `{`
      afterGroup = true;
      i++;
    } else if (!ps && c === '`') {
      add('`…`');
      i = backticks(src, i + 1, depth, out, limits);
    } else if (!ps && c === '$' && next === '"') {
      i++; // `$"..."`, a string bash may translate, reads as a double-quoted one
    } else if (c === "'" || (!ps && c === '$' && next === "'")) {
      const [text, end] = singleQuoted(src, c === '$' ? i + 2 : i + 1, ps, c === '$');
      add(text, true);
      i = end;
    } else if (c === '"') {
      const [text, end] = doubleQuoted(src, i + 1, dialect, depth, out, limits);
      add(text, true);
      i = end;
    } else if (ps && c === '@' && (next === '"' || next === "'") && word === null && /^[ \t]*\r?\n/.test(src.slice(i + 2, i + 64))) {
      const close = `\n${next}@`;
      const end = src.indexOf(close, i + 2);
      const body = src.slice(i + 2, end === -1 ? src.length : end).replace(/^[ \t]*\r?\n/, '');
      if (next === '"') scanSubstitutions(body, depth, out, limits);
      add('@"…"@', true);
      cmd.literals.push(body);
      i = end === -1 ? src.length : end + close.length;
    } else if (!ps && c === '<' && next === '<' && src[i + 2] === '<') {
      endWord(); // a here-string: the word after it is the standard input
      redirect = { op: '<<<', fd: null, target: null };
      pendingOp = false;
      i += 3;
    } else if (!ps && c === '<' && next === '<') {
      endWord();
      const [doc, end] = hereDocOpener(src, i + 2);
      pending.push(doc);
      cmd.redirects.push({ op: '<<', fd: null, target: null, doc });
      pendingOp = false;
      i = end;
    } else if (c === '>' || (!ps && c === '<')) {
      // A redirection. Digits right before it (PowerShell's `*` too) are the stream it moves.
      let fd = null;
      if (word !== null && !quoted && (/^\d+$/.test(word) || (ps && word === '*'))) {
        fd = word;
        word = null;
      } else {
        endWord();
      }
      let op = c;
      let j = i + 1;
      if (c === '>' && src[j] === '>') {
        op = '>>';
        j++;
      } else if (c === '>' && !ps && src[j] === '|') {
        op = '>|';
        j++;
      } else if (src[j] === '&') {
        op = `${c}&`;
        j++;
      } else if (c === '<' && src[j] === '>') {
        op = '<>';
        j++;
      }
      const dup = op.endsWith('&') ? /^(?:\d+|-)(?![\w./\\-])/.exec(src.slice(j)) : null;
      if (dup) {
        cmd.redirects.push({ op, fd, target: null, dup: dup[0] }); // `2>&1`: one stream onto another
        j += dup[0].length;
      } else {
        redirect = { op: op === '>&' ? '&>' : op === '<&' ? '<' : op, fd, target: null };
      }
      pendingOp = false;
      i = j;
    } else if (!ps && c === '\\') {
      if (next !== '\n') add(next ?? '', true);
      i += 2; // an escaped character, or a line that continues
    } else if (ps && c === '`') {
      if (next !== '\n' && next !== '\r') add(next ?? '', true);
      i += next === '\r' && src[i + 2] === '\n' ? 3 : 2;
    } else {
      if (c === '$') bare = true;
      add(c);
      i++;
    }
  }
  endCommand();
  if (pending.length) hereDocs(src, src.length, pending, depth, out, limits);
  return i;
}

/**
 * An arithmetic expression from `i`, just past its `((`, to the `))` that closes it: its `<<` and `<` are
 * operators, never a here-document or a redirection, and only the substitutions inside it run. A body that
 * reads as commands rather than arithmetic (a word, then an option) is read as commands, the way bash falls
 * back to a substitution holding a subshell.
 */
function arithmetic(src, i, depth, out, limits) {
  let level = 0;
  let j = i;
  for (; j < src.length; j++) {
    if (src[j] === '(') level++;
    else if (src[j] === ')') {
      if (level === 0 && src[j + 1] === ')') break;
      level = Math.max(0, level - 1);
    }
  }
  const body = src.slice(i, j);
  if (/[A-Za-z_][\w-]*\s+-|[;|]|&&/.test(body)) lex(body, 0, 'bash', depth + 1, out, false, limits);
  else scanSubstitutions(body, depth, out, limits, 'bash');
  return Math.min(j + 2, src.length);
}

/** bash's escapes inside `$'...'`. */
const ANSI = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', e: '\x1b', E: '\x1b', '\\': '\\', "'": "'", '"': '"', '?': '?' };

/** A single-quoted string from `i` (just past the quote): [its text, the index past the closing quote]. */
function singleQuoted(src, i, ps, ansi) {
  let text = '';
  for (; i < src.length; i++) {
    if (ansi && src[i] === '\\') {
      const e = src[i + 1] ?? '';
      const hex = e === 'x' ? /^[0-9a-fA-F]{1,2}/.exec(src.slice(i + 2)) : (e === 'u' || e === 'U') ? /^[0-9a-fA-F]{1,8}/.exec(src.slice(i + 2)) : null;
      const oct = /^[0-7]{1,3}/.exec(src.slice(i + 1));
      if (hex) {
        text += String.fromCodePoint(parseInt(hex[0], 16));
        i += 1 + hex[0].length;
      } else if (oct) {
        text += String.fromCharCode(parseInt(oct[0], 8));
        i += oct[0].length;
      } else {
        text += Object.hasOwn(ANSI, e) ? ANSI[e] : `\\${e}`;
        i++;
      }
    } else if (src[i] === "'") {
      if (ps && src[i + 1] === "'") {
        text += "'";
        i++;
      } else {
        return [text, i + 1];
      }
    } else {
      text += src[i];
    }
  }
  return [text, i];
}

/** A double-quoted string from `i`, reading the substitutions inside it: [its text, the index past it]. */
function doubleQuoted(src, i, dialect, depth, out, limits) {
  const ps = dialect === 'powershell';
  let text = '';
  while (i < src.length) {
    const c = src[i];
    if (c === '"') {
      if (ps && src[i + 1] === '"') {
        text += '"';
        i += 2;
        continue;
      }
      return [text, i + 1];
    }
    if (!ps && c === '\\' && '"\\$`\n'.includes(src[i + 1])) {
      if (src[i + 1] !== '\n') text += src[i + 1];
      i += 2;
    } else if (ps && c === '`') {
      text += src[i + 1] ?? '';
      i += 2;
    } else if (!ps && c === '$' && src[i + 1] === '(' && src[i + 2] === '(') {
      text += '$((…))';
      i = arithmetic(src, i + 3, depth, out, limits);
    } else if (c === '$' && src[i + 1] === '(') {
      text += '$(…)';
      i = lex(src, i + 2, dialect, depth + 1, out, true, limits);
    } else if (!ps && c === '`') {
      text += '`…`';
      i = backticks(src, i + 1, depth, out, limits);
    } else {
      text += c;
      i++;
    }
  }
  return [text, i];
}

/** A backtick substitution from `i`: reads the commands inside it, and returns the index past it. */
function backticks(src, i, depth, out, limits) {
  let inner = '';
  for (; i < src.length; i++) {
    if (src[i] === '\\' && i + 1 < src.length) inner += src[++i];
    else if (src[i] === '`') break;
    else inner += src[i];
  }
  lex(inner, 0, 'bash', depth + 1, out, false, limits);
  return i + 1;
}

/** The commands inside every `$(...)` of a text that is otherwise data, such as an expandable here-string. */
function scanSubstitutions(text, depth, out, limits, dialect = 'powershell') {
  for (let k = 0; k < text.length; k++) {
    if (text[k] === '$' && text[k + 1] === '(') k = lex(text, k + 2, dialect, depth + 1, out, true, limits) - 1;
    else if (dialect === 'bash' && text[k] === '`') k = backticks(text, k + 1, depth, out, limits) - 1;
    else if (dialect === 'bash' && text[k] === '\\') k++;
  }
}

/** A here-document's opener after `<<`: [{ delimiter, strip, quoted, body }, the index past it]. */
function hereDocOpener(src, i) {
  let strip = false;
  if (src[i] === '-') {
    strip = true;
    i++;
  }
  while (src[i] === ' ' || src[i] === '\t') i++;
  let delimiter = '';
  let quoted = false;
  while (i < src.length && !/[\s;&|()<>]/.test(src[i])) {
    const q = src[i];
    if (q === "'" || q === '"') {
      quoted = true;
      const end = src.indexOf(q, i + 1);
      delimiter += src.slice(i + 1, end === -1 ? src.length : end);
      i = end === -1 ? src.length : end + 1;
    } else if (q === '\\') {
      quoted = true;
      delimiter += src[i + 1] ?? '';
      i += 2;
    } else {
      delimiter += q;
      i++;
    }
  }
  return [{ delimiter, strip, quoted, body: '' }, i];
}

/**
 * The bodies of the here-documents opened on the line that just ended, from `i`: each kept as its
 * document's `body`. Only an unquoted one runs the substitutions inside it. Returns the index past the
 * last body.
 */
function hereDocs(src, i, docs, depth, out, limits) {
  for (const doc of docs) {
    const lines = [];
    while (i < src.length) {
      let end = src.indexOf('\n', i);
      if (end === -1) end = src.length;
      const line = src.slice(i, end).replace(/\r$/, '');
      i = end + 1;
      const bare = doc.strip ? line.replace(/^\t+/, '') : line;
      if (bare === doc.delimiter) break;
      lines.push(bare);
      if (!doc.quoted) scanSubstitutions(line, depth, out, limits, 'bash');
    }
    doc.body = lines.join('\n');
  }
  return Math.min(i, src.length);
}

/** cmd's internal commands, which take switches joined to their name: `rd/s/q`. */
const CMD_INTERNAL = /^(?:rd|rmdir|del|erase|copy|move|dir|md|mkdir|type|ren|rename|echo|cd|chdir)(?=\/)/i;

/**
 * cmd's grammar, for the script `cmd /c` runs: words split at spaces, `"` its only quote, `^` its escape,
 * `&`, `&&`, `||` and `|` between commands, `( )` around blocks, and redirections as bash has them. A `#`
 * or a `'` is an ordinary character, and switches joined to a word are split (`rd/s/q src`).
 */
function lexCmd(src, out) {
  let cmd = fresh(0);
  let word = null;
  let quoted = false;
  let redirect = null;
  let sep = null;
  let last = null;
  const add = (s, q = false) => {
    word = (word ?? '') + s;
    if (q) quoted = true;
  };
  const endWord = () => {
    if (word === null) return;
    if (redirect) {
      redirect.target = word;
      cmd.redirects.push(redirect);
      redirect = null;
    } else {
      const named = !quoted && cmd.words.length === 0 ? CMD_INTERNAL.exec(word) : null;
      const parts = named ? [named[0], ...word.slice(named[0].length).split(/(?=\/)/)] : !quoted && /^\/[^/]+\//.test(word) ? word.split(/(?=\/)/) : [word];
      for (const p of parts) {
        cmd.words.push(p);
        cmd.quoted.push(quoted);
      }
    }
    word = null;
    quoted = false;
  };
  const separate = (s) => {
    endWord();
    if (redirect) cmd.redirects.push(redirect);
    redirect = null;
    if (cmd.words.length || cmd.redirects.length) {
      cmd.sep = sep;
      if (sep === '|') cmd.upstream = last;
      out.push(cmd);
      last = cmd;
    }
    cmd = fresh(0);
    sep = s;
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];
    if (c === '"') {
      const end = src.indexOf('"', i + 1);
      add(src.slice(i + 1, end === -1 ? src.length : end), true);
      i = end === -1 ? src.length : end + 1;
    } else if (c === '^') {
      add(next ?? '', true);
      i += 2;
    } else if (c === ' ' || c === '\t' || c === '\r') {
      endWord();
      i++;
    } else if (c === '\n') {
      separate('\n');
      i++;
    } else if (c === '&' || c === '|') {
      const twice = next === c;
      separate(twice ? c + c : c === '&' ? ';' : '|');
      i += twice ? 2 : 1;
    } else if ((c === '(' || c === ')') && word === null) {
      separate(sep);
      i++;
    } else if (c === '>' || c === '<') {
      let fd = null;
      if (word !== null && !quoted && /^\d$/.test(word)) {
        fd = word;
        word = null;
      } else {
        endWord();
      }
      let op = c;
      let j = i + 1;
      if (c === '>' && src[j] === '>') {
        op = '>>';
        j++;
      }
      if (src[j] === '&' && /\d/.test(src[j + 1] ?? '')) {
        cmd.redirects.push({ op: `${op}&`, fd, target: null, dup: src[j + 1] });
        j += 2;
      } else {
        redirect = { op, fd, target: null };
      }
      i = j;
    } else {
      add(c);
      i++;
    }
  }
  separate(null);
}
