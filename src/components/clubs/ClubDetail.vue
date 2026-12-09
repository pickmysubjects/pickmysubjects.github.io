<script setup lang="ts">
import { latestCourse } from '@/engine'
import { computed } from 'vue'
import DetailHero from '@/components/browse/DetailHero.vue'
import SubjectSection from '@/components/subject/SubjectSection.vue'
import GuideToc from '@/components/guide/GuideToc.vue'
import { CLUBS, CLUBS_CHECKED } from '@/content/clubs'
import { clubSubjects, similarClubs } from '@/engine/clubs'
import { lastList, link } from '@/composables/useView'
import { useDataset } from '@/composables/useDataset'
import { CLUB_LINKS, useClubInfo } from '@/composables/useClubInfo'
import { useI18n } from '@/i18n'

/**
 * One UMSU club: its UMSU category, the way to join (on UMSU's own page), what it's about in the
 * interests students pick, subjects on the same thing, and clubs like it.
 */
const props = defineProps<{ slug: string }>()
const { t, locale } = useI18n()
const { data } = useDataset()

const club = computed(() => CLUBS.find((c) => c.slug === props.slug))
const subjects = computed(() => (club.value ? clubSubjects(club.value, data.value) : []))
const similar = computed(() => (club.value ? similarClubs(club.value, CLUBS) : []))
const degree = computed(() => club.value?.courses?.map((c) => latestCourse(data.value, c)?.title ?? c).join(t.value('listSep')))
const checked = computed(() => new Date(`${CLUBS_CHECKED}T12:00:00`).toLocaleDateString(locale.value, { year: 'numeric', month: 'long', day: 'numeric' }))
const heroArt = () => import('@/components/browse/art/ArtMajor.vue')
// What it does and runs, in the reader's language; and where it posts (the same in every language).
const info = useClubInfo(locale)
const text = computed(() => info.value[props.slug])
const links = computed(() => {
  const l = CLUB_LINKS[props.slug] ?? {}
  return (['website', 'instagram', 'facebook'] as const).filter((k) => l[k]).map((k) => ({ key: k, href: l[k]! }))
})

// The page's sections in order, for "On this page" (as on a career's page).
const tocArt = () => import('@/components/browse/art/MiniMajor.vue')
const sections = computed(() =>
  [
    { id: 'k-does', title: t.value('clubsPage.does'), show: !!text.value?.activities.length },
    { id: 'k-draws', title: t.value('clubsPage.draws'), show: !!text.value?.draws.length },
    { id: 'k-follow', title: t.value('clubsPage.follow'), show: links.value.length > 0 },
    { id: 'k-about', title: t.value('clubsPage.about'), show: !!club.value?.topics.length },
    { id: 'k-subjects', title: t.value('clubsPage.subjects'), show: subjects.value.length > 0 },
    { id: 'k-similar', title: t.value('clubsPage.similar'), show: similar.value.length > 0 },
  ]
    .filter((x) => x.show)
    .map(({ id, title }) => ({ id, title, sub: false })),
)
</script>

<template>
  <div v-if="club" class="detail">
    <DetailHero :back="{ href: link(lastList('clubs')), label: t('clubsPage.back') }" :eyebrow="t(`clubsPage.cat.${club.category}`)" :title="club.name" :art="heroArt">
      <p v-if="text?.summary" class="hero-summary">{{ text.summary }}</p>
      <p v-if="degree" class="hero-line">{{ t('clubsPage.degreeSociety', { degree }) }}</p>
      <div class="hero-actions">
        <a class="button button-accent" :href="club.url" target="_blank" rel="noopener">{{ t('clubsPage.join') }}</a>
      </div>
      <p class="hero-note">{{ t('clubsPage.joinNote') }}</p>
    </DetailHero>

    <div class="article" :class="{ 'no-toc': sections.length < 2 }">
      <div v-if="sections.length >= 2" class="article-toc">
        <GuideToc :items="sections" :art="tocArt" />
      </div>
      <div class="body">
      <SubjectSection v-if="text?.activities.length" id="k-does" :title="t('clubsPage.does')">
        <ul class="plain">
          <li v-for="(a, i) in text.activities" :key="i">{{ a }}</li>
        </ul>
      </SubjectSection>

      <SubjectSection v-if="text?.draws.length" id="k-draws" :title="t('clubsPage.draws')">
        <ul class="plain">
          <li v-for="(a, i) in text.draws" :key="i">{{ a }}</li>
        </ul>
      </SubjectSection>

      <SubjectSection v-if="links.length" id="k-follow" :title="t('clubsPage.follow')">
        <p class="follow">
          <a v-for="l in links" :key="l.key" class="button button-quiet" :href="l.href" target="_blank" rel="noopener">{{ t(`clubsPage.link.${l.key}`) }}</a>
        </p>
      </SubjectSection>

      <SubjectSection v-if="club.topics.length" id="k-about" :title="t('clubsPage.about')">
        <ul class="chips">
          <li v-for="x in club.topics" :key="x" class="chip">{{ t(`topic.${x}`) }}</li>
        </ul>
      </SubjectSection>

      <SubjectSection v-if="subjects.length" id="k-subjects" :title="t('clubsPage.subjects')" :short="t('clubsPage.subjectsHint')">
        <ul class="links">
          <li v-for="c in subjects" :key="c">
            <a :href="link(`subject/${c}`)"><span class="code">{{ c }}</span> {{ data.subjects[c]?.title }}</a>
          </li>
        </ul>
      </SubjectSection>

      <SubjectSection v-if="similar.length" id="k-similar" :title="t('clubsPage.similar')">
        <ul class="links">
          <li v-for="c in similar" :key="c.slug">
            <a :href="link(`clubs/${c.slug}`)">{{ c.name }}</a>
          </li>
        </ul>
      </SubjectSection>

      <p class="foot">{{ t('clubsPage.checked', { date: checked }) }}</p>
      </div>
    </div>
  </div>

  <div v-else class="detail">
    <DetailHero :back="{ href: link(lastList('clubs')), label: t('clubsPage.back') }" :title="t('clubsPage.notFound')" :art="heroArt" />
  </div>
</template>

<style scoped>
.detail {
  --card-fill: var(--peek-fill);

  display: grid;
  gap: 24px;
  min-width: 0;
}

/* The career page's layout: "On this page" beside the sections, once there are two or more. */
.article {
  display: grid;
  grid-template-columns: 232px minmax(0, 1fr);
  gap: 48px;
  align-items: start;
}

.article.no-toc {
  grid-template-columns: minmax(0, 1fr);
}

.article-toc {
  align-self: stretch;
}

.body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24px;
  min-width: 0;
}

@media (max-width: 960px) {
  .article {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }
}

@media (max-width: 640px) {
  .detail,
  .body {
    gap: 14px;
  }
}

.hero-summary {
  margin: 0 0 6px;
  max-width: 60ch;
  font-size: 1.0625rem;
  line-height: 1.5;
}

.hero-line {
  margin: 0;
  color: var(--ink-soft);
}

.plain {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.plain li {
  position: relative;
  padding-left: 20px;
}

.plain li::before {
  content: '';
  position: absolute;
  top: 0.65em;
  left: 4px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent-fill);
  opacity: 0.75;
}

.follow {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}

.hero-note {
  margin: 8px 0 0;
  font-size: var(--fs-small);
  color: var(--ink-soft);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.chips .chip {
  color: var(--ink);
}

.links {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.links a {
  display: block;
  padding: 8px 0;
  border-bottom: 1px solid var(--line);
  color: var(--ink);
  text-decoration: none;
}

.links li:last-child a {
  border-bottom: 0;
}

.links a:hover {
  color: var(--accent);
}

.code {
  font-family: var(--font-code);
  font-size: 0.8125rem;
  color: var(--accent);
}

.foot {
  width: fit-content;
  max-width: 100%;
  margin: 0;
  padding: 10px 16px;
  font-size: var(--fs-small);
  color: var(--ink-soft);
  border: 1px solid var(--card-edge);
  border-radius: 999px;
  background: var(--glass-shine), var(--card-fill);
}
</style>
