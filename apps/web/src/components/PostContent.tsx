import type { ReactNode } from 'react'

import { uploadedImage } from '../lib/image'
import { headingId, type Inline, parsePost, type PostBlock } from '../lib/postText'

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

type Picture = Extract<PostBlock, { type: 'image' }>

const Picture = ({ image }: { image: Picture }) => (
  <figure>
    <img {...uploadedImage(`/api/public/files/${image.fileId}`, '(min-width: 820px) 780px, 100vw')} alt={image.caption} width={780} height={520} loading="lazy" />
    {image.caption && <figcaption>{image.caption}</figcaption>}
  </figure>
)

/** Các ảnh đứng liền nhau gom thành một lưới. */
const grouped = (blocks: PostBlock[]) =>
  blocks.reduce<(PostBlock | Picture[])[]>((all, block) => {
    const last = all.at(-1)
    if (block.type !== 'image') return [...all, block]
    return Array.isArray(last) ? [...all.slice(0, -1), [...last, block]] : [...all, [block]]
  }, [])

/** Nội dung bài viết, thông báo nội bộ (ký hiệu: lib/postText.ts). Chữ nghiêng trong tiêu đề hiện màu đỏ. */
export function PostContent({ content }: { content: string }) {
  let headings = 0
  return (
    <div className="post-content">
      {grouped(parsePost(content)).map((block, index) => {
        if (Array.isArray(block)) {
          if (block.length === 1) return <Picture key={index} image={block[0]!} />
          return (
            <div key={index} className="post-photos">
              {block.map((image) => (
                <Picture key={image.fileId} image={image} />
              ))}
            </div>
          )
        }
        switch (block.type) {
          case 'heading':
            return (
              <h2 key={index} id={headingId(headings++)}>
                {inline(block.children)}
              </h2>
            )
          case 'text':
            return <p key={index}>{inline(block.children)}</p>
          case 'quote':
            return <blockquote key={index}>{inline(block.children)}</blockquote>
          case 'image':
            return null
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
