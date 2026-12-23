import { Loading } from '../../components/Loading'

/** Giữ sẵn chỗ cho một phần của trang chủ đang chờ dữ liệu, để dữ liệu về không đẩy phần đang xem đi. */
export const SectionWait = () => (
  <section className="screen grid min-h-[60svh] place-items-center">
    <Loading />
  </section>
)
