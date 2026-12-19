<script setup lang="ts">
// 房间里改自己的昵称；保存成功后由父组件关闭，失败时错误显示在弹窗里。
defineProps<{ busy: boolean; pending: boolean; connected: boolean; error: string }>()
const emit = defineEmits<{ close: []; submit: [] }>()
const name = defineModel<string>({ required: true })
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <section class="modal confirm-modal" role="dialog" aria-modal="true" aria-labelledby="rename-title">
      <h2 id="rename-title">修改昵称</h2>
      <p>同桌球友会马上看到新昵称，已结束的历史局保留原来的名字。</p>
      <form class="rename-form" @submit.prevent="emit('submit')">
        <label class="field">新昵称<input v-model="name" maxlength="12" required placeholder="12 个字以内" autocomplete="nickname" :disabled="busy || pending" /></label>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div class="confirm-actions"><button class="secondary" type="button" @click="emit('close')">取消</button><button class="primary" type="submit" :disabled="busy || pending || !connected || !name.trim()">{{ busy ? '正在保存…' : '保存' }}</button></div>
      </form>
    </section>
  </div>
</template>
