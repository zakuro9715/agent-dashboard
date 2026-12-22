import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderMarkdown } from '../app/utils/markdown.ts'

test('renderMarkdown formats text and keeps line breaks', () => {
  const html = renderMarkdown('## Title\n\na **b** `c`\nd\n\n| x |\n|---|\n| y |')
  for (const part of ['<h2>Title</h2>', '<strong>b</strong>', '<code>c</code><br>', '<div class="table"><table>', '<td>y</td>']) {
    assert.ok(html.includes(part), part)
  }
})

test('renderMarkdown never emits active content', () => {
  const html = renderMarkdown([
    '<img src=x onerror=alert(1)>', '<script>alert(1)</script>', '![i](https://evil.example/?q=1)',
    '[j](javascript:alert(1))', '[d](data:text/html,x)', '[q](https://a.example/"onclick="x)',
  ].join('\n\n'))
  assert.doesNotMatch(html, /<(?:img|script)/)
  assert.doesNotMatch(html, /href="(?!https?:)/)
  assert.doesNotMatch(html, /"\s*onclick=/)
})

test('renderMarkdown only links to web pages', () => {
  assert.match(renderMarkdown('https://a.example/b'), /<a href="https:\/\/a\.example\/b" target="_blank" rel="noopener noreferrer">/)
  assert.match(renderMarkdown('[f](/home/u/a.ts:3)'), /<a title="\/home\/u\/a\.ts:3">f<\/a>/)
  assert.match(renderMarkdown('[f](/a%FF%ZZ)'), />f<\/a>/)
  assert.doesNotMatch(renderMarkdown('see config.md'), /<a/)
})
