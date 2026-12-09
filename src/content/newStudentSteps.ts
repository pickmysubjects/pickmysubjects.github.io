/**
 * The new-student checklist, in order (guide.ns.check.<id>). Each step goes to the page on this
 * site that covers it, which links on to the University's own pages: no facts live here.
 */
export const NEW_STUDENT_STEPS: readonly { id: string; to: string }[] = [
  { id: 'results', to: 'guide/new-students/#after-atar' },
  { id: 'accept', to: 'guide/new-students/#accept-enrol' },
  { id: 'plan', to: 'plan/' },
  { id: 'firstSem', to: 'subjects/first-semester/' },
  { id: 'enrol', to: 'guide/enrolling/#enrol' },
  { id: 'timetable', to: 'guide/enrolling/#timetable' },
  { id: 'orientation', to: 'guide/new-students/#after-atar' },
  { id: 'semester', to: 'this-semester/' },
]

/** The postgraduate side's checklist (guide.ns.checkM.<id>): no ATAR or VTAC, entry and credit first. */
export const MASTER_NEW_STUDENT_STEPS: readonly { id: string; to: string }[] = [
  { id: 'entry', to: 'guide/basics/#master-entry' },
  { id: 'plan', to: 'plan/' },
  { id: 'specs', to: 'majors/' },
  { id: 'enrol', to: 'guide/enrolling/#enrol' },
  { id: 'timetable', to: 'guide/enrolling/#timetable' },
  { id: 'semester', to: 'this-semester/' },
]
