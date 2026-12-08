// Accessibility check with axe-core: WCAG 2.1 A and AA rules, failing on serious and critical problems.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

/** Runs axe on the page as it is now. Returns '' when clean, else a short list of the problems. */
export async function axeProblems(page) {
  // SKIP_AXE=1 skips these checks, e.g. to tell an accessibility failure from a flaky fake camera.
  if (process.env.SKIP_AXE) return '';
  if (!(await page.evaluate(() => 'axe' in window))) await page.evaluate(axeSource);
  const violations = await page.evaluate(async () => {
    const result = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, resultTypes: ['violations'] });
    return result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(' ')}`);
  });
  return violations.join(' | ');
}
