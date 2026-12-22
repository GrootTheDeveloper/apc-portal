import type { ReactNode } from 'react'

import { uploadedImage } from '../lib/image'
import { type Inline, parsePost } from '../lib/postText'

const inline = (nodes: readonly Inline[]): ReactNode =>
  nodes.map((node, index) => {
    if (typeof node === 'string') return node
    if ('href' in node)
      return (
        <a key={index} href={node.href} target="_blank" rel="noreferrer noopener">
          {inline(node.children)}
        </a>
      )
    const Tag = node.mark === 'bold' ? 'strong' : 'em'
    return <Tag key={index}>{inline(node.children)}</Tag>
  })

/** Nội dung bài viết, thông báo nội bộ (ký hiệu: lib/postText.ts). Chữ nghiêng trong tiêu đề hiện màu đỏ. */
export function PostContent({ content }: { content: string }) {
  return (
    <div className="post-content">
      {parsePost(content).map((block, index) => {
        switch (block.type) {
          case 'heading':
            return <h2 key={index}>{inline(block.children)}</h2>
          case 'text':
            return <p key={index}>{inline(block.children)}</p>
          case 'quote':
            return <blockquote key={index}>{inline(block.children)}</blockquote>
          case 'image':
            return (
              <figure key={index}>
                <img {...uploadedImage(`/api/public/files/${block.fileId}`, '(min-width: 820px) 780px, 100vw')} alt={block.caption} width={780} height={400} loading="lazy" />
                {block.caption && <figcaption>{block.caption}</figcaption>}
              </figure>
            )
          case 'steps':
            return (
              <ol key={index} className="post-steps">
                {block.items.map((item, step) => (
                  <li key={step}>
                    <span aria-hidden>{step + 1}</span>
                    <div>
                      <strong>{inline(item.title)}</strong>
                      {inline(item.text)}
                    </div>
                  </li>
                ))}
              </ol>
            )
          default: {
            const List = block.type === 'numbers' ? 'ol' : 'ul'
            return (
              <List key={index} {...(block.type === 'numbers' ? { start: block.start } : {})}>
                {block.items.map((item, row) => (
                  <li key={row}>{inline(item)}</li>
                ))}
              </List>
            )
          }
        }
      })}
    </div>
  )
}
