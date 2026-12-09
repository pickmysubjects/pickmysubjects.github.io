import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { HONOURS_STREAMS, honoursStream } from '../src/content/honours'

// 2026-12-04: the Honours stream rules (1.4.0, proposal item D) are only for majors where the
// Handbook sets one, and each must point at a major that exists in that degree.
describe('Honours stream rules on major pages', () => {
  it('every listed major exists in its degree', () => {
    for (const [id, s] of Object.entries(HONOURS_STREAMS)) {
      const file = `data/real/components/${s.course}/2026/${id}.yaml`
      expect(parse(readFileSync(file, 'utf8')).id, file).toBe(id)
    }
  })

  it('shows for the major in its own degree, with that degree\'s minimum WAM', () => {
    expect(honoursStream('geography', 'B-SCI')).toEqual({ key: 'geography', honours: { code: 'BH-SCI', minWam: 65 } })
    expect(honoursStream('finance', 'B-COM')?.honours.minWam).toBe(70)
  })

  it('shows nothing for other majors or another degree', () => {
    expect(honoursStream('marketing', 'B-COM')).toBeNull()
    expect(honoursStream('economics', 'B-ARTS')).toBeNull()
    expect(honoursStream('geography', 'MC-ENV-200')).toBeNull()
  })
})
