---
version: 02
name: APC-Portal-design-system
description: |
  APC Portal speaks in the three colours hidden in the club's logo - flame red, wave blue and the gold swoosh - laid down as whole, flat fields of colour on a white page with deep navy ink. The logo itself is the motif: it is built from three separate pieces (red flame, gold swoosh, blue wave) that spell A, P and C, and the site assembles, splits and reuses those pieces. Type is rounded and heavy like the logo lettering (Baloo 2 for headings, Nunito for text) with JetBrains Mono for everything that reads like code: section labels written as `// comments`, chips, dates, paths. Buttons behave like keyboard keys. Motion is quick and springy but never required to read the page: sections rise into view.

colors:
  red: "#C23B22"          # primary: main CTA, Join/Recruitment fields, highlights
  red-deep: "#9A2A16"     # keycap edge of red buttons, pressed state
  red-pale: "#F6DED6"     # tinted placeholder (news "Chia sẻ")
  blue: "#1568C9"         # secondary: Events field, links, focus ring, comment labels on white
  blue-deep: "#0F52A0"
  blue-pale: "#DCEAFB"    # tinted placeholder, hover on soft pills
  gold: "#F0A202"         # accent: News field, highlighted words on navy
  gold-deep: "#B87A00"    # keycap edge of light buttons, icons on white
  gold-soft: "#FFD36B"    # comment labels and accents on navy
  gold-pale: "#FCEACA"
  ink: "#081F3D"          # all text on white, navy fields, rules
  paper: "#FFFFFF"        # page background, text on red/blue/navy
  soft: "#F3F6FA"         # quiet surface: info boxes, calendar cells, chips, filter pills
  muted: "#4B5B73"        # secondary text only (meta, captions, descriptions in cards)

typography:
  display:
    fontFamily: Baloo 2
    fontWeight: 800
    fontSize: "clamp(40px, min(6vw, 11vh), 96px)"
    lineHeight: 0.95
    letterSpacing: -0.035em
  heading-section:
    fontFamily: Baloo 2
    fontWeight: 800
    fontSize: "clamp(36px, 4.4vw, 64px)"
    lineHeight: 0.95
  heading-card:
    fontFamily: Baloo 2
    fontWeight: 700
    fontSize: 22px
    lineHeight: 1.15
  body:
    fontFamily: Nunito
    fontWeight: 400
    fontSize: 16-18px
    lineHeight: 1.6
  lede:
    fontFamily: Nunito
    fontSize: "clamp(17px, 1.4vw, 20px)"
    lineHeight: 1.6
  comment:
    fontFamily: JetBrains Mono
    fontWeight: 700
    fontSize: 16px
  chip:
    fontFamily: JetBrains Mono
    fontWeight: 700
    fontSize: 13px
  button:
    fontFamily: Nunito
    fontWeight: 800
    fontSize: 17px

rounded:
  chip: 6px      # rounded-md
  key: 12px      # rounded-xl: buttons, inputs, pagination keys
  photo: 20px    # rounded-[20px]: photos, placeholders, info boxes
  pill: 9999px   # filter pills, avatars

spacing:
  container: 1520px                       # max-w-container-max
  gutter: "16px mobile, 32px from md"     # px-4 md:px-8
  section-home: "clamp(40px, 8vh, 96px)"  # vertical padding, home (one screen per section)
  section-page: "clamp(40px, 7vh, 80px)"  # vertical padding, inner pages
  rhythm: "8px base; 24/32/48/64 between groups"

components:
  button-primary:   { background: "{colors.red}", text: "{colors.paper}", edge: "0 5px 0 {colors.red-deep}", rounded: "{rounded.key}", height: 48px }
  button-outline:   { background: "{colors.paper}", text: "{colors.ink}", edge: "inset 2px {colors.ink} + 0 5px 0 {colors.ink}", rounded: "{rounded.key}" }
  button-light:     { background: "{colors.paper}", text: "{colors.ink}", edge: "0 5px 0 {colors.gold-deep}", rounded: "{rounded.key}", use: "on red/blue/navy fields" }
  pill-filter:      { idle: "{colors.soft} / {colors.ink}", active: "{colors.ink} / {colors.paper}", rounded: "{rounded.pill}" }
  chip:             { typography: "{typography.chip}", rounded: "{rounded.chip}", variants: "ink on soft, paper on ink, status colours" }
  eyebrow:          { typography: "{typography.comment}", prefix: "// ", case: lowercase }
  page-hero:        { background: "one of ink | red | blue | gold field", title: "{typography.display}" }
  photo:            { rounded: "{rounded.photo}", overflow: hidden, hover: "image scales to 1.05 inside the frame" }
  row-list:         { rule: "2px {colors.ink} between rows", hover: "title turns red, arrow nudges right" }
  input:            { background: "{colors.paper}", border: "inset 1.5px #8093AD", focus: "inset 2px {colors.blue} + 4px blue halo", rounded: 10px }
---

## 1. Idea

The APC logo hides three letters: the red **flame** is the A, the flame together with the **gold swoosh** is the P, and the blue **wave** is the C (Adaptive, Progressive, Creative). The whole site is built from that:

- **Colours come in fields, not dots.** A page header is a solid red, blue, gold or navy block from edge to edge; the home page alternates white and colour fields one screen at a time. The closing Join band and the footer are shorter and share the last screen. There are no gradients, glows or tinted overlays.
- **The logo is a material.** `/assets/home/mark/mark-{red,gold,blue}.png` are the three pieces on the same 1652×2048 frame. Stacked in `.mark-stack` they form the logo; the home Values section assembles them on scroll, hovering A/P/C lights the matching pieces, and `.mark-stack.spread` splits them a little on hover (About, Login). Use the pieces; do not redraw the logo.
- **It reads like code because it is a coding club.** Section labels are `// comments`, dates and tags are mono, paths look like a terminal (`apc@umt:~$ ls projects/`), breadcrumbs look like a directory path.

## 2. Colours

| Field | Text | Comment label | Accent words | Button |
|---|---|---|---|---|
| white `paper` | `ink` | `blue` (or `red`) | `red` | `primary` / `outline` |
| navy `ink` | `paper` | `gold-soft` | `gold` | `primary` or `light` |
| `red` | `paper` | `paper` or `gold-pale` | `gold-soft` (24px up) | `light` |
| `blue` | `paper` | `paper` or `gold-pale` | `gold-soft` (24px up) | `light` |
| `gold` | `ink` | `ink/75` | — | `outline` |
| `soft` | `ink` | `blue` | `red` | `primary` / `outline` |

Rules:
- Running text is `ink` (or `paper` on dark fields) at 16px or more. `muted` is only for secondary text: meta, captions, card descriptions.
- Never white text on gold; never gold text on white (use `#8A5B00`; `gold-deep` is too light for text).
- Red is the action colour: at most one red button per screen.
- The pale tints (`red-pale`, `blue-pale`, `gold-pale`) are only for placeholders in long grids, where many solid fields side by side would shout.
- Tokens live in two places that must match: CSS variables in `apps/web/src/index.css` and Tailwind colours in `apps/web/tailwind.config.cjs` (`apc-red`, `apc-blue`, `apc-gold`, `apc-*-deep|pale|soft`, `ink`, `paper`, `soft`, `muted`).

## 3. Typography

- **Baloo 2** (600-800) for every heading, big numbers (dates, step numbers, 404) and statements.
- **Nunito** (400-800) for text, buttons and nav.
- **JetBrains Mono** (500-700) for comment labels, chips, dates in meta lines, code and paths.
- No other families. Headings are tight (`leading-[0.95]`, negative tracking); body is `leading-relaxed`.
- **Headings fit in two lines** at every width. On detail pages, where titles are long, `PageHero` uses its `compact` size.
- Sizes are fluid with `clamp()`. On the home page, sizes also depend on height (`min(4.8vw, 8vh)`) so each section fits one screen.
- Labels are lowercase (`// lịch sắp tới`), never UPPERCASE with tracking.

## 4. Layout

- **Container**: `mx-auto w-full max-w-container-max` (1520px) with `px-4 md:px-8`. Split sections that bleed to the edge align their inner text with `lg:pl-[max(32px,calc((100vw-1520px)/2+32px))]`.
- **Home page**: every section has class `screen` (`min-height: 100svh` on desktop ≥1024×640) and uses vh-based clamps for padding and type so it fits exactly one screen.
- **Inner pages**: `PageHero` field on top, then content sections with `py-[clamp(40px,7vh,80px)]`. Lists are either a 3-up grid of cards (`gap-x-8 gap-y-14`, 2-up from `sm`/`md`, 1-up on phones) or a ruled list of rows.
- **Split sections** (home Activities, Projects, Login): two halves, one a colour field, one white, each with its own job (action vs. explanation, photo vs. list).
- Grid children that hold long text, code or truncated strings need `min-w-0`.

## 5. Shapes and depth

- Radius scale: chips 6px, keys/inputs 12px, photos and boxes 20px, pills full.
- **No hairline-bordered cards, no drop shadows.** Separation comes from colour fields, `soft` boxes and 2px `ink` rules (`border-t-2 border-ink` over lists and section heads).
- The only "shadow" is the solid keycap edge under buttons and pagination keys.

## 6. Components (`apps/web/src`)

| Piece | Where | Notes |
|---|---|---|
| `buttonClass(variant, extra)` / `<Button>` | `components/buttonClass.ts`, `Button.tsx` | Keycap button: colour changes on hover, sinks on press. It never moves on hover. Variants `primary`, `blue`, `outline`, `text`, `danger`, `light` (when to use each: mục Khối dùng chung). Use `buttonClass` on `<Link>`/`<a>` that should look like a button; never wrap a `<Button>` in a `<Link>`. |
| `pillClass(active)` | `components/buttonClass.ts` | Filter pills; give the group `role="group"` and each pill `aria-pressed`. |
| `<Eyebrow>` | `components/Eyebrow.tsx` | `// comment` label as a `<p>`; colour via `className`, accepts `data-rv` and `style`. |
| `<PageHero>` | `components/PageHero.tsx` | Header field for inner pages: `tone` ink/red/blue/gold, `comment`, `title`, `lede`, `top` (breadcrumb), `aside` (actions), `compact` for long titles. |
| `<Breadcrumb>` | `components/Breadcrumb.tsx` | Mono path `trang chủ / sự kiện / …`, inherits colour from its field. |
| `<Pagination>` | `components/Pagination.tsx` | Keycap number keys; current page is a pressed navy key. |
| `<AsyncState>` | `components/AsyncState.tsx` | Loading (three mascots hopping in turn, `<Loading>`), error and empty (mascot, one title, one line, one button), success. Every page uses it. |
| `<StatusScreen>` | `components/StatusScreen.tsx` | 404 inside the portal or admin frame, and pages still being built: big red code next to the explanation. |
| `<NotFound>` | `pages/NotFound.tsx` | Public 404: gold field, mascot, search box, two buttons. Its `<main>` has class `no-banner`, which hides the recruitment strip. `public/maintenance.html` is the same layout in blue, fully self-contained. |
| `<Navbar>` / `<SiteFooter>` | `layouts/` | Public frame. From 1280px: logo, seven links, search, one account button (`Đăng nhập`, or `Vào Portal` once signed in). Below that: a text button `Menu` / `Đóng` opening a full-screen menu. The footer has three columns; `Xem lại đơn, vé` (`/lookup`) is the only lookup link. |
| `<RoundBanner>` | `components/RoundBanner.tsx` | "Tụi mình đang nhận đơn… còn N ngày". Thin gold strip under the menu on public pages; `hero` is the red strip at the bottom of the first home screen. Rendered only while a round is open. |
| `<JoinBand>` / `<HomeJoinBand>` | `components/JoinBand.tsx` | Red invitation above the footer, one line and one mascot per page. To give a page a band, add its path to `BANDS`. The button becomes `Xem đợt sau` when no round is open. |
| `<PostContent>` | `components/PostContent.tsx` | Post body from the small markup in `lib/postText.ts` (bold, italic, heading, lists, quote, link, image by file id), built as React elements, never raw HTML. |
| `<NewsCover>` / `<ShareButtons>` | `components/` | Post cover with its fallback photo; the share row of a post. |
| `EventCard`, `NewsCard`, `ProjectCard` | `components/` | Photo (or flat placeholder) in a `.photo` frame, mono label, Baloo title, muted meta. Whole card is one link. No border, no shadow. |
| `<SeatBar>` | `components/SeatBar.tsx` | Seats taken, in the three logo colours, on navy only. Decorative: always print the numbers next to it. |
| `<ConsentBox>` | `components/ConsentBox.tsx` | What we keep, why, and when it is deleted, then one unticked box. Every public form that stores personal data uses it. |
| `.photo` | `index.css` | Rounded frame; the image scales to 1.05 inside on hover. |
| `.mark-stack` (+ `.spread`) | `index.css` | The three logo pieces stacked; `spread` splits them on hover. |
| Ruled rows | recruitment list | `border-b-2 border-ink` rows; the title is the link with `after:absolute after:inset-0` so the whole row is clickable. |

Forms: inputs are white with a thin grey inset border (`inputClass`); options to pick use `choiceClass`: same thin border, pale blue with a blue border when chosen. Sign-in and application pages drop the menu and footer (`.calm-form`: flat buttons, logo only), group their fields under short headings and put no picture between the fields. In every form, focus switches to a blue border plus a soft blue halo (the only focus signal in forms). Labels are lowercase mono. Global keyboard focus is a 3px blue outline (`index.css`).

## 7. Imagery

- Photos live in `/assets/home/photos/` (club life: workshop, training, tech talk, hackathon, award, contest, demo day, teamwork, hero). They are 3D scenes of the three APC mascots (Lửa đỏ, Nắng vàng, Sóng xanh) in one style: same model sheets, blue sky or night sky, saturated colours, a different expression for each mascot. Real photos of members need their consent. Events without a cover use the photo for their type (`eventPhoto()` in `lib/eventVisual.ts`); finished or cancelled events show it in greyscale.
- Real product screenshots for projects; a project without one shows a mascot on a flat logo colour, picked by its stage (`STAGES` in `lib/project.ts`), not a fake screenshot. The home page still uses the shell line.
- News without a cover shows a mascot on a flat logo colour (`<NewsCover>`), picked from the slug so a post always keeps the same one. The home page still uses a flat tinted block with one Material Symbol, except for the newest post.
- Event types have a 3D object icon (`eventIcon()` in `lib/eventVisual.ts`). People without a photo, or without consent to show it, get a mascot.
- No gradient placeholders, no stock icons as decoration, no stickers.

## 8. Motion

- **Reveal**: `useReveal()` (in `RootLayout`) adds `.in` to each `main section` as it enters the viewport; children with `data-rv` (`data-rv="left"|"right"` for sideways) rise and fade in, staggered with `style={{ '--d': '90ms' }}`. Content is visible by default. It is hidden only once JS has added `rv-on` and the user has not asked for reduced motion.
- **Rise**: `.rise` for things visible on load (hero).
- **Home**: logo pieces assemble in Values, an accordion in Activities that opens on tap; scrolling is ordinary, never snapped.
- **Feedback**: buttons sink on press, photos zoom inside their frame, row arrows nudge, titles turn red on hover.
- Animate with the individual `translate` / `scale` / `rotate` properties so motion never overwrites Tailwind `transform` utilities. Durations 150-700ms, easing `--ease-out`.
- `prefers-reduced-motion`: all animation and transition durations collapse, reveal is skipped.

## 9. Do and don't

Do
- Start an inner page with `PageHero` and pick the field colour of that area (Events blue, News gold, Projects and About navy, Recruitment red).
- Write labels as `// lowercase comments` with `<Eyebrow>`.
- Use real photos and the logo pieces; keep every section's full content.
- Keep the four states (loading / empty / error / success) through `<AsyncState>`.

Don't
- Don't add bordered cards, drop shadows, gradients or glass effects.
- Don't put two red buttons side by side, or white text on gold.
- Don't interpolate class names (`text-${color}`); write literal classes in a map.
- Don't use `toLocaleString`; dates go through `formatDate` / `formatDateTime` (Vietnam time).

## 10. Responsive

| Width | Changes |
|---|---|
| < 768px | One column; split sections stack (colour half first); nav is a full-screen menu; home sections grow to fit content. |
| 768-1023px | 2-up grids; split sections still stacked. |
| ≥ 1024px | 3-up grids, split sections side by side, one-screen home sections (when the window is at least 640px tall). |

## 11. Known gaps

- No dark theme yet; colours are defined for the light page only.
- `tailwind.config.cjs` keeps temporary aliases for the v01 tokens (`on-surface`, `surface-container-*`, `outline-variant`, `font-headline-*`, `rounded-apc`…) so pages written before v02 still render in the new palette. New code uses the v02 tokens; remove the aliases once no file uses them.

## Khu quản trị (`/admin/*`)

Khu này là công cụ làm việc: dày thông tin, vào thẳng việc. Phần này **thay** các quy tắc tiêu đề lớn, mảng màu, phím bấm nổi ở trên.

**Khung** (`AreaLayout`): không có header và footer của trang web. Thanh trái 84px theo nhóm (Tổng quan, Thành viên, Sự kiện, Website, Email, Tài liệu, Tài khoản); một hàng trên cùng gồm nút tìm, tab các trang của nhóm, nút chuyển khu `AreaSwitch` (Của tôi, Quản trị), tên và ảnh mở `AccountMenu`. Dưới 1024px: thanh dưới bốn trang hay mở (`ADMIN_BOTTOM`) và nút Thêm, tự ẩn khi đang chọn dòng, soạn bài hay điền form dài; thanh trái thành menu phủ kín màn (`<dialog>`, mục đang mở xổ sẵn trang con, cuối menu là "Về trang của tôi"), hàng trên có tên trang (hoặc nút về danh sách), kính lúp và nút sang khu kia; hàng tab xuống dòng riêng, gạch chân đỏ, cuộn ngang, nhóm chỉ có một trang thì không vẽ hàng tab. Nội dung rộng hết màn hình. Trang con **không** tự đặt breadcrumb, link "← Quay lại", `max-w-*`, `mx-auto`, `px-gutter`, `py-*` ở `<main>`.

**Thêm trang**: mọi mục của menu đã khai sẵn trong `ADMIN_MENU`; mục chưa có `page` thì chưa hiện và mở thẳng ra 404. Làm xong trang chỉ thêm dòng `page:`. Trang vẫn cho một vai mở qua link nhưng không muốn hiện trên menu của vai đó thì khai `menuRoles`.

**Ba kiểu trang con**, khai báo ở `src/lib/menu.ts`, trang không tự quyết:
- **Modal** (mặc định): chi tiết nhanh, tạo, sửa. Tự mở trên trang cha (`AdminListShell`, `AdminModal`), tiêu đề modal lấy từ `label` của menu.
- **Trang hồ sơ** (`view: 'page'`): đối tượng có nhiều mục để làm việc lâu: thành viên, sự kiện, đợt tuyển. Bố cục riêng, xem mục Trang hồ sơ.
- **Trang con giữ hàng tab** (`view: 'sub'`): một mục của trang cha nhưng đủ rộng để chiếm cả trang, ví dụ một năm trong Các năm.

**Không có**: `Eyebrow` (`// …`), `PageHero`, khối nền màu đầu trang, đoạn mô tả trang làm gì, mã đặc tả (FLOW-…, BR-…), chữ lặp lại điều đã thấy. Chỉ giữ chữ người dùng cần để quyết định: cảnh báo, lỗi, hậu quả thao tác, ràng buộc nhập liệu, lý do không bấm được nút.

**Danh sách**: `<h1 className="sr-only">`, `<ListHead>` (tab hoặc viên lọc, ô năm, một nút đỏ, nút ba chấm; hàng hai là ô tìm và ô chọn), rồi `<AsyncState>` bọc `<AdminPanel>` chứa `.admin-scroll > table.admin-table`. Mẫu: `pages/admin/members/list`, `pages/admin/events/AdminEventListPage.tsx`. Trên điện thoại mỗi dòng còn tên và một dòng thông tin chính: cột phụ thêm `max-sm:hidden`, dòng thứ hai trong ô tên thêm `sm:hidden`. Cột đầu là tên và là liên kết mở chi tiết, không có cột "Chi tiết". Số căn phải, ngày giờ không xuống dòng.

**Chi tiết trong modal**: `AdminPanel` đầu có tên (`h1.admin-title`), nhãn trạng thái và nút thao tác cùng một hàng; các `AdminPanel` sau là nội dung, mỗi khối có `h2.admin-h2`. Trường thông tin là `dl.admin-fields` (tự chia cột): `<div><dt>…</dt><dd>…</dd></div>`.

**Trang hồ sơ** (`src/components/Record.tsx`):
- Hàng trên cùng là của hồ sơ đó: nút tìm, nút về danh sách có chữ ("← Sự kiện"), rồi các tab kèm số đếm. Tab là route riêng thì khai báo `tab`, `icon`, `count` trong menu; tab cùng trang thì truyền `tabs` cho `RecordBar` và giữ trên URL bằng `?tab=`.
- Dưới đó là `RecordHead`: ảnh, tên, một dòng thông tin, nhãn tình trạng, tối đa hai nút hay dùng, rồi nút **Thao tác** viền trắng (điện thoại chỉ còn ba chấm). Đầu hồ sơ đứng yên khi đổi tab: tab là route riêng thì trang đó cũng đặt đầu hồ sơ (sự kiện dùng `EventTabHead`). Hồ sơ người thì thêm `boxed`.
- Mọi việc còn lại nằm trong nút Thao tác (`RecordHead actions`), mỗi mục có icon, việc khó gỡ để cuối và khai `danger`. Từ hai nhóm trở lên mới hiện tên nhóm. Không rải nút trong nội dung.
- Nội dung là một khung liền hai cột (`RecordFrame`): trái là thông tin nền chia nhóm; phải là các mục tóm tắt `RecordSection` (icon, tên mục viết hoa, thao tác của mục) gồm các dòng `RecordRow` (nhãn, giá trị, thao tác của dòng). Bảng để ở tab riêng, không để ở tab Thông tin.
- Giá trị trống ghi nghiêng "Chưa có thông tin", không dùng dấu gạch.

**Form**: các `AdminPanel` với `.admin-body`, `.admin-form` (lưới 2 cột; trường dài thêm `admin-wide`). Nút Lưu/Hủy ở `.admin-actions` cuối form.

**Tab theo hồ sơ**: tên tab đổi theo hồ sơ thì khai `tabFor` trong menu (cuộc thi: Giữ chỗ thành Thí sinh, thêm Kết quả). Nút dẫn tới trang chưa làm thì gói trong `hasPage(ADMIN_MENU, '/admin/events/:id/prep')`, khai `page:` xong là nút tự hiện. Mọi tab của một buổi đặt `<EventTabHead id={id} />` ở đầu: tên, ngày giờ, nút Thao tác và đủ các hộp thoại.

**Trạng thái**: `.admin-badge` kèm `-blue` (đang chạy, thành công), `-gold` (chờ, nháp), `-red` (lỗi, khóa, từ chối, hủy), `-ink` (đã chấp nhận), không hậu tố (đã đóng, lưu trữ). Thông báo: `.admin-note` (thành công), `.admin-note-red`, `.admin-note-gold`.

Nút, ô nhập, nhãn, pill chung tự thu gọn trong `.admin-area` (`src/index.css`), không đặt cỡ riêng ở từng trang. Không viền đen 2px, không bo góc lớn, không đổ bóng.

## Khu thành viên (`/portal/*`)

Chỗ của từng thành viên, không phải công cụ quản lý: thoáng, có hình, có dấu ấn cá nhân. Dùng chung nút, ô nhập, bảng, modal với khu quản trị; khác ở khung và nhịp.

**Khung** (`PortalLayout`): từ 1024px là logo, năm mục (Bảng tin, Sự kiện, Hành trình, Ban, Thẻ của tôi), nút chuyển khu `AreaSwitch` (chỉ người có vai quản trị), chuông, tên và ảnh mở `AccountMenu`. Danh bạ cả CLB thuộc mục Ban. Dưới 1024px: logo, chuông, ảnh ở trên và thanh dưới bốn mục (Bảng tin, Sự kiện, Ban, Tôi); mục Tôi là trang `/portal/me`, gom mọi trang riêng của mình, và các trang đó tự có đường về "← Tôi". Đường quay lại của mọi trang con là `<PortalBack to="…">`: điện thoại thì đứng thay logo trên thanh đầu trang, màn rộng hơn thì ở đầu nội dung. Không có cột mục bên trái. Nội dung rộng tối đa 1520px, trang không tự đặt lề. Thêm trang: khai báo ở `PORTAL_MENU`, muốn có mục thì thêm vào `PORTAL_TABS` hoặc `PORTAL_ACCOUNT`; trang phụ thì đặt link ở trang liên quan.

**Tên trang**: luôn là `<h1 className="portal-title">` (29px, từ 1024px là 44px), không tự gõ cỡ chữ. Điện thoại: trang gốc của thanh dưới (Bảng tin, Sự kiện, Ban, Tôi) có tên cạnh logo trên thanh đầu trang, `PortalLayout` tự đặt, nên h1 của trang thêm `max-lg:sr-only`; trang con thì đường quay lại ở thanh đầu trang, tên ở đầu nội dung. Laptop: tên ở đầu nội dung, hàng tab đứng cùng hàng bên phải tên (riêng mục Ban, hai trang chung một hàng tab ở trên cùng). Trang của một người, một ban, một buổi thì tên của họ là tên trang. Riêng Bảng tin ở laptop chỉ có tên cho trình đọc màn hình, để bài đầu lên cao.

**Khối**: `.portal-card` (nền trắng, viền 1px, bo 8px), cách nhau 16px; tiêu đề khối `.portal-h2` (14px, đậm, in hoa, chữ phụ). Bài trên Bảng tin thêm `.edge-card`: điện thoại chạy sát hai mép màn, ngăn nhau bằng một vạch. Bố cục thường là cột chính co giãn và cột phải tối đa 320 đến 380px.

**Màu len lỏi, không tràn**: nền luôn trắng. Mảng đặc chỉ dùng cho điểm nhấn của trang: khối sự kiện tiếp theo (navy), ô số liệu (xanh, vàng), đầu trang ban (xanh), thẻ thành viên. Mỗi màn một nút đỏ.

**Trang sự kiện** (`/portal/events/:id`) chính là vé: một trang, nhiều trạng thái. Trạng thái, khối họp và nút chính đều do `sessionView` (`pages/portal/events/detail/session.ts`) chọn, trang không tự so giờ. Sự kiện chưa có ảnh bìa thì `EventCover` vẽ mảng màu với linh vật theo loại, khung thấp trên điện thoại chỉ vẽ một món đồ.

**Người**: luôn dùng `PersonAvatar`; chưa có ảnh thì chữ cái đầu của tên gọi trên nền xanh, vàng hoặc đỏ nhạt.

## Khối dùng chung

Xem thử mọi khối ở `/admin/ui` khi chạy bản phát triển. Mỗi khối: khi nào dùng, rồi một dòng ví dụ. Tệp nằm ở `apps/web/src/components/`, hook ở `hooks/`, hàm ở `lib/`.

**Nút** (`Button`, `buttonClass` cho link). `primary` đỏ: việc chính, mỗi màn một nút. `blue`: việc hay làm trong từng dòng. `outline`: việc phụ. `text`: mở thêm, quay lại. `danger` viền đỏ: việc khó gỡ, luôn mở `ConfirmDialog`. `light`: trên nền màu của web khách.
`<Button variant="blue">Đổi ban</Button>` · `<Link className={buttonClass('outline')} to="…">Tải danh sách</Link>`

**`ListHead`**: hai hàng đầu của trang danh sách. Không có tab cấp hai thì đặt viên lọc vào `tabs`.
`<ListHead tabs={<SubTabs …/>} extra={<YearSelect />} action={<Link className={buttonClass()} to="…">Thêm</Link>} more={<ActionMenu compact … />}>ô tìm, ô chọn</ListHead>`
Trang có từ hai ô chọn (tính cả ô năm) thì đưa ô tìm vào `search`, ô chọn vào `filters={{ fields, count, onClear }}`: điện thoại gom chúng vào tấm sau nút Lọc (`FilterSheet`), từ 640px vẫn bày ra như thường.

**`SubTabs`**: tab cấp hai gạch chân, mỗi tab một link; tab mặc định là link không có tham số.
`<SubTabs label="Tuyển" tabs={[{ to: '/admin/recruitment', label: 'Xét đơn', count: 12 }, { to: '/admin/recruitment?tab=results', label: 'Báo kết quả' }]} />`

**Viên lọc** (`pillClass`): tối đa bốn lựa chọn, nhóm có `role="group"`, nút có `aria-pressed`. Nhiều hơn thì dùng **`FilterSelect`**.
`<FilterSelect label="Ban" value={id} onChange={setId}><option value="">Mọi ban</option>…</FilterSelect>`
Dùng được cả trong hộp thoại và dòng bảng: `invalid` khi còn thiếu, `disabled` khi đang lưu, `className` để đổi màu theo trạng thái.

**`SearchField`**: ô tìm tự lọc sau 300ms, không có nút Tìm. Ghi từ khóa lên URL bằng `replace` để nút Lùi không đi qua từng chữ. Ô tìm được cả MSSV, email hay số điện thoại thì để từ khóa trong `state` của lịch sử (như danh sách thành viên) và gọi API bằng `POST …/search`.
`<SearchField label="Tên hoặc MSSV" value={q} onSearch={(value) => update({ q: value }, true)} />`

**`YearSelect`** và `useSchoolYear()`: xem theo năm học, giữ ở `?year=2026`, đổi năm thì về trang 1. Gửi `year` cho API.
`const year = useSchoolYear()` · `<YearSelect />`
Việc còn phải lo (sắp tới, nháp) thì đừng giấu theo năm: tháng 8 đã phải thấy buổi của tháng 9. Mục đó dùng `<YearSelect anyYear />` và chỉ gửi `year` khi URL có `?year=`.
Trang giữ năm ở nơi khác thì truyền `value`, `onChange`; `options` là danh sách năm kèm tình trạng, ví dụ "đã chốt".

**`lib/clubYear.ts`** (bản của web chỉ có phần năm học cho ô chọn; khoảng năm và nhiệm kỳ do API tính): năm học từ 01/09 dùng cho sự kiện, bài, tài liệu, số liệu, giấy; nhiệm kỳ từ 01/11 dùng cho vai, Ban Chủ nhiệm, bàn giao. Khoảng là `[from, to)`.
`schoolYearOf(date)` · `termYearOf(date)` · `const { from, to } = schoolYearRange(2026)` · `where: { startAt: { gte: from, lt: to } }`

**`useSelection` + `SelectBar`**: đánh dấu nhiều dòng rồi làm một việc. Đặt sau bảng, chỉ vẽ khi có dòng được chọn. Chạy lần lượt từng dòng: lỗi chung (sai ô, mất mạng) thì dừng và giữ dấu các dòng chưa chạy bằng `selection.set(ids)`; dòng bị 409 thì bỏ dấu và nêu tên, để người dùng xem lại rồi mới chọn. Mẫu: `members/list/MoveDepartmentDialog.tsx`.
`const selection = useSelection(items.map((item) => item.id))` · `<SelectBar label={`Đang chọn ${n} bạn`} onClear={selection.clear}><Button variant="blue">Đổi ban</Button></SelectBar>`

**Đang mở trang khác** (`RouteProgress`, đặt sẵn một lần ở `routes.tsx`): vạch đỏ chạy ở mép trên khi mã của trang tải quá 150ms. Trang không tự thêm. Mã của trang tải hỏng thì `RouteErrorBoundary` tự tải lại một lần, hoặc báo rớt mạng rồi tự mở tiếp khi có mạng.

**`StickyAction`**: nút chính của màn điện thoại, dính đáy, tự nằm trên thanh menu dưới. `ListHead action` đã bọc sẵn.
`<StickyAction><Button>Giữ chỗ</Button></StickyAction>`

**Quay lại trên điện thoại** (`useBackPlace`, `UnsavedGuard`, đặt sẵn ở khung trang): nút Lùi về đúng chỗ đang đọc, đang mở hộp thì chỉ đóng hộp. Link quay lại của trang con thêm `data-back` để về đúng bộ lọc cũ. Phần đang xổ, số trang không nằm trên URL thì dùng `useKept` thay `useState`.
`<Link data-back to="/news"><Icon name="arrow_back" />Tin tức</Link>` · `const [page, setPage] = useKept('bài', 1)`

**`ActionMenu`**: nút Thao tác, hoặc nút ba chấm khi có `compact`. Trong bảng thì nhãn ghi rõ của dòng nào.
`<ActionMenu label="Thao tác" items={[{ label: 'Sửa', icon: 'edit', onClick: edit }, { label: 'Hủy buổi', icon: 'event_busy', danger: true, onClick: ask }]} />`

**`AdminModal`**: xem, sửa một bản ghi. Dưới 640px phủ kín màn. `<form>` là con trực tiếp và `.admin-actions` đứng cuối form thì hàng nút luôn ở đáy. `narrow` cho form ngắn, `small` cho một việc nhỏ như hỏi lại hay đổi vài ô. Nút thôi là `<ModalCloseButton>Quay lại</ModalCloseButton>`, hộp chỉ xem thì ghi "Đóng".
`<AdminModal narrow title="Sửa hồ sơ" onClose={close}><form>… <div className="admin-actions">…</div></form></AdminModal>`

**`ModalTitle`**: đặt trong `AdminModal` để đổi tên hộp theo bản ghi hay bước đang mở, thêm được một dòng ghi chú dưới tên.
`<ModalTitle note="Đã nhắn cho 1 trên 5 bạn">Đã thêm 5 bạn</ModalTitle>`

**`TemporaryPasswords`** và **`ResetPasswordDialog`**: bước hoàn tất sau khi tạo tài khoản, và hộp cấp lại mật khẩu. Mật khẩu tạm chỉ hiện ở đây, nhắn riêng từng người; đóng khi còn người chưa được nhắn thì hỏi lại. Không thêm nút chép cả danh sách.
`<TemporaryPasswords title={`Đã thêm ${people.length} bạn`} people={people} reason="tụi mình đã tạo tài khoản APC cho bạn" />` · `<ResetPasswordDialog person={member} onClose={(changed) => …} onReload={reload} />`

**`ConfirmDialog`**: hỏi lại trước việc khó gỡ, nút ghi đúng việc và số người bị ảnh hưởng. Đang gửi thì không đóng được.
`<ConfirmDialog open={open} danger title="Hủy buổi Workshop Git?" description="28 bạn đã giữ chỗ sẽ được báo kèm lý do này." cancelLabel="Giữ lại" confirmLabel="Hủy và báo 28 bạn" onConfirm={cancel} onClose={close} />`

Hộp của khách trên web công khai thì thêm `keep`: nút đỏ đặc là giữ nguyên, việc khó gỡ viền đỏ nằm dưới, điện thoại trồi từ đáy màn.
`<ConfirmDialog keep open={open} reason="none" title="Bạn muốn hủy chỗ này?" description="…" cancelLabel="Giữ lại chỗ" confirmLabel="Hủy giữ chỗ" confirmIcon="event_busy" onConfirm={cancel} onClose={close} />`

**`useUnsaved`**: form ngoài modal còn thay đổi chưa lưu. Có hàm lưu nháp thì hộp hỏi thêm nút Lưu nháp.
`useUnsaved(dirty)` · `useUnsaved(dirty, saveDraft)` · thứ sắp mất không phải chữ đang gõ thì tự đặt lời hỏi: `useUnsaved(left > 0, undefined, { title, text, leave, stay })`

**`useAutoSave` + `PublishBar`**: trang soạn dài để đưa ra ngoài. Tự lưu nháp sau 1 giây, nút đỏ mở hộp kể những chỗ sẽ đổi và tự lưu nốt trước khi đưa ra. Điện thoại thì thanh dính đáy, nên trang không đặt thêm `StickyAction`. Lưu hỏng thì thanh nói lý do; sai ô (422) thì trang tự gắn `fieldErrors(save.error)` vào ô. Nội dung đã công khai thì `save` phải ghi vào bản nháp, không ghi thẳng.
Bản chưa công khai thì thêm `direct`: bấm là lưu nốt rồi đi tiếp, không hỏi lại.
`const save = useAutoSave(form, (value) => patch(value), form.title !== '')` · `<PublishBar save={save} previewTo="…" label="Đưa lên web" changes={[{ title: 'Ảnh bìa', note: 'Đổi ảnh nền' }]} onPublish={publish} />`

**`useToast`**: báo làm xong, tự ẩn sau 5 giây, có nút phụ thì 10 giây và phím Tab đi thẳng tới nút đó. Gọi sau khi đóng hộp thoại. Việc đã gửi email thì không có Hoàn tác. Lỗi thì không dùng, để lỗi cạnh chỗ vừa bấm.
`const toast = useToast()` · `toast('Đã cất bài viết', { label: 'Hoàn tác', onClick: restore })`

**`CopyMessage`**: tin soạn sẵn cho nhóm Zalo, sửa được trước khi chép. `label` thay chữ cạnh nút, vd "14 thành viên".
`<CopyMessage text={`Tối nay ${time} có Tech talk, mời cả nhà tới nghe nhé.`} />`

**`ZaloButton`**: nhắn một người, chép tin rồi mở khung chat. Không có số đúng dạng thì nút không hiện, lúc đó dùng link Gửi email. Cần link hoặc hàm chép riêng: `zaloLink(phone)`, `copyText(text)` trong `lib/zalo.ts`.
`<ZaloButton phone={member.phoneNumber} text="Chào Long, …" onSent={markSent} />`
Trong danh sách người thì thêm `compactName={member.fullName}`: nút vuông chỉ có icon.

**`AsyncState`**: bọc mọi phần tải từ API. lúc tải hiện ba linh vật nhảy lần lượt (`<Loading>`), mới mở web thì ba bạn đứng giữa màn trắng (`#splash`) tới khi trang đủ phông, dữ liệu và ảnh đầu; `compact` cho chỗ nhúng nhỏ trong form, trong thẻ, mỗi trạng thái một dòng chữ; `filtered` khi đang tìm hoặc lọc; `emptyNote` nói vì sao trống; `emptyAction` là một việc để bấm. Rớt mạng thì tự tải lại khi có mạng; máy chủ đang thay bản mới, thử nhiều lần quá và web hỏng đều có màn riêng.
`<AsyncState loading={…} error={…} empty={items.length === 0} filtered={!!q} emptyText={`Không thấy ai tên “${q}”`} emptyNote="Bạn đang lọc trong ban Chuyên môn." onRetry={reload}>…</AsyncState>`

**`MascotState`**: màn trống, lỗi hay hết việc tự dựng ngoài `AsyncState`. `kind`: `empty`, `search`, `denied`, `offline`, `broken`, `updating`, `rest`.
`<MascotState kind="rest" title="Hôm nay hết việc rồi" text="Bạn nghỉ ngơi nhé." />`

**`DeniedState`**: không vào được vì vai, nói trang của ai và bạn đang là ai. Route khai `roles` thì đã tự có. Dữ liệu ngoài phạm vi ban là 404, không dùng khối này.
`<DeniedState roles={['BOARD']} />`

**`WaitState`**: bị chặn tạm vì thử nhiều lần quá (429), kèm số giây còn chờ và nút Nhắn fanpage. Trong `AsyncState` đã tự có; form thì bắt lỗi rồi vẽ.
`{blocked && <div role="alert"><WaitState seconds={blocked.retryAfter} text={blocked.message} /></div>}`

**`AskFanpage`**: nút Nhắn fanpage cho màn lỗi, màn phải chờ: tự lấy địa chỉ, chưa có thì dẫn sang trang giới thiệu. Trang đã có sẵn địa chỉ thì dùng `FanpageButton`. Cần dạng chữ thì `<FanpageLink url={useFanpage()} className="…" />`.
`<AskFanpage />`

**Lỗi từng ô**: `useFormErrors()` với `<FieldError>`; dòng đầu form tự ghi "Còn 2 ô cần sửa".
`{errors.message && <p role="alert" className="admin-note admin-note-red">{errors.message}</p>}`

**`SortHandle`**: tay nắm sắp thứ tự trong một `<li>`: kéo bằng chuột, ngón tay, hoặc phím mũi tên. Dòng đang kéo có `data-dragging`.
`<SortHandle label="Dời câu 2" onMove={(by) => setItems((items) => moveItem(items, item.id, by))} />`

**`QuestionField`**: một câu hỏi để người điền trả lời, đủ sáu kiểu câu của `lib/questions.ts`. Lọc câu theo ban bằng `visibleQuestions`, đọc lại câu trả lời thành chữ bằng `answerText`.
`<QuestionField question={question} value={answers[question.id]} onChange={(value) => set(question.id, value)} errors={errors.paths[`answers.${question.id}`]} />`

**`Switch`**: bật tắt có tác dụng ngay, không kèm nút Lưu. Cần giải thích thì thêm `note`.
`<Switch label="Ghim đầu trang tin" checked={pinned} onChange={setPinned} />`

**`FileUpload`**: bấm chọn, kéo thả hoặc dán. Bộ nhớ tạm có cả chữ (chép từ Excel, Word) thì để ô chữ nhận, không lấy ảnh.
`<FileUpload purpose="CONTENT_IMAGE" onUploaded={(id, file) => setCover(id)} />`
Ảnh bìa thì thêm `crop`: chọn ảnh xong là mở hộp Chỉnh khung (`CropDialog`), bấm Dùng khung này mới tải lên. Phần tính khung ở `lib/crop.ts`.
`<FileUpload purpose="CONTENT_IMAGE" crop={{ card: { label: 'Trên thẻ sự kiện', title, note }, link: { title, note } }} onUploaded={setCover} />`
Thêm `compact` khi trang tự hiện ảnh vừa chọn và chỉ cần một nút, như ảnh đại diện.

**`TicketCard`**: vé của một buổi (ảnh, ngày giờ, nơi, mã kèm nút chép). Buổi đổi giờ thì truyền `previousStartAt`, vé tự gạch giờ cũ. Nút bấm đặt bên dưới vé, không nằm trong vé.
`<TicketCard event={event} code={registrationCode} />`

**`DateBlock`**: ô ngày nền vàng "25 / Th12", chữ ngày giờ đầy đủ phải nằm cạnh. **`FanpageButton`**: nút Nhắn fanpage, chưa tải được địa chỉ thì không hiện; trang công khai lấy từ `useSiteContext().about.data?.fanpage`.
`<DateBlock value={event.startAt} />` · `<FanpageButton href={fanpage} variant="primary" />`

**`DepartmentCards`**: lưới thẻ các ban, mỗi ban một màu và một linh vật, kèm số bạn và "Hợp với bạn…".
`<DepartmentCards departments={about.departments} />`

**`calendarUrl`** (`lib/calendar.ts`): link Thêm vào lịch, mở được cả trong Zalo. **`formatDay`** (`lib/when.ts`): "thứ Sáu 08/01". **`formatCode`** (`lib/format.ts`): mã chia nhóm bốn.

**`CodeInput`**: ô nhập mã số chia sáu ô, dán được cả chuỗi. Bên trong chỉ là một ô nhập nên trình đọc màn hình đọc một lần.
`<CodeInput label="Mã điểm danh 6 số" value={code} onChange={setCode} invalid={!!error} describedBy={errorId} />`

**`DateBox`**: ô ngày đứng đầu dòng trong danh sách sự kiện. `className` là màu nền và màu chữ.
`<DateBox date={event.startAt} className="bg-apc-blue-pale text-[#0B4A94]" />`

**`FaceRating`**: năm mặt cảm nhận của thành viên sau sự kiện, đặt trên nền vàng nhạt, chạm là ghi.
`<FaceRating eventId={event.id} title={event.title} onAnswered={reload} />`

**Trang in A4**: phần tử có class `.print-sheet` là tờ giấy, mọi thứ khác của trang tự bị bỏ khi in. Thêm `landscape` cho tờ ngang. `usePrint(ready)` trả hàm mở hộp in sau khi ảnh và phông chữ đã tải; link "Tải về" kèm `state={DOWNLOAD}` thì mở trang là hiện hộp in. Cỡ chữ trên tờ giấy tính theo bề ngang tờ (`cqw`) để xem trên điện thoại vẫn đúng bố cục.
`const print = usePrint(!!data)` · `<article className="print-sheet landscape">…</article>`

**`PersonAvatar`**: ảnh của một người ở mọi khu, chưa có ảnh thì hiện chữ cái đầu.
`<PersonAvatar name={member.fullName} src={member.avatarUrl} size={42} />`

**`FacePhoto`**: ảnh chân dung phủ kín khung ở trang Gương mặt, thẻ, quản trị; chưa có ảnh hoặc chưa đồng ý hiện ảnh thì một linh vật đứng thay. Trong một hàng thì `seed` là thứ tự để linh vật cạnh nhau không trùng.
`<span className="block h-[170px]"><FacePhoto src={face.avatarUrl} sizes="230px" seed={index} /></span>`

**`PersonCard`**: thẻ một người như khách thấy trên web (ảnh, tên, vai, một dòng), dùng để xem trước.
`<PersonCard fullName={name} title="Trưởng ban Truyền thông" line={tagline} avatarUrl={src} className="w-[250px] [--photo:250px]" />`

**`departmentLook(code, index)`** (`lib/departmentLook.ts`): màu ô, màu thẻ, chữ nhấn và linh vật của từng ban trên trang công khai.
