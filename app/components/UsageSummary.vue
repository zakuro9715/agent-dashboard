<template>
  <v-menu v-if="data?.length" :close-on-content-click="false" location="bottom end">
    <template #activator="{ props: activator }">
      <v-btn
        v-bind="activator"
        :aria-label="t('usage')"
        class="summary"
        :title="t('usage')"
        variant="text"
      >
        <v-icon v-if="xs" :color="usageColor(worstLimit(summary.flatMap(({ limits }) => limits)).usedPercent)" icon="mdi-gauge" size="24" />

        <template v-else>
          <span v-for="{ kind, limits } in summary" :key="kind" class="agent">
            <v-icon :icon="AGENT_KINDS[kind].icon" :size="AGENT_KINDS[kind].iconSize" />

            <span
              v-for="{ windowMinutes, usedPercent } in smAndDown ? [worstLimit(limits)] : byWindow(limits)"
              :key="windowMinutes"
              class="window"
            >
              <span class="line">
                <span v-if="!smAndDown" class="secondary">{{ windowName(windowMinutes, 'short') }}</span>
                <span :class="colorClass(usedPercent)">{{ Math.round(usedPercent) }}%</span>
              </span>

              <v-progress-linear
                aria-hidden="true"
                :color="usageColor(usedPercent) ?? 'info'"
                height="3"
                :model-value="usedPercent"
                rounded
              />
            </span>
          </span>
        </template>
      </v-btn>
    </template>

    <v-card :title="t('usage')" width="340">
      <template v-for="{ kind, limits, updatedAt } in data" :key="kind">
        <v-divider />

        <v-card-text>
          <div class="line">
            <strong><v-icon :icon="AGENT_KINDS[kind].icon" size="14" start />{{ AGENT_KINDS[kind].label }}</strong>
            <small class="secondary">{{ t('updated', { time: formatTime(updatedAt) }) }}</small>
          </div>

          <section v-for="[group, members] in Map.groupBy(limits, limit => limit.group)" :key="group" class="group">
            <div v-if="group" class="secondary">{{ group }}</div>

            <div v-for="limit in members" :key="limit.windowMinutes" class="limit">
              <span>{{ windowName(limit.windowMinutes, 'long') }}</span>

              <v-progress-linear
                :aria-label="[AGENT_KINDS[kind].label, group, windowName(limit.windowMinutes, 'long')].filter(Boolean).join(' ')"
                :color="usageColor(limit.usedPercent) ?? 'info'"
                height="6"
                :model-value="limit.usedPercent"
                rounded
              />

              <strong class="percent" :class="colorClass(limit.usedPercent)">{{ Math.round(limit.usedPercent) }}%</strong>
              <small v-if="limit.resetsAt" class="reset secondary">{{ t('resets', { time: formatDate(limit.resetsAt) }) }}</small>
            </div>
          </section>
        </v-card-text>
      </template>
    </v-card>
  </v-menu>

  <v-divider v-if="data?.length" class="separator" inset vertical />
</template>

<script setup lang="ts">
  // The server reads new values every five minutes.
  const { data } = usePolling(() => $fetch<AgentUsage[]>('/api/usage'), 60_000)

  const { xs, smAndDown } = useDisplay()
  const { t, locale } = useI18n({ useScope: 'local' })

  const worstLimit = (limits: UsageLimit[]) => limits.toSorted((a, b) => b.usedPercent - a.usedPercent)[0]!

  /** What the app bar shows. Antigravity also has limits for other models, which are left to the details. */
  const summary = computed(() => (data.value ?? []).map(({ kind, limits }) => {
    const gemini = kind === 'agy' ? limits.filter(limit => limit.group?.startsWith('Gemini')) : []
    return { kind, limits: gemini.length > 0 ? gemini : limits }
  }))

  /** The most used limit of each window, as some tools have separate limits for groups of models. */
  function byWindow (limits: UsageLimit[]): UsageLimit[] {
    return [...Map.groupBy(limits, limit => limit.windowMinutes).values()].map(group => worstLimit(group))
  }

  function usageColor (percent: number): string | undefined {
    if (percent >= 90) {
      return 'error'
    }
    return percent >= 70 ? 'warning' : undefined
  }

  function colorClass (percent: number) {
    const color = usageColor(percent)
    return color && `text-${color}`
  }

  function windowName (minutes: number, style: 'short' | 'long'): string {
    return minutes === 7 * 24 * 60 ? t(`week.${style}`) : t(`hours.${style}`, { hours: Math.round(minutes / 60) })
  }

  const formatTime = (time: number) => new Date(time).toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })
  function formatDate (time: number) {
    return new Date(time).toLocaleString(locale.value, { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' })
  }
</script>

<style scoped>
.summary {
  padding-inline: 4px;
}

.summary :deep(.v-btn__content) {
  gap: 8px;
}

.separator {
  margin-inline: 4px 12px;
}

.agent {
  align-items: center;
  background: rgba(var(--v-theme-on-surface), 0.06);
  border-radius: 6px;
  display: flex;
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
  gap: 10px;
  letter-spacing: normal;
  line-height: 1.2;
  padding: 5px 10px;
}

.window {
  display: grid;
  gap: 3px;
  min-width: 48px;
}

.line {
  align-items: baseline;
  display: flex;
  gap: 6px;
  justify-content: space-between;
}

.secondary {
  opacity: var(--v-medium-emphasis-opacity);
}

.group {
  margin-block-start: 12px;
}

.limit {
  align-items: center;
  column-gap: 12px;
  display: grid;
  grid-template-columns: 4em 1fr 3em;
  margin-block-start: 6px;
}

.percent {
  text-align: end;
}

.reset {
  grid-column: 2 / -1;
}
</style>

<i18n lang="yaml">
ja:
  usage: 使用量
  updated: "{time} 時点"
  resets: "{time} にリセット"
  week:
    short: 週
    long: 週間
  hours:
    short: "{hours}h"
    long: "{hours} 時間"
en:
  usage: Usage
  updated: "as of {time}"
  resets: "Resets {time}"
  week:
    short: wk
    long: Week
  hours:
    short: "{hours}h"
    long: "{hours} hours"
</i18n>
