import { safeHttpUrl } from '../lib/content'
import { useApi } from './useApi'

/** Địa chỉ fanpage CLB; chưa tải xong hoặc chưa khai báo thì trả undefined và <FanpageLink> dẫn sang trang giới thiệu. */
export function useFanpage(): string | undefined {
  return safeHttpUrl(useApi<{ fanpage: string }>('/public/about').data?.fanpage)
}
