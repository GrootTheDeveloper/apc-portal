import { yearLabel } from './clubYear'

// Lời mặc định của các trang sửa được ở quản trị, theo khóa `<mục>.<ô>` của `apps/api/src/modules/website/pages.ts`. Database chỉ
// giữ những ô khác lời ở đây.

export type SitePageKey = 'home' | 'about' | 'join'
export type PageContent = { hidden: string[]; text: Record<string, string> }
export type SiteSettings = {
  place: string
  /** trống thì mọi nút UMTOJ tự ẩn */
  umtojUrl: string
  logo: string
  shareTitle: string
  shareText: string
  shareImage: string
  indexable: boolean
}
export type Site = { pages: Record<SitePageKey, PageContent>; settings: SiteSettings }

export const SITE_PATHS: Record<SitePageKey, string> = { home: '/', about: '/about', join: '/recruitment' }

const EMPTY: PageContent = { hidden: [], text: {} }

/** Dùng khi chưa tải xong hoặc tải lỗi: web khách không bao giờ trống vì phần này. */
export const DEFAULT_SITE: Site = {
  pages: { home: EMPTY, about: EMPTY, join: EMPTY },
  settings: { place: 'Tòa nhà Sáng tạo, UMT', umtojUrl: 'https://sot.umtoj.edu.vn', logo: '', shareTitle: 'APC, CLB Lập trình Ứng dụng UMT', shareText: 'CLB lập trình tại UMT, tụi mình học code bằng cách làm dự án. Sinh viên UMT năm nào cũng vào được.', shareImage: '', indexable: true },
}

/** Chỗ web tự điền trong lời: ngày đóng đợt ở dải đợt tuyển, câu hẹn ngày báo kết quả ở câu hỏi hay gặp. */
export const CLOSES_ON = '{ngày đóng đợt}'
export const RESULTS_BY = '{hẹn báo kết quả}'
export const fill = (text: string, token: string, value: string) => text.replaceAll(token, value).replace(/ {2,}/g, ' ').trim()

export const SITE_TEXT: Record<SitePageKey, Record<string, string>> = {
  home: {
    'hero.image': '/assets/home/photos/hero.jpg',
    'hero.alt': 'Tranh 3D: ba linh vật APC ráp một chiếc tên lửa lúc chập tối, Lửa vặn ốc trên thang, Sóng đẩy cánh đuôi, Nắng ngồi nhìn lên với chiếc laptop',
    'hero.eyebrow': 'xin chào, tụi mình là APC',
    'hero.title': 'Từ ý tưởng',
    'hero.mark': 'đến sản phẩm thật.',
    'hero.text': 'Tụi mình là CLB Lập trình Ứng dụng của Khoa Công nghệ UMT. Ở đây, tụi mình học lập trình bằng cách làm dự án như hệ thống chấm bài UMTOJ hay website cho UMT TechGen.',
    'banner.text': `Tụi mình đang nhận đơn vào APC tới ${CLOSES_ON}`,
    'values.title': 'Logo APC',
    'values.mark': 'có gì?',
    'values.text': 'Ngọn lửa là chữ A, ghép thêm vệt vàng thì thành chữ P, còn con sóng là chữ C.',
    'values.a': '',
    'values.p': '',
    'values.c': '',
    'activities.title': 'Vào APC,',
    'activities.mark': 'bạn làm gì?',
    'activities.text': 'Trong một học kỳ, bạn sẽ đi qua bốn việc dưới đây.',
    'activities.title1': 'Code tại workshop',
    'activities.text1': 'Buổi nào bạn cũng mở máy làm bài ngay tại chỗ, từ buổi nền tảng cho người mới đến tech talk và workshop chuyên đề.',
    'activities.title2': 'Luyện bài trên UMTOJ',
    'activities.text2': 'UMTOJ là hệ thống chấm tự động do tụi mình tự dựng. Bạn có thể lên đó giải bài, thi contest và xem bảng xếp hạng.',
    'activities.title3': 'Code dự án nhóm',
    'activities.text3': 'Bạn sẽ cùng nhóm làm website và công cụ cho sinh viên. Cả nhóm dùng Git và đọc code của nhau.',
    'activities.title4': 'Đưa cho người khác dùng',
    'activities.text4': 'Làm xong tụi mình đưa vào dùng luôn, như UMTOJ, APC Portal hay trang UMT TechGen.',
    'faces.title': 'Mọi người',
    'faces.mark': 'ở APC',
    'events.title': 'Sắp diễn ra',
    'events.mark': 'ở APC',
    'judge.title': 'Thử chấm',
    'judge.mark': 'một bài.',
    'judge.text': 'Bạn thử đoán xem đoạn code bên cạnh in ra gì nhé. Muốn giải bài đầy đủ thì bạn ghé UMTOJ, hệ thống chấm tự động của APC.',
    'projects.title': 'Dự án',
    'projects.mark': 'tụi mình làm',
    'projects.text': 'Hiện tụi mình có UMTOJ chấm bài cho sinh viên UMT, còn APC Portal chính là trang bạn đang xem.',
    'news.title': 'Tin mới',
    'news.mark': 'từ APC',
    'news.text': 'Tụi mình đăng thông báo và bài viết ở đây.',
    'join.title': 'Vào APC',
    'join.mark': 'với tụi mình.',
    'join.text': 'Bạn chưa biết code vẫn nộp đơn được, chỉ cần mỗi tuần rảnh một buổi sinh hoạt.',
  },
  about: {
    'hero.title': 'Tụi mình',
    'hero.mark': 'là APC.',
    'hero.image': '/assets/home/photos/techtalk.jpg',
    'hero.alt': 'Tranh 3D: linh vật Lửa cầm micro kể chuyện trên sân khấu, Nắng và Sóng đứng dưới lắng nghe',
    'values.title1': 'Học qua dự án',
    'values.text1': 'Bạn vào một nhóm dự án và nhận một phần việc để làm.',
    'values.title2': 'Có người kèm',
    'values.text2': 'Mỗi tuần tụi mình gặp nhau một buổi, có anh chị khóa trước kèm bạn.',
    'values.title3': 'Người mới vẫn học được',
    'values.text3': 'Bạn chưa viết dòng code nào vẫn vào được, tụi mình có buổi riêng cho người mới.',
    'departments.title': 'Mỗi ban',
    'departments.mark': 'làm gì?',
    'year.title': 'Một năm',
    'year.mark': 'ở APC',
    'year.month1': 'Th10',
    'year.title1': 'Đón tân sinh viên',
    'year.text1': 'Ngày hội CLB, rồi mở đợt tuyển',
    'year.month2': 'Th1',
    'year.title2': 'Hội xuân',
    'year.text2': 'Đoán kết quả đoạn code để nhận lì xì',
    'year.month3': 'Th2',
    'year.title3': 'Vào nhóm dự án',
    'year.text3': 'Mỗi bạn vào một nhóm, nhận một phần việc',
    'year.month4': 'Th4',
    'year.title4': 'APC Contest 2',
    'year.text4': 'Sơ loại online, chung kết tại trường',
    'year.month5': 'Th7',
    'year.title5': 'Demo Day',
    'year.text5': 'Các nhóm giới thiệu sản phẩm với mọi người',
    'contact.title': 'Nhắn cho',
    'contact.mark': 'tụi mình',
  },
  join: {
    'hero.title': 'Vào APC',
    'hero.mark': 'với tụi mình.',
    'reasons.title': 'Vào APC',
    'reasons.mark': 'bạn được làm gì?',
    'reasons.title1': 'Làm dự án',
    'reasons.text1': 'Bạn sẽ cùng nhóm làm các dự án như UMTOJ, hệ thống chấm bài sinh viên UMT đang dùng.',
    'reasons.title2': 'Đứng lớp, tổ chức sự kiện',
    'reasons.text2': 'Bạn có thể đứng lớp workshop, lo cuộc thi hay Ngày hội CLB. Lần đầu làm sẽ có người trong ban kèm.',
    'reasons.title3': 'Có người kèm',
    'reasons.text3': 'Mỗi tuần tụi mình sinh hoạt một buổi, có anh chị khóa trước hướng dẫn bạn.',
    'needs.title': 'Chưa biết code',
    'needs.mark': 'vẫn nộp được.',
    'needs.text': 'Bạn chỉ cần:',
    'needs.need1': 'Đang học ở UMT',
    'needs.need2': 'Rảnh mỗi tuần một buổi để sinh hoạt',
    'needs.need3': 'Muốn học lập trình, truyền thông hoặc tổ chức sự kiện',
    'departments.title': 'Bạn hợp',
    'departments.mark': 'ban nào?',
    'faq.title': 'Những câu',
    'faq.mark': 'bạn hay hỏi',
    'faq.ask1': 'Mình chưa biết code có vào được không?',
    'faq.answer1': 'Được chứ, tuần nào cũng có buổi dành cho người mới. Nếu vào Ban Truyền thông hay Ban Sự kiện thì bạn không cần biết code.',
    'faq.ask2': 'Nộp đơn rồi bao lâu có tin?',
    'faq.answer2': `Đọc đơn xong, tụi mình sẽ nhắn Zalo để hẹn lịch phỏng vấn với bạn. ${RESULTS_BY}`,
    'faq.ask3': 'Buổi phỏng vấn sẽ hỏi gì?',
    'faq.answer3': 'Buổi nói chuyện khoảng 15 tới 30 phút. Tụi mình hỏi bạn muốn học gì, sáu tháng tới muốn làm được gì và lịch rảnh ra sao. Không có câu đố nào đâu.',
    'faq.ask4': 'Năm mấy cũng nộp được không?',
    'faq.answer4': 'Được nhé, miễn bạn sắp xếp đi sinh hoạt đều.',
    'faq.ask5': 'Nộp rồi muốn rút thì sao?',
    'faq.answer5': 'Bạn vào mục Xem lại đơn, vé rồi chọn Rút đơn. Nếu muốn xóa luôn thông tin đã gửi thì bạn nhắn fanpage để tụi mình xóa giúp.',
    'apply.title': 'Nộp đơn chỉ',
    'apply.mark': 'mất 3 phút.',
    'apply.text': 'Nộp xong bạn sẽ nhận một mã đơn. Bạn chụp màn hình lại để sau này xem đơn nhé.',
  },
}

/** Câu hỏi hay gặp còn đủ cả câu hỏi lẫn trả lời; ô để trống nghĩa là không hiện. */
export function faqOf(text: (key: string) => string) {
  return Array.from({ length: 8 }, (_, index) => ({ ask: text(`faq.ask${index + 1}`), answer: text(`faq.answer${index + 1}`) })).filter((item) => item.ask && item.answer)
}

type SectionNote = {
  /** chữ nhỏ dưới tên mục ở cột bên trái */
  note?: string
  /** câu giải thích ở cột sửa */
  help?: string
  /** nơi thật sự sửa nội dung của mục */
  source?: { label: string; to: string }
}

const FEATURED = { label: 'Chọn nội dung nổi bật', to: '/admin/organization/featured-content' }
const ROUND = { label: 'Mở đợt tuyển', to: '/admin/recruitment' }

/** Mục nào web tự lấy từ chỗ khác thì trang sửa chỉ đường tới đúng chỗ đó. */
export const SECTION_NOTES: Record<SitePageKey, Record<string, SectionNote>> = {
  home: {
    banner: { note: 'tự hiện khi mở đợt', help: 'Dải này sẽ tự hiện khi mở đợt và tự tắt khi đóng đợt. Nếu muốn ẩn, bạn bấm biểu tượng con mắt trong danh sách.', source: ROUND },
    faces: { note: 'lấy từ tab Gương mặt', help: 'Ảnh và tên được lấy từ những bạn đã đồng ý hiện ở tab Gương mặt.', source: { label: 'Mở Gương mặt', to: '/admin/website/faces' } },
    events: { note: 'tự lấy', help: 'Trang chủ tự lấy ba buổi công khai sắp tới, hoặc những buổi bạn đã chọn làm nổi bật.', source: FEATURED },
    projects: { note: 'tự lấy', help: 'Trang chủ hiện ba dự án đứng đầu trong danh sách Dự án. Bạn đổi thứ tự ở đó là trang chủ đổi theo.', source: { label: 'Mở Dự án', to: '/admin/content/projects' } },
    news: { note: 'tự lấy', help: 'Trang chủ tự lấy ba bài mới nhất, hoặc những bài bạn đã chọn làm nổi bật.', source: FEATURED },
    join: { note: 'tự đổi theo đợt', help: 'Nút và ngày nhận đơn tự đổi theo đợt tuyển đang mở.', source: ROUND },
  },
  about: {
    departments: { note: 'lấy từ mục Ban', help: 'Tên ban, lời giới thiệu và số bạn được lấy từ mục Ban. Khi bạn sửa ở đó, trang web sẽ tự cập nhật theo.', source: { label: 'Mở mục Ban', to: '/admin/organization/departments' } },
    contact: { note: 'lấy từ Thiết lập', help: 'Fanpage, email và văn phòng được lấy từ Thiết lập. Khi bạn sửa ở đó, trang web sẽ tự cập nhật theo.', source: { label: 'Mở Thiết lập', to: '/admin/website/settings' } },
    hero: { help: 'Câu giới thiệu và năm bắt đầu lấy từ Thiết lập, số thành viên và số ban thì web tự đếm.', source: { label: 'Mở Thiết lập', to: '/admin/website/settings' } },
  },
  join: {
    hero: { help: 'Ngày nhận đơn và nút bấm tự đổi theo đợt tuyển.', source: ROUND },
    steps: { note: 'lấy từ đợt tuyển', source: ROUND },
    departments: { note: 'lấy từ mục Ban', help: 'Tên ban và lời giới thiệu được lấy từ mục Ban, chỉ hiện những ban nhận người ở đợt này.', source: { label: 'Mở mục Ban', to: '/admin/organization/departments' } },
    apply: { note: 'tự đổi khi hết đợt', help: 'Lời ở đây hiện khi đang nhận đơn. Hết đợt thì mục này tự đổi sang lời hẹn đợt sau.', source: ROUND },
  },
}

/** Câu giải thích của mục Bốn mốc, kèm năm của đợt đang mở nếu có. */
export const stepsHelp = (year: number | null | undefined) => `Ngày và tên các mốc được lấy từ đợt tuyển${year ? ` ${yearLabel(year)}` : ''}. Khi bạn sửa ở đó, trang web sẽ tự cập nhật theo.`

/** Gợi ý ngay dưới tên ô, cho những ô có chỗ web tự điền. */
export const FIELD_HINTS: Readonly<Record<string, string>> = {
  'banner.text': `Chỗ ${CLOSES_ON} sẽ thành ngày đóng đợt. Phần "còn 9 ngày" sẽ tự nối vào cuối câu và tự động cập nhật mỗi ngày.`,
  'faq.answer2': `Chỗ ${RESULTS_BY} sẽ thành câu "Kết quả sẽ có chậm nhất vào ngày 02/01." khi đợt có ngày báo kết quả.`,
}
