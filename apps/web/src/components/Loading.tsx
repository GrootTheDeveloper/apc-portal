const HOPPERS = [
  { file: 'cho_lua', width: 148 },
  { file: 'cho_nang', width: 133 },
  { file: 'cho_song', width: 132 },
]

/** Ba linh vật nhảy lần lượt lúc chờ tải (index.html dùng cùng hình lúc mới mở web). Chờ một nhịp mới hiện để mạng nhanh thì không nháy. */
export function Loading() {
  return (
    <div className="loading">
      <span role="status" className="sr-only">
        đang tải
      </span>
      <span aria-hidden className="hoppers">
        {HOPPERS.map(({ file, width }) => (
          <img key={file} src={`/assets/mascot/${file}.webp`} width={width} height={176} alt="" />
        ))}
      </span>
    </div>
  )
}
