<script setup lang="ts">
import type { Settings } from '../utils/settings'

useHead({ title: '设置 · 追分' })
const { settings, update } = useSettings()
const router = useRouter()
// 以后新增的开关加在这里；分组按 section 显示。
const sections: { title: string; items: { key: keyof Settings; label: string; description: string }[] }[] = [
  {
    title: '声音',
    items: [
      { key: 'scoreVoice', label: '得分语音', description: '收分时播报得分类型。联机只在自己收分时播报，房间里也可以随时开关。' },
      { key: 'bgm', label: '背景音乐', description: '全站循环播放一首轻快的爵士乐，播报得分时自动调低。' },
    ],
  },
]
// 从站内页面进来就返回原页面（例如房间），直接打开设置页时回首页。
function back() {
  if (window.history.state?.back) router.back()
  else void navigateTo('/')
}
</script>

<template>
  <div class="app-shell">
    <header class="site-header"><NuxtLink class="brand" to="/"><span class="brand-ball" aria-hidden="true"><span>9</span></span>追分</NuxtLink><ThemeToggle /></header>
    <main class="room-page settings-page">
      <div class="room-toolbar"><button class="pill" type="button" @click="back"><span aria-hidden="true">‹</span>返回</button></div>
      <div class="history-hero"><h1>设置</h1><p>只保存在这台设备上。</p></div>
      <ClientOnly>
        <section v-for="section in sections" :key="section.title" class="settings-section">
          <h2>{{ section.title }}</h2>
          <ul>
            <li v-for="item in section.items" :key="item.key">
              <button class="setting-row" type="button" role="switch" :aria-checked="settings[item.key]" @click="update({ [item.key]: !settings[item.key] })">
                <span class="setting-text"><b>{{ item.label }}</b><small>{{ item.description }}</small></span>
                <span class="switch" :class="{ on: settings[item.key] }" aria-hidden="true"><span /></span>
              </button>
            </li>
          </ul>
        </section>
      </ClientOnly>
    </main>
  </div>
</template>

<style scoped>
.settings-page { max-width: 640px; }
.settings-section { margin-bottom: 24px; }
.settings-section h2 { margin: 0 0 8px 4px; color: var(--muted); font-size: 13px; font-weight: 600; }
.settings-section ul { margin: 0; padding: 0; list-style: none; border-radius: var(--r-l); background: var(--surface); overflow: hidden; }
.settings-section li + li { border-top: 1px solid var(--line); }
.setting-row { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 64px; padding: 14px 18px; border-radius: 0; background: none; color: inherit; text-align: left; cursor: pointer; }
.setting-row:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
.setting-text { flex: 1; display: grid; gap: 4px; }
.setting-text b { font-size: 16px; font-weight: 600; }
.setting-text small { color: var(--muted); font-size: 13px; line-height: 1.5; }
/* iOS 风格的开关。用普通元素画轨道和圆钮，不用 checkbox：苹果手机上表单控件自带的尺寸和对齐会让圆钮上方露出缝隙。
   关闭时轨道加一圈细边、圆钮固定为白色，夜间模式下也能看出是个开关。 */
.switch { position: relative; flex-shrink: 0; width: 51px; height: 31px; border-radius: 999px; background: var(--control-hover); box-shadow: inset 0 0 0 1px var(--line); transition: background .2s var(--ease); }
.switch > span { position: absolute; top: 2px; left: 2px; width: 27px; height: 27px; border-radius: 50%; background: #fff; box-shadow: var(--shadow-thumb); transition: transform .2s var(--ease); }
.switch.on { background: var(--primary); }
.switch.on > span { transform: translateX(20px); }
@media (prefers-reduced-motion: reduce) { .switch, .switch > span { transition: none; } }
</style>
