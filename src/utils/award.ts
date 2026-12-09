/** What a graduate course awards, read from its Handbook title. */
export type Award = 'master' | 'diploma' | 'certificate'
export const AWARDS: Award[] = ['master', 'diploma', 'certificate']
export const awardOf = (title: string): Award => (/^Graduate Diploma/.test(title) ? 'diploma' : /^Graduate Certificate/.test(title) ? 'certificate' : 'master')
