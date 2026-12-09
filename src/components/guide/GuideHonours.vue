<script setup lang="ts">
import { ExternalLink } from 'lucide-vue-next'
import { HONOURS_STREAMS, HONOURS_TABLE } from '@/content/honours'
import { useI18n } from '@/i18n'
import { link } from '@/composables/useView'
import { URLS } from '@/utils/guideLinks'
import HonoursNote from '@/components/profile/HonoursNote.vue'
import GuideCallout from './GuideCallout.vue'
import TermText from './TermText.vue'

// The majors whose pages carry their Honours stream's own rule.
const streamMajors = Object.entries(HONOURS_STREAMS).map(([id, s]) => ({ id, title: s.title }))

/**
 * The bachelor's guide topic on Honours, as the questions students ask, in order: what it is,
 * whether their degree has it and what it needs (one table), when to apply and what to prepare,
 * cost, and on to a PhD. Facts from the 2027 Handbook entry pages and the University's Science
 * Honours and graduate research scholarship pages (read 2026-12-04); no admission chances.
 */
const { t } = useI18n()
</script>

<template>
  <div class="hon">
    <section class="part">
      <h3>{{ t('honours.qWhat') }}</h3>
      <p class="lead"><TermText :text="t('honours.what')" /></p>
      <p><TermText :text="t('honours.whatLeads')" /></p>
    </section>

    <section class="part">
      <h3>{{ t('honours.qWhich') }}</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">{{ t('honours.colDegree') }}</th>
              <th scope="col" class="num">{{ t('honours.colWam') }}</th>
              <th scope="col" class="num">{{ t('honours.colRecent') }}</th>
              <th scope="col">{{ t('honours.colExtra') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in HONOURS_TABLE" :key="r.degree">
              <th scope="row">{{ r.degree }}</th>
              <td class="num" :data-label="t('honours.colWam')">{{ r.minWam }}</td>
              <td class="num" :class="{ none: !r.withinYears }" :data-label="t('honours.colRecent')">{{ r.withinYears ? t('honours.within', { n: r.withinYears }) : '—' }}</td>
              <td class="extra" :class="{ none: !r.extra }" :data-label="t('honours.colExtra')">{{ r.extra ? t(`honours.extra.${r.extra}`) : '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <ul class="plain small">
        <li>{{ t('honours.major') }}
          {{ t('honours.streamsOn') }}
          <span v-for="(m, i) in streamMajors" :key="m.id"><template v-if="i">, </template><a :href="link(`majors/${m.id}`)">{{ m.title }}</a></span>
        </li>
        <li>{{ t('honours.notPromise') }}</li>
        <li>{{ t('honours.overseas') }}</li>
        <li>{{ t('honours.medsci') }}</li>
      </ul>
    </section>

    <section class="part">
      <h3>{{ t('honours.qApply') }}</h3>
      <ol class="steps">
        <li><TermText :text="t('honours.step1')" /></li>
        <li><TermText :text="t('honours.step2')" /></li>
        <li><TermText :text="t('honours.step3')" /></li>
      </ol>
      <p class="small">{{ t('honours.artsDates') }}</p>
    </section>

    <section class="part">
      <h3>{{ t('honours.qCost') }}</h3>
      <p><TermText :text="t('honours.cost')" /></p>
    </section>

    <section class="part">
      <h3>{{ t('honours.qPhd') }}</h3>
      <p><TermText :text="t('honours.phd')" /></p>
      <p><TermText :text="t('honours.phdArts')" /> {{ t('honours.researchMasters') }}</p>
      <p>{{ t('honours.mastersThesis') }}</p>
    </section>

    <GuideCallout>
      <HonoursNote :guide="false" />
      <p><a :href="URLS.SCI_HONOURS" target="_blank" rel="noopener">{{ t('honours.sciLink') }}<ExternalLink :size="13" aria-hidden="true" /></a></p>
      <p><a :href="URLS.GR_SCHOLARSHIPS" target="_blank" rel="noopener">{{ t('honours.scholarLink') }}<ExternalLink :size="13" aria-hidden="true" /></a></p>
      <p><a :href="link('careers/psychologist/')">{{ t('honours.psychLink') }}</a></p>
    </GuideCallout>
  </div>
</template>

<style scoped>
.hon {
  display: grid;
  gap: var(--space-5);
}

.part {
  display: grid;
  gap: var(--space-2);
}

.part h3 {
  margin: 0;
  font-size: var(--fs-h3);
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.part p {
  margin: 0;
}

.lead {
  font-size: var(--fs-body);
  color: var(--ink);
}

.table-wrap {
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--fs-small);
}

th,
td {
  padding: 8px 12px;
  text-align: start;
  vertical-align: top;
  border-bottom: 1px solid var(--divider);
}

tbody tr:last-child > * {
  border-bottom: 0;
}

thead th {
  font-size: var(--fs-meta);
  font-weight: var(--fw-semibold);
  color: var(--ink-faint);
  background: var(--glass-fill);
}

tbody th {
  font-weight: var(--fw-semibold);
  color: var(--ink);
  white-space: nowrap;
}

.num {
  text-align: center;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.extra {
  color: var(--ink-soft);
}

.small {
  font-size: var(--fs-small);
  color: var(--ink-soft);
}

/* Phones: each degree as a small block, labels beside the values, nothing scrolls sideways. */
@media (max-width: 520px) {
  thead {
    display: none;
  }

  table,
  tbody,
  tr,
  th,
  td {
    display: block;
  }

  tr {
    padding: 8px 12px;
    border-bottom: 1px solid var(--divider);
  }

  tbody tr:last-child {
    border-bottom: 0;
  }

  th,
  td {
    padding: 2px 0;
    border: 0;
    white-space: normal;
  }

  td.num {
    text-align: start;
  }

  td::before {
    content: attr(data-label);
    margin-inline-end: 0.6em;
    color: var(--ink-faint);
  }

  td.none {
    display: none;
  }
}

.steps {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding-inline-start: 1.4em;
}

.steps li::marker {
  font-weight: var(--fw-semibold);
  color: var(--accent);
}
</style>
