<script setup lang="ts">
import * as uiLocales from '@nuxt/ui/locale'

const { locale } = useI18n()

const uiLocale = computed(() => uiLocales[locale.value])

useHead({
  titleTemplate: title => title
    ? `${title} | SkizzOne`
    : 'SkizzOne',
  htmlAttrs: {
    lang: () => uiLocale.value.code,
    dir: () => uiLocale.value.dir,
  },
})

function skipToContent() {
  document.getElementById('content')?.focus()
}
</script>

<template>
  <UApp :locale="uiLocale" :tooltip="{ delayDuration: 300 }" :toaster="{ duration: 2000, position: 'bottom-right' }">
    <UButton
      to="#content" color="neutral" variant="outline" size="lg" :label="$t('header.skip')"
      class="fixed top-2 start-2 z-50 -translate-y-20 focus:translate-y-0" @click.prevent="skipToContent()" />
    <NuxtPage />
  </UApp>
</template>
