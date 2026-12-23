import MarkdownIt from 'markdown-it'

// Messages can quote untrusted text. Without HTML and images, rendering them runs no code and loads nothing.
const markdown = new MarkdownIt({ html: false, breaks: true, linkify: true }).disable('image')
markdown.linkify.set({ fuzzyLink: false, fuzzyEmail: false })

/** Vuetify classes, as the rendered HTML cannot contain components. */
const CLASSES: Record<string, string> = {
  paragraph_open: 'mb-3',
  bullet_list_open: 'ps-6 mb-3',
  ordered_list_open: 'ps-6 mb-3',
  list_item_open: 'mb-1',
  blockquote_open: 'border-s-lg ps-4 mb-3 text-medium-emphasis',
  hr: 'v-divider my-4',
  code_inline: 'v-code',
  link_open: 'text-info text-decoration-underline',
}
const HEADING_CLASSES: Record<string, string> = { h1: 'text-headline-small', h2: 'text-title-large' }

markdown.core.ruler.push('vuetify_classes', ({ tokens }) => {
  for (const token of tokens.flatMap(token => [token, ...token.children ?? []])) {
    const classes = token.type === 'heading_open'
      ? `${HEADING_CLASSES[token.tag] ?? 'text-title-medium'} font-weight-bold mt-5 mb-2`
      : CLASSES[token.type]
    if (classes) {token.attrSet('class', classes)}
  }
})

const { rules } = markdown.renderer

rules.fence = rules.code_block = (tokens, index) =>
  `<pre class="v-code d-block overflow-x-auto pa-3 mb-3"><code>${markdown.utils.escapeHtml(tokens[index]!.content)}</code></pre>`

rules.link_open = (tokens, index, options, _env, self) => {
  const token = tokens[index]!
  const href = String(token.attrGet('href') ?? '')
  if (/^https?:\/\//i.test(href)) {
    token.attrSet('target', '_blank')
    token.attrSet('rel', 'noopener noreferrer')
  } else {
    // Agents link to local files, which the browser cannot open from here.
    token.attrs = [['title', markdown.normalizeLinkText(href)], ['class', 'text-decoration-underline']]
  }
  return self.renderToken(tokens, index, options)
}

// Wide tables scroll by themselves instead of widening the page.
rules.table_open = () => 
  '<div class="v-table v-table--density-compact v-table--gridlines-all bg-transparent border mb-3"><div class="v-table__wrapper"><table>'
rules.table_close = () => '</table></div></div>'

/** Renders Markdown to HTML that is safe to insert into the page. */
export const renderMarkdown = (text: string): string => markdown.render(text)
