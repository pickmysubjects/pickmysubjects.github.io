import { describe, expect, it } from 'vitest'
import { searchCourses, type CourseItem } from '../src/utils/courseSearch'

const items: CourseItem[] = [
  { id: 'b-sci-data-science', name: 'Data Science', line: 'Bachelor of Science', side: 'bachelor', extra: ['本科', "Bachelor's", '专业', 'Majors'] },
  { id: 'b-sci-computing', name: 'Computing and Software Systems', line: 'Bachelor of Science', side: 'bachelor', extra: ['本科', "Bachelor's", '专业', 'Majors'] },
  { id: 'mc-datasc-statistical', name: 'Statistical Data Science', line: 'Master of Data Science', side: 'master', extra: ['硕士', "Master's", '专精', 'Specialisations'] },
  { id: 'course-gc-phmo', name: 'Graduate Certificate in Public Health', line: '', side: 'master', extra: ['硕士', "Master's", '研究生证书', 'Graduate certificate'] },
]

const ids = (hits: CourseItem[]) => hits.map((h) => h.id)

describe('searchCourses', () => {
  it('finds a major by its English name, from any language', () => {
    expect(ids(searchCourses(items, 'data science', 'bachelor'))[0]).toBe('b-sci-data-science')
    expect(ids(searchCourses(items, 'Computing', 'bachelor'))).toEqual(['b-sci-computing'])
  })

  it("puts this side's items first, and still shows the other side's", () => {
    expect(ids(searchCourses(items, 'data science', 'master'))[0]).toBe('mc-datasc-statistical')
    expect(ids(searchCourses(items, 'data science', 'bachelor'))).toContain('mc-datasc-statistical')
  })

  it('finds courses by what they are: master’s, graduate certificate', () => {
    expect(ids(searchCourses(items, '硕士', 'bachelor')).sort()).toEqual(['course-gc-phmo', 'mc-datasc-statistical'])
    expect(ids(searchCourses(items, '研究生证书', 'bachelor'))).toEqual(['course-gc-phmo'])
    expect(ids(searchCourses(items, 'graduate certificate public health', 'master'))).toEqual(['course-gc-phmo'])
  })

  it('needs every word, and finds nothing for an empty query', () => {
    expect(searchCourses(items, 'data science 研究生证书', 'master')).toEqual([])
    expect(searchCourses(items, '   ', 'master')).toEqual([])
  })

  it('keeps to the limit', () => {
    expect(searchCourses(items, 'science', 'bachelor', 1)).toHaveLength(1)
  })
})

describe('searchCourses, one row per course', () => {
  it("shows a specialisation once when a master's has several entry programs", () => {
    const programs: CourseItem[] = ['200', '150', '100'].map((n) => ({
      id: `mc-it-${n}-distributed`,
      name: 'Distributed Computing',
      line: 'Master of Information Technology',
      side: 'master' as const,
      extra: [],
    }))
    expect(searchCourses(programs, 'distributed', 'master')).toHaveLength(1)
  })
})
