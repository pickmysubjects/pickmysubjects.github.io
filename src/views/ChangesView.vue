<script setup lang="ts">
import { computed, nextTick, shallowRef } from 'vue'
import { link } from '@/composables/useView'
import { useDataset } from '@/composables/useDataset'
import { useI18n } from '@/i18n'
import { localTitle } from '@/i18n/localized'
import type { SubjectChange, YearDiff } from '@/engine/yearDiff'
import { changeSections, changesSummary } from '@/utils/changesText'
import { SITE_RELEASES } from '@/content/updates'
import { MENUS } from '@/components/layout/nav'
import InfoPage from '@/components/about/InfoPage.vue'
import GuideItem from '@/components/guide/GuideItem.vue'

/**
 * /changes/<year>: what changed in the new Handbook year, the summary first, then the lists (see
 * changeSections). /changes/ on its own: the index, with that year's page (once there is one) and
 * the site's own update log (the one place it is shown; About links here).
 */
const props = defineProps<{ year: string }>()
const { data } = useDataset()
const { t, locale } = useI18n()

// Built only once the new year differs from the last (scripts/changes.ts); absent until then.
const files = import.meta.glob<YearDiff>('@/generated/changes.json', { import: 'default' })
const diff = shallowRef<YearDiff | null>(null)
const loaded = shallowRef(false)
const latest = shallowRef<YearDiff | null>(null)
const load = Object.values(files)[0]
if (load) void load().then((d) => ((latest.value = d), (diff.value = String(d.to) === props.year ? d : null), (loaded.value = true)))
else loaded.value = true
// The update log: the newest few versions, the rest on request.
const FIRST_SHOWN = 3
const allVersions = shallowRef(false)
// A page's name as the menu shows it, for the links under each update point.
const MENU_NAMES = new Map(MENUS.flatMap((a) => a.items.map((i) => [i.to, i.key] as const)))
// Only pages the menu names: a link with no name of its own would have to guess one.
const named = (paths: string[] | undefined) => (paths ?? []).filter((to) => MENU_NAMES.has(to))
/**
 * An update point with its pages linked inside the sentence: where the text names a page as the
 * menu does ("WAM 计算器", "重要日期"), that phrase is the link; else the point's lead before its
 * colon ("规划板："); anything left follows as a small link at the end (`rest`).
 */
function woven(text: string, paths: string[] | undefined): { segments: { text: string; to?: string }[]; rest: string[] } {
  const found: { at: number; len: number; to: string }[] = []
  const rest: string[] = []
  for (const to of named(paths)) {
    const name = t.value(MENU_NAMES.get(to)!).replace(/[?？]$/, '')
    const at = name ? text.toLowerCase().indexOf(name.toLowerCase()) : -1
    if (at >= 0 && !found.some((f) => at < f.at + f.len && f.at < at + name.length)) found.push({ at, len: name.length, to })
    else rest.push(to)
  }
  // Nothing named in the text: the point's lead ("规划板：", "Skills for your resume:") links to its
  // first page. A lead over several named pages ("New tools:") is a heading for them, so no link.
  const lead = /^([^:：]{1,40})[:：]/.exec(text)
  if (rest.length && lead && !found.length) found.push({ at: 0, len: lead[1]!.length, to: rest.shift()! })
  found.sort((a, b) => a.at - b.at)
  const segments: { text: string; to?: string }[] = []
  let i = 0
  for (const f of found) {
    if (f.at > i) segments.push({ text: text.slice(i, f.at) })
    segments.push({ text: text.slice(f.at, f.at + f.len), to: f.to })
    i = f.at + f.len
  }
  if (i < text.length) segments.push({ text: text.slice(i) })
  return { segments, rest }
}
const shownReleases = computed(() => (allVersions.value ? SITE_RELEASES : SITE_RELEASES.slice(0, FIRST_SHOWN)))

const sep = computed(() => t.value('listSep'))
const summary = computed(() => (diff.value ? changesSummary(t.value, diff.value, sep.value) : ''))
const sections = computed(() =>
  diff.value
    ? changeSections(t.value, diff.value, {
        subjectTitle: (c) => {
          const s = data.value.subjects[c]
          return s ? localTitle(s, locale.value) || s.title : undefined
        },
        componentTitle: (id) => data.value.components.find((c) => c.id === id)?.title,
        componentCourse: (id) => {
          const code = data.value.components.find((c) => c.id === id)?.course
          return code ? (data.value.courses.find((c) => c.code === code)?.title ?? code) : undefined
        },
        listSep: sep.value,
      })
    : [],
)
// A long list needs finding: a search over code and name, a filter by kind of change (the changed
// list only), and each section in groups by subject area or course, folded when it's long.
const query = shallowRef('')
const kindFilter = shallowRef<SubjectChange['field'] | ''>('')
const KINDS: SubjectChange['field'][] = ['periods', 'prerequisites', 'exam', 'points', 'title']
const kindCounts = computed(() => {
  const changed = sections.value.find((s) => s.key === 'changed')?.items ?? []
  return KINDS.map((k) => ({ k, n: changed.filter((i) => i.fields?.includes(k)).length })).filter((x) => x.n > 0)
})
const shownSections = computed(() => {
  const q = query.value.trim().toLowerCase()
  return sections.value
    .map((s) => {
      const items = s.items.filter(
        (i) => (!q || i.label.toLowerCase().includes(q) || i.id.toLowerCase().includes(q) || i.group.toLowerCase().includes(q)) && (!kindFilter.value || s.key !== 'changed' || i.fields?.includes(kindFilter.value)),
      )
      const groups = new Map<string, typeof items>()
      for (const i of items) groups.set(i.group, [...(groups.get(i.group) ?? []), i])
      return { ...s, total: s.items.length, count: items.length, groups: [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)) }
    })
    .filter((s) => s.count > 0)
})
// Groups start open when the section is short or a search narrows it; otherwise folded.
const GROUP_OPEN_UNDER = 15
const openGroups = (s: { count: number }) => !!query.value.trim() || s.count < GROUP_OPEN_UNDER
// Picking a kind changes how tall the list is: keep the chip that was clicked where it was on screen.
async function pickKind(k: SubjectChange['field'] | '', e: MouseEvent): Promise<void> {
  const el = e.currentTarget as HTMLElement
  const before = el.getBoundingClientRect().top
  kindFilter.value = k
  await nextTick()
  window.scrollBy({ top: el.getBoundingClientRect().top - before, behavior: 'instant' })
}
const hrefOf = (kind: 'subject' | 'major', id: string) => link(`${kind === 'subject' ? 'subject' : 'majors'}/${id}`)
// A year with no comparison (a mistyped or old one) shows the index rather than an empty page.
const year = computed(() => (diff.value || !loaded.value ? props.year : ''))
const title = computed(() => (year.value ? t.value('changes.heading', { year: year.value }) : t.value('menu.changes')))
const exists = (kind: 'subject' | 'major', id: string) => (kind === 'subject' ? !!data.value.subjects[id] : data.value.components.some((c) => c.id === id))
</script>

<template>
  <InfoPage page="changes" :title="title" :refresh="loaded">
    <template v-if="!year">
      <!-- Only once a new Handbook year has been compared with the last; until then the page is just the update log. -->
      <GuideItem v-if="latest" id="changes-handbook" :title="t('changes.handbookTitle')">
        <p>
          <a :href="link(`changes/${latest.to}`)">{{ t('changes.heading', { year: latest.to }) }}</a>
        </p>
      </GuideItem>
      <GuideItem id="changes-site" :title="t('about.updatesTitle')">
        <!-- Versions only, no dates; the row scrolls sideways when it doesn't fit. -->
        <!-- Newest first, each version a dot on one thin vertical line; older versions open on request. -->
        <ol class="log">
          <li v-for="r in shownReleases" :key="r.version">
            <span class="log-version">v{{ r.version }}</span>
            <ul class="log-points">
              <li v-for="(p, i) in r.points" :key="i">
                <template v-for="(seg, k) in woven(p[locale], r.links?.[i]).segments" :key="k"><a v-if="seg.to" :href="link(seg.to)">{{ seg.text }}</a><template v-else>{{ seg.text }}</template></template>
                <span v-if="woven(p[locale], r.links?.[i]).rest.length" class="log-links">
                  <a v-for="to in woven(p[locale], r.links?.[i]).rest" :key="to" :href="link(to)">{{ t(MENU_NAMES.get(to)!) }}</a>
                </span>
              </li>
            </ul>
          </li>
        </ol>
        <button v-if="!allVersions && SITE_RELEASES.length > FIRST_SHOWN" type="button" class="log-more" @click="allVersions = true">{{ t('changes.olderVersions') }}</button>
      </GuideItem>
    </template>
    <template v-else-if="diff">
      <section class="summary surface">
        <p class="summary-text">{{ summary }}</p>
        <p class="note">{{ t('changes.lede', { from: diff.from }) }}</p>
      </section>
      <div class="finder surface">
        <input v-model="query" type="search" class="finder-input" :placeholder="t('changes.search')" :aria-label="t('changes.search')" />
      </div>
      <p v-if="!shownSections.length" class="note">{{ t('changes.noMatch') }}</p>
      <GuideItem v-for="s in shownSections" :id="s.key" :key="s.key" :title="`${s.title} · ${s.count}`">
        <div v-if="s.key === 'changed' && kindCounts.length > 1" class="kinds" role="group">
          <button type="button" class="chip" :aria-pressed="!kindFilter" @click="pickKind('', $event)">{{ t('changes.all') }}</button>
          <button v-for="k in kindCounts" :key="k.k" type="button" class="chip" :aria-pressed="kindFilter === k.k" @click="pickKind(kindFilter === k.k ? '' : k.k, $event)">
            {{ t(`changes.kind.${k.k}`) }} <b>{{ k.n }}</b>
          </button>
        </div>
        <details v-for="[g, items] in s.groups" :key="g" class="group" :open="openGroups(s)">
          <summary><span class="group-name">{{ g || s.title }}</span> <span class="group-n">{{ items.length }}</span></summary>
          <ul class="list">
            <li v-for="i in items" :key="i.kind + i.id">
              <a v-if="exists(i.kind, i.id)" :href="hrefOf(i.kind, i.id)">{{ i.label }}</a>
              <span v-else>{{ i.label }}</span>
              <span v-if="i.details.length" class="detail">{{ i.details.join(' ') }}</span>
            </li>
          </ul>
        </details>
      </GuideItem>
      <p class="note"><a :href="link('guide/enrolling/')">{{ t('seo.enrolTitle') }}</a></p>
    </template>
    <p v-else-if="loaded" class="foot"><a :href="link('')">{{ t('seo.made') }}</a></p>
  </InfoPage>
</template>

<style scoped>
.finder {
  position: sticky;
  top: 64px;
  z-index: 2;
  display: grid;
  gap: 10px;
  padding: 12px;
  border-radius: var(--radius);
}

.finder-input {
  width: 100%;
  min-height: var(--control-h);
  padding: 0 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--glass-fill);
  color: var(--ink);
  font: inherit;
}

.finder-input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 4px var(--accent-soft);
}

.kinds {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.kinds {
  margin-bottom: 12px;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--glass-fill);
  color: var(--ink-soft);
  font: inherit;
  font-size: var(--fs-meta);
  text-decoration: none;
  cursor: pointer;
}

.chip b {
  color: var(--ink-faint);
  font-weight: var(--fw-semibold);
  font-variant-numeric: tabular-nums;
}

.chip[aria-pressed='true'] {
  border-color: var(--accent);
  background: var(--accent-fill);
  color: var(--accent-fill-ink);
}

.chip[aria-pressed='true'] b {
  color: inherit;
}

.group {
  border-top: 1px solid var(--divider);
}

.group summary {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  cursor: pointer;
  font-weight: var(--fw-semibold);
}

.group-n {
  color: var(--ink-faint);
  font-size: var(--fs-meta);
  font-variant-numeric: tabular-nums;
}

.log-links {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin-left: 8px;
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
}

.log {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

.log > li {
  position: relative;
  display: grid;
  grid-template-columns: minmax(4.5em, max-content) minmax(0, 1fr);
  gap: 4px 20px;
  padding: 0 0 18px 28px;
}

.log > li:last-child {
  padding-bottom: 0;
}

.log > li::before {
  content: '';
  position: absolute;
  top: 0.45em;
  left: 0;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--divider);
}

.log > li:first-child::before {
  background: var(--accent-fill);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent-fill) 16%, transparent);
}

.log > li:not(:last-child)::after {
  content: '';
  position: absolute;
  top: calc(0.45em + 18px);
  bottom: 4px;
  left: 5px;
  width: 2px;
  background: var(--divider);
}

.log-version {
  font-weight: var(--fw-semibold);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.log-points {
  display: grid;
  gap: 4px;
  margin: 0;
  padding-left: 1.1em;
  line-height: 1.55;
}

.log-more {
  justify-self: start;
  margin-top: 12px;
  padding: 0;
  color: var(--accent);
  font: inherit;
  font-size: var(--fs-small);
  background: none;
  border: 0;
  cursor: pointer;
}

.log-more:hover {
  text-decoration: underline;
}

@media (max-width: 480px) {
  .log > li {
    grid-template-columns: minmax(0, 1fr);
  }
}

.summary {
  display: grid;
  gap: 8px;
  padding: 24px 32px;
}

.summary-text {
  font-size: 1.0625rem;
  font-weight: var(--fw-semibold);
}

.list {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding-left: 20px;
}

.detail {
  display: block;
  font-size: var(--fs-small);
  color: var(--ink-soft);
}

@media (max-width: 640px) {
  .summary {
    padding: 18px 14px;
    border-radius: 18px;
  }
}
</style>
