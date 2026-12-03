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
