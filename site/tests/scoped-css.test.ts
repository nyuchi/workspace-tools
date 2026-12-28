import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/* The tool pages carry their CSS in template strings (`const studioCss = \`…\``).
 * `//` is not a comment in CSS: a `// …` line there silently drops the rule or
 * declaration after it (Studio, Signature and Admin lost 31 between #164 and
 * the spacing pass). Comments inside these strings must be `/* … *\/`. */
const FILES: [string, string][] = [
  ['src/pages/studio/StudioPage.tsx', 'studioCss'],
  ['src/pages/signature/SignaturePage.tsx', 'signatureCss'],
  ['src/pages/signature/AdminPanel.tsx', 'adminCss'],
]

function scopedCss(file: string, name: string): string {
  const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  const start = src.indexOf(`const ${name} = \``)
  expect(start, `${name} in ${file}`).toBeGreaterThan(-1)
  const body = src.slice(start + name.length + 10)
  return body.slice(0, body.indexOf('\n`;'))
}

describe('scoped tool CSS', () => {
  for (const [file, name] of FILES) {
    it(`${name} has no // comments`, () => {
      const bad = scopedCss(file, name)
        .split('\n')
        .map((line, i) => [i + 1, line] as const)
        .filter(([, line]) => /(^|[\s;{}])\/\//.test(line))
      expect(bad).toEqual([])
    })
  }
})
