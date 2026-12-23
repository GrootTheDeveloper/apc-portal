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
  settings: { place: 'Tòa nhà Sáng tạo, UMT', umtojUrl: 'https://sot.umtoj.edu.vn', logo: '', shareTitle: 'APC, CLB Lập trình Ứng dụng UMT', shareText: 'Học trực tiếp qua các dự án, sinh viên năm nào cũng có thể tham gia.', shareImage: '', indexable: true },
}

/** Chỗ web tự điền trong lời: ngày đóng đợt ở dải đợt tuyển, câu hẹn ngày báo kết quả ở câu hỏi hay gặp. */
export const CLOSES_ON = '{ngày đóng đợt}'
export const RESULTS_BY = '{hẹn báo kết quả}'
export const fill = (text: string, token: string, value: string) => text.replaceAll(token, value).replace(/ {2,}/g, ' ').trim()

export const SITE_TEXT: Record<SitePageKey, Record<string, string>> = {
  home: {
    'hero.image': '/assets/home/photos/hero.jpg',
    'hero.alt': 'Tranh 3D: ba linh vật APC là Lửa, Nắng và Sóng đứng trên ngọn đồi xanh giữa trời, Lửa giơ cúp vàng, phía sau là biểu tượng APC khổng lồ',
    'hero.eyebrow': 'xin chào, tụi mình là APC',
    'hero.title': 'Từ ý tưởng',
    'hero.mark': 'đến sản phẩm thật.',
    'hero.text': 'Ở APC, CLB Lập trình Ứng dụng Khoa Công nghệ UMT, tụi mình học trực tiếp qua dự án, từ việc tự vận hành hệ thống chấm bài UMTOJ đến làm website cho các sự kiện như UMT TechGen.',
    'banner.text': `Tụi mình đang nhận đơn vào APC tới ${CLOSES_ON}`,
    'values.title': 'Ba chữ,',
    'values.mark': 'ba tinh thần.',
    'values.text': 'Nếu nhìn kỹ logo APC, bạn sẽ thấy đủ ba chữ cái tên CLB. Đó cũng là ba điều tụi mình hay nhắc nhau giữ mỗi khi cùng làm sản phẩm.',
    'values.a': 'Khi có công nghệ mới, tụi mình nhanh chóng tìm hiểu, còn gặp bài toán khó thì linh hoạt tìm cách giải quyết.',
    'values.p': 'Sau mỗi dự án, tụi mình lại học tiếp để dự án sau làm tốt hơn.',
    'values.c': 'Tụi mình không ngại thử hướng đi khác, chỉ mong sản phẩm làm ra thật sự có ích cho mọi người.',
    'activities.title': 'Cùng học,',
    'activities.mark': 'cùng làm.',
    'activities.text': 'Dù bạn tham gia ở chặng nào, tụi mình cũng có người hướng dẫn để bạn bắt kịp. Mỗi học kỳ ở APC đều đi theo từng chặng rõ ràng.',
    'activities.title1': 'Code tại workshop',
    'activities.text1': 'Ở buổi nào bạn cũng mở máy thực hành ngay tại chỗ, từ các buổi hướng dẫn nền tảng cho người mới đến tech talk hay workshop chuyên đề.',
    'activities.title2': 'Luyện bài trên UMTOJ',
    'activities.text2': 'APC tự dựng hệ thống chấm tự động này. Bạn lên đó giải bài, thi contest rồi xem mình đang ở đâu trên bảng xếp hạng.',
    'activities.title3': 'Code dự án nhóm',
    'activities.text3': 'Bạn sẽ dùng Git và cùng đọc code của nhau như một nhóm làm việc thật, để làm website hay công cụ cho sinh viên.',
    'activities.title4': 'Làm xong, dùng thật',
    'activities.text4': 'Sản phẩm làm xong đều có người dùng. UMTOJ, APC Portal và các trang sự kiện như UMT TechGen là những ví dụ.',
    'faces.title': 'Những người',
    'faces.mark': 'làm nên APC.',
    'events.title': 'Sắp diễn ra',
    'events.mark': 'ở APC',
    'judge.title': 'Thử chấm',
    'judge.mark': 'một bài.',
    'judge.text': 'Bạn thử đoán kết quả của đoạn code bên cạnh trước nhé. Sau đó, bạn có thể ghé UMTOJ để giải bài thật trên hệ thống chấm tự động mà APC làm riêng cho sinh viên UMT.',
    'projects.title': 'Sản phẩm thật,',
    'projects.mark': 'người dùng thật.',
    'projects.text': 'Dự án nào cũng bắt đầu từ ý tưởng của một bạn trong CLB. Hiện tại, UMTOJ đang chấm bài cho sinh viên UMT, còn APC Portal hỗ trợ từ khâu nộp đơn đến giấy xác nhận.',
    'news.title': 'Tin mới',
    'news.mark': 'từ APC',
    'news.text': 'Tụi mình đặt những tin mới nhất ở trên cùng, từ thông báo của CLB đến bài viết chuyên môn hay chia sẻ của thành viên.',
    'join.title': 'Vào APC',
    'join.mark': 'với tụi mình.',
    'join.text': 'Bạn chưa biết code cũng không sao, quan trọng là bạn sắp xếp tham gia đều.',
  },
  about: {
    'hero.title': 'Tụi mình',
    'hero.mark': 'là APC.',
    'hero.image': '/assets/home/photos/techtalk.jpg',
    'hero.alt': 'Tranh 3D: linh vật Lửa cầm micro kể chuyện trên sân khấu, Nắng và Sóng đứng dưới lắng nghe',
    'values.title1': 'Học bằng cách làm',
    'values.text1': 'Khi tham gia, bạn sẽ cùng làm dự án thật và có công việc thật.',
    'values.title2': 'Có người kèm',
    'values.text2': 'Mỗi tuần tụi mình gặp nhau một buổi, có anh chị khóa trước ngồi cạnh kèm bạn.',
    'values.title3': 'Không cần giỏi sẵn',
    'values.text3': 'Nếu bạn thích làm ra một thứ gì đó chạy được thì đã đủ để bắt đầu rồi.',
    'departments.title': 'Mỗi ban',
    'departments.mark': 'một việc',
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
    'year.text3': 'Mỗi bạn vào một nhóm, làm một việc thật',
    'year.month4': 'Th4',
    'year.title4': 'APC Contest 2',
    'year.text4': 'Sơ loại online, chung kết tại trường',
    'year.month5': 'Th7',
    'year.title5': 'Demo Day',
    'year.text5': 'Cả nhóm giới thiệu sản phẩm với mọi người',
    'contact.title': 'Ghé chơi',
    'contact.mark': 'hoặc nhắn cho tụi mình',
  },
  join: {
    'hero.title': 'Vào APC',
    'hero.mark': 'với tụi mình.',
    'reasons.title': 'Làm thật,',
    'reasons.mark': 'học thật',
    'reasons.title1': 'Làm dự án thật',
    'reasons.text1': 'Bạn sẽ cùng làm những dự án thực tế như UMTOJ, hệ thống chấm bài đang phục vụ sinh viên UMT.',
    'reasons.title2': 'Đứng lớp, tổ chức sự kiện',
    'reasons.text2': 'Workshop, cuộc thi, Ngày hội. Ban sẽ kèm bạn ngay từ lần đầu.',
    'reasons.title3': 'Có anh chị đi cùng',
    'reasons.text3': 'Các anh chị khóa trước sẽ ngồi cạnh hướng dẫn từng bước, nên không ai bị bỏ lại phía sau.',
    'needs.title': 'Chưa biết code',
    'needs.mark': 'cũng không sao.',
    'needs.text': 'Quan trọng là đi đều.',
    'needs.need1': 'Đang học ở UMT',
    'needs.need2': 'Rảnh mỗi tuần một buổi để sinh hoạt',
    'needs.need3': 'Thích làm ra thứ gì đó chạy được',
    'departments.title': 'Bạn hợp',
    'departments.mark': 'ban nào?',
    'faq.title': 'Bạn còn',
    'faq.mark': 'thắc mắc nào không?',
    'faq.ask1': 'Mình chưa biết code có vào được không?',
    'faq.answer1': 'Được chứ. Nhiều bạn vào APC khi chưa viết dòng code nào. CLB có buổi dành cho người mới mỗi tuần, còn Ban Truyền thông hay Sự kiện lúc đầu cũng không cần biết code.',
    'faq.ask2': 'Nộp đơn rồi bao lâu có tin?',
    'faq.answer2': `Tụi mình sẽ đọc đơn ngay khi nhận được rồi nhắn Zalo hẹn lịch phỏng vấn với bạn. ${RESULTS_BY}`,
    'faq.ask3': 'Buổi phỏng vấn sẽ hỏi gì?',
    'faq.answer3': 'Tụi mình sẽ trò chuyện khoảng 15 tới 30 phút để làm quen, nghe bạn chia sẻ điều bạn muốn học, điều muốn làm được trong sáu tháng tới và lịch rảnh của bạn. Không có câu đố đâu.',
    'faq.ask4': 'Năm mấy cũng nộp được không?',
    'faq.answer4': 'Được bạn nhé. Sinh viên UMT năm nào cũng nộp được, bạn chỉ cần sắp xếp thời gian để tham gia sinh hoạt đều.',
    'faq.ask5': 'Nộp rồi muốn rút thì sao?',
    'faq.answer5': 'Bạn vào mục Xem lại đơn, vé rồi chọn Rút đơn. Nếu muốn xóa luôn thông tin đã gửi, bạn nhắn qua fanpage để tụi mình hỗ trợ.',
    'apply.title': 'Bạn sẵn sàng',
    'apply.mark': 'nộp đơn chưa?',
    'apply.text': 'Bạn điền đơn mất khoảng 3 phút. Nộp xong bạn sẽ nhận được mã đơn, bạn nhớ chụp màn hình lại để xem lại đơn sau này.',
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
