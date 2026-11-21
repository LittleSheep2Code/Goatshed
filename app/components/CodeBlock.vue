<template>
  <div class="mockup-code w-full text-base leading-relaxed" :class="containerClass">
    <div v-if="html" v-html="html" />
    <pre v-else class="shiki"><code>{{ code }}</code></pre>
  </div>
</template>

<script setup lang="ts">
interface Props {
  code?: string;
  html?: string;
  containerClass?: string;
}

withDefaults(defineProps<Props>(), {
  code: "",
  html: "",
  containerClass: "",
});
</script>

<style scoped>
.mockup-code :deep(pre) {
  padding-left: 1.25rem;
}

.mockup-code :deep(pre):before {
  margin-right: 0;
}
</style>
