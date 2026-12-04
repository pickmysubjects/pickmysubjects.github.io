<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { useDataset } from '@/composables/useDataset'
import { useFinalCalc } from '@/composables/useFinalCalc'
import { useProfile } from '@/composables/useProfile'
import { link } from '@/composables/useView'
import { finalNeeds, partsFromRows } from '@/engine/finalCalc'
import { exactWam } from '@/engine/recommend'
import { termTarget, type RecordWam, type TermSubject } from '@/engine/semesterTarget'
import { useI18n } from '@/i18n'
import { localTitle } from '@/i18n/localized'

/**
 * This semester's subjects against a target WAM: the same percentage needed on everything still
 * to come in each (mostly the exams), each subject's final mark with it, and the semester and
 * overall WAM. Marks so far come from the final calculator; a subject with none counts as nothing
 * done yet. Pass/fail subjects don't count, as in WAM. A calculation, not a forecast.
 */
const props = defineProps<{ codes: string[] }>()
const { t, locale } = useI18n()
/** A failed hurdle's result as it counts in WAM (NH, shown as 49). */
const NH_MARK = 49
const { data } = useDataset()
const { profile, setTargetWam } = useProfile()
const calc = useFinalCalc()

const subjects = computed<TermSubject[]>(() =>
  props.codes.flatMap((code) => {
    const s = data.value.subjects[code]
    if (!s || s.passFail) return []
    const rows = calc.value[code]?.rows
    const r = rows ? finalNeeds(partsFromRows(rows)) : null
    // Nothing typed yet: the whole subject is still to come.
    if (!r) return [{ code, points: s.points, earned: 0, left: 100 }]
    // A hurdle already failed: NH, which counts as 49 in WAM whatever the rest brings.
    if (r.hurdlesMissed.length) return [{ code, points: s.points, earned: Math.min(r.earned, NH_MARK), left: 0 }]
    return [{ code, points: s.points, earned: r.earned, left: Math.max(0, r.best - r.earned) }]
  }),
)
const typed = computed(() => subjects.value.filter((s) => s.left < 100).length)

// The record before this semester: marked subjects not in it, for the overall WAM.
const record = computed<RecordWam | undefined>(() => {
  const before = profile.value.results.filter((r) => !props.codes.includes(r.code))
  const wam = exactWam(before, data.value)
  if (wam === null) return undefined
  const points = before.reduce((a, r) => (r.mark !== undefined && !data.value.subjects[r.code]?.passFail ? a + (data.value.subjects[r.code]?.points ?? 12.5) : a), 0)
  return points > 0 ? { wam, points } : undefined
})
const aim = shallowRef<'term' | 'overall'>('overall')
const target = computed({
  get: () => profile.value.targetWam ?? 75,
  set: (v: number) => setTargetWam(Number.isFinite(v) ? v : undefined),
})
const result = computed(() => termTarget(subjects.value, target.value, aim.value === 'overall' ? record.value : undefined))
const titleOf = (code: string) => {
  const s = data.value.subjects[code]
  return s ? localTitle(s, locale.value) || s.title : code
}
</script>

<template>
  <div v-if="subjects.length" class="st">
    <div class="st-inputs">
      <label class="st-target">
        <span>{{ t('semTarget.target') }}</span>
        <input v-model.number="target" type="number" min="50" max="100" step="1" inputmode="numeric" />
      </label>
      <div v-if="record" class="seg" role="radiogroup" :aria-label="t('semTarget.aim')">
        <button type="button" role="radio" :aria-checked="aim === 'overall'" @click="aim = 'overall'">{{ t('semTarget.overall') }}</button>
        <button type="button" role="radio" :aria-checked="aim === 'term'" @click="aim = 'term'">{{ t('semTarget.term') }}</button>
      </div>
    </div>

    <p v-if="result" class="st-answer" :class="result.status">
      <template v-if="result.status === 'possible'">{{ t('semTarget.needed', { n: result.needed ?? 0 }) }}</template>
      <template v-else-if="result.status === 'secured'">{{ t('semTarget.secured') }}</template>
      <template v-else>{{ t('semTarget.impossible', { best: result.best }) }}</template>
    </p>

    <table v-if="result" class="st-table">
      <thead>
        <tr>
          <th scope="col">{{ t('semTarget.colSubject') }}</th>
          <th scope="col" class="num">{{ t('semTarget.colSoFar') }}</th>
          <th scope="col" class="num">{{ t('semTarget.colLeft') }}</th>
          <th scope="col" class="num">{{ t('semTarget.colFinal') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(s, i) in subjects" :key="s.code">
          <th scope="row"><a :href="link(`tools/final/?subject=${s.code}`)">{{ s.code }}</a> <span class="st-title">{{ titleOf(s.code) }}</span></th>
          <td class="num">{{ s.earned }}</td>
          <td class="num">{{ s.left }}%</td>
          <td class="num strong">{{ result.finals[i]?.mark }}</td>
        </tr>
      </tbody>
    </table>

    <p v-if="result" class="st-wams">
      {{ t('semTarget.termWam', { wam: result.termWam }) }}<template v-if="result.overallWam !== null"> · {{ t('semTarget.overallWam', { wam: result.overallWam }) }}</template>
    </p>
    <p class="st-note">{{ typed ? t('semTarget.note') : t('semTarget.noneTyped') }}</p>
  </div>
</template>

<style scoped>
.st {
  display: grid;
  gap: var(--space-3);
}

.st-inputs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}

.st-target {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: var(--fw-semibold);
}

.st-target input {
  width: 5.5em;
  min-height: var(--control-h-sm);
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--glass-fill);
  color: var(--ink);
  font: inherit;
  font-variant-numeric: tabular-nums;
}

.seg {
  display: inline-flex;
  gap: 4px;
  padding: 3px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
}

.seg button {
  min-height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: var(--ink-soft);
  font: inherit;
  font-size: var(--fs-meta);
  cursor: pointer;
}

.seg button[aria-checked='true'] {
  background: var(--accent-fill);
  color: var(--accent-fill-ink);
}

.st-answer {
  margin: 0;
  font-size: var(--fs-h3);
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.st-answer.impossible {
  color: var(--bad);
}

.st-answer.secured {
  color: var(--good);
}

.st-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-small);
}

.st-table th,
.st-table td {
  padding: 6px 8px;
  text-align: start;
  border-bottom: 1px solid var(--divider);
}

.st-table thead th {
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--ink-faint);
}

.st-title {
  color: var(--ink-soft);
  font-weight: var(--fw-regular);
}

.num {
  text-align: end !important;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.strong {
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.st-wams {
  margin: 0;
  font-weight: var(--fw-semibold);
  font-variant-numeric: tabular-nums;
}

.st-note {
  margin: 0;
  font-size: var(--fs-meta);
  color: var(--ink-soft);
}
</style>
