/** Hàng tab của khung quản trị cuộn ngang: đưa tab đang mở vào tầm nhìn. */
export function revealActiveTab() {
  // Không trả giá trị của scrollIntoView: trình duyệt mới trả Promise, useEffect sẽ tưởng là hàm dọn dẹp.
  document.querySelector('.area-tabs [aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
