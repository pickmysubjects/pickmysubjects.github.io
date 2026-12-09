<script setup lang="ts">
import { useStudyLevel } from '@/composables/useStudyLevel'
import GuideMasters from './GuideMasters.vue'
import { computed } from 'vue'
import GuideItem from './GuideItem.vue'
import TermText from './TermText.vue'
import GuideLinks from './GuideLinks.vue'
import FirstYearPreview from './FirstYearPreview.vue'
import NewStudentChecklist from './NewStudentChecklist.vue'
import { ADMISSION_STEPS, ADMISSION_YEAR, ATAR_GUARANTEES_URL, ENGLISH_REQS_URL, GET_STARTED_URL, UNIMELB_VTAC_URL, VCE_PREREQS, VTAC_DATES_SOURCE, handbookEntryUrl } from '@/content/admissions'
import { KEY_DATES, KEY_DATES_SOURCE, melbourneToday } from '@/utils/keyDates'
import { link } from '@/composables/useView'
import { useI18n } from '@/i18n'

// The "new students" page of the basics guide: from ATAR results to the first day of semester.
const { t, locale } = useI18n()
const today = melbourneToday()

const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale.value, { weekday: 'short', day: 'numeric', month: 'long' })
const time = (hhmm: string) => new Date(`2000-01-01T${hhmm}:00`).toLocaleTimeString(locale.value, { hour: 'numeric', minute: '2-digit' })

// VTAC's dates, then the University's own: Orientation and the first day of Semester 1.
const ownDate = (kind: string) => KEY_DATES.find((d) => d.kind === kind && d.term === 'semester-1' && d.year === ADMISSION_YEAR)
const steps = computed(() => {
  const vtac = ADMISSION_STEPS.map((s) => ({
    id: s.id,
    when: s.end ? `${day(s.date)} – ${day(s.end)}` : `${day(s.date)}${s.time ? ` · ${time(s.time)}` : ''}`,
    past: (s.end ?? s.date) < today,
  }))
  const orientation = ownDate('orientation')
  const teaching = ownDate('teaching')
  return [
    ...vtac,
    { id: 'enrol', when: '', past: false },
    ...(orientation ? [{ id: 'orientation', when: `${day(orientation.start)} – ${day(orientation.end)}`, past: orientation.end < today }] : []),
    ...(teaching ? [{ id: 'teaching', when: day(teaching.start), past: teaching.start < today }] : []),
  ]
})
// The master's side leaves out the bachelor's-only topics (ATAR, first year, changing major).
const { isMaster } = useStudyLevel()
</script>

<template>
  <GuideItem v-if="isMaster" id="master-checklist" :title="t('guide.ns.checkMTitle')" :short="t('guide.ns.checkMShort')">
    <NewStudentChecklist master />
  </GuideItem>
  <GuideMasters v-if="isMaster" part="new-students" />
  <GuideItem v-if="!isMaster" id="new-checklist" :title="t('guide.ns.checkTitle')" :short="t('guide.ns.checkShort')">
    <NewStudentChecklist />
  </GuideItem>
  <GuideItem v-if="!isMaster" id="after-atar" :title="t('guide.ns.timelineTitle')" :short="t('guide.ns.timelineShort')">
    <ol class="steps">
      <li v-for="s in steps" :key="s.id" :class="{ past: s.past }">
        <strong>{{ t(`guide.ns.step.${s.id}`) }}</strong>
        <span v-if="s.when" class="when"> · {{ s.when }}</span>
        <br />
        <span class="note">{{ t(`guide.ns.stepText.${s.id}`) }}</span>
      </li>
    </ol>
    <GuideLinks
      :links="[
        { href: VTAC_DATES_SOURCE, label: t('guide.ns.vtacDates') },
        { href: KEY_DATES_SOURCE, label: t('guide.ns.uniDates') },
      ]"
    />
  </GuideItem>

  <GuideItem v-if="!isMaster" id="vce-prereqs" :title="t('guide.ns.preTitle')" :short="t('guide.ns.preShort')">
    <table class="pre">
      <thead>
        <tr>
          <th>{{ t('guide.ns.degree') }}</th>
          <th>{{ t('guide.ns.preCol') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in VCE_PREREQS" :key="r.code">
          <td><a :href="handbookEntryUrl(r.code)" target="_blank" rel="noopener">{{ r.degree }}</a></td>
          <td>{{ t(`guide.ns.pre.${r.key}`) }}</td>
        </tr>
      </tbody>
    </table>
    <p class="note">{{ t('guide.ns.preEnglish') }}</p>
    <p class="note">{{ t('guide.ns.preIntl') }}</p>
    <GuideLinks :links="[{ href: ENGLISH_REQS_URL, label: t('guide.ns.englishLink') }]" />
    <p>{{ t('guide.ns.preTry') }} <a :href="link('plan/')">{{ t('guide.ns.planIt') }}</a></p>
  </GuideItem>

  <GuideItem v-if="!isMaster" id="atar-offers" :title="t('guide.ns.offersTitle')" :short="t('guide.ns.offersShort')">
    <ul class="plain">
      <li><TermText :text="t('guide.ns.offerGuaranteed')" /></li>
      <li><TermText :text="t('guide.ns.offerLsr')" /></li>
      <li><TermText :text="t('guide.ns.offerChange')" /></li>
      <li><TermText :text="t('guide.ns.offerAccept')" /></li>
    </ul>
    <GuideLinks
      :links="[
        { href: ATAR_GUARANTEES_URL, label: t('guide.ns.atarLink') },
        { href: UNIMELB_VTAC_URL, label: t('guide.ns.vtacInfoLink') },
      ]"
    />
  </GuideItem>

  <GuideItem v-if="!isMaster" id="accept-enrol" :title="t('guide.ns.acceptTitle')" :short="t('guide.ns.acceptShort')">
    <ol class="plain-ol">
      <li><TermText :text="t('guide.ns.accept1')" /></li>
      <li><TermText :text="t('guide.ns.accept2')" /> <a :href="link('plan/')">{{ t('guide.ns.planIt') }}</a></li>
      <li><TermText :text="t('guide.ns.accept3')" /></li>
    </ol>
    <GuideLinks
      :links="[
        { href: GET_STARTED_URL.domestic, label: t('guide.ns.startDomestic') },
        { href: GET_STARTED_URL.international, label: t('guide.ns.startIntl') },
      ]"
    />
  </GuideItem>

  <GuideItem v-if="!isMaster" id="first-year" :title="t('guide.ns.firstYearTitle')" :short="t('guide.ns.firstYearShort')">
    <FirstYearPreview />
  </GuideItem>

  <GuideItem v-if="!isMaster" id="first-tips" :title="t('guide.ns.tipsTitle')" :short="t('guide.ns.tipsShort')">
    <ul class="plain">
      <li><TermText :text="t('guide.ns.tipBreadth')" /></li>
      <li><TermText :text="t('guide.ns.tipLoad')" /></li>
      <li><TermText :text="t('guide.ns.tipMajor')" /></li>
      <li><TermText :text="t('guide.ns.tipClubs')" /></li>
    </ul>
    <p class="actions">
      <a class="button button-quiet" :href="link('guide/basics/')">{{ t('guide.cat.basics.nav') }}</a>
      <a class="button button-quiet" :href="link('subjects/breadth/')">{{ t('tools.breadth') }}</a>
      <a class="button button-quiet" :href="link('majors/')">{{ t('browse.switchMajors') }}</a>
      <a class="button button-quiet" :href="link('clubs/')">{{ t('clubsPage.title') }}</a>
    </p>
  </GuideItem>
</template>

<style scoped>
.when {
  color: var(--accent);
  font-weight: 600;
}

/* A step already behind us stays readable, just quieter. */
.past {
  opacity: 0.55;
}

.pre {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-small);
}

.pre th,
.pre td {
  padding: 8px 10px 8px 0;
  text-align: start;
  vertical-align: top;
  border-bottom: 1px solid var(--line);
}

.pre td:first-child {
  white-space: nowrap;
}

.plain-ol {
  display: grid;
  gap: 8px;
  padding-inline-start: 20px;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 16px 0 0;
}
</style>
