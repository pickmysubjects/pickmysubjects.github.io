/**
 * A semester's subjects and a target WAM: what the student needs on what's still to come in each,
 * taken as the same percentage on every remaining part ("about 72% on each exam"). Each subject
 * counts by its points, as WAM does: final mark = marks so far + share still to come × that
 * percentage. With a record, the target can be the overall WAM (record + this semester) rather
 * than this semester's alone. Pass/fail subjects don't count. A plain calculation, never a forecast.
 */
export interface TermSubject {
  code: string
  points: number
  /** Marks banked so far, out of 100 (0 when nothing is in yet). */
  earned: number
  /** The share of the subject still to come, out of 100 (100 when nothing is in yet). */
  left: number
}

export interface TermTarget {
  /** The same percentage needed on every part still to come; null when nothing is left anywhere. */
  needed: number | null
  status: 'possible' | 'secured' | 'impossible'
  /** Each subject's final mark with `needed` (capped 0–100) on what's left. */
  finals: { code: string; mark: number }[]
  /** This semester's WAM and the overall WAM with those finals. */
  termWam: number
  overallWam: number | null
  /** The highest the target can reach: 100% on everything left. */
  best: number
}

/** WAM so far: the record's WAM and the points it rests on (marked, non-pass/fail subjects). */
export interface RecordWam {
  wam: number
  points: number
}

const tenth = (n: number) => Math.round(n * 10) / 10

/** Finals and WAMs for one percentage on everything left. */
export function termWith(subjects: readonly TermSubject[], percent: number, record?: RecordWam): Pick<TermTarget, 'finals' | 'termWam' | 'overallWam'> {
  const p = Math.max(0, Math.min(100, percent))
  const finals = subjects.map((s) => ({ code: s.code, mark: Math.round(s.earned + (s.left * p) / 100 + 1e-9) }))
  const points = subjects.reduce((a, s) => a + s.points, 0)
  const sum = subjects.reduce((a, s, i) => a + s.points * finals[i]!.mark, 0)
  const termWam = points > 0 ? tenth(sum / points) : 0
  const overallWam = record && record.points > 0 ? tenth((record.wam * record.points + sum) / (record.points + points)) : null
  return { finals, termWam, overallWam }
}

/**
 * The same percentage on every remaining part that brings the WAM to `target`: this semester's
 * WAM, or the overall one when `record` is given. Linear in that percentage, so solved directly.
 */
export function termTarget(subjects: readonly TermSubject[], target: number, record?: RecordWam): TermTarget | null {
  const counted = subjects.filter((s) => s.points > 0)
  if (!counted.length) return null
  const points = counted.reduce((a, s) => a + s.points, 0)
  const banked = counted.reduce((a, s) => a + s.points * s.earned, 0)
  const open = counted.reduce((a, s) => a + (s.points * s.left) / 100, 0)
  const prior = record && record.points > 0 ? record : undefined
  const need = prior ? target * (prior.points + points) - prior.wam * prior.points - banked : target * points - banked
  const bestWith = termWith(counted, 100, prior)
  const best = prior ? (bestWith.overallWam as number) : bestWith.termWam
  if (open <= 0) {
    const now = termWith(counted, 0, prior)
    return { needed: null, status: (prior ? (now.overallWam as number) : now.termWam) + 1e-9 >= target ? 'secured' : 'impossible', ...now, best }
  }
  const raw = need / open
  const needed = Math.max(0, Math.ceil(raw - 1e-9))
  const status = raw <= 0 ? 'secured' : needed > 100 ? 'impossible' : 'possible'
  return { needed: status === 'impossible' ? null : needed, status, ...termWith(counted, Math.min(needed, 100), prior), best }
}
