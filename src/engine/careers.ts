/**
 * Where a major can lead: the jobs, industries, further study and accreditation routes its
 * Handbook page names, with jobs linked to official occupation pages (yourcareer.gov.au).
 *
 * Kept as four lists (data/real/careers/*.yaml) so later features can reuse them: occupations
 * and jobs for "I want to be ___", per-component entries for the major page, and accreditation
 * subjects for a subject's career relevance.
 */
import { z } from './zod'
import { localized, SUBJECT_CODE, type Localized } from './schema'

/** Every language the site has; job and occupation names are written in all of them. */
export const CAREER_LANGS = ['en', 'zh', 'zh-TW', 'ja', 'ko', 'vi', 'ms', 'id', 'hi'] as const
export type CareerLang = (typeof CAREER_LANGS)[number]
const names = z.object(Object.fromEntries(CAREER_LANGS.map((l) => [l, z.string().min(1).max(80)]))).strict() as unknown as z.ZodType<Record<CareerLang, string>>

/**
 * Everyday names students type for a job ("程序员", "coder"), per language, all optional. Search only:
 * never shown as the job's name.
 */
const aliases = z
  .object(Object.fromEntries(CAREER_LANGS.map((l) => [l, z.array(z.string().min(1).max(40)).min(1).optional()])))
  .strict()
  .optional() as unknown as z.ZodOptional<z.ZodType<Partial<Record<CareerLang, string[]>>>>

const code = z.string().regex(SUBJECT_CODE, 'expected a code like COMP10001')
const handbook = z.url({ protocol: /^https$/, hostname: /^handbook\.unimelb\.edu\.au$/ })
const yourCareer = z.url({ protocol: /^https$/, hostname: /^www\.yourcareer\.gov\.au$/ })
const date = z.iso.date()
const id = z.string().regex(/^[a-z0-9-]+$/)

export const occupationsFileSchema = z.array(
  z
    .object({
      id, // the yourcareer page's slug
      name: z.string().min(1), // official name
      anzsco: z.string().regex(/^\d{6}$/),
      url: yourCareer,
      // "Skills employers are looking for", in the page's order (empty when the page shows none).
      skills: z.array(z.string().min(1)).max(10),
      // Linked to a major by subject area only: the Handbook names the field, not this job.
      field: z.boolean().default(false),
      checked: date,
      names,
      aliases,
    })
    .strict(),
)
export type Occupation = z.output<typeof occupationsFileSchema>[number]

export const jobsFileSchema = z.array(
  z
    .object({
      id,
      title: z.string().min(1), // the Handbook's words
      occupation: id.nullable(), // official occupation, when one matches clearly
      names,
      aliases,
    })
    .strict(),
)
export type Job = z.output<typeof jobsFileSchema>[number]

/**
 * Translations of the Handbook's industry, further study and "via" phrases (terms.yaml), one entry
 * per English phrase. Every language is required; a phrase with no entry shows in English.
 */
export const careerTermsFileSchema = z.array(z.object(Object.fromEntries(CAREER_LANGS.map((l) => [l, z.string().min(1).max(240)]))).strict() as unknown as z.ZodType<Record<CareerLang, string>>)

/**
 * A graduate-entry route (graduate.yaml): a job reached through a UniMelb graduate course (Doctor of
 * Medicine, Juris Doctor…) after any bachelor degree. Copied from the course's Handbook entry
 * requirements: `entry` says what the course asks for, `prerequisites` the undergraduate studies it
 * names (null: none). `required` holds subject codes only where the Handbook names them.
 * `covers` is ours: how to spot a major whose subjects include the named study areas (by discipline
 * code or field, at a level), so the page can list majors that cover them. No `covers`: any degree.
 */
const coverArea = z
  .object({
    disciplines: z.array(z.string().regex(/^[A-Z]{4}$/)).min(1).optional(),
    topic: z.string().min(1).optional(),
    level: z.number().int().min(1).max(3).default(1),
    count: z.number().int().min(1).default(1),
  })
  .strict()
  .refine((a) => !!a.disciplines !== !!a.topic, { message: 'a study area is either disciplines or a topic' })

export const graduateFileSchema = z.array(
  z
    .object({
      job: id,
      course: z.string().regex(/^[A-Z]{2}-[A-Z]+$/),
      title: z.string().min(1), // the course's name, as the Handbook gives it
      source: handbook,
      checked: date,
      entry: localized(400, 300),
      prerequisites: localized(400, 300).nullable(),
      required: z.array(code).default([]),
      covers: z.array(coverArea).default([]),
    })
    .strict(),
)

export interface CoverArea {
  disciplines?: string[]
  topic?: string
  level: number
  count: number
}

export interface GraduateRoute {
  job: string
  course: string
  title: string
  source: string
  checked: string
  entry: Localized
  prerequisites: Localized | null
  required: string[]
  covers: CoverArea[]
}

/** Text in the careers section, in as many languages as we have; English always. */
export type CareerText = { en: string } & Partial<Record<CareerLang, string>>

export const CAREER_QUALIFIERS = ['direct', 'via-further-study', 'needs-qualification'] as const
export type CareerQualifier = (typeof CAREER_QUALIFIERS)[number]

/** A required subject, or one of several ("PSYC10003 or PSYC10006"). */
const requiredItem = z.union([code, z.array(code).min(2)])

const majorCareers = z
  .object({
    handbook_id: id,
    course: z.string().min(1),
    title: z.string().min(1),
    // Our component ids for this Handbook component (a major we split into streams has several).
    components: z.array(id),
    source: handbook,
    checked: date,
    career_text: z.boolean(),
    careers: z.array(z.object({ job: id, qualifier: z.enum(CAREER_QUALIFIERS).default('direct'), via: z.string().min(1).optional() }).strict()).default([]),
    industries: z.array(z.string().min(1)).default([]),
    further_study: z.array(z.string().min(1)).default([]),
    // Ours, not the Handbook's: official occupations (field: true) matched by subject area.
    related_fields: z.array(id).default([]),
    accreditation: z
      .object({
        body: z.string().min(1),
        summary: localized(260, 140),
        required: z.array(requiredItem).default([]),
        required_breadth: z.array(code).default([]),
        recommended: z.array(code).default([]),
        // Components to complete as well, one of them (ACS: the major plus a specialisation).
        with_one_of: z.array(id).default([]),
        source: handbook,
      })
      .strict()
      .optional(),
    // Subjects the page recommends for what comes next, outside any accreditation.
    helpful_subjects: z.object({ codes: z.array(code).min(1), note: localized(260, 140) }).strict().optional(),
  })
  .strict()
  .refine((m) => m.career_text || (m.careers.length === 0 && m.industries.length === 0 && m.further_study.length === 0), {
    message: 'an entry without career text lists no careers, industries or further study',
  })

export const majorCareersFileSchema = z.array(majorCareers)

export const courseFurtherStudyFileSchema = z.array(
  z.object({ course: z.string().min(1), source: handbook, checked: date, summary: localized(400, 400).nullable() }).strict(),
)

export interface Accreditation {
  body: string
  summary: Localized
  /** Each item a code, or several codes of which one is needed. */
  required: (string | string[])[]
  requiredBreadth: string[]
  recommended: string[]
  withOneOf: string[]
  source: string
}

export interface ComponentCareers {
  handbookId: string
  source: string
  checked: string
  /** False: the Handbook page lists no careers. */
  careerText: boolean
  careers: { job: string; qualifier: CareerQualifier; via?: CareerText }[]
  industries: CareerText[]
  furtherStudy: CareerText[]
  relatedFields: string[]
  accreditation?: Accreditation
  helpfulSubjects?: { codes: string[]; note: Localized }
}

export interface CourseFurtherStudy {
  source: string
  checked: string
  summary: Localized | null
}

export interface Careers {
  occupations: Record<string, Occupation>
  jobs: Record<string, Job>
  /** By Handbook component id (b-com-major-1). */
  majors: Record<string, ComponentCareers>
  /** Our component id → its Handbook component id. */
  components: Record<string, string>
  /** By course code. */
  courses: Record<string, CourseFurtherStudy>
  /** Graduate-entry routes, by job id. */
  graduate: Record<string, GraduateRoute>
  /** What a master's course's Handbook overview says it leads to, by course code (masters.yaml). */
  masters?: Record<string, CourseFurtherStudy>
  /**
   * For each skill an occupation lists, the subjects that teach it (lowest level first), worked
   * out at build time from every subject's skills and outcomes, which the browser loads lazily.
   * For "which subject would give me this skill" on a career goal. Grouped in tiers, closest first
   * (in a major named for the skill or named for it, listing it as its own skill, only mentioning it).
   */
  skillSubjects?: Record<string, string[][]>
}

/** Every subject code an accreditation route names, required ones first. */
export function accreditationCodes(a: Accreditation): string[] {
  return [...a.required.flat(), ...a.requiredBreadth, ...a.recommended]
}

/**
 * Checks the careers files against each other and the dataset, and puts them together by our
 * ids. Broken references are errors; a Handbook component we haven't entered yet is a warning.
 */
export function assembleCareers(
  files: {
    occupations: z.output<typeof occupationsFileSchema>
    jobs: z.output<typeof jobsFileSchema>
    majors: z.output<typeof majorCareersFileSchema>
    courses: z.output<typeof courseFurtherStudyFileSchema>
    /** Translations of industries, further study and via phrases; none = all English (tests). */
    terms?: z.output<typeof careerTermsFileSchema>
    graduate?: z.output<typeof graduateFileSchema>
    /** Master's course outcomes, same shape as courses.yaml. */
    masters?: z.output<typeof courseFurtherStudyFileSchema>
  },
  known: { subjects: Set<string>; components: Map<string, string /* course */>; courses: Set<string> },
): { careers: Careers; errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  const careers: Careers = { occupations: {}, jobs: {}, majors: {}, components: {}, courses: {}, graduate: {} }

  for (const o of files.occupations) {
    if (careers.occupations[o.id]) errors.push(`careers/occupations: ${o.id} twice`)
    if (!o.url.includes(`/${o.anzsco}/${o.id}`)) errors.push(`careers/occupations: ${o.id} url doesn't match its anzsco and id`)
    careers.occupations[o.id] = o
  }
  for (const j of files.jobs) {
    if (careers.jobs[j.id]) errors.push(`careers/jobs: ${j.id} twice`)
    if (j.occupation && !careers.occupations[j.occupation]) errors.push(`careers/jobs: ${j.id} names unknown occupation ${j.occupation}`)
    if (j.occupation && careers.occupations[j.occupation]?.field) errors.push(`careers/jobs: ${j.id} links a field-level occupation`)
    careers.jobs[j.id] = j
  }

  const terms = new Map<string, Record<CareerLang, string>>()
  for (const t of files.terms ?? []) {
    if (terms.has(t.en)) errors.push(`careers/terms: "${t.en}" twice`)
    terms.set(t.en, t)
  }
  const used = new Set<string>()
  const term = (en: string, where: string): CareerText => {
    used.add(en)
    const t = terms.get(en)
    if (!t && files.terms) warnings.push(`${where}: no translations for "${en}" (shown in English)`)
    return t ?? { en }
  }
  // Summaries and notes: English and Simplified Chinese are required by the schema; the rest should be there.
  const allLangs = (text: Localized, where: string) => {
    const missing = CAREER_LANGS.filter((l) => l !== 'en' && l !== 'zh' && !(text as Record<string, string | undefined>)[l])
    if (missing.length) warnings.push(`${where}: no ${missing.join(', ')} text (shown in English)`)
  }

  const seen = new Set<string>()
  for (const m of files.majors) {
    const where = `careers/majors: ${m.handbook_id}`
    if (seen.has(m.handbook_id)) errors.push(`${where} twice`)
    seen.add(m.handbook_id)
    if (!known.courses.has(m.course)) warnings.push(`${where}: course ${m.course} not entered yet`)
    if (m.components.length === 0) warnings.push(`${where} (${m.course} ${m.title}): no matching component entered yet`)
    for (const c of m.careers) if (!careers.jobs[c.job]) errors.push(`${where}: unknown job ${c.job}`)
    for (const f of m.related_fields) {
      if (!careers.occupations[f]) errors.push(`${where}: unknown occupation ${f}`)
      else if (!careers.occupations[f].field) errors.push(`${where}: related field ${f} isn't marked field: true`)
    }
    const a = m.accreditation
    const codes = [...(a ? [...a.required.flat(), ...a.required_breadth, ...a.recommended] : []), ...(m.helpful_subjects?.codes ?? [])]
    for (const c of codes) if (!known.subjects.has(c)) errors.push(`${where}: subject ${c} isn't in the data`)
    for (const c of a?.with_one_of ?? []) if (!known.components.has(c)) errors.push(`${where}: unknown component ${c}`)
    const entry: ComponentCareers = {
      handbookId: m.handbook_id,
      source: m.source,
      checked: m.checked,
      careerText: m.career_text,
      careers: m.careers.map((c) => ({ job: c.job, qualifier: c.qualifier, ...(c.via ? { via: term(c.via, where) } : {}) })),
      industries: m.industries.map((x) => term(x, where)),
      furtherStudy: m.further_study.map((x) => term(x, where)),
      relatedFields: m.related_fields,
      ...(a
        ? { accreditation: { body: a.body, summary: a.summary, required: a.required, requiredBreadth: a.required_breadth, recommended: a.recommended, withOneOf: a.with_one_of, source: a.source } }
        : {}),
      ...(m.helpful_subjects ? { helpfulSubjects: m.helpful_subjects } : {}),
    }
    if (a) allLangs(a.summary, `${where} accreditation summary`)
    if (m.helpful_subjects) allLangs(m.helpful_subjects.note, `${where} helpful subjects note`)
    for (const id of m.components) {
      const course = known.components.get(id)
      if (course === undefined) errors.push(`${where}: unknown component ${id}`)
      else if (course !== m.course) errors.push(`${where}: component ${id} is in ${course}, not ${m.course}`)
      else if (careers.components[id]) errors.push(`${where}: component ${id} already has career info`)
      else careers.components[id] = m.handbook_id
    }
    careers.majors[m.handbook_id] = entry
  }

  for (const c of files.courses) {
    if (!known.courses.has(c.course)) warnings.push(`careers/courses: course ${c.course} not entered yet`)
    if (careers.courses[c.course]) errors.push(`careers/courses: ${c.course} twice`)
    if (c.summary) allLangs(c.summary, `careers/courses: ${c.course}`)
    careers.courses[c.course] = { source: c.source, checked: c.checked, summary: c.summary }
  }
  for (const g of files.graduate ?? []) {
    const where = `careers/graduate: ${g.job}`
    if (!careers.jobs[g.job]) errors.push(`${where}: unknown job`)
    if (careers.graduate[g.job]) errors.push(`${where} twice`)
    for (const c of g.required) if (!known.subjects.has(c)) errors.push(`${where}: subject ${c} isn't in the data`)
    allLangs(g.entry, `${where} entry`)
    if (g.prerequisites) allLangs(g.prerequisites, `${where} prerequisites`)
    careers.graduate[g.job] = { job: g.job, course: g.course, title: g.title, source: g.source, checked: g.checked, entry: g.entry, prerequisites: g.prerequisites, required: g.required, covers: g.covers }
  }
  if (files.masters) {
    careers.masters = {}
    for (const c of files.masters) {
      // Keyed by the base code: MC-ARCH covers its entry programs MC-ARCH-300, MC-ARCH-200…
      if (![...known.courses].some((k) => k === c.course || k.startsWith(`${c.course}-`))) warnings.push(`careers/masters: course ${c.course} not entered yet`)
      if (careers.masters[c.course]) errors.push(`careers/masters: ${c.course} twice`)
      if (c.summary) allLangs(c.summary, `careers/masters: ${c.course}`)
      careers.masters[c.course] = { source: c.source, checked: c.checked, summary: c.summary }
    }
  }
  for (const en of terms.keys()) if (!used.has(en)) warnings.push(`careers/terms: "${en}" isn't used`)
  return { careers, errors, warnings }
}

/** A component's career info, if its Handbook page has been read. */
export function componentCareers(careers: Careers | undefined, componentId: string): ComponentCareers | undefined {
  const h = careers?.components[componentId]
  return h ? careers!.majors[h] : undefined
}

/** A job or occupation name in the reader's language; '' for English (the title is shown as is). */
export function careerName(n: Record<CareerLang, string>, locale: string): string {
  const key = (locale === 'zh-CN' ? 'zh' : locale) as CareerLang
  return key === 'en' || !n[key] ? '' : n[key]
}

/**
 * Careers text in the reader's language, else English. Never Simplified Chinese for zh-TW: a
 * Traditional reader gets English for a missing item (the build warns about it).
 */
export function careerText(text: CareerText | Localized, locale: string): string {
  const key = locale === 'zh-CN' ? 'zh' : locale
  return (text as Record<string, string | undefined>)[key] || text.en
}
