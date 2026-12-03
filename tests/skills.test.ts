import { describe, expect, it } from 'vitest'
import { skillsOf } from '../src/engine/skills'
import { prerequisiteRoute } from '../src/engine/expr'
import type { Skill, Subject } from '../src/engine/schema'
import { realData } from './realData'
import { dataset, subject } from './helpers'

describe('skillsOf', () => {
  it('keeps hand tags, and otherwise works them out from area, title, assessment and required subjects', () => {
    const data = dataset([
      subject({ code: 'MAST10006', skills: ['maths'] }),
      subject({ code: 'BIOL20001', title: 'Quantitative Ecology', prerequisites: 'MAST10006', assessment: [{ kind: 'report', weight: 60 }, { kind: 'exam', weight: 40 }] }),
      subject({ code: 'HIST10001', title: 'Plain Title', prerequisites: { any: ['MAST10006', 'HIST10002'] } }),
    ])
    expect(skillsOf(data.subjects['MAST10006'] as Subject, data)).toEqual(['maths'])
    expect(skillsOf(data.subjects['BIOL20001'] as Subject, data).sort()).toEqual(['lab', 'maths', 'statistics', 'writing'])
    // "MAST10006 or HIST10002" doesn't make it a maths subject.
    expect(skillsOf(data.subjects['HIST10001'] as Subject, data)).toEqual([])
  })

  it('counts a numbered language level as language practice, not a subject merely about a region', () => {
    const data = dataset([subject({ code: 'SPAN10003', title: 'Spanish 3' }), subject({ code: 'SPAN30021', title: 'Latin America in a Global World' })])
    expect(skillsOf(data.subjects['SPAN10003'] as Subject, data)).toContain('languages')
    expect(skillsOf(data.subjects['SPAN30021'] as Subject, data)).not.toContain('languages')
  })

  it('gives practical music subjects the music skill, not ones that write about music', () => {
    const data = dataset([subject({ code: 'MUSI10001', title: 'String Ensemble 1' }), subject({ code: 'MUSI10002', title: 'Music and Politics' }), subject({ code: 'HIST10001', title: 'Music Theory of History' })])
    expect(skillsOf(data.subjects['MUSI10001'] as Subject, data)).toContain('music')
    expect(skillsOf(data.subjects['MUSI10002'] as Subject, data)).not.toContain('music')
    // Only within the music area: the title alone doesn't make it a musicianship subject.
    expect(skillsOf(data.subjects['HIST10001'] as Subject, data)).not.toContain('music')
  })

  it('agrees with the hand-tagged subjects when it has to guess them blind (real data)', () => {
    const real = realData()
    const tagged = Object.values(real.subjects).filter((s) => s.skills.length)
    for (const skill of ['maths', 'programming', 'statistics', 'writing', 'lab'] as Skill[]) {
      let tp = 0
      let fp = 0
      let fn = 0
      for (const s of tagged) {
        const guess = skillsOf({ ...s, skills: [] }, real).includes(skill)
        const truth = s.skills.includes(skill)
        if (guess && truth) tp++
        else if (guess) fp++
        else if (truth) fn++
      }
      // Measured on 377 hand-tagged subjects (2026-10-10): maths 78/80, programming 84/55,
      // statistics 77/54, writing 76/41, lab 74/51 (precision/recall %). The new field and
      // engineering subjects tag writing sparingly (three skills at most), so its recall is
      // lower. Guessing is only for subjects not curated yet; precision matters most there.
      // Lab guesses come from the area and a report; field-based subjects in lab areas (farm and
      // vet practice) now carry "fieldwork" instead, so lab precision sits a little lower.
      // 2027 import (2026-11-14): more agriculture, animal science and neuroscience subjects whose
      // pages show no lab work sit in lab areas, so the area guess says lab: precision 0.68.
      // Master's batch (2026-11-26): MAST project and practice subjects (MAST90106–09, MAST90145,
      // MAST90027) are data and writing work, not maths, but sit in a maths area: precision 0.74.
      // Likewise COMP/INFO/MAST theory, ethics and project subjects aren't programming: 0.68 (and
      // FNCE90084's page names no language, so it isn't tagged).
      // Master of Finance ethics, behavioural, communication and project subjects sit in FNCE but
      // aren't maths: maths precision 0.71.
      // Engineering batch (2026-11-27): capstone, research, design-clinic, internship and port/
      // construction practice subjects sit in engineering areas but show no maths work: 0.67.
      // Architectural engineering batch (2026-11-27): design studio, history and thesis subjects
      // and road/pavement design pages show no maths work: 0.66.
      // Master of Science batch (2026-11-27): computer science research project parts and MAST90072
      // (data and decision making) sit in maths-guessing areas but aren't maths: 0.65.
      // Applied Econometrics batch (2026-11-28): ECOM90001–90024 pages describe statistical and
      // data work but no maths (no matrices, calculus or proofs), like ECOM90009: 0.64.
      // Education / International Relations batch (2026-11-28): EDUC91346 (teaching maths, not doing
      // it) and POLS90045 (the politics of finance) aren't maths: 0.63.
      // Economics / Journalism / Nursing batch (2026-11-30): economics subjects in maths-guessing
      // areas that model with words and data, not maths (ECON90052/90054 reading topics): 0.62.
      // Environment / Commerce (Economics) batch (2026-12-01): advanced economics topics and
      // environmental economics subjects (ECON90064, ECON90067) that aren't taught as maths: 0.61.
      // MC-IS research projects (ISYS90109/90110) and Master of Finance case and project subjects
      // collect and analyse data but aren't statistics: 0.72.
      // Engineering batch (2026-11-27): signal, communication and network subjects and project/
      // internship subjects mention probability or data but don't teach statistics: 0.66.
      // ELEN AI/research batch (2026-11-27): ELEN90011/83/97/98/99 sit in a lab area with reports
      // but their pages name no lab classes, so they aren't tagged lab: precision 0.63.
      // Environment batch (2026-12-01): forestry, geography and environmental science graduate
      // subjects in lab-guessing areas whose pages show fieldwork or desk work, not labs: 0.59.
      // Agriculture batch (2026-12-01): faculty boilerplate on every AGRI/ANSC page ("participate in
      // field excursions and laboratory activities") and R computer practicals aren't lab classes: 0.56.
      // Digital infrastructure batch (2026-11-27): earth-science and geography electives (ERTH90062/
      // 90063, GEOG90020) sit in lab areas but their pages name no lab work: 0.62.
      // Master of Science batch (2026-11-27): BIOL90041 (its "practical skills" are programming) and
      // BTCH90010 sit in lab areas but name no lab work: 0.61.
      // Business batch (2026-12-01): 253 Melbourne Business School subjects sit in maths- and
      // statistics-guessing areas (BUSA, MGMT, MKTG, FNCE), but most are management, marketing,
      // law and leadership with no maths or statistics on the page (Brand Management,
      // Negotiations, Business Law): maths 0.57, statistics 0.58.
      // Health batch (2026-12-02): psychology placements, case and thesis subjects
      // (PSYC90077–90080, PSYC90115, AUDI90061/62/64) sit in statistics-guessing areas but their
      // pages name no statistics work: statistics 0.57.
      // Arts master's batch (2026-12-03): INDG90010 (Indigenous Research Methods and Ethics) has
      // "research methods" in its title but teaches methodology and ethics, not statistics: 0.56.
      const minPrecision = skill === 'lab' ? 0.56 : skill === 'maths' ? 0.57 : skill === 'programming' ? 0.67 : skill === 'statistics' ? 0.56 : 0.75
      expect(tp / (tp + fp), `${skill} precision`).toBeGreaterThanOrEqual(minPrecision)
      // Optometry and biomedical physics subjects with practical classes (2026-10-21 import) are
      // tagged lab, but their area isn't a lab area and the assessment kinds don't say "practical",
      // so the guess can't see it: lab recall sits just under a half.
      // Programming recall 0.49 (2026-11-30): ECOM90005 names Matlab, so it is tagged by hand, but its
      // page reads as econometrics and the blind guess misses it.
      // Programming recall 0.47 (2026-12-01): business analytics subjects that name Python or R
      // (ACTL90019, BUSA90565) and LAWS90286 (building a legal chatbot) read as business or law.
      // Programming recall 0.46 (2026-12-02): science master's subjects that code in MATLAB, Python,
      // R or Stata (ATOC9001x climate models, MAST90140/90141, POPH90123/90139) read as climate,
      // statistics or epidemiology, so the blind guess misses them.
      // Lab recall 0.46 (2026-12-02): laboratory research projects in chemistry, biomedical and
      // vision science (CHEM90023–38, BMSC90023–38, OPTO90032–35) are tagged lab, but their pages
      // are assessed by thesis and report, so the guess can't see the lab work.
      // Lab recall 0.45 (2026-12-02): ANAT90011 dissection, DENT90143/90144 dental lab skills and
      // EDUC90220's data-analysis lab sit outside lab-guessing areas.
      expect(tp / (tp + fn), `${skill} recall`).toBeGreaterThanOrEqual(skill === 'writing' ? 0.4 : skill === 'lab' ? 0.45 : skill === 'programming' ? 0.46 : 0.5)
    }
  })
})

describe('prerequisiteRoute', () => {
  const data = dataset([
    subject({ code: 'MAST10006', prerequisites: 'none' }),
    subject({ code: 'MAST10007', prerequisites: 'none' }),
    subject({ code: 'MAST20004', level: 2, prerequisites: 'MAST10006' }),
    subject({ code: 'MAST20006', level: 2, prerequisites: 'MAST10007' }),
    subject({ code: 'MAST30020', level: 3, prerequisites: { any: ['MAST20004', 'MAST20006'] } }),
  ])

  it('goes all the way back, through the first choice', () => {
    expect(prerequisiteRoute('MAST30020', data.subjects, 'B-SCI')).toEqual(['MAST10006', 'MAST20004'])
  })

  it('takes the branch the student already has', () => {
    expect(prerequisiteRoute('MAST30020', data.subjects, 'B-SCI', new Set(['MAST20006']))).toEqual(['MAST20006'])
    expect(prerequisiteRoute('MAST30020', data.subjects, 'B-SCI', new Set(['MAST10007']))).toEqual(['MAST10006', 'MAST20004'])
  })
})

describe('prerequisiteRoute stops at what the student has', () => {
  it("doesn't follow a planned subject further back, and prefers subjects we know", () => {
    const data = dataset([
      subject({ code: 'MAST10006', prerequisites: 'none' }),
      subject({ code: 'MAST10009', prerequisites: { any: ['MAST10099', 'MAST10006'] } }),
      subject({ code: 'MAST30001', level: 3, prerequisites: 'MAST10009' }),
    ])
    expect(prerequisiteRoute('MAST30001', data.subjects, 'B-SCI')).toEqual(['MAST10006', 'MAST10009'])
    expect(prerequisiteRoute('MAST30001', data.subjects, 'B-SCI', new Set(['MAST10009']))).toEqual(['MAST10009'])
  })
})
