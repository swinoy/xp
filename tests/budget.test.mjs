// The skill budgets (D36): a SKILL.md of at most 150 lines with a description of at most 1,536
// characters, sidecars of at most 200 lines each, and at most 400 lines per skill in all. The planted
// control runs first: until a skill ships, the clean run below has nothing to look at, so it counts only
// once a planted oversize skill has been seen to fail every budget by name.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { BUDGETS, budgetProblems, frontmatterDescription, lineCount, skillFiles, skillsOnDisk } from './lib/budget.mjs';
import { PLUGIN } from './lib/repo.mjs';

/** A SKILL.md of exactly `total` lines, whose frontmatter carries `description`. */
function skillText(total, description = 'Plants a skill for the budget control.') {
  const head = ['---', 'name: planted', `description: ${description}`, '---'];
  const body = Array.from({ length: total - head.length }, (_, i) => `line ${i + 1}`);
  return `${[...head, ...body].join('\n')}\n`;
}
const sidecar = (total) => `${Array.from({ length: total }, (_, i) => `note ${i + 1}`).join('\n')}\n`;

describe('the skill budgets (D36)', () => {
  let controlPassed = false;

  it('CONTROL: lines are counted as an editor numbers them', () => {
    for (const [text, n] of [['', 0], ['a', 1], ['a\n', 1], ['a\nb', 2], ['a\r\nb\r\n', 2], ['\n', 1], ['a\n\n', 2]]) {
      assert.equal(lineCount(text), n, `lineCount(${JSON.stringify(text)})`);
    }
  });

  it('CONTROL: the description is read the way YAML reads it, folded lines and block scalars included', () => {
    const fm = (...body) => `---\nname: x\n${body.join('\n')}\n---\n# x\n`;
    assert.equal(frontmatterDescription(fm('description: Runs the gate.')), 'Runs the gate.');
    assert.equal(frontmatterDescription(fm('description: "Says \\"no\\""')), 'Says "no"');
    assert.equal(frontmatterDescription(fm('description: "Says \\"no\\"" # a comment')), 'Says "no"');
    assert.equal(frontmatterDescription(fm('description: Runs it # a comment')), 'Runs it');
    assert.equal(frontmatterDescription(fm("description: 'It''s plain'")), "It's plain");
    assert.equal(frontmatterDescription(fm('description: Runs the gate', '  and reports it.', 'other: y')), 'Runs the gate and reports it.');
    assert.equal(frontmatterDescription(fm('description: >-', '  Runs the gate', '  and reports it.', '', '  Second part.', 'other: y')), 'Runs the gate and reports it.\nSecond part.');
    assert.equal(frontmatterDescription(fm('description: |', '  line one', '  line two')), 'line one\nline two');
    assert.equal(frontmatterDescription(`﻿${fm('description: With a BOM.')}`), 'With a BOM.');
    assert.equal(frontmatterDescription(fm('when_to_use: later')), null, 'no description key');
    assert.equal(frontmatterDescription('# no frontmatter\ndescription: prose\n'), null, 'no fence');
  });

  it('CONTROL: a planted skill at every limit passes, and one over each limit is named', () => {
    const atLimit = {
      'SKILL.md': skillText(BUDGETS.skillLines, 'x'.repeat(BUDGETS.descriptionChars)),
      'SIDECAR.md': sidecar(BUDGETS.sidecarLines),
      'references/more.md': sidecar(BUDGETS.totalLines - BUDGETS.skillLines - BUDGETS.sidecarLines),
      'diagram.png': null,
    };
    assert.deepEqual(budgetProblems('planted', atLimit), [], 'a skill exactly at every limit must pass, or the cases below prove nothing');

    const planted = [
      [{ 'SKILL.md': skillText(BUDGETS.skillLines + 1) }, /skills\/planted\/SKILL\.md is 151 lines, over its budget of 150/],
      [{ 'SKILL.md': skillText(20, 'y'.repeat(BUDGETS.descriptionChars + 1)) }, /description is 1537 characters, over its budget of 1536/],
      [{ 'SKILL.md': skillText(20, '>-\n  ' + 'z'.repeat(BUDGETS.descriptionChars)) }, /description is 1536 characters/, 'pass'],
      [{ 'SKILL.md': skillText(20, '>-\n  ' + 'z'.repeat(1000) + '\n  ' + 'z'.repeat(600)) }, /description is 1601 characters, over its budget/],
      [{ 'SKILL.md': skillText(20, '') }, /has no description/],
      [{ 'SKILL.md': undefined, 'NOTES.md': sidecar(3) }, /skills\/planted\/SKILL\.md is missing/],
      [{ 'SKILL.md': skillText(20), 'SIDECAR.md': sidecar(BUDGETS.sidecarLines + 1) }, /skills\/planted\/SIDECAR\.md is 201 lines, over a sidecar's budget of 200/],
      [{ 'SKILL.md': skillText(20), 'scripts/deep/x.sh': sidecar(BUDGETS.sidecarLines + 1) }, /skills\/planted\/scripts\/deep\/x\.sh is 201 lines/],
      [{ ...atLimit, 'one-more.md': sidecar(1) }, /skills\/planted\/ is 401 lines in all, over a skill's budget of 400/],
      // The closing `---` joined to the description: the next `---` alone is the body's footer rule.
      [{ 'SKILL.md': '---\nname: planted\ndescription: Runs it.---\n\n# Planted\n\nSome text.\n\n---\n_A footer._\n' }, /SKILL\.md has a frontmatter that never closes: line 7 is not a `key: value` line/],
      [{ 'SKILL.md': '---\nname: planted\ndescription: Runs it.\n' }, /never closes: no `---` line ends it/],
      [{ 'SKILL.md': '# Planted\n\n---\nname: planted\n---\n' }, /has no frontmatter/],
      [{ 'SKILL.md': '---\nname: planted\n# a comment\ndescription: >-\n  Runs it\n\n  and more.\n---\n# Planted\n' }, /never closes/, 'pass'],
    ];
    for (const [files, expected, pass] of planted) {
      const problems = budgetProblems('planted', Object.fromEntries(Object.entries(files).filter(([, t]) => t !== undefined)));
      if (pass) {
        assert.deepEqual(problems, [], `planted ${Object.keys(files).join(", ")} is within every budget, so it must pass`);
        continue;
      }
      assert.ok(problems.some((p) => expected.test(p)), `planted ${Object.keys(files).join(', ')} should be named as ${expected}, got ${JSON.stringify(problems)}`);
    }
    controlPassed = true;
  });

  it('CONTROL: an oversize skill planted on disk is read the same way, every level down', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'xp-budget-'));
    try {
      const plugin = join(tmp, 'plugin');
      mkdirSync(join(plugin, 'skills', 'oversize', 'references'), { recursive: true });
      writeFileSync(join(plugin, 'skills', 'oversize', 'SKILL.md'), skillText(BUDGETS.skillLines + 1));
      writeFileSync(join(plugin, 'skills', 'oversize', 'references', 'long.md'), sidecar(BUDGETS.sidecarLines + 1));
      writeFileSync(join(plugin, 'skills', 'oversize', 'icon.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]));
      mkdirSync(join(plugin, 'skills', 'fine'));
      writeFileSync(join(plugin, 'skills', 'fine', 'SKILL.md'), skillText(30));

      const skills = skillsOnDisk(plugin);
      assert.deepEqual(Object.keys(skills).toSorted(), ['fine', 'oversize']);
      assert.equal(skills.oversize['icon.png'], null, 'a binary file is kept, with no text to count');
      assert.deepEqual(budgetProblems('fine', skills.fine), []);
      const problems = budgetProblems('oversize', skills.oversize);
      assert.equal(problems.length, 2, JSON.stringify(problems));
      assert.match(problems[0], /SKILL\.md is 151 lines/);
      assert.match(problems[1], /references\/long\.md is 201 lines/);
      assert.deepEqual(skillsOnDisk(join(tmp, 'no-plugin-here')), {}, 'no skills folder yet means nothing ships');
      assert.deepEqual(Object.keys(skillFiles(join(plugin, 'skills', 'fine'))), ['SKILL.md']);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('every skill in plugins/xp/skills/ keeps its budgets', () => {
    assert.ok(controlPassed, 'the planted control did not pass first, so a clean result here would prove nothing');
    const problems = Object.entries(skillsOnDisk(PLUGIN)).flatMap(([name, files]) => budgetProblems(name, files));
    assert.deepEqual(problems, []);
  });
});
