import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CSP, GOATCOUNTER } from '../vite.config'
import { countPage, countedPath, visitKind, looksAutomated, referrerFallback, onFirstInput, optOutToggle, pathLocale, resetAnalytics, trackEvent, visitSource } from '@/utils/analytics'

const root = new URL('../', import.meta.url)

// The machine running the tests may be on UTC (CI is), which the counter treats as a data
// centre: tests see a student's time zone unless they pass one.
const RealDTF = Intl.DateTimeFormat
beforeEach(() => {
  vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(((...args: ConstructorParameters<typeof Intl.DateTimeFormat>) => {
    const f = new RealDTF(...args)
    const resolved = f.resolvedOptions()
    return Object.assign(Object.create(f), { resolvedOptions: () => ({ ...resolved, timeZone: 'Australia/Melbourne' }) })
  }) as unknown as typeof Intl.DateTimeFormat)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  resetAnalytics()
})

describe('GoatCounter wiring', () => {
  it('lets the CSP send counts only to the count endpoint, and keeps scripts on this site', () => {
    expect(GOATCOUNTER).toBe('https://pickmysubjects.goatcounter.com')
    expect(CSP).toMatch(/connect-src [^;]*https:\/\/pickmysubjects\.goatcounter\.com/)
    expect(CSP).toMatch(/img-src [^;]*https:\/\/pickmysubjects\.goatcounter\.com/)
    expect(CSP).toContain("script-src 'self';")
  })

  it('loads the pinned count.js from this site in the page shell (every prerendered page uses it)', () => {
    const shell = readFileSync(new URL('index.html', root), 'utf8')
    const tag = shell.match(/<script[^>]*data-goatcounter=[^>]*>/)?.[0] ?? ''
    expect(tag).toContain('src="/count.js"')
    expect(tag).toContain('data-goatcounter="https://pickmysubjects.goatcounter.com/count"')
    expect(tag).toContain('"no_onload":true')
    // Before the app's module script, so window.goatcounter exists when the app counts.
    expect(shell.indexOf('/count.js')).toBeLessThan(shell.indexOf('/src/main.ts'))
    const prerender = readFileSync(new URL('scripts/prerender.ts', root), 'utf8')
    expect(prerender).toContain("join(DIST, 'index.html')")
  })

  it('never sends the query string from the vendored count.js', () => {
    const js = readFileSync(new URL('public/count.js', root), 'utf8')
    expect(js).not.toMatch(/q:\s*location\.search/)
    expect(js).toContain('https://gc.zgo.at/count.js')
  })
})

describe('counting', () => {
  it('counts the path only, never a query string or fragment', () => {
    expect(countedPath('/zh-CN/plan?share=abc#x')).toBe('/zh-CN/plan')
    expect(countedPath('/subjects/?mine=1')).toBe('/subjects/')
    expect(countedPath('')).toBe('/')
  })

  it('counts nothing until the first input, then the page open then and every page after', () => {
    const count = vi.fn()
    const handlers = new Map<string, () => void>()
    vi.stubGlobal('window', { goatcounter: { count }, addEventListener: (t: string, h: () => void) => handlers.set(t, h), removeEventListener: (t: string) => handlers.delete(t) })
    countPage('/subject/MUSI20243')
    countPage('/subject/DNCE30027')
    expect(count).not.toHaveBeenCalled()
    handlers.get('pointerdown')!()
    countPage('/plan')
    expect(count.mock.calls.map((c) => c[0].path)).toEqual(['/subject/DNCE30027', '/plan'])
  })

  it('sends page paths and skips a repeat of the same page', () => {
    const count = vi.fn()
    const handlers = new Map<string, () => void>()
    vi.stubGlobal('window', { goatcounter: { count }, addEventListener: (t: string, h: () => void) => handlers.set(t, h), removeEventListener: (t: string) => handlers.delete(t) })
    countPage('/plan?share=XYZ')
    handlers.get('keydown')!()
    countPage('/plan')
    countPage('/zh-CN/guide')
    // Pages only: no per-visit events, which GoatCounter added to the visit total and referrers.
    expect(count.mock.calls.map((c) => c[0].path)).toEqual(['/plan', '/zh-CN/guide'])
    expect(count.mock.calls.every((c) => !c[0].event)).toBe(true)
    // Only the first page keeps the real referrer; later pages are tagged in-site.
    expect(count.mock.calls[0]?.[0].referrer).toBe('direct')
    expect(count.mock.calls[1]?.[0].referrer).toBe('in-site')
  })

  it('ignores made-up input (dispatchEvent) and a click with no pointer', () => {
    const count = vi.fn()
    const handlers = new Map<string, (e?: unknown) => void>()
    vi.stubGlobal('window', { goatcounter: { count }, addEventListener: (t: string, h: () => void) => handlers.set(t, h), removeEventListener: (t: string) => handlers.delete(t) })
    countPage('/plan')
    handlers.get('pointerdown')!({ type: 'pointerdown', isTrusted: false, pointerType: 'mouse' })
    handlers.get('pointerdown')!({ type: 'pointerdown', isTrusted: true, pointerType: '' })
    expect(count).not.toHaveBeenCalled()
    handlers.get('pointerdown')!({ type: 'pointerdown', isTrusted: true, pointerType: 'touch' })
    expect(count.mock.calls[0]?.[0].path).toBe('/plan')
  })

  it('never counts a browser that says it is driven by a program or is a crawler', () => {
    const chrome = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
    expect(looksAutomated({ userAgent: chrome, languages: ['en-AU'] }, { outerWidth: 1400, outerHeight: 900 })).toBe(false)
    expect(looksAutomated({ userAgent: chrome, webdriver: true, languages: ['en'] })).toBe(true)
    expect(looksAutomated({ userAgent: chrome.replace('Chrome/', 'HeadlessChrome/'), languages: ['en'] })).toBe(true)
    expect(looksAutomated({ userAgent: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)', languages: ['en'] })).toBe(true)
    expect(looksAutomated({ userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', languages: ['en'] })).toBe(true)
    expect(looksAutomated({ userAgent: chrome, languages: [] })).toBe(true)
    expect(looksAutomated({ userAgent: chrome, languages: ['en'] }, { outerWidth: 0, outerHeight: 0 })).toBe(true)
    // A machine set to UTC (data centres); a student's own time zone counts.
    expect(looksAutomated({ userAgent: chrome, languages: ['en'] }, { outerWidth: 1400, outerHeight: 900 }, 'Etc/UTC')).toBe(true)
    expect(looksAutomated({ userAgent: chrome, languages: ['en'] }, { outerWidth: 1400, outerHeight: 900 }, 'UTC')).toBe(true)
    expect(looksAutomated({ userAgent: chrome, languages: ['zh-CN'] }, { outerWidth: 1400, outerHeight: 900 }, 'Australia/Melbourne')).toBe(false)
    expect(looksAutomated({ userAgent: chrome, languages: ['en'] }, { outerWidth: 1400, outerHeight: 900 }, 'Europe/London')).toBe(false)
    // Desktop Chrome without window.chrome is a scripted browser; a phone's in-app browser isn't.
    expect(looksAutomated({ userAgent: chrome, languages: ['en'] }, { outerWidth: 1400, outerHeight: 900 }, 'Australia/Melbourne', false)).toBe(true)
    expect(looksAutomated({ userAgent: chrome, languages: ['en'] }, { outerWidth: 1400, outerHeight: 900 }, 'Australia/Melbourne', true)).toBe(false)
    const wechat = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 MicroMessenger/8.0.47'
    expect(looksAutomated({ userAgent: wechat, languages: ['zh-CN'] }, { outerWidth: 400, outerHeight: 800 }, 'Asia/Shanghai', false)).toBe(false)
  })

  it('names where a visit with no referrer came from: a link tag, else the in-app browser', () => {
    const chrome = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
    expect(referrerFallback('https://www.google.com/', chrome, '?ref=xhs')).toBeUndefined()
    expect(referrerFallback('', chrome, '?ref=XHS')).toBe('xhs')
    expect(referrerFallback('', chrome, '?utm_source=reddit&utm_medium=post')).toBe('reddit')
    expect(referrerFallback('', `${chrome} MicroMessenger/8.0.50`, '')).toBe('wechat')
    expect(referrerFallback('', chrome, '?share=abc')).toBe('direct')
    // Opened from the home screen, before any tag or app.
    expect(referrerFallback('', chrome, '?ref=xhs', true)).toBe('home-screen')
    expect(referrerFallback('https://www.google.com/', chrome, '', true)).toBeUndefined()
    // Nothing but a short plain tag is ever sent.
    expect(referrerFallback('', chrome, '?ref=' + encodeURIComponent('a plan with spaces'))).toBe('direct')
  })

  it('reads the site language from the path', () => {
    expect(pathLocale('/')).toBe('en')
    expect(pathLocale('/subject/COMP10001')).toBe('en')
    expect(pathLocale('/zh-TW/plan')).toBe('zh-TW')
    expect(pathLocale('/hi/')).toBe('hi')
  })

  it('sends events as named events, once the visit has had real input', () => {
    const count = vi.fn()
    const handlers = new Map<string, (e?: unknown) => void>()
    vi.stubGlobal('window', { goatcounter: { count }, addEventListener: (t: string, h: () => void) => handlers.set(t, h), removeEventListener: (t: string) => handlers.delete(t) })
    trackEvent('plan-share')
    expect(count).not.toHaveBeenCalled()
    countPage('/plan')
    handlers.get('pointerdown')!()
    count.mockClear()
    trackEvent('plan-share')
    trackEvent('language-zh-TW')
    expect(count.mock.calls.map((c) => c[0])).toEqual([
      { path: 'plan-share', title: 'plan-share', event: true, referrer: 'action' },
      { path: 'language-zh-TW', title: 'language-zh-TW', event: true, referrer: 'action' },
    ])
  })

  it('is a quiet no-op without count.js (SSR, tests, blocked script) and never throws', () => {
    expect(() => trackEvent('plan-generate')).not.toThrow()
    expect(() => countPage('/')).not.toThrow()
    vi.stubGlobal('window', {})
    expect(() => trackEvent('plan-print')).not.toThrow()
    vi.stubGlobal('window', { goatcounter: { count: () => { throw new Error('blocked') } } })
    resetAnalytics()
    expect(() => countPage('/x')).not.toThrow()
  })
})

function fakeStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init))
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k), map: m }
}

describe('#toggle-goatcounter opt-out', () => {
  it('countPage and trackEvent send nothing while skipgc is t, from the very first page', () => {
    const count = vi.fn()
    vi.stubGlobal('window', { goatcounter: { count } })
    vi.stubGlobal('localStorage', fakeStorage({ skipgc: 't' }))
    countPage('/')
    trackEvent('plan-share')
    expect(count).not.toHaveBeenCalled()
  })

  it('toggles skipgc and drops the hash so a language redirect cannot toggle it back', () => {
    const store = fakeStorage()
    const replaceState = vi.fn()
    vi.stubGlobal('localStorage', store)
    vi.stubGlobal('history', { state: null, replaceState })
    vi.stubGlobal('location', { hash: '#toggle-goatcounter', pathname: '/', search: '' })
    expect(optOutToggle()).toBe(true)
    expect(store.map.get('skipgc')).toBe('t')
    expect(replaceState).toHaveBeenCalledWith(null, '', '/')
    expect(optOutToggle()).toBe(true)
    expect(store.map.has('skipgc')).toBe(false)
    vi.stubGlobal('location', { hash: '#other', pathname: '/', search: '' })
    expect(optOutToggle()).toBe(false)
  })

  it('survives blocked storage', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } })
    vi.stubGlobal('history', { state: null, replaceState: () => {} })
    vi.stubGlobal('location', { hash: '#toggle-goatcounter', pathname: '/', search: '' })
    expect(() => optOutToggle()).not.toThrow()
    expect(() => countPage('/x')).not.toThrow()
  })

  it('count.js no longer toggles (or alerts) on its own, and the app toggles before the language redirect', () => {
    const js = readFileSync(new URL('public/count.js', root), 'utf8')
    expect(js).not.toMatch(/alert\(/)
    expect(js).not.toMatch(/setItem\('skipgc'/)
    const main = readFileSync(new URL('src/main.ts', root), 'utf8')
    expect(main.indexOf('optOutToggle()')).toBeLessThan(main.indexOf('savedLocaleAddress()'))
  })
})

describe('language redirect keeps the address', () => {
  it('carries the query string and hash over to the saved language', async () => {
    vi.resetModules()
    vi.stubGlobal('localStorage', fakeStorage({ 'sc:locale': JSON.stringify('zh-CN') }))
    vi.stubGlobal('location', { pathname: '/subject/COMP10001', search: '?a=1', hash: '#exam' })
    const { savedLocaleAddress } = await import('@/composables/useView')
    expect(savedLocaleAddress()).toBe('/zh-CN/subject/COMP10001?a=1#exam')
  })
})

describe('telling people from crawlers', () => {
  it('names the in-app browser a visit came from, else link or direct', () => {
    expect(visitSource('Mozilla/5.0 (iPhone) AppleWebKit Mobile MicroMessenger/8.0.50', '')).toBe('wechat')
    expect(visitSource('Mozilla/5.0 (iPhone) xhsdiscover/8.0', '')).toBe('xiaohongshu')
    expect(visitSource('Mozilla/5.0 Chrome/130', 'https://www.google.com/')).toBe('link')
    expect(visitSource('Mozilla/5.0 Chrome/130', '')).toBe('direct')
  })

  it('fires once, on the first real input only', () => {
    const handlers = new Map<string, () => void>()
    vi.stubGlobal('window', { addEventListener: (t: string, h: () => void) => handlers.set(t, h), removeEventListener: (t: string) => handlers.delete(t) })
    const f = vi.fn()
    onFirstInput(f)
    expect(f).not.toHaveBeenCalled()
    handlers.get('wheel')!()
    expect(f).toHaveBeenCalledTimes(1)
    expect(handlers.size).toBe(0)
  })
})

describe('first visit in this browser', () => {
  it('sends visitor-new once, only on the first page of the first visit ever', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) })
    const count = vi.fn()
    const handlers = new Map<string, () => void>()
    vi.stubGlobal('window', { goatcounter: { count }, addEventListener: (t: string, h: () => void) => handlers.set(t, h), removeEventListener: (t: string) => handlers.delete(t) })
    resetAnalytics()
    countPage('/plan')
    handlers.get('pointerdown')!()
    countPage('/subjects')
    expect(count.mock.calls.map((c) => c[0].path)).toEqual(['/plan', 'visitor-new', '/subjects'])
    expect(count.mock.calls[1]?.[0]).toMatchObject({ event: true, referrer: 'action' })
    // Again the same day: no event.
    resetAnalytics()
    count.mockClear()
    countPage('/')
    handlers.get('pointerdown')!()
    expect(count.mock.calls.map((c) => c[0].path)).toEqual(['/'])
    vi.unstubAllGlobals()
  })

  it('sends visitor-return once on each later day', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) })
    expect(visitKind(new Date(2026, 11, 9, 10))).toBe('new')
    expect(visitKind(new Date(2026, 11, 9, 23))).toBe(null)
    expect(visitKind(new Date(2026, 11, 10, 8))).toBe('return')
    expect(visitKind(new Date(2026, 11, 10, 9))).toBe(null)
    // The old flag from before days were kept still means "been here before".
    store.set('pms-seen', '1')
    expect(visitKind(new Date(2026, 11, 11))).toBe('return')
    vi.unstubAllGlobals()
  })

  it('never claims a new visitor when storage is blocked', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } })
    expect(visitKind()).toBe(null)
    vi.unstubAllGlobals()
  })
})
