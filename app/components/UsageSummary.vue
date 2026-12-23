<template>
  <v-menu v-if="data?.length" :close-on-content-click="false" location="bottom end">
    <template #activator="{ props: activator }">
      <v-btn
        v-bind="activator"
        :aria-label="t('usage')"
        class="px-1"
        :title="t('usage')"
        variant="text"
      >
        <v-icon v-if="xs" :color="usageColor(summary.flatMap(({ limits }) => limits))" icon="mdi-gauge" size="24" />

        <div v-else class="d-flex ga-2">
          <v-chip
            v-for="{ kind, limits } in summary"
            :key="kind"
            :color="usageColor(limits)"
            :prepend-icon="AGENT_KINDS[kind].icon"
            size="small"
            :text="chipText(limits)"
          />
        </div>
      </v-btn>
    </template>

    <v-card :title="t('usage')" width="340">
      <v-list density="compact">
        <template v-for="{ kind, limits, updatedAt } in data" :key="kind">
          <v-divider />

          <v-list-subheader>
            <v-icon :icon="AGENT_KINDS[kind].icon" size="14" start />
            {{ AGENT_KINDS[kind].label }} · {{ t('updated', { time: formatTime(updatedAt) }) }}
          </v-list-subheader>

          <v-list-item
            v-for="limit in limits"
            :key="`${limit.group} ${limit.windowMinutes}`"
            :subtitle="limit.resetsAt && t('resets', { time: formatDate(limit.resetsAt) })"
            :title="limitName(limit)"
          >
            <v-progress-linear
              :aria-label="`${AGENT_KINDS[kind].label} ${limitName(limit)}`"
              :color="usageColor([limit]) ?? 'info'"
              :model-value="limit.usedPercent"
              rounded
            />

            <template #append>{{ Math.round(limit.usedPercent) }}%</template>
          </v-list-item>
        </template>
      </v-list>
    </v-card>
  </v-menu>

  <v-divider v-if="data?.length" class="mx-3" inset vertical />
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

  function usageColor (limits: UsageLimit[]): string | undefined {
    const { usedPercent } = worstLimit(limits)
    if (usedPercent >= 90) {
      return 'error'
    }
    return usedPercent >= 70 ? 'warning' : undefined
  }

  function windowName (minutes: number, style: 'short' | 'long'): string {
    return minutes === 7 * 24 * 60 ? t(`week.${style}`) : t(`hours.${style}`, { hours: Math.round(minutes / 60) })
  }

  function chipText (limits: UsageLimit[]): string {
    const percent = (limit: UsageLimit) => `${Math.round(limit.usedPercent)}%`
    return smAndDown.value
      ? percent(worstLimit(limits))
      : byWindow(limits).map(limit => `${windowName(limit.windowMinutes, 'short')} ${percent(limit)}`).join(' · ')
  }

  function limitName ({ group, windowMinutes }: UsageLimit) {
    return [windowName(windowMinutes, 'long'), group].filter(Boolean).join(' · ')
  }

  const formatTime = (time: number) => new Date(time).toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })
  function formatDate (time: number) {
    return new Date(time).toLocaleString(locale.value, { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' })
  }
</script>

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
