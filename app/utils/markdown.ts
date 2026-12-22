import MarkdownIt from 'markdown-it'

// Messages can quote untrusted text. Without HTML and images, rendering them runs no code and loads nothing.
const markdown = new MarkdownIt({ html: false, breaks: true, linkify: true }).disable('image')
markdown.linkify.set({ fuzzyLink: false, fuzzyEmail: false })

const { rules } = markdown.renderer

rules.link_open = (tokens, index, options, _env, self) => {
  const token = tokens[index]!
  const href = String(token.attrGet('href') ?? '')
  if (/^https?:\/\//i.test(href)) {
    token.attrSet('target', '_blank')
    token.attrSet('rel', 'noopener noreferrer')
  } else {
    // Agents link to local files, which the browser cannot open from here.
    token.attrs = [['title', markdown.normalizeLinkText(href)]]
  }
  return self.renderToken(tokens, index, options)
}

// Wide tables scroll by themselves instead of widening the page.
rules.table_open = () => '<div class="table"><table>'
rules.table_close = () => '</table></div>'

/** Renders Markdown to HTML that is safe to insert into the page. */
export const renderMarkdown = (text: string): string => markdown.render(text)
