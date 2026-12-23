<script setup lang="ts">
const show = useTimeout(300)
</script>

<template>
  <main id="content" class="fixed inset-0 z-10 grid place-items-center px-4" tabindex="-1">
    <div class="w-full max-w-xs" role="status">
      <SketchFrame
        v-if="show" :radius="22" :strokeWidth="3" class="pop-in p-6 flex flex-col items-center gap-4">
        <img src="/favicon.svg" alt="" class="size-14 -rotate-6 motion-safe:animate-bounce">
        <p class="font-display font-bold text-2xl text-center">
          {{ $t('join.loading') }}
        </p>
      </SketchFrame>
    </div>
  </main>
</template>
