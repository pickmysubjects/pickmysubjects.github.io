/**
 * The Honours year each bachelor's leads to, and the Handbook's minimum WAM for it. Facts only,
 * from the 2027 Handbook entry pages (handbook.unimelb.edu.au/2027/courses/<honours>/
 * entry-participation-requirements, read 2026-12-04). A minimum, never a cut-off: in Science places
 * also depend on supervision, and some streams ask for more (the guide says which; Fine Arts and
 * Music also need a folio, audition, proposal or interview).
 * Bachelor of Medical Science (BH-MEDSCI) is for partner-university graduates, so no bachelor's
 * here leads to it.
 */
export interface HonoursYear {
  /** The Handbook code of the Honours course. */
  code: string
  /** The Handbook's minimum WAM for entry. */
  minWam: number
}

const FINE_ARTS: HonoursYear = { code: 'BH-FA', minWam: 70 }

const BY_BACHELOR: Record<string, HonoursYear> = {
  'B-AGR': { code: 'BH-AGR', minWam: 65 },
  'B-ARTS': { code: 'BH-ARTS', minWam: 70 },
  'B-BMED': { code: 'BH-BMED', minWam: 65 },
  'B-COM': { code: 'BH-COM', minWam: 70 },
  'B-DES': { code: 'BH-DES', minWam: 70 },
  'B-MUS': { code: 'BH-MUS', minWam: 65 },
  'B-SCI': { code: 'BH-SCI', minWam: 65 },
  // Unverified: BH-SCI asks for a BSc; the Extended degree is one, but its own page wasn't read.
  'B-SCIEXTD': { code: 'BH-SCI', minWam: 65 },
}

/** The Honours year a bachelor's leads to, or null. Every Bachelor of Fine Arts leads to BH-FA. */
export function honoursFor(course: string | undefined): HonoursYear | null {
  if (!course) return null
  if (course.startsWith('B-FA')) return FINE_ARTS
  return BY_BACHELOR[course] ?? null
}

/** The Handbook page of an Honours course's entry requirements. */
export const honoursEntryUrl = (code: string) => `https://handbook.unimelb.edu.au/2027/courses/${code.toLowerCase()}/entry-participation-requirements`

/**
 * The guide's table: each Honours year, its minimum WAM, how recent the bachelor's must be, and
 * the extra the Handbook asks (`extra` is a message key under honours.extra). Same sources.
 */
export const HONOURS_TABLE: readonly { degree: string; minWam: number; withinYears: number | null; extra?: 'com' | 'sci' | 'arts' | 'bmed' | 'folio' }[] = [
  { degree: 'Agriculture', minWam: 65, withinYears: 10 },
  { degree: 'Arts', minWam: 70, withinYears: 5, extra: 'arts' },
  { degree: 'Biomedicine', minWam: 65, withinYears: 10, extra: 'bmed' },
  { degree: 'Commerce', minWam: 70, withinYears: 2, extra: 'com' },
  { degree: 'Design', minWam: 70, withinYears: 5 },
  { degree: 'Fine Arts', minWam: 70, withinYears: null, extra: 'folio' },
  { degree: 'Music', minWam: 65, withinYears: 5, extra: 'folio' },
  { degree: 'Science', minWam: 65, withinYears: 10, extra: 'sci' },
]

/**
 * Majors whose Honours stream asks for more than "a relevant major" and the minimum WAM: the
 * Handbook's own stream prerequisites (BH-SCI and BH-COM entry pages, 2027, read 2026-12-04).
 * Only where an official rule exists; every other major gets nothing here. The value is a message
 * key under honours.stream.
 */
export const HONOURS_STREAMS: Readonly<Record<string, { course: string; title: string; key: 'geography' | 'chemistry' | 'pathology' | 'accounting' | 'actuarial' | 'economics' | 'finance' }>> = {
  geography: { title: 'Geography', course: 'B-SCI', key: 'geography' },
  chemistry: { title: 'Chemistry', course: 'B-SCI', key: 'chemistry' },
  pathology: { title: 'Pathology', course: 'B-SCI', key: 'pathology' },
  accounting: { title: 'Accounting', course: 'B-COM', key: 'accounting' },
  'actuarial-studies': { title: 'Actuarial Studies', course: 'B-COM', key: 'actuarial' },
  economics: { title: 'Economics', course: 'B-COM', key: 'economics' },
  finance: { title: 'Finance', course: 'B-COM', key: 'finance' },
}

/** The Honours stream rule shown on a major's page, or null (only the majors above, in their own degree). */
export function honoursStream(id: string, course: string): { key: string; honours: HonoursYear } | null {
  const s = HONOURS_STREAMS[id]
  const honours = honoursFor(course)
  if (!s || !honours || honours.code !== honoursFor(s.course)?.code) return null
  return { key: s.key, honours }
}
