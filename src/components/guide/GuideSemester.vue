<script setup lang="ts">
import { useI18n } from '@/i18n'
import { link } from '@/composables/useView'
import GuideItem from './GuideItem.vue'
import TermText from './TermText.vue'
import NextDate from './NextDate.vue'
import GuideCallout from './GuideCallout.vue'
import GuideLinks from './GuideLinks.vue'
import GuideSee from './GuideSee.vue'
import { URLS } from '@/utils/guideLinks'

// The "semester" category of the basics guide (see utils/guideSections).
const { t } = useI18n()
</script>

<template>
  <!-- O-Week: https://students.unimelb.edu.au/new-students/melbourne-orientation (checked 2026-11-19).
       Due dates on Canvas: the systems page (svc-canvas). Census, hurdles and special consideration are
       explained further down this page; this topic only points to them. -->
  <GuideItem id="first-week" :title="t('guide.weekTitle')" :short="t('guide.weekShort')">
    <ul class="plain">
      <li><TermText :text="t('guide.weekOrient')" /></li>
      <li><TermText :text="t('guide.weekCanvas')" /></li>
      <li><TermText :text="t('guide.weekClasses')" /></li>
      <li><TermText :text="t('guide.weekCensus')" /></li>
    </ul>
    <NextDate :kinds="['orientation', 'census']" />
    <div class="week-see">
      <GuideSee to="timetable" />
      <GuideSee to="drop" />
      <GuideSee to="hurdles" />
      <GuideSee to="special-consideration" />
    </div>
    <GuideCallout>
      <p>{{ t('guide.weekSem') }}</p>
      <p class="week-actions"><a class="button button-accent" :href="link('this-semester/')">{{ t('sem.title') }}</a></p>
      <p class="note">{{ t('guide.weekApp') }} <a class="app-link" :href="link('about/#get-app')">{{ t('guide.weekAppLink') }}</a></p>
    </GuideCallout>
    <GuideLinks :links="[{ href: URLS.ORIENTATION, label: t('guide.weekOrientLink') }]" />
  </GuideItem>
  <GuideItem id="special-consideration" :title="t('guide.specTitle')" :short="t('guide.specShort')">
    <GuideCallout kind="pull"><TermText :text="t('guide.specWhen')" /></GuideCallout>
    <ul class="plain">
      <li><TermText :text="t('guide.specOne')" /></li>
      <li><TermText :text="t('guide.specDocs')" /></li>
      <li><TermText :text="t('guide.specOutcomes')" /></li>
    </ul>
    <p class="note"><TermText :text="t('guide.specNot')" /></p>
    <GuideLinks
      :links="[
        { href: URLS.SPEC_APPLY, label: t('guide.specLink') },
        { href: URLS.SPEC_OUT, label: t('guide.specOutLink') },
        { href: URLS.SPEC_DOCS, label: t('guide.specDocLink') },
      ]"
    />
  </GuideItem>

  <GuideItem id="hurdles" :title="t('guide.hurdleTitle')" :short="t('guide.hurdleShort')">
    <p><TermText :text="t('guide.hurdleText')" /></p>
    <GuideCallout>
      <p><TermText :text="t('guide.hurdleTip')" /></p>
      <p><a :href="link('tools/final/')">{{ t('guide.hurdleCalc') }}</a></p>
      <p><a :href="link('this-semester/')">{{ t('guide.semTargetLink') }}</a></p>
    </GuideCallout>
    <GuideLinks :links="[{ href: URLS.ASSESS_POLICY, label: t('guide.policyLink') }]" />
  </GuideItem>

  <GuideItem id="late" :title="t('guide.lateTitle')" :short="t('guide.lateShort')">
    <p><TermText :text="t('guide.lateText')" /></p>
    <GuideLinks :links="[{ href: URLS.ASSESS_POLICY, label: t('guide.policyLink') }]" />
  </GuideItem>

  <GuideItem id="integrity" :title="t('guide.integrityTitle')" :short="t('guide.integrityShort')">
    <p><TermText :text="t('guide.integrityAi')" /></p>
    <ul class="plain">
      <li><TermText :text="t('guide.integrityPlag')" /></li>
      <li><TermText :text="t('guide.integrityOther')" /></li>
      <li><TermText :text="t('guide.integrityContract')" /></li>
    </ul>
    <GuideCallout kind="warn"><TermText :text="t('guide.integrityScam')" /></GuideCallout>
    <p><TermText :text="t('guide.integrityProcess')" /></p>
    <GuideLinks
      :links="[
        { href: URLS.INTEGRITY, label: t('guide.integrityLink') },
        { href: URLS.INTEGRITY_BREACHES, label: t('guide.integrityBreachLink') },
      ]"
    />
  </GuideItem>

  <GuideItem id="exams" :title="t('guide.examsTitle')" :short="t('guide.examsShort')">
    <ul class="plain">
      <li><TermText :text="t('guide.examsTimetable')" /></li>
      <li><TermText :text="t('guide.examsResults')" /></li>
      <li><TermText :text="t('guide.examsReview')" /></li>
    </ul>
    <p><a :href="link('tools/revision/')">{{ t('guide.examsPlan') }}</a></p>
    <GuideCallout kind="warn"><TermText :text="t('guide.examsMelbourne')" /></GuideCallout>
    <NextDate :kinds="['swotvac', 'exams', 'results']" />
    <GuideLinks
      :links="[
        { href: URLS.EXAM_DATES, label: t('guide.examDatesLink') },
        { href: URLS.EXAM_TT, label: t('guide.examTtLink') },
        { href: URLS.RESULTS, label: t('guide.resultsLink') },
        { href: URLS.ASSESS_POLICY, label: t('guide.policyLink') },
      ]"
    />
  </GuideItem>

  <GuideItem id="drop" :title="t('guide.dropTitle')" :short="t('guide.dropShort')">
    <ol class="timeline">
      <li class="tl-good"><TermText :text="t('guide.dropBefore')" /></li>
      <li class="tl-warn"><TermText :text="t('guide.dropWd')" /></li>
      <li class="tl-bad"><TermText :text="t('guide.dropFail')" /></li>
    </ol>
    <NextDate :kinds="['census', 'withdraw']" />
    <p><TermText :text="t('guide.dropLate')" /></p>
    <div class="who">
      <p class="who-card"><TermText :text="t('guide.dropLocal')" /></p>
      <p class="who-card"><TermText :text="t('guide.dropIntl')" /></p>
    </div>
    <p class="note"><TermText :text="t('guide.dropWhere')" /></p>
    <GuideLinks :links="[{ href: URLS.ENROL_POLICY, label: t('guide.enrolPolicyLink') }]" />
  </GuideItem>

  <GuideItem id="fail" :title="t('guide.failTitle')" :short="t('guide.failShort')">
    <ul class="plain">
      <li><TermText :text="t('guide.failPoints')" /></li>
      <li><TermText :text="t('guide.failRepeat')" /></li>
      <li><TermText :text="t('guide.failProgress')" /></li>
      <li><TermText :text="t('guide.failSupp')" /></li>
      <li><TermText :text="t('guide.failSpecial')" /></li>
    </ul>
    <GuideCallout kind="warn"><TermText :text="t('guide.failIntl')" /></GuideCallout>
    <GuideLinks :links="[{ href: URLS.FAILING, label: t('guide.failLink') }]" />
  </GuideItem>
</template>

<style scoped>
.week-see {
  display: grid;
  gap: 8px;
  margin: 16px 0 0;
}

.app-link {
  font-weight: var(--fw-semibold);
  color: var(--accent);
  text-decoration: none;
}

.app-link:hover {
  text-decoration: underline;
}

.week-actions {
  margin: 12px 0 0;
}
</style>
