<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { FEEDBACK_FORM } from '@/config'
import { SITE_RELEASES } from '@/content/updates'
import { usePersisted } from '@/composables/usePersisted'
import { isFormReady, submitGoogleForm } from '@/utils/googleForm'
import { useI18n } from '@/i18n'

/**
 * "How is this update?" under the release notes: one tap on a face sends the vote (topic
 * 'release', the version as the subject), then an optional line of comment. One vote per version
 * per browser, so each version's votes can be read on their own. Sends nothing about the student.
 */
const { t, locale } = useI18n()
const askable = isFormReady(FEEDBACK_FORM)
const FACES = [
  { score: 1, face: '😕', key: 'home.release.rateBad' },
  { score: 2, face: '🙂', key: 'home.release.rateOk' },
  { score: 3, face: '😍', key: 'home.release.rateGreat' },
] as const

// The version this browser last voted on, and how; a new version asks again.
const voted = usePersisted<{ version: string; score: number } | null>('sc:release-vote', null, (raw) =>
  raw && typeof raw === 'object' && typeof (raw as { version?: unknown }).version === 'string' ? (raw as { version: string; score: number }) : null,
)
// Votes are per feature release: a bug-fix version keeps showing (and counting) the notes it ships with.
const NOTES_VERSION = SITE_RELEASES[0]!.version
const mine = computed(() => (voted.value?.version === NOTES_VERSION ? voted.value.score : 0))
const comment = shallowRef('')
const commentSent = shallowRef(false)

function send(score: number, message: string): void {
  submitGoogleForm(FEEDBACK_FORM, { topic: 'release', rating: String(score), subject: NOTES_VERSION, message, contact: '', language: locale.value }).catch(() => {
    // A lost vote isn't worth bothering the student about.
  })
}
function vote(score: number): void {
  if (mine.value) return
  voted.value = { version: NOTES_VERSION, score }
  send(score, '')
}
function sendComment(): void {
  const text = comment.value.trim()
  if (!text || !mine.value) return
  send(mine.value, text.slice(0, 500))
  commentSent.value = true
}
</script>

<template>
  <div v-if="askable" class="vote">
    <template v-if="!mine">
      <p class="vote-q">{{ t('home.release.rateQ') }}</p>
      <div class="faces">
        <button v-for="f in FACES" :key="f.score" class="face" type="button" :aria-label="t(f.key)" :title="t(f.key)" @click="vote(f.score)">
          <span aria-hidden="true">{{ f.face }}</span>
        </button>
      </div>
    </template>
    <template v-else>
      <p class="vote-q">{{ t('home.release.rateThanks') }}</p>
      <form v-if="!commentSent" class="comment" @submit.prevent="sendComment">
        <input v-model="comment" class="comment-input" type="text" maxlength="500" :placeholder="t('home.release.rateComment')" :aria-label="t('home.release.rateComment')" />
        <button class="button button-quiet comment-send" type="submit" :disabled="!comment.trim()">{{ t('home.release.rateSend') }}</button>
      </form>
      <p v-else class="vote-done">{{ t('home.release.rateSent') }}</p>
    </template>
  </div>
</template>

<style scoped>
.vote {
  display: grid;
  gap: 8px;
  padding-top: 12px;
  margin-top: 4px;
  border-top: 1px solid var(--glass-edge);
}

.vote-q,
.vote-done {
  font-size: var(--fs-small);
  font-weight: 600;
}

.vote-done {
  font-weight: 400;
  color: var(--ink-soft);
}

.faces {
  display: flex;
  gap: 8px;
}

.face {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  font-size: 1.375rem;
  cursor: pointer;
  background: var(--glass-fill);
  border: 1px solid var(--glass-edge);
  border-radius: 999px;
  transition: transform 0.12s;
}

.face:hover {
  transform: scale(1.08);
}

.comment {
  display: flex;
  gap: 8px;
}

.comment-input {
  flex: 1;
  min-width: 0;
  min-height: 40px;
  padding: 0 12px;
  font: inherit;
  font-size: var(--fs-small);
  background: var(--glass-fill);
  border: 1px solid var(--glass-edge);
  border-radius: 12px;
}

.comment-send {
  flex: none;
}

@media (prefers-reduced-motion: reduce) {
  .face {
    transition: none;
  }
}
</style>
