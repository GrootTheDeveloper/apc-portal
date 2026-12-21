/** Danh sách bài Bảng tin có phân trang, dùng ở Bảng tin, tab Bài viết của hồ sơ và trang ban. `query`: lọc thêm, ví dụ `authorId=…`. */
export function PostList({ query, emptyText }: { query?: string; emptyText?: string }) {
  return <p>{query ?? emptyText}</p>
}
