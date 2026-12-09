import { computed, nextTick, shallowRef, watch } from 'vue'
import { localeInPath } from '@/i18n/codes'
import { currentLocale, useI18n } from '@/i18n'
import { newVersionReady } from '@/utils/serviceWorker'
import { countPage } from '@/utils/analytics'
import { VIEW_LOADERS } from '@/views/loaders'
import { movedGuideAnchor } from '@/utils/guideSections'
import { majorsAnchorKind } from '@/utils/majorsAddress'

export const VIEWS = ['home', 'subject', 'plan', 'recommend', 'record', 'contribute', 'feedback', 'privacy', 'about', 'guide', 'subjects', 'majors', 'shortlist', 'careers', 'clubs', 'changes', 'tools', 'compare', 'news', 'this-semester'] as const
export type View = (typeof VIEWS)[number]

export interface Route {
  view: View
  /** Path parameter, e.g. the code in /subject/COMP30027. */
  param: string
  query: URLSearchParams
}

/** Where the site lives, e.g. "/" on GitHub Pages. */
const BASE = import.meta.env.BASE_URL

/** "zh-CN/" for a non-English language, "" for English (English pages have no prefix). */
function prefix(code: string = currentLocale()): string {
  return code === 'en' ? '' : `${code}/`
}

/** The address of a page inside the site, in the current language, e.g. link('subject/COMP30027'). */
export function link(path = ''): string {
  return BASE + prefix() + path.replace(/^\/+/, '')
}

/** A path after the base, without any language part. */
function sitePath(pathname: string): string {
  const rest = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : ''
  return localeInPath(rest) ? rest.split('/').slice(1).join('/') : rest
}

/** The path after the base, without any language part. */
function pagePath(): string {
  return sitePath(location.pathname)
}

// List pages whose last address (with its filters) a detail page's way back returns to.
const LIST_VIEWS: ReadonlySet<View> = new Set(['subjects', 'careers', 'clubs'])

/** Remember the list page just shown, filters and all, for this tab. */
function noteList(r: Route | null): void {
  if (!r || !LIST_VIEWS.has(r.view) || (r.param && !FILTER_PARAM.has(r.view))) return
  try {
    sessionStorage.setItem(`sc:list:${r.view}`, pagePath() + location.search)
  } catch {
    // Storage blocked: the way back goes to the plain list.
  }
}

/** The last address of a list page shown in this tab (e.g. "subjects/easy/?q=data"), or the plain list. */
export function lastList(view: View): string {
  try {
    const a = sessionStorage.getItem(`sc:list:${view}`)
    if (a && a.startsWith(`${view}/`)) return a
  } catch {
    // Storage blocked.
  }
  return `${view}/`
}

/**
 * An address without a language part (/, /subject/X) when another language was chosen before:
 * the same page in that language, to load in full before anything is drawn. Otherwise null.
 * Without this the English page's static HTML showed first and the app then painted the saved
 * language's parts over it (an English page with Chinese subject titles) before moving.
 */
export function savedLocaleAddress(): string | null {
  const rest = location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : null
  if (rest === null || currentLocale() === 'en' || localeInPath(rest) || /^subject-compass(?:\/|$)/.test(rest)) return null
  return BASE + prefix() + rest + location.search + location.hash
}

/** Splits "subject/COMP30027" (and a query string) into a route. Exported for tests. */
export function parsePath(path: string, search = ''): Route {
  const parts = path.replace(/^\/+|\/+$/g, '').split('/')
  if (localeInPath(path)) parts.shift()
  const [head = '', param = ''] = parts
  const view = (VIEWS as readonly string[]).includes(head) ? (head as View) : 'home'
  return { view, param: safeDecode(param), query: new URLSearchParams(search) }
}

/**
 * Old pages that now live inside another one: where they go (after the site and language part).
 * Suggestions became "sort for me" on Find subjects, and a subject code typed after
 * "subjects/" (one letter too many) opens that subject's page. Exported for tests.
 */
export function movedTo(view: View, param = ''): string | null {
  if (view === 'recommend') return 'subjects/?mine=1'
  if (view === 'subjects' && /^[a-z]{4}\d{5}$/i.test(param)) return `subject/${param.toUpperCase()}`
  return null
}

/**
 * The compare used to open inside the plan page (/plan/?compare=1); it has its own page now.
 * The address there, keeping the rest of the query, or null. Exported for tests.
 */
export function compareMoved(r: Route): string | null {
  if (r.view !== 'plan' || r.param || !r.query.has('compare')) return null
  const q = new URLSearchParams(r.query)
  q.delete('compare')
  const rest = q.toString().replace(/%2C/g, ',')
  return `plan/compare/${rest ? `?${rest}` : ''}`
}

function current(): Route {
  const r = parsePath(pagePath(), location.search)
  const compare = compareMoved(r)
  if (compare) {
    history.replaceState(null, '', link(compare) + location.hash)
    return parsePath(pagePath(), location.search)
  }
  const to = movedTo(r.view, r.param)
  if (to) {
    // The old suggestions page's own choices (?course=…) carry over to the list.
    const rest = r.view === 'recommend' ? location.search.slice(1) : ''
    history.replaceState(null, '', link(to) + (rest ? `${to.includes('?') ? '&' : '?'}${rest}` : '') + location.hash)
    return parsePath(pagePath(), location.search)
  }
  // An old link to one kind's section of the majors list opens the list on that kind.
  const kind = r.view === 'majors' && !r.param ? majorsAnchorKind(safeDecode(location.hash.slice(1))) : null
  if (kind) {
    const q = new URLSearchParams(location.search)
    q.set('kind', kind)
    history.replaceState(null, '', link(`majors/?${q}`))
    return parsePath(pagePath(), location.search)
  }
  // A guide topic that now lives on another page (old one-page links, topics that moved section).
  const moved = r.view === 'guide' ? movedGuideAnchor(r.param, safeDecode(location.hash.slice(1))) : null
  if (!moved) return r
  history.replaceState(null, '', link(moved))
  return parsePath(pagePath(), location.search)
}

/** Swap the address for another page's in place (no new history entry), e.g. as filters change. */
export function replaceAddress(path: string): void {
  history.replaceState(null, '', link(path))
  route.value = current()
}

/** A new address for the same page, as its own history entry (Back returns to the last one). */
export function pushAddress(path: string): void {
  rememberScroll()
  history.pushState(null, '', link(path))
  route.value = current()
}

/** A cut-off link like /subject/COMP%3 must not take the whole page down. */
function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

// Addresses that still carry the old project path (/subject-compass/…, from before the
// site moved to the root, or mixed up by a search engine or an AI answer) lead to the same page.
const OLD_PATH = /^subject-compass(?:\/|$)/
function dropOldPath(): void {
  const rest = location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : ''
  if (OLD_PATH.test(rest)) history.replaceState(null, '', BASE + rest.replace(OLD_PATH, '') + location.search + location.hash)
}

// Links shared before the move away from #/ addresses still work.
function upgradeHashLink(): void {
  if (!location.hash.startsWith('#/')) return
  history.replaceState(null, '', link(location.hash.slice(2)))
}

// One route for the whole app; every useView() reads the same one.
const route = shallowRef<Route | null>(null)
watch(route, noteList)

// Pages whose path part is one of their own filters, not another page: Find subjects' ready-made
// lists (/subjects/no-exam/ is the list with "no final exam" ticked).
const FILTER_PARAM: ReadonlySet<View> = new Set(['subjects'])

/**
 * Back or forward that stays on the same page and only changes its filters (a step on Find
 * subjects) keeps the student's place; anything else is a new page and starts at the top.
 * Exported for tests.
 */
export function keepsScroll(before: Route | null, after: Route): boolean {
  return before !== null && before.view === after.view && (before.param === after.param || FILTER_PARAM.has(after.view))
}

/**
 * Count the page once its tab title is set. App.vue sets document.title in a watcher that runs
 * after the route changes, so counting straight away sent the last page's title with the new path.
 * The path is taken now; the title once Vue has run that watcher.
 */
function countAfterTitle(): void {
  const path = location.pathname
  void nextTick(() => countPage(path, document.title))
}

/** Note where the student is on this page in its history entry, before moving on from it. */
function rememberScroll(): void {
  try {
    history.replaceState({ ...(history.state ?? {}), y: Math.round(window.scrollY) }, '')
  } catch {
    // A browser that refuses: Back just starts at the top, as before.
  }
}

// Each restore belongs to one Back: moving on cancels it.
let restoreVisit = 0

/**
 * Back to another page puts the student where they were on it. The page draws in steps (its code
 * may load first, long lists grow), so this tries again for a moment until the page is tall enough.
 */
function restoreScroll(y: number): void {
  const visit = ++restoreVisit
  const started = Date.now()
  const step = () => {
    if (visit !== restoreVisit) return
    const max = document.documentElement.scrollHeight - window.innerHeight
    window.scrollTo({ top: Math.min(y, Math.max(0, max)) })
    if (max < y && Date.now() - started < 2000) window.setTimeout(step, 50)
  }
  step()
}

function sync(fromHistory = false): void {
  const before = route.value
  route.value = current()
  countAfterTitle()
  restoreVisit++
  const saved = fromHistory ? (history.state as { y?: unknown } | null)?.y : undefined
  if (fromHistory && keepsScroll(before, route.value)) {
    // Same page, only its filters changed: stay where the student is.
  } else if (typeof saved === 'number' && saved > 0 && !location.hash) restoreScroll(saved)
  else window.scrollTo({ top: 0 })
  revealHash()
}

/** The #anchor of the last link whose part of the page isn't there (no plan, no grades yet). */
export const missedAnchor = shallowRef<string | null>(null)

// Each look for an anchor belongs to one visit: moving on cancels it, so an old page's anchor
// never scrolls the new page or flags it as missing.
let anchorVisit = 0

/**
 * A link into part of a page (/plan/#calendar, /record/#sec-backup): once that part is drawn,
 * open any folded section around it and bring it into view. The page's code is loaded first
 * (the first visit downloads it), then the page draws in steps, so this looks again for a
 * moment before giving up.
 */
function revealHash(): void {
  missedAnchor.value = null
  const visit = ++anchorVisit
  const id = safeDecode(location.hash.slice(1))
  if (!id) return
  const view = route.value?.view
  const loaded = view ? VIEW_LOADERS[view]().then(() => undefined, () => undefined) : Promise.resolve()
  void loaded.then(() => {
    let tries = 0
    const look = () => {
      if (visit !== anchorVisit) return
      const el = document.getElementById(id)
      if (!el) {
        if (++tries < 40) window.setTimeout(look, 50)
        else missedAnchor.value = id
        return
      }
      for (let d = el.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true
      el.scrollIntoView({ block: 'start' })
    }
    window.setTimeout(look, 0)
  })
}

function visit(address: string): void {
  // A new version was deployed and has taken over: load the next page in full to pick it up.
  if (newVersionReady()) {
    location.assign(address)
    return
  }
  rememberScroll()
  // Where the student came from, so a way back to that page can simply go Back (see onClick).
  history.pushState({ from: pagePath() + location.search }, '', address)
  sync()
}

/** Go to a page inside the site (in the current language) without reloading it. */
export function go(path: string): void {
  visit(link(path))
}

// Clicks on ordinary links inside the site are handled here, so every page is a
// real address (for sharing and search engines) but moving between them is instant.
function onClick(event: MouseEvent): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const a = (event.target as Element | null)?.closest('a')
  if (!a || a.target || a.hasAttribute('download')) return
  const url = new URL(a.href, location.href)
  if (url.origin !== location.origin || !url.pathname.startsWith(BASE)) return
  // Files like sitemap.xml or llms.txt aren't app pages.
  if (/\.[a-z0-9]+$/i.test(url.pathname)) return
  // Same page, only a #fragment: let the browser scroll.
  if (url.pathname === location.pathname && url.search === location.search && url.hash) return
  event.preventDefault()
  // A way back (data-back) to the page the student just came from: Back, which keeps that page's
  // filters and place.
  if (a.hasAttribute('data-back') && (history.state as { from?: unknown } | null)?.from === sitePath(url.pathname) + url.search) {
    history.back()
    return
  }
  visit(url.pathname + url.search + url.hash)
}

// Listeners are installed once, however many components ask for the route
// (two click handlers would push every page twice onto the history).
function install(): void {
  dropOldPath()
  upgradeHashLink()
  const { locale, setLocale } = useI18n()
  // Keep the address in the shown language, so a copied link opens the same way.
  const syncAddress = () => {
    const want = BASE + prefix(locale.value) + pagePath()
    if (location.pathname !== want) history.replaceState(null, '', want + location.search + location.hash)
  }
  syncAddress()
  watch(locale, syncAddress)
  // The site puts the student back where they were itself (see restoreScroll): the browser's own
  // try comes before the page is drawn, so it landed short or at the top.
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
  // Back/forward can land on an address in another language: follow it.
  window.addEventListener('popstate', () => {
    const rest = location.pathname.startsWith(BASE) ? location.pathname.slice(BASE.length) : ''
    const inUrl = localeInPath(rest) ?? 'en'
    if (inUrl !== locale.value) setLocale(inUrl)
    sync(true)
  })
  document.addEventListener('click', onClick)
  window.addEventListener('hashchange', revealHash)
  route.value = current()
  countAfterTitle()
  revealHash()
}

/**
 * The current view, its parameter and query, kept in the address
 * (e.g. /subject/COMP30027 or /feedback?topic=data) so pages can be linked to.
 */
export function useView() {
  if (route.value === null) install()
  const r = computed(() => route.value ?? current())
  return {
    view: computed(() => r.value.view),
    param: computed(() => r.value.param),
    query: computed(() => r.value.query),
  }
}
