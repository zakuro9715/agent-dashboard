/** The agent shown in the page, kept in the URL as `?agent=kind:id`. */
export function useSelectedAgent () {
  const route = useRoute()
  const router = useRouter()

  const selectedKey = computed(() => {
    const value = route.query.agent
    return typeof value === 'string' && value.includes(':') ? value : null
  })

  function select (key: string) {
    router.replace({ query: { ...route.query, agent: key } })
  }

  return { selectedKey, select }
}
