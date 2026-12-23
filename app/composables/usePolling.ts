/** Repeats `request` while the page is visible and `enabled`, waiting for each response before the next. */
export function usePolling<T> (request: () => Promise<T>, interval = 2000, enabled: () => boolean = () => true) {
  const data = shallowRef<T | null>(null)
  const error = shallowRef<unknown>(null)
  let generation = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  async function poll () {
    clearTimeout(timer)
    const current = ++generation
    try {
      const result = await request()
      if (current !== generation) {return}
      data.value = result
      error.value = null
    } catch (error_) {
      if (current !== generation) {return}
      error.value = error_
    }
    timer = setTimeout(poll, interval)
  }

  function stop () {
    generation++
    clearTimeout(timer)
  }

  function onVisibilityChange () {
    if (document.hidden || !enabled()) {stop()}
    else {poll()}
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', onVisibilityChange)
    onVisibilityChange()
  })
  watch(enabled, onVisibilityChange)
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange)
    stop()
  })

  return { data, error, refresh: poll }
}
