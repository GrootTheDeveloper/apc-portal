# AGENTS.md — Luật cho AI khi code trong repo này

Đọc file này trước mỗi task. Kế hoạch + phiếu việc: `docs/plan/`.

## Dự án
APC Portal: website + portal thành viên + trang quản trị cho CLB APC (UMT).
Monorepo pnpm: `apps/web` (React 19 + Vite + Tailwind 3 + react-router 7), `apps/api` (Fastify 5 + Prisma 6 + Zod 4 + Postgres).
Nguồn sự thật nghiệp vụ: `docs/01-prd.md` (yêu cầu), `docs/02-roles-permissions.md` (quyền), `docs/03-user-flows.md` (luồng), `docs/04-sitemap.md` (route/trang). Thiết kế: `DESIGN.md`.

## Lệnh
- `pnpm install` · `pnpm infra:up` (Postgres/Mailpit/SeaweedFS) · `pnpm dev` (web + api song song)
- API (`pnpm --filter @apc/api <script>`): `db:migrate` (tạo migration) · `db:deploy` (CI dùng) · `db:studio` (xem/sửa dữ liệu) · `db:seed` · `db:erd` · `bootstrap` · `test`
- Test đơn: `pnpm --filter @apc/api exec vitest run src/modules/events/admin.test.ts` · `pnpm --filter @apc/web exec vitest run src/lib/menu.test.ts`
- Web: `pnpm --filter @apc/web test` (vitest) · `pnpm --filter @apc/web test:e2e` (Playwright, tự khởi động web + api)
- Dịch vụ ảnh (`apps/media`, Rust, ngoài workspace pnpm): `docker build -t apc-portal-media apps/media`; kiểm bằng `cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test` trong `apps/media` (không có Rust thì xem lệnh Docker trong README ở đó).
- Lint là **oxlint** (`pnpm lint`), không có ESLint/Prettier; cấu hình web ở `apps/web/.oxlintrc.json`.
- File `.env` duy nhất ở gốc repo; API, Prisma và test đều đọc từ đó.
- **Trước khi mở PR: `pnpm check` phải xanh.**

## Quy ước API (`apps/api`)
- Mỗi mảng một thư mục: `src/modules/<mảng>/` gồm `routes.ts`, `service.ts`, `*.test.ts`; nghiệp vụ phụ tách file theo tên (`content/admin-posts.routes.ts` + `admin-posts.service.ts`, `recruitment/validation.ts`, `files/storage.ts` + `files/scan.ts`). Mảng chỉ có service, không có route: `consent`, `retention`. Đăng ký route trong `app.ts` (`buildApp(config, deps)`).
- Có sẵn, dùng lại, không viết bản khác: `db` trong `src/db/client.ts`; `unauthenticated()`/`forbidden()`/`notFound()`/`conflict()`/`rateLimited()` trong `src/lib/errors.ts`; `hashPassword`/`verifyPassword` trong `src/lib/password.ts`; `pageQuery`/`pageArgs`/`toPage` trong `src/lib/pagination.ts`; `publicCode()`/`cleanCode()`/`formatCode()`/`slugify()` trong `src/lib/ids.ts`; `idsWith()` trong `src/lib/searchText.ts` cho mọi ô tìm (gõ không dấu, sai thứ tự vẫn ra); `lookupInput` trong `src/modules/lookup/input.ts` cho mọi thao tác bằng email và mã; `Question`/`QuestionsSchema`/`checkAnswers`/`visibleQuestions`/`answerText` trong `src/lib/questions.ts` cho mọi câu hỏi thêm (đơn vào CLB, giữ chỗ buổi; bản web `apps/web/src/lib/questions.ts`); `startJob(...)` trong `src/lib/jobs.ts` cho mọi tác vụ định kỳ; `formatVnDateTime()`/`formatVnDay()`/`formatVnTime()` trong `src/lib/vnTime.ts` cho ngày giờ giờ VN trong email/thông báo; `createBodyEmailRateLimitKey()`, `createSourceIpLimiter()`, `createEmailLimiter()` (theo email, bất kể IP), `createLookupAttemptLimiter()` trong `src/lib/rateLimit.ts` cho giới hạn theo IP, email hoặc mã tra cứu.
- Tra cứu bằng mã (mã hồ sơ, mã đăng ký) gửi qua body `POST`, không đặt mã hay email trong URL vì URL bị ghi log (OPS-11).
- `@fastify/rate-limit` chỉ đăng ký 1 lần trong `app.ts` với `global: false`; route cần giới hạn tự khai báo `config.rateLimit`, lấy key/limiter từ `src/lib/rateLimit.ts` thay vì tự dựng bộ đếm.
- Nhóm route theo người gọi:
  - `/public/*` — không cần đăng nhập
  - `/auth/*` — đăng nhập/tài khoản
  - `/portal/*` — thành viên đã đăng nhập
  - `/admin/*` — quản trị (luôn kèm `requireRole`/`requireScope`)
- Phiên đăng nhập: cookie `apc_session`, lưu ở bảng `sessions` (docs/06 §5). Không dùng JWT, không lưu token ở `localStorage`.
- Web gửi kèm `Idempotency-Key` ở lệnh `POST` của `/portal/*`, `/admin/*`; gửi lại đúng lệnh đó khi rớt mạng thì `src/lib/replay.ts` trả câu trả lời cũ, route không phải tự chống trùng.
- User đã đăng nhập: `request.user = { id, departmentId, roles }`; `roles` là các dòng `ACTIVE` trong bảng `user_roles` (`{ role, departmentId }`), riêng vai trò nền `MEMBER` là ảo — không có dòng nào trong `user_roles`. Chặn quyền bằng `requireAuth`, `requireRole(...)`, `requireScope(...)`; đọc quyền bằng `currentUser(request)`, `hasRole(...)`, `canAccessDepartment(...)`; lọc dữ liệu theo ban bằng `departmentScope(user)` (đưa vào `where`) hoặc `assertInScope(...)` — tất cả trong `src/modules/auth/rbac.ts`. **Không tự viết kiểm quyền riêng, không tự so sánh `request.user.roles` rải rác.**
- Tài khoản chờ kích hoạt hoặc đang dùng mật khẩu tạm (`status = PENDING_ACTIVATION` hoặc `mustChangePassword`) có `request.user.pendingActivation = true`; phiên chưa nhập mã 2 lớp, hoặc người giữ (hay đang chờ nhận) `BOARD`/`TECH_ADMIN` mà chưa bật 2 lớp, có `pendingTwoFactor = true`. `requireAuth`/`requireRole`/`requireScope` trả 403 cho cả hai. `requireSession` (chỉ cần phiên hợp lệ) **chỉ dùng cho `/auth/me`, `/auth/logout`, `/auth/activate`**, `requirePasswordSession` (đã qua mật khẩu, còn bước 2 lớp cũng được) chỉ dùng cho `/auth/two-factor/setup`, `confirm`, `verify`; route mới luôn dùng `requireAuth`/`requireRole`/`requireScope`, riêng phần của chính mình thì `requireSelf`.
- Hỏi lại mật khẩu thì gọi `requirePassword(...)` (`src/modules/auth/service.ts`), truyền `action` là việc đang làm để lượt sai có trong nhật ký. Mật khẩu và mã 2 lớp chung một bộ đếm: `startAttempt` tính lượt trước khi so, đúng thì `giveBackAttempt` hoặc `clearAttempts`.
- Cựu thành viên (`memberStatus = ALUMNI`) có `request.user.alumni = true`, không có vai trò quản lý nào, và bị `requireAuth`/`requireRole`/`requireScope` trả 403. Chỉ API về chính mình (docs/02 §8.9) mới dùng `requireSelf` để cho qua; thêm API như vậy thì thêm vào danh sách `OWN` trong `auth/alumni.test.ts`, trang tương ứng đặt `alumni: true` trong `PORTAL_MENU`.
- Đổi quyền của một việc thì sửa luôn ô tương ứng trong `src/modules/accounts/permissions.ts` (bảng "Ai làm được gì" ở trang Phân quyền); `permissions.test.ts` gọi API bằng từng vai rồi so với bảng, lệch là đỏ. Việc mới thì thêm một dòng và một phép thử.
- Route mới thì khai vào `ACCESS` trong `apps/api/test/routes.test.ts` (ai qua được cửa), route có id của một bản ghi thì khai thêm bản ghi mẫu ở `SCOPED`. Test này lấy danh sách route từ Fastify nên thiếu dòng nào là đỏ.
- Vai trò `BOARD`/`TECH_ADMIN` chỉ có trong `roles` khi phiên đã nhập mã 2 lớp (`request.twoFactorVerified`); không tự đọc bảng `user_roles` để kiểm quyền. Phiên mới của tài khoản có vai trò đặc quyền hoặc đã bật 2 lớp luôn bắt đầu ở trạng thái chưa nhập mã, kể cả ở máy phát triển; test cần BOARD/TECH_ADMIN thật thì gọi `passTwoFactor(...)` trong `apps/api/test/twoFactor.ts` (coi như đã bật 2 lớp và đã nhập mã).
- Request `POST`/`PATCH`/`PUT`/`DELETE` phải có header `Origin` trùng `WEB_URL` (chống CSRF), thiếu thì 403. Trình duyệt tự gửi `Origin` khi web gọi qua `api(...)` — không tự thêm header này trong `src/lib/api.ts`; test gọi thẳng app thì gửi `headers: { origin: 'http://localhost:5173' }`.
- Validate mọi input bằng Zod (`schema.parse(...)`). Lỗi Zod tự có câu tiếng Việt (`src/lib/errors.ts`), chỉ viết tay khi cần nói rõ hơn; 409 trùng dữ liệu một ô thì `conflict(message, { field })`. Lỗi trả `{ error: '<code>', message: '<tiếng Việt>' }` theo docs/03 §14: 401 `unauthenticated`, 403 `forbidden`, 404 `not_found`, 409 `conflict`, 422 `validation` (kèm `issues`), 429 `rate_limited`. Chỉ cần `throw`; `registerErrorHandler` trong `src/lib/errors.ts` tự đổi ZodError → 422, trùng unique (P2002) → 409, bản ghi không còn (P2025) → 404, lỗi khác → 500 kèm mã tham chiếu `request.id`.
- Truy cập dữ liệu ngoài phạm vi ban (người dùng không được biết dữ liệu tồn tại) trả 404, không trả 403 (docs/02 §12).
- Danh sách có phân trang: `?page=1&pageSize=20` → `{ items, total, page, pageSize }`.
- Thao tác nhạy cảm (tạo/sửa quyền, công bố, xử lý đơn, import/export, tài liệu) gọi `audit(request, { action, targetType, targetId, category, result, reason }, tx)` trong `src/modules/audit/service.ts` (docs/02 §11). `action` lấy từ `AUDIT_ACTIONS`, không tự đặt chuỗi mới; tác vụ nền không có request thì truyền `{ service: '<tên>' }`. Mật khẩu/token/mã tự bị ẩn, không cần lọc tay.
- Email: gọi `enqueueEmail(tx, { type, to, refType, refId })` (`src/modules/email/service.ts`) trong cùng transaction với thao tác nghiệp vụ; chỉ truyền tham chiếu, không truyền mã hồ sơ/mã đăng ký. Loại email mới thì thêm một khoá vào `EMAIL_TEMPLATES` (`src/modules/email/templates.ts`) — danh sách `type` hợp lệ sinh từ khoá đó; nội dung dựng bằng `emailLayout(...)` (`src/modules/email/layout.ts`), tự có bản chữ thuần và thoát ký tự. Người nhận bấm trả lời thì thư về email liên hệ của CLB. Không gửi SMTP trực tiếp, không gửi mật khẩu/mã khôi phục qua email. Ngoại lệ duy nhất là link đặt lại mật khẩu (`auth/passwordLink.ts`): mã sinh lúc gửi thư, database chỉ giữ băm, mã và email nằm sau dấu `#` nên không vào log. Mẫu thư nhận `recipient` chỉ khi đang gửi thật; mẫu nào sinh mã thì không có `recipient` phải trả `null`. Tính năng cần email thật thì hỏi `canSendEmail(config)` (`src/config.ts`), web đọc cờ `canSendEmail` ở `GET /public/about`.
- Tệp: dùng module `files` (S3 API): `uploadFile`/`sendStoredFile`, giới hạn 20MB (`MAX_FILE_SIZE`), virus scan qua `files/scan.ts`. Không trả URL kho tệp trực tiếp cho tài liệu nội bộ. Test upload thì `buildApp(config, { storage: createMemoryStorage() })`.

## Quy ước DB
- Sửa `src/db/schema.prisma` rồi `db:migrate` để **tạo migration mới**, sau đó `db:erd` để cập nhật sơ đồ `apps/api/docs/erd-core-schema.md`. Không bao giờ sửa migration đã merge.
- Không sửa tay `apps/api/docs/erd-core-schema.md` — file do `scripts/erd.mjs` sinh từ schema; chỉ đổi bằng cách chạy `db:erd`.
- Mỗi PR tối đa 1 migration. Pull `main` ngay trước khi tạo migration.
- `main` có migration mới sau khi bạn đã tạo migration: xóa thư mục migration của bạn, merge `main`, chạy lại `db:migrate`.
- CI có Postgres và chạy `db:deploy` trước test, nên test được dùng database thật.
- Không xóa vật lý dữ liệu nghiệp vụ: dùng trạng thái `ARCHIVED`/`INACTIVE` (BR-13).
- Chuyển trạng thái đúng sơ đồ trong docs/01 §9.2; bước chuyển sai phải trả 409 (BR-16).
- Thời gian lưu UTC, hiển thị giờ `Asia/Ho_Chi_Minh` (BR-14).
- Mã công khai (mã hồ sơ, mã đăng ký) sinh bằng `crypto.randomBytes`/`randomUUID`, không tuần tự.

## Quy ước Web (`apps/web`)
- Trang: `src/pages/<khu>/<trang>/`, tên thư mục tiếng Anh, file trang là PascalCase và **export có tên** (`export function AdminEventListPage(...)`) vì menu import theo `m.TenTrang`. Gọi API qua `api(...)` trong `src/lib/api.ts` (không `fetch` rải rác); lỗi là `ApiError` có `status`, `code`, `message`, `issues`; kiểu danh sách phân trang dùng `Page<T>`; chỉ 401 mới kết thúc phiên — dùng `endsSession(error)`; cần tự đăng nhập khi API báo hết phiên thì đăng ký qua `onUnauthorized(...)` (`AuthProvider` đã làm).
- Component dùng chung ở `src/components/`: `Button`/`buttonClass`/`pillClass`, `Eyebrow`, `PageHero` (đầu mỗi trang con), `Breadcrumb`, `Pagination`, `StatusScreen` (`compact` trong khung portal/quản trị), `inputClass`/`labelClass` (`formClass.ts`), `PasswordField`, `ConfirmDialog` (xác nhận hành động nhạy cảm, hỏi lý do, 409 có nút Tải lại), `EventCard`/`NewsCard`/`ProjectCard`, `SearchBox`, `FileUpload`, `Seo` (title/canonical/OG cho mọi trang mới), `AsyncState`, `AuthProvider`, `RequireAuth`. Layout ở `src/layouts/`: `RootLayout` (khung chung, gắn reveal), `Navbar`, `SiteFooter`, `AreaLayout` — `PortalLayout`/`AdminLayout` chỉ là wrapper, đừng nhân bản khung trang.
- Hiệu ứng hiện dần: gắn `data-rv` cho phần tử trong `<section>` (độ trễ `style={{ '--d': '90ms' }} as CSSProperties`), không tự viết IntersectionObserver và **không gọi `useReveal` trong trang** — hook này chỉ chạy một lần ở `RootLayout`.
- Mọi trang có đủ 4 trạng thái: loading / empty / error / success. Dùng `useApi(...)` (`src/hooks/useApi.ts`, trả `{ data, error, loading, reload }` — nút "Thử lại" gọi `reload()`, truyền `null` khi chưa đủ điều kiện gọi) và `<AsyncState>` (`src/components/AsyncState.tsx`).
- `useApi`: `reload()` giữ dữ liệu cũ và chỉ bật `refreshing`, component con không bị dựng lại; danh sách có bộ lọc, phân trang thêm `{ keepPrevious: true }` và truyền `refreshing` cho `<AsyncState>`.
- Form: `useFormErrors()` cùng `<FieldError>` để lỗi API nằm đúng ô, tự xóa khi sửa, tự đưa con trỏ tới ô sai; đặt `noValidate`. Form ngoài modal hoặc có nút đổi dữ liệu gọi thêm `useUnsaved(...)`; nút Hủy trong modal dùng `ModalCloseButton`.
- Xác nhận dùng `<ConfirmDialog>` (tự đóng khi xong, đặt ngoài `<form>`), không dùng `window.confirm`.
- Ngày giờ hiển thị bằng `src/lib/format.ts` (giờ Việt Nam): `formatDate`/`formatDateTime`/`formatTime`, ô `datetime-local` thì `toVnDatetimeInput`/`fromVnDatetimeInput`; không tự `toLocaleString`.
- Lỗi form 422 gắn từng ô bằng `fieldErrors(error)` (`src/lib/formErrors.ts`), không tự đọc `error.issues`.
- Dữ liệu lặp khai báo mảng rồi `map`. Nhãn/màu theo trạng thái hoặc danh mục lấy từ map có sẵn: `src/lib/content.ts` (`NEWS_CATEGORIES`, `newsCategoryStyle`, `safeHttpUrl`), `src/lib/eventVisual.ts` (`eventPhoto`, `eventIcon`, `seatsLabel`), `src/lib/vnTime.ts` (lịch tháng). Class Tailwind viết literal đầy đủ (không `text-${x}`).
- Màu/chữ/nút/chuyển động theo `DESIGN.md`: mảng màu đặc, không card viền mảnh, không đổ bóng, không gradient; dùng lại component có sẵn trước khi tạo mới.
- Route theo `docs/04-sitemap.md`, URL tiếng Anh.
- Web chạy từ iOS 15.4 trở lên (`build.target` trong `vite.config.ts`). Dùng hàm JS mới hơn mức đó thì thêm vào `src/lib/olderSafari.ts`.
- Thêm trang portal/quản trị: **không** sửa `src/routes.tsx`. Thêm một mục vào `PORTAL_MENU`/`ADMIN_MENU` trong `src/lib/menu.ts` (`MenuGroup → items: MenuItem[]`, mỗi mục là `MenuPage { label, to, roles, page }`) với `roles` (ai được mở, lấy kiểu `Role`/nhóm vai trò `ADMIN_ROLES` từ `src/lib/auth.ts`) và `page: () => import('…').then((m) => ({ Component: m.TenTrang }))`. Router tự sinh route, tự bọc `<RequireAuth roles>` và tự hiện menu theo vai trò (`visibleMenu`, `menuPages`). Trang chi tiết/tạo mới/sửa không nằm trong menu thì khai báo trong `children` của mục cha. Trang công khai mới mới khai báo trực tiếp trong `src/routes.tsx`.
- Thứ tự chặn route (phiên → kích hoạt → 2 lớp → vai trò) nằm trong `guardRedirect` (`src/lib/auth.ts`); `<RequireAuth>` chỉ gọi hàm này. Kiểm vai trò trong UI bằng `hasRole`/`hasAnyRole`/`needsActivation` cùng file, không tự đọc `me.roles`. Đường dẫn quay lại sau đăng nhập chỉ nhận path nội bộ mà `isAppPath` (`src/routes.tsx`) công nhận — trang thêm qua menu tự nhiên hợp lệ, không tự nối `?returnTo`. Lỗi API 403/404 để `<AsyncState>` tự hiện màn "không có quyền"/"không tìm thấy".

## Test tối thiểu
- Runner ở cả hai app là **vitest**; API: test đặt cạnh source `src/modules/<mảng>/*.test.ts`, hàm dùng chung cross-cutting ở `apps/api/test/`, chạy trên Postgres thật đọc từ `.env` (không mock `db`).
- API: mỗi endpoint có 1 test thành công và 1 test **bị từ chối** (401/403, hoặc 404 khi sai phạm vi ban).
- Web: hàm thuần trong `src/lib` có test vitest; luồng người dùng chính có test Playwright trong `apps/web/e2e/*.e2e.ts`.
- Nghiệp vụ có trạng thái: test 1 bước chuyển hợp lệ và 1 bước không hợp lệ.

## Không được làm
- Chỉ cài thư viện trong danh sách đã duyệt (docs/06 §5.1). Thư viện khác phải hỏi người review.
- Không commit `.env`, secret, dữ liệu cá nhân thật.
- Không làm khác các quyết định đã chốt ở docs/06 §5 (phiên, vai trò, email, lưu tệp, hạ tầng). Muốn đổi thì hỏi trưởng dự án.
- Docs mâu thuẫn nhau: dừng lại, hỏi. Không tự chọn phần liên quan đến quyền/dữ liệu cá nhân.
- Không sửa file thuộc mảng người khác ngoài phạm vi phiếu. Cần thì ghi vào PR.
