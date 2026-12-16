// What a workflow in a public repo may do (D48): run on `pull_request`, never `pull_request_target`, which
// hands a fork's code the repo's secrets and a token that can write; grant its token nothing beyond read,
// at the top and in every job; and leave no token in the checkout's git config for a later step to use.
// Line by line, no YAML parser: the workflows are short and written to be read this way. Pure functions, so
// the planted controls in tests/workflows.test.mjs can feed them texts of their own. Not a test file.

const lead = (l) => /^ */.exec(l)[0].length;

/** The lines of the step that holds line `i`: from its `- ` down to the next line at the dash's column or less. */
function stepOf(code, i) {
  const dash = /^\s*-\s/.test(code[i]) ? code[i].indexOf('-') : lead(code[i]) - 2;
  let start = i;
  while (start > 0 && !(lead(code[start]) === dash && /^\s*-\s/.test(code[start]))) start--;
  let end = i + 1;
  while (end < code.length && (!code[end].trim() || lead(code[end]) > dash)) end++;
  return code.slice(start, end);
}

/** Each rule a workflow text breaks, in words: an empty list for a workflow that keeps them all. */
export function workflowFaults(text) {
  const faults = [];
  const code = text.split(/\r?\n/).map((l) => l.replace(/(^|\s)#.*$/, '')); // comments aside
  if (code.some((l) => /\bpull_request_target\b/.test(l))) faults.push('it runs on pull_request_target');
  if (!code.some((l) => /^permissions\s*:/.test(l))) faults.push('it sets no permissions at its top, so its token gets the repo default');
  code.forEach((l, i) => {
    if (/\bpermissions\s*:\s*write-all\b/.test(l) || /^\s*[\w-]+\s*:\s*write\b/.test(l)) faults.push(`line ${i + 1} grants its token a write`);
  });
  code.forEach((l, i) => {
    if (!/\buses\s*:\s*actions\/checkout@/.test(l)) return;
    if (!stepOf(code, i).some((s) => /^\s*persist-credentials\s*:\s*false\b/.test(s))) faults.push(`line ${i + 1} checks out without persist-credentials: false`);
  });
  return faults;
}
