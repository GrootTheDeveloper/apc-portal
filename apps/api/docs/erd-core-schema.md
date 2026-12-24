# Sơ đồ database (ERD)

> Sinh tự động từ `src/db/schema.prisma` bằng `pnpm --filter @apc/api db:erd`. Không sửa tay; sửa schema rồi chạy lại lệnh.

Ký hiệu: `PK` khóa chính, `FK` khóa ngoại, `UK` không được trùng. Đường nối: `||` bắt buộc đúng 1, `|o` 0 hoặc 1, `}o` 0 hoặc nhiều.

## Tổng quan

Chỉ có tên bảng và quan hệ, để nhìn nhanh bảng nào nối với bảng nào.

```mermaid
erDiagram
  users }o--|o users : "mentor"
  users }o--|o users : "lockedBy"
  users }o--|o departments : "department"
  role_decisions }o--|| users : "user"
  role_decisions }o--|o user_roles : "userRole"
  role_decisions }o--|| users : "decidedBy"
  role_decisions }o--|o users : "executedBy"
  user_roles }o--|| users : "user"
  user_roles }o--|o departments : "department"
  user_roles }o--|o users : "grantedBy"
  user_roles }o--|o users : "revokedBy"
  sessions }o--|| users : "user"
  password_links |o--|| users : "user"
  two_factor_recovery_codes }o--|| users : "user"
  two_factor_resets }o--|| users : "user"
  two_factor_resets }o--|| users : "requestedBy"
  two_factor_resets }o--|o users : "executedBy"
  two_factor_resets }o--|o users : "cancelledBy"
  posts }o--|o departments : "audienceDepartment"
  posts }o--|| users : "author"
  posts }o--|o departments : "department"
  posts }o--|o users : "publishedBy"
  posts }o--|o events : "event"
  events }o--|o departments : "department"
  events }o--|| users : "createdBy"
  events }o--|o users : "attendanceFinalizedBy"
  events }o--|o stored_files : "rulesFile"
  event_registrations }o--|| events : "event"
  event_registrations }o--|o users : "user"
  event_registrations }o--|o users : "addedBy"
  event_registrations }o--|o users : "appealWitness"
  event_registrations }o--|o event_prizes : "prize"
  event_organizers }o--|| events : "event"
  event_organizers }o--|| users : "user"
  event_papers }o--|| events : "event"
  event_papers }o--|o stored_files : "storedFile"
  survey_responses }o--|| events : "event"
  contest_scores }o--|| event_registrations : "registration"
  event_prizes }o--|| events : "event"
  certificates }o--|o users : "user"
  certificates }o--|o event_registrations : "registration"
  certificates |o--|o member_reviews : "review"
  certificates }o--|o users : "issuedBy"
  projects }o--|o departments : "department"
  projects }o--|| users : "createdBy"
  project_members }o--|| projects : "project"
  project_members }o--|| users : "user"
  project_milestones }o--|| projects : "project"
  project_logs }o--|| projects : "project"
  project_logs }o--|| users : "author"
  recruitment_rounds }o--|| users : "createdBy"
  membership_applications }o--|| recruitment_rounds : "recruitmentRound"
  membership_applications }o--|o departments : "desiredDepartment"
  membership_applications }o--|o users : "reviewedBy"
  membership_applications }o--|o departments : "decidedDepartment"
  membership_applications }o--|o users : "decidedBy"
  membership_applications }o--|o users : "resultNotifiedBy"
  membership_applications }o--|o users : "offerRepliedBy"
  membership_applications |o--|o users : "convertedUser"
  application_status_histories }o--|| membership_applications : "application"
  application_status_histories }o--|o users : "changedBy"
  interviews }o--|| membership_applications : "application"
  interviews }o--|o users : "invitedBy"
  interviews }o--|| users : "createdBy"
  interview_assessments }o--|| interviews : "interview"
  interview_assessments }o--|| users : "interviewer"
  recruitment_invites }o--|| recruitment_rounds : "recruitmentRound"
  recruitment_invites }o--|o departments : "department"
  recruitment_invites |o--|o membership_applications : "application"
  recruitment_invites }o--|| users : "createdBy"
  notification_deliveries }o--|o departments : "department"
  mailings }o--|| users : "createdBy"
  mailings }o--|o users : "sentBy"
  message_templates }o--|| users : "updatedBy"
  audit_logs }o--|o users : "actor"
  consent_records }o--|o users : "askedBy"
  data_requests }o--|o users : "requester"
  data_requests }o--|o users : "handledBy"
  data_requests |o--|o export_files : "exportFile"
  stored_files }o--|| users : "uploadedBy"
  documents }o--|o departments : "department"
  documents }o--|| users : "createdBy"
  documents }o--|o events : "event"
  documents }o--|o projects : "project"
  documents }o--|o users : "archivedBy"
  document_versions }o--|| documents : "document"
  document_versions }o--|| stored_files : "storedFile"
  document_versions }o--|| users : "uploadedBy"
  export_files }o--|| users : "createdBy"
  export_files }o--|| users : "downloader"
  feed_posts }o--|| users : "author"
  feed_posts }o--|o departments : "department"
  feed_posts }o--|o users : "hiddenBy"
  feed_posts }o--|o events : "event"
  feed_posts |o--|o posts : "newsPost"
  feed_comments }o--|| feed_posts : "post"
  feed_comments }o--|| users : "author"
  feed_comments }o--|o feed_comments : "parent"
  feed_comments }o--|o users : "hiddenBy"
  feed_likes }o--|| feed_posts : "post"
  feed_likes }o--|| users : "user"
  feed_comment_likes }o--|| feed_comments : "comment"
  feed_comment_likes }o--|| users : "user"
  department_tasks }o--|o departments : "department"
  department_tasks }o--|o events : "event"
  department_tasks }o--|o users : "assignee"
  department_tasks }o--|| users : "createdBy"
  member_notices }o--|| users : "user"
  member_notices }o--|o users : "actor"
  member_status_changes }o--|| users : "user"
  member_status_changes }o--|| users : "createdBy"
  member_notes }o--|| users : "user"
  member_notes }o--|| users : "author"
  member_follow_ups }o--|| users : "user"
  member_follow_ups }o--|o users : "assignee"
  member_follow_ups }o--|| users : "createdBy"
  contacts |o--|o users : "user"
  contacts }o--|o users : "keeper"
  contacts }o--|o recruitment_rounds : "invitedRound"
  contacts }o--|o contacts : "mergedInto"
  event_contacts }o--|| events : "event"
  event_contacts }o--|| contacts : "contact"
  face_cards |o--|o users : "user"
  face_cards |o--|o contacts : "contact"
  face_cards }o--|o stored_files : "photoFile"
  achievements }o--|| users : "user"
  achievements }o--|o users : "reviewedBy"
  achievement_proofs }o--|| achievements : "achievement"
  achievement_proofs }o--|| stored_files : "storedFile"
  club_years }o--|o documents : "planDocument"
  year_programs }o--|| club_years : "clubYear"
  year_programs }o--|o users : "owner"
  year_programs |o--|o events : "event"
  year_programs }o--|o projects : "project"
  year_programs }o--|o recruitment_rounds : "recruitmentRound"
  year_programs }o--|o year_programs : "copiedFrom"
  club_year_officers }o--|| club_years : "clubYear"
  club_year_officers }o--|o departments : "department"
  club_year_officers }o--|o users : "user"
  club_year_members }o--|| club_years : "clubYear"
  club_year_members }o--|| users : "user"
  club_year_members }o--|o departments : "department"
  semester_reports }o--|| club_years : "clubYear"
  semester_reports }o--|o documents : "submittedDocument"
  member_reviews }o--|| club_years : "clubYear"
  member_reviews }o--|| users : "user"
  member_reviews }o--|| users : "reviewer"
  handovers |o--|| club_years : "clubYear"
  handovers }o--|o documents : "minutesDocument"
  handovers }o--|o documents : "proposalDocument"
  handovers }o--|o documents : "decisionDocument"
  handover_items }o--|| handovers : "handover"
  handover_items }o--|o departments : "department"
  handover_items }o--|o users : "fromUser"
  handover_items }o--|o users : "toUser"
  handover_items }o--|o user_roles : "userRole"
  handover_items }o--|o role_decisions : "roleDecision"
  shared_assets }o--|o users : "holder"
  shared_assets }o--|o users : "backup"
  site_page_versions }o--|| site_pages : "page"
  site_page_versions }o--|o users : "publishedBy"
  ledger_entries }o--|o events : "event"
  ledger_entries |o--|o stored_files : "receipt"
  ledger_entries }o--|| users : "createdBy"
```

## Chi tiết từng bảng

```mermaid
erDiagram
  site_settings {
    String id PK
    Json info "{ name, description, mission, contactEmail, fanpage, officialLinks }"
    DateTime termEndsAt "tùy chọn"
    Json internal "tùy chọn"
    DateTime updatedAt
  }
  departments {
    String id PK
    String name
    String code UK
    String description "tùy chọn"
    String contactPoint "tùy chọn"
    String fitFor "tùy chọn. 'Hợp bạn thích...' trên thẻ ban công khai"
    String zaloGroupUrl "tùy chọn. Chỉ người trong ban thấy, KHÔNG trả ra /public"
    String jobDescriptionUrl "tùy chọn"
    DepartmentStatus status "ACTIVE / ARCHIVED"
    Int order
    DateTime createdAt
    DateTime updatedAt
  }
  users {
    String id PK
    String username UK "Tên đăng nhập (AUTH-02, BR-02)"
    String email UK
    String contactEmail "tùy chọn. Email liên hệ tùy chọn (QĐ-8, MEM-03)"
    String passwordHash "Băm Argon2id (SEC-02)"
    AccountStatus status "PENDING_ACTIVATION / ACTIVE / LOCKED / INACTIVE"
    Boolean mustChangePassword
    Boolean isTemporaryPassword
    DateTime temporaryPasswordExpiresAt "tùy chọn. BR-04: hết hạn sau 72h"
    DateTime passwordChangedAt "tùy chọn"
    Int failedLoginAttempts "SEC-05"
    DateTime lockoutUntil "tùy chọn"
    String totpSecret "tùy chọn. Secret đã mã hóa AES-256-GCM với TOTP_ENCRYPTION_KEY"
    DateTime totpEnabledAt "tùy chọn"
    BigInt totpLastTimeStep "tùy chọn. Time step của mã 6 số hợp lệ gần nhất, chống replay"
    String fullName
    String studentId UK "tùy chọn. Optional: tài khoản bootstrap đầu tiên có thể chưa gắn MSSV"
    String faculty "tùy chọn"
    String major "tùy chọn"
    String cohort "tùy chọn"
    String avatarUrl "tùy chọn"
    String coverUrl "tùy chọn. Ảnh bìa hồ sơ: trong portal cần đăng nhập, trên trang công khai cần đồng ý PUBLIC_PHOTO"
    String phoneNumber "tùy chọn"
    Json skills "tùy chọn"
    Json interestAreas "tùy chọn"
    String shareCode UK "tùy chọn. Mã trên link/QR thẻ thành viên /m/:code, sinh lười, đổi được (có chủ đích nằm trên URL công khai)"
    String className "tùy chọn. Lớp, in trên giấy và danh sách nộp trường"
    String tagline "tùy chọn. Một câu về mình, tối đa 100 ký tự; ra web khi còn đồng ý PUBLIC_PROFILE"
    String bio "tùy chọn. Kể về mình; ra web khi còn đồng ý PUBLIC_PROFILE"
    String linkUrl "tùy chọn. Link điền từ trước khi có `links`, chỉ chính chủ thấy; lưu `links` thì xóa"
    String links "Tối đa 5, chỉ http/https; cả CLB thấy, ra web khi còn đồng ý PUBLIC_PROFILE"
    Boolean showZalo "Cho hiện phoneNumber trong danh bạ, chỉ chính chủ bật"
    DateTime joinedAt "tùy chọn. Ngày vào CLB; khác createdAt là ngày tạo tài khoản. Trống là chưa biết"
    Boolean avatarCutout "Ảnh đại diện đã tách nền, lấy theo tệp ảnh mỗi lần đổi"
    String showcasePins "Tối đa 3, đúng thứ tự ghim"
    String showcaseHidden
    String mentorId FK "tùy chọn. Người kèm bạn mới"
    Json onboarding "tùy chọn. Các bước người mới đã làm"
    DateTime lockedAt "tùy chọn"
    String lockReason "tùy chọn"
    String lockedById FK "tùy chọn"
    String departmentId FK "tùy chọn. Ban đang hoạt động; khác phạm vi quản lý trong user_roles"
    MemberStatus memberStatus "ACTIVE / PAUSED / LEFT / ALUMNI. MEM-11: độc lập AccountStatus, trừ LEFT kéo theo INACTIVE"
    DateTime deactivatedAt "tùy chọn. A5: lúc chuyển INACTIVE; B7 dùng để tính hạn lưu giữ dữ liệu"
    DateTime createdAt
    DateTime updatedAt
  }
  role_decisions {
    String id PK
    RoleDecisionAction action "GRANT / REVOKE / EXTEND"
    Role role "MEMBER / DEPARTMENT_MANAGER / BOARD / TECH_ADMIN / TESTER. hiện chỉ dùng cho TECH_ADMIN"
    String userId FK
    String userRoleId FK "tùy chọn. REVOKE: dòng user_roles bị thu hồi; GRANT: dòng được tạo khi thực hiện"
    DateTime expiresAt "tùy chọn. GRANT: ngày hết hạn của vai trò, không muộn hơn SiteSetting.termEndsAt (RP-03)"
    String reason
    RoleDecisionStatus status "PENDING / EXECUTED / CANCELLED"
    String decidedById FK
    String executedById FK "tùy chọn"
    DateTime executedAt "tùy chọn"
    DateTime cancelledAt "tùy chọn"
    DateTime createdAt
    DateTime updatedAt
  }
  user_roles {
    String id PK
    String userId FK
    Role role "MEMBER / DEPARTMENT_MANAGER / BOARD / TECH_ADMIN / TESTER"
    String departmentId FK "tùy chọn. Bắt buộc khi role = DEPARTMENT_MANAGER (RP-02)"
    OfficerPosition position "tùy chọn. CHAIR / VICE_STANDING / VICE_ACADEMIC / DEPARTMENT_HEAD. Ghế trong Ban Chủ nhiệm, chỉ dùng khi role…"
    RoleAssignmentStatus status "PENDING / ACTIVE / EXPIRED / REVOKED. BOARD/TECH_ADMIN chỉ ACTIVE sau TOTP (RP-13)"
    DateTime startsAt
    DateTime expiresAt "tùy chọn. Bắt buộc với BOARD/TECH_ADMIN: không muộn hơn hết nhiệm kỳ (RP-03)"
    String reason "RP-11"
    String grantedById FK "tùy chọn. null khi tạo bằng bootstrap (RP-15)"
    String revokedById FK "tùy chọn"
    DateTime revokedAt "tùy chọn"
    String revokeReason "tùy chọn. A6: lý do thu hồi (lý do cấp nằm ở `reason`)"
    Int warnedLevel "tùy chọn. O6: mốc cảnh báo hết hạn đã gửi gần nhất (30 hoặc 7 ngày)"
    DateTime warnedForExpiresAt "tùy chọn. O6: giá trị expiresAt lúc báo; khác expiresAt hiện tại (đã gia hạn) thì coi như chưa báo"
    DateTime createdAt
    DateTime updatedAt
  }
  sessions {
    String id PK
    String userId FK
    String tokenHash UK "SHA-256 của token trong cookie"
    Boolean twoFactorVerified "Phiên đã qua TOTP, mới dùng được quyền đặc quyền (FLOW-27)"
    DateTime createdAt
    DateTime lastActiveAt "Hết hạn sau 8 giờ không hoạt động (SEC-06)"
    DateTime revokedAt "tùy chọn. Đăng xuất, đổi mật khẩu, khóa tài khoản (AUTH-08)"
    String ipAddress "tùy chọn"
    String userAgent "tùy chọn"
  }
  password_links {
    String id PK
    String userId UK, FK
    String tokenHashes "SHA-256 mã của từng lần gửi thư; trống tới lúc thư được gửi, vì mã chỉ sinh ra khi gửi"
    DateTime expiresAt
    DateTime createdAt
  }
  two_factor_recovery_codes {
    String id PK
    String userId FK
    String codeHash UK "SHA-256 của mã khôi phục dạng chuẩn hóa"
    DateTime usedAt "tùy chọn"
    DateTime createdAt
  }
  two_factor_resets {
    String id PK
    String userId FK
    TwoFactorResetStatus status "PENDING / DONE / CANCELLED"
    String requestedById FK
    String identityCheck "Cách BOARD đã xác minh danh tính"
    String executedById FK "tùy chọn"
    DateTime executedAt "tùy chọn"
    String cancelledById FK "tùy chọn"
    DateTime cancelledAt "tùy chọn"
    String cancelReason "tùy chọn"
    DateTime createdAt
    DateTime updatedAt
  }
  posts {
    String id PK
    String title
    String slug UK
    String summary
    String content
    String thumbnailUrl "tùy chọn"
    String category
    ContentScope scope "PUBLIC / INTERNAL. CMS-05"
    ContentStatus status "DRAFT / PUBLISHED / ARCHIVED"
    PostAudience audience "tùy chọn. ALL / DEPARTMENT / ROLES"
    String audienceDepartmentId FK "tùy chọn"
    Role audienceRoles "MEMBER / DEPARTMENT_MANAGER / BOARD / TECH_ADMIN / TESTER. Rỗng khi audience khác ROLES"
    String authorId FK
    String departmentId FK "tùy chọn"
    String publishedById FK "tùy chọn"
    DateTime publishedAt "tùy chọn"
    String metaTitle "tùy chọn. SEO-01"
    String metaDescription "tùy chọn"
    DateTime createdAt
    DateTime updatedAt
    Json draft "tùy chọn. Bản đang sửa của bài đã đăng; đăng lại mới chép đè bản đang chạy"
    DateTime submittedAt "tùy chọn. Đang chờ duyệt; trả lại hoặc đăng thì xóa"
    DateTime archivedAt "tùy chọn. Lấy lại được trong 30 ngày"
    DateTime pinnedAt "tùy chọn"
    String eventId FK "tùy chọn. Bài tổng kết của buổi nào"
  }
  events {
    String id PK
    String title
    String slug UK
    String description
    String coverImageUrl "tùy chọn"
    String eventType "Loại/chuyên mục: Workshop, Training, Contest..."
    EventStatus status "DRAFT / PUBLISHED / CANCELLED / ENDED / ARCHIVED"
    EventAudience audience "PUBLIC / CLUB / DEPARTMENT. EVT-02; departmentId bên dưới là ban quản lý, không phải đối tượng"
    String departmentId FK "tùy chọn"
    String contactPoint "tùy chọn"
    String createdById FK
    String location "tùy chọn"
    String onlineUrl "tùy chọn. Link trực tuyến khi không dùng địa điểm; chỉ nhận http/https (FLOW-18)"
    DateTime startAt
    DateTime endAt
    DateTime registrationOpensAt "tùy chọn"
    DateTime registrationClosesAt "tùy chọn"
    Int capacity "tùy chọn. null = không giới hạn"
    Boolean allowGuestRegistration "Người ngoài APC đăng ký được; chỉ áp dụng khi audience = PUBLIC"
    String cancelReason "tùy chọn"
    DateTime attendanceFinalizedAt "tùy chọn"
    String attendanceFinalizedById FK "tùy chọn"
    String summary "tùy chọn. Câu dẫn ngắn"
    String agenda "Buổi này có gì, mỗi dòng một bước"
    String speaker "tùy chọn. Ai đứng lớp, có thể là người ngoài"
    String speakerNote "tùy chọn"
    DateTime arriveAt "tùy chọn. Có mặt từ"
    String bringNote "tùy chọn. Mang theo gì"
    String mapUrl "tùy chọn"
    String groupUrl "tùy chọn. Nhóm Zalo của buổi, chỉ trả cho người đã giữ chỗ"
    Json partner "tùy chọn. Đơn vị đồng hành in trên trang: { name, contribution, url, logoUrl }"
    String publicNote "tùy chọn. Câu số liệu viết tay cho buổi cũ không có điểm danh"
    String seriesName "tùy chọn. Tên chuỗi buổi lặp lại"
    EventClubRole clubRole "HOST / CO_HOST / SUPPORT"
    Json questions "Câu hỏi thêm lúc giữ chỗ, cùng dạng RecruitmentRound.questions"
    Boolean surveyEnabled
    Boolean guestCertificate "Cấp giấy cho cả khách"
    DateTime publishRequestedAt "tùy chọn. Quản lý ban gửi chờ duyệt"
    DateTime postponedAt "tùy chọn. Đang hoãn, status vẫn PUBLISHED"
    String postponeReason "tùy chọn"
    DateTime cancelledAt "tùy chọn. Lấy lại được trong 30 ngày"
    DateTime previousStartAt "tùy chọn. Giờ cũ gạch ngang trên vé"
    DateTime noticeAt "tùy chọn. Lần đổi giờ, hoãn, hủy gần nhất cần báo; so với EventRegistration.notifiedAt"
    String checkInCode UK "tùy chọn. 6 số trên màn chiếu, chốt xong thì xóa. KHÔNG ghi vào log hay audit"
    DateTime checkInOpenedAt "tùy chọn"
    String surveyToken UK "tùy chọn. Khác mã điểm danh vì khảo sát còn mở sau khi chốt"
    String handoverNote "tùy chọn. Dặn người làm sau"
    String albumUrl "tùy chọn. Link ảnh buổi"
    String dossierUrl "tùy chọn. Link hồ sơ"
    Int budget "tùy chọn. Dự trù chi, nguyên đồng"
    DateTime qualifierStartAt "tùy chọn"
    DateTime qualifierEndAt "tùy chọn"
    Int teamSize "tùy chọn. null = thi cá nhân"
    String rulesFileId FK "tùy chọn"
    DateTime resultsPublishedAt "tùy chọn"
    DateTime createdAt
    DateTime updatedAt
  }
  event_registrations {
    String id PK
    String eventId FK
    String userId FK "tùy chọn"
    String guestFullName "tùy chọn"
    String guestEmail "tùy chọn"
    String guestStudentId "tùy chọn"
    String registrationCode UK
    EventRegistrationStatus status "REGISTERED / CANCELLED"
    EventAttendanceStatus attendanceStatus "NOT_MARKED / PRESENT / EXCUSED / ABSENT"
    DateTime registeredAt
    DateTime cancelledAt "tùy chọn"
    GuestKind guestKind "tùy chọn. UMT / OTHER_SCHOOL / WORKING"
    String guestPhone "tùy chọn"
    String guestSchool "tùy chọn"
    String guestClass "tùy chọn"
    String guestCohort "tùy chọn"
    String guestFaculty "tùy chọn"
    Json answers "tùy chọn. Trả lời Event.questions, theo id câu hỏi"
    String addedById FK "tùy chọn. Người thêm tay; null là tự giữ chỗ"
    DateTime notifiedAt "tùy chọn. Đã báo khi notifiedAt >= Event.noticeAt"
    DateTime checkedInAt "tùy chọn. Giờ vào lần đầu"
    Boolean noPhoto "Bạn này không muốn lên ảnh"
    String roleLabel "tùy chọn. Vai in trên giấy khi quản trị chọn riêng; trống thì suy từ ban tổ chức và giải"
    BusyReason busyReason "tùy chọn. EXAM / STUDY / HOMETOWN / WORK / OTHER. Báo bận trước buổi"
    String busyNote "tùy chọn"
    DateTime busyAt "tùy chọn"
    String appealNote "tùy chọn"
    String appealWitnessId FK "tùy chọn"
    DateTime appealAt "tùy chọn"
    DateTime appealResolvedAt "tùy chọn"
    Boolean surveyAnswered
    String judgeAccount "tùy chọn. Tài khoản máy chấm, lưu chữ thường"
    String teamName "tùy chọn"
    Boolean notForPrize
    String prizeId FK "tùy chọn. Mỗi bạn tối đa một giải"
  }
  event_organizers {
    String eventId FK
    String userId FK
    String label "Đứng lớp, Chụp ảnh..."
    Boolean isLead "Người phụ trách buổi"
  }
  event_papers {
    String id PK
    String eventId FK
    EventPaperKind kind "PLAN / PROPOSAL / ROOM / BUDGET / REPORT"
    EventPaperStatus status "SUBMITTED / APPROVED / RETURNED"
    DateTime statusDate
    String place "tùy chọn. Nơi nộp"
    String note "tùy chọn. Lý do trả lại, phòng được cấp"
    String storedFileId FK "tùy chọn"
    DateTime updatedAt
  }
  survey_responses {
    String id PK
    String eventId FK
    Int rating "1 tới 5"
    String comment "tùy chọn"
  }
  contest_scores {
    String registrationId FK
    ContestRound round "QUALIFIER / FINAL"
    Int points
    Int seconds "Chỉ xét khi bằng điểm"
  }
  event_prizes {
    String id PK
    String eventId FK
    String name
    Int quantity
    Int order
    DateTime archivedAt "tùy chọn"
  }
  certificates {
    String id PK
    String code UK "publicCode(), in công khai trên giấy"
    CertificateKind kind "ATTENDANCE / CONTEST / TENURE / PRAISE"
    String userId FK "tùy chọn. null khi là khách"
    String registrationId FK "tùy chọn. null khi là giấy TENURE, PRAISE"
    String reviewId UK, FK "tùy chọn. Chỉ giấy PRAISE: mỗi lượt đánh giá một giấy"
    String recipientName
    String roleLabel "tùy chọn"
    String signerName "tùy chọn"
    Json content "Buổi, ngày, nơi hoặc các giai đoạn và vai"
    String issuedById FK "tùy chọn. null khi tự có sau khi chốt điểm danh"
    DateTime issuedAt
    DateTime revokedAt "tùy chọn"
  }
  projects {
    String id PK
    String title
    String slug UK
    String description
    String thumbnailUrl "tùy chọn"
    Json technologies "tùy chọn. ['React', 'Node.js', 'PostgreSQL']"
    String projectUrl "tùy chọn"
    String sourceUrl "tùy chọn"
    ProjectType type "PROJECT / PRODUCT"
    ContentStatus status "DRAFT / PUBLISHED / ARCHIVED"
    String departmentId FK "tùy chọn"
    DateTime publishedAt "tùy chọn"
    String createdById FK
    String summary "Câu trên thẻ"
    ProjectStage stage "BUILDING / COMING_SOON / RUNNING / DONE"
    String stageNote "tùy chọn. 'Mở cửa tháng 1/2027'"
    String problem "tùy chọn. Làm để giải quyết chuyện gì"
    Json features "[{ title, text }]"
    Int order
    Json draft "tùy chọn. Bản đang sửa của dự án đã đăng"
    Json internal "tùy chọn. Trong nhà: kho mã, nơi chạy, người giữ, hạn tên miền. KHÔNG lưu mật khẩu, không trả ra /public"
    DateTime createdAt
    DateTime updatedAt
  }
  project_members {
    String projectId FK
    String userId FK
    DateTime createdAt
    String part "tùy chọn. Phần việc, hiện công khai"
    String doneItems "Đã làm xong"
    Boolean isMentor
    DateTime since "tùy chọn"
    DateTime leftAt "tùy chọn"
  }
  project_milestones {
    String id PK
    String projectId FK
    String title
    DateTime date
    DateTime doneAt "tùy chọn"
  }
  project_logs {
    String id PK
    String projectId FK
    String authorId FK
    String body
    DateTime createdAt
  }
  recruitment_rounds {
    String id PK
    String title
    String slug UK
    String description
    String audience
    String requirements
    RecruitmentRoundStatus status "DRAFT / OPEN / CLOSED / ARCHIVED"
    DateTime opensAt
    DateTime closesAt
    Json questions
    Int clubYear "tùy chọn. Năm học bắt đầu, 2026 là 2026-2027. Không khóa ngoại, để mở đợt khi năm chưa có dòng"
    Int targetCount "tùy chọn. Muốn nhận mấy bạn"
    Boolean allowUndecided "Cho nộp mà chưa rõ ban"
    DateTime interviewFrom "tùy chọn"
    DateTime interviewTo "tùy chọn"
    DateTime resultsBy "tùy chọn. Có kết quả chậm nhất"
    DateTime replyDueAt "tùy chọn. Hạn trả lời chung"
    DateTime firstMeetingAt "tùy chọn. Buổi đầu của bạn mới"
    InterviewMode interviewMode "tùy chọn. IN_PERSON / ONLINE. null là tùy từng bạn"
    Json questionsDraft "tùy chọn. Câu hỏi đang soạn; đưa lên thì chép sang questions"
    Json interviewQuestions "Tách khỏi questions để KHÔNG lộ ra API công khai"
    Json importedStats "tùy chọn. Số của đợt cũ nhập tay"
    String createdById FK
    DateTime createdAt
    DateTime updatedAt
  }
  membership_applications {
    String id PK
    String profileCode UK "Mã tra cứu công khai CSPRNG (REC-06)"
    String idempotencyKey UK "tùy chọn. Khóa chống gửi lặp (FLOW-04, STATE-01)"
    String recruitmentRoundId FK
    String applicantName
    String applicantEmail
    String studentId
    String faculty "tùy chọn"
    String major "tùy chọn"
    String cohort "tùy chọn"
    String desiredDepartmentId FK "tùy chọn"
    String skills "tùy chọn"
    String experience "tùy chọn"
    Json answers "tùy chọn. Câu trả lời, lưu theo id câu hỏi trong RecruitmentRound.questions"
    String phoneNumber "tùy chọn. Số Zalo; đơn cũ còn nằm trong answers"
    ApplicationSource source "WEB / IMPORT / INVITE"
    ApplicationStatus status "NEW / REVIEWING / INTERVIEW / WAITLISTED / ACCEPTED / REJECTED / WITHDRAWN"
    String internalNote "tùy chọn. BR-07: không hiển thị cho ứng viên"
    String reviewedById FK "tùy chọn"
    DateTime reviewedAt "tùy chọn"
    ApplicationDecision decision "tùy chọn. ACCEPT / WAITLIST / REJECT"
    String decidedDepartmentId FK "tùy chọn. Ban nhận, có thể khác ban muốn vào"
    DateTime decidedAt "tùy chọn. Cũng là thứ tự dự bị"
    String decidedById FK "tùy chọn"
    DateTime resultNotifiedAt "tùy chọn"
    String resultNotifiedById FK "tùy chọn"
    DateTime replyDueAt "tùy chọn. Hạn riêng, cho bạn dự bị được mời sau"
    OfferReply offerReply "tùy chọn. JOIN / DECLINE"
    DateTime offerRepliedAt "tùy chọn"
    String offerRepliedById FK "tùy chọn. null là bạn ấy tự bấm"
    String convertedUserId UK, FK "tùy chọn"
    DateTime convertedAt "tùy chọn"
    DateTime submittedAt
    DateTime updatedAt
  }
  application_status_histories {
    String id PK
    String applicationId FK
    ApplicationStatus fromStatus "NEW / REVIEWING / INTERVIEW / WAITLISTED / ACCEPTED / REJECTED / WITHDRAWN"
    ApplicationStatus toStatus "NEW / REVIEWING / INTERVIEW / WAITLISTED / ACCEPTED / REJECTED / WITHDRAWN"
    String reason "tùy chọn. Bắt buộc khi Ban Chủ nhiệm rút đơn thay ứng viên"
    String changedById FK "tùy chọn"
    DateTime changedAt
  }
  interviews {
    String id PK
    String applicationId FK
    DateTime startAt
    DateTime endAt
    InterviewMode mode "IN_PERSON / ONLINE"
    String location "tùy chọn"
    String onlineUrl "tùy chọn. Chỉ http/https"
    InterviewStatus status "SCHEDULED / NO_SHOW / CANCELLED"
    String inviteText "tùy chọn. Lời mời còn chỗ tự điền"
    DateTime previousStartAt "tùy chọn. Vừa đổi giờ, cần nhắn lại"
    String rescheduleReason "tùy chọn"
    String rescheduleRequest "tùy chọn. Lời ứng viên xin đổi giờ"
    DateTime invitedAt "tùy chọn"
    String invitedById FK "tùy chọn"
    String createdById FK
    DateTime createdAt
    DateTime updatedAt
  }
  interview_assessments {
    String interviewId FK
    String interviewerId FK
    Json answers "tùy chọn. Theo id trong RecruitmentRound.interviewQuestions"
    InterviewRecommendation recommendation "tùy chọn. YES / UNSURE / NO"
    String comment "tùy chọn"
    DateTime submittedAt "tùy chọn. null là chưa ghi"
    DateTime updatedAt
  }
  recruitment_reminders {
    String id PK
    String fullName
    String phoneNumber UK
    String code UK "Để tự xóa tên"
    String source "tùy chọn"
    DateTime contactedAt "tùy chọn"
    DateTime createdAt
  }
  recruitment_invites {
    String id PK
    String recruitmentRoundId FK
    String fullName
    String phoneNumber
    String departmentId FK "tùy chọn"
    String tokenHash UK "SHA-256; link gốc chỉ trả một lần"
    DateTime expiresAt
    String applicationId UK, FK "tùy chọn. Có khi bạn ấy điền xong"
    String createdById FK
    DateTime createdAt
  }
  notification_deliveries {
    String id PK "Cũng là idempotency key: Message-ID sinh từ id"
    String type "Tên mẫu email, khớp với modules/email/templates.ts"
    String recipient
    String refType "Loại bản ghi gốc, vd APPLICATION, EVENT_REGISTRATION"
    String refId
    String departmentId FK "tùy chọn. Ban liên quan, để O3 lọc theo phạm vi ban"
    DeliveryStatus status "PENDING / SENDING / RETRY / SENT / FAILED"
    Int attempts
    DateTime nextAttemptAt
    DateTime lockedAt "tùy chọn. Lúc worker nhận xử lý (SENDING); kẹt quá 10 phút thì được nhận lại"
    String messageId "tùy chọn. Message-ID nhà cung cấp trả về, đã làm sạch"
    String lastError "tùy chọn. Lỗi gần nhất, đã làm sạch"
    DateTime createdAt
    DateTime updatedAt
  }
  mailings {
    String id PK
    String subject
    String body
    Json audience "Nhóm người nhận, xem modules/mailings/audience.ts"
    MailingStatus status "DRAFT / SENT / ARCHIVED"
    String audienceLabel "tùy chọn. Tên nhóm lúc gửi"
    Int recipientCount "tùy chọn"
    String createdById FK
    String sentById FK "tùy chọn"
    DateTime sentAt "tùy chọn"
    DateTime createdAt
    DateTime updatedAt
  }
  message_templates {
    String key PK
    String subject
    String body
    String updatedById FK
    DateTime updatedAt
  }
  audit_logs {
    String id PK
    AuditActorType actorType "USER / SERVICE"
    String actorId FK "tùy chọn"
    String serviceName "tùy chọn"
    Role actorRole "tùy chọn. MEMBER / DEPARTMENT_MANAGER / BOARD / TECH_ADMIN / TESTER"
    String action
    String targetType
    String targetId "tùy chọn"
    AuditCategory category "BUSINESS / SECURITY / OPERATIONS"
    AuditResult result "SUCCESS / FAILURE"
    String reason "tùy chọn"
    String incidentId "tùy chọn"
    Json metadata "tùy chọn"
    String ipAddress "tùy chọn"
    String userAgent "tùy chọn"
    DateTime createdAt
  }
  consent_records {
    String id PK
    ConsentSubjectType subjectType "APPLICATION / EVENT_REGISTRATION / USER / RECRUITMENT_REMINDER / CONTACT"
    String subjectId
    ConsentPurpose purpose "RECRUITMENT_PROCESSING / EVENT_REGISTRATION / PUBLIC_NAME / PUBLIC_PHOTO / PUBLIC_PROFILE / EVENT_MEDIA /…"
    String targetType "tùy chọn"
    String targetId "tùy chọn"
    String policyVersion
    DateTime grantedAt
    DateTime revokedAt "tùy chọn"
    String askedById FK "tùy chọn"
    DateTime askedAt "tùy chọn"
    String evidence "tùy chọn. Hỏi qua đâu"
  }
  data_requests {
    String id PK
    String requesterId FK "tùy chọn. null khi người ngoài CLB nhờ, lúc đó dùng các cột subject"
    String subjectName "tùy chọn"
    String subjectEmail "tùy chọn"
    String subjectPhone "tùy chọn"
    String subjectStudentId "tùy chọn"
    String imageUrl "tùy chọn. Chỉ khi PHOTO_REMOVAL"
    DateTime executedAt "tùy chọn. Đã làm thật; người ngoài phải có mới được đóng"
    DataRequestType type "EXPORT / CORRECTION / DELETION / STOP_CONTACT / PHOTO_REMOVAL"
    String reason
    DataScope scopes "PROFILE / ACTIVITY / RECRUITMENT / CONSENT"
    DataRequestStatus status "NEW / PROCESSING / COMPLETED / REJECTED"
    String rejectReason "tùy chọn. Bắt buộc khi REJECTED (DATA-10)"
    String result "tùy chọn. Bắt buộc khi COMPLETED"
    String handledById FK "tùy chọn"
    String exportFileId UK, FK "tùy chọn"
    DateTime processingAt "tùy chọn"
    DateTime closedAt "tùy chọn. Lúc Hoàn thành hoặc Từ chối"
    DateTime createdAt
    DateTime updatedAt
  }
  stored_files {
    String id PK
    String storageKey UK
    String originalName
    String mimeType "Loại xác định từ nội dung tệp, không theo đuôi file/header"
    Int size "byte"
    Int width "tùy chọn. Chỉ ảnh đã qua dịch vụ ảnh (apps/media) mới có"
    Int height "tùy chọn"
    Boolean transparent "Ảnh có nền trong, như ảnh chân dung đã tách nền"
    Int smallWidths "Các bản nhỏ hơn, tăng dần; khóa kho là `<storageKey>-<rộng>`"
    FilePurpose purpose "CONTENT_IMAGE / AVATAR / DOCUMENT / COVER / FEED_IMAGE / EVENT_RULES / RECEIPT / ACHIEVEMENT_PROOF"
    FileVisibility visibility "PUBLIC / INTERNAL"
    FileScanStatus scanStatus "PENDING / CLEAN / REJECTED"
    DateTime scannedAt "tùy chọn"
    String uploadedById FK
    DateTime createdAt
    DateTime updatedAt
  }
  documents {
    String id PK
    String title
    String description "tùy chọn"
    String category
    String departmentId FK "tùy chọn"
    DocumentScope scope "DEPARTMENT / CLUB"
    Role allowedRoles "MEMBER / DEPARTMENT_MANAGER / BOARD / TECH_ADMIN / TESTER. Rỗng: mọi thành viên trong phạm vi; nếu có thì cần…"
    DocumentStatus status "ACTIVE / ARCHIVED"
    String createdById FK
    String linkUrl "tùy chọn. Tài liệu dạng link, không có phiên bản tệp"
    String eventId FK "tùy chọn"
    String projectId FK "tùy chọn"
    DateTime archivedAt "tùy chọn. Lấy lại được trong 30 ngày"
    String archivedById FK "tùy chọn"
    DateTime createdAt
    DateTime updatedAt
  }
  document_versions {
    String id PK
    String documentId FK
    Int versionNumber
    String storedFileId FK
    String uploadedById FK
    String note "tùy chọn. Bản này sửa gì"
    DateTime createdAt
  }
  export_files {
    String id PK
    String createdById FK
    String downloaderId FK
    String kind
    String filename
    String storageKey UK
    ExportFileStatus status "CREATING / READY / EXPIRED"
    DateTime expiresAt
    DateTime createdAt
    DateTime updatedAt
  }
  feed_posts {
    String id PK
    String authorId FK
    FeedAudience audience "ALL / DEPARTMENT"
    String departmentId FK "tùy chọn. Có khi audience = DEPARTMENT"
    String body "Văn bản thuần, tối đa 2000 ký tự"
    String imageFileId "tùy chọn. StoredFile purpose FEED_IMAGE"
    Boolean pinned
    FeedPostStatus status "ACTIVE / HIDDEN / ARCHIVED"
    String hiddenById FK "tùy chọn. Ai ẩn: người khác ẩn thì tác giả không tự hiện lại được"
    DateTime createdAt
    DateTime updatedAt
    String eventId FK "tùy chọn. Thẻ buổi kèm nút giữ chỗ"
    String newsPostId UK, FK "tùy chọn. Bài website được đưa lên Bảng tin, mỗi bài một thẻ"
  }
  feed_comments {
    String id PK
    String postId FK
    String authorId FK
    String parentId FK "tùy chọn. Trả lời một bình luận gốc; chỉ một cấp"
    String body "Tối đa 500 ký tự"
    FeedCommentStatus status "ACTIVE / HIDDEN"
    String hiddenById FK "tùy chọn. Như FeedPost.hiddenById"
    DateTime createdAt
  }
  feed_likes {
    String postId FK
    String userId FK
    DateTime createdAt
  }
  feed_comment_likes {
    String commentId FK
    String userId FK
    DateTime createdAt
  }
  department_tasks {
    String id PK
    String departmentId FK "tùy chọn"
    String eventId FK "tùy chọn"
    String assigneeId FK "tùy chọn"
    TaskPhase phase "tùy chọn. BEFORE / DURING / AFTER. Chặng, chỉ việc của buổi"
    TaskAuto auto "tùy chọn. SHOW_CODE / FINALIZE / RECAP_POST / SUBMIT_REPORT"
    String title "Tối đa 200 ký tự"
    DateTime dueAt "tùy chọn"
    DateTime doneAt "tùy chọn"
    DateTime archivedAt "tùy chọn. Không xóa vật lý (BR-13)"
    String createdById FK
    DateTime createdAt
    DateTime updatedAt
  }
  member_notices {
    String id PK
    String userId FK
    String type "Danh sách nằm trong module thông báo"
    String actorId FK "tùy chọn"
    String refType
    String refId
    DateTime readAt "tùy chọn"
    DateTime createdAt
  }
  member_status_changes {
    String id PK
    String userId FK
    MemberStatusAction action "PAUSE / EXTEND / RESUME / GRADUATE / LEAVE / EXPEL"
    String reasonKind "tùy chọn"
    String note "tùy chọn. Chỉ BOARD đọc; KHÔNG chép vào audit"
    DateTime effectiveAt
    DateTime returnAt "tùy chọn. Chỉ PAUSE và EXTEND"
    Json handover "tùy chọn. Vai, đồ chung, mối liên hệ giao cho ai"
    DateTime appliedAt "tùy chọn"
    String createdById FK
    DateTime createdAt
  }
  member_notes {
    String id PK
    String userId FK
    String authorId FK
    String body "Tối đa 500 ký tự"
    DateTime archivedAt "tùy chọn"
    DateTime createdAt
  }
  member_follow_ups {
    String id PK
    String userId FK
    FollowUpSource source "ABSENCE / MANUAL"
    String reason "tùy chọn"
    String assigneeId FK "tùy chọn"
    DateTime messagedAt "tùy chọn"
    FollowUpOutcome outcome "tùy chọn. BUSY_EXAM / BORED / CHANGE_DEPARTMENT / WANTS_PAUSE / OTHER"
    String outcomeNote "tùy chọn"
    DateTime reviewAt "tùy chọn"
    DateTime closedAt "tùy chọn"
    String createdById FK
    DateTime createdAt
    DateTime updatedAt
  }
  contacts {
    String id PK
    ContactGroup groups "ALUMNI / GUEST / PARTNER"
    PartnerKind partnerKind "tùy chọn. SPEAKER / SCHOOL / OUTSIDE"
    String userId UK, FK "tùy chọn"
    String fullName
    String email UK "tùy chọn. Chữ thường"
    String otherEmails "Email còn lại sau khi gộp"
    String phoneNumber "tùy chọn"
    String affiliation "tùy chọn. Giúp gì, hoặc ở trường, đơn vị nào"
    String cohort "tùy chọn"
    String major "tùy chọn"
    Int graduatedYear "tùy chọn"
    String pastRole "tùy chọn. Từng làm gì ở APC"
    String currentJob "tùy chọn"
    String currentCity "tùy chọn"
    String quote "tùy chọn"
    ContactHelp helpWith "TALK / MENTOR / JUDGE"
    DateTime answeredAt "tùy chọn. Lúc trả lời các câu hỏi khi ra trường"
    String note "tùy chọn"
    String keeperId FK "tùy chọn. Ai giữ liên lạc"
    DateTime invitedAt "tùy chọn"
    String invitedRoundId FK "tùy chọn"
    DateTime doNotContactAt "tùy chọn"
    String notSameIds "Đã xác nhận là hai người khác nhau"
    String mergedIntoId FK "tùy chọn. Có giá trị thì ẩn khỏi mọi danh sách"
    DateTime mergedAt "tùy chọn"
    Json mergeBackup "tùy chọn. Giá trị trước khi gộp, để tách lại"
    DateTime createdAt
    DateTime updatedAt
  }
  event_contacts {
    String eventId FK
    String contactId FK
    String part
  }
  face_cards {
    String id PK
    String userId UK, FK "tùy chọn"
    String contactId UK, FK "tùy chọn"
    Int order
    String label "tùy chọn. Vai hiện trên thẻ khi muốn khác phân quyền"
    String link "tùy chọn"
    String photoFileId FK "tùy chọn. StoredFile purpose AVATAR, trả qua đường có kiểm đồng ý"
    DateTime invitedAt "tùy chọn. Đã mời lên web"
    DateTime answeredAt "tùy chọn. Đã trả lời, không hỏi lại"
    DateTime createdAt
    DateTime updatedAt
  }
  achievements {
    String id PK
    String userId FK
    String title
    String organizer
    Int year "Năm dương lịch ghi trên giải"
    Int month "tùy chọn. 1 tới 12, để trống khi không nhớ tháng"
    String proofUrl "tùy chọn. Chỉ http/https; chỉ chính chủ và Ban Chủ nhiệm thấy"
    AchievementStatus status "PENDING / APPROVED / RETURNED / ARCHIVED"
    String reviewNote "tùy chọn. Lời nhắn khi trả lại"
    String reviewedById FK "tùy chọn"
    DateTime reviewedAt "tùy chọn"
    DateTime createdAt
    DateTime updatedAt
  }
  achievement_proofs {
    String id PK
    String achievementId FK
    String storedFileId FK "StoredFile purpose ACHIEVEMENT_PROOF"
    Int order
  }
  club_years {
    Int startYear PK "2026 là 2026-2027"
    ClubYearStatus status "PLANNED / RUNNING / CLOSED"
    Boolean isManual "Năm cũ nhập tay"
    String note "tùy chọn"
    String tag "tùy chọn"
    String headline "tùy chọn"
    Json highlights
    DateTime semester2StartsAt "tùy chọn"
    DateTime semester3StartsAt "tùy chọn"
    Int targetPrograms "tùy chọn"
    Int targetVisits "tùy chọn"
    Int targetMembers "tùy chọn"
    Int targetPosts "tùy chọn"
    String advisors "tùy chọn. Chỉ là chữ, không tạo tài khoản"
    String planDocumentId FK "tùy chọn"
    Json manualStats "tùy chọn. Số gõ tay, nhận cả chữ như 'hơn 500'"
    Json finalStats "tùy chọn. Số đóng băng lúc khép"
    DateTime closedAt "tùy chọn"
    DateTime lockedAt "tùy chọn. null khi được mở lại"
    DateTime createdAt
    DateTime updatedAt
  }
  year_programs {
    String id PK
    Int year FK
    YearProgramKind kind "PROGRAM / MARKER"
    YearProgramStatus status "PLANNED / DONE / CANCELLED"
    Boolean inPlan
    String title
    String description "tùy chọn"
    DateTime month "Ngày 1 của tháng, để xếp"
    String dateLabel "tùy chọn. '09-10/2025' khi không nhớ ngày"
    String ownerId FK "tùy chọn"
    String eventId UK, FK "tùy chọn"
    String projectId FK "tùy chọn"
    String recruitmentRoundId FK "tùy chọn"
    String attendeeText "tùy chọn. Chỉ khi không gắn sự kiện"
    Decimal rating "tùy chọn"
    String lesson "tùy chọn"
    String copiedFromId FK "tùy chọn"
    DateTime createdAt
    DateTime updatedAt
  }
  club_year_officers {
    String id PK
    Int year FK
    OfficerPosition position "CHAIR / VICE_STANDING / VICE_ACADEMIC / DEPARTMENT_HEAD"
    String departmentId FK "tùy chọn"
    String userId FK "tùy chọn"
    String fullName
    DateTime startsAt "tùy chọn"
    DateTime endsAt "tùy chọn"
  }
  club_year_members {
    Int year FK
    String userId FK
    String departmentId FK "tùy chọn"
    DateTime stayConfirmedAt "tùy chọn. Đã chọn 'Ở lại' lúc sang năm"
  }
  semester_reports {
    String id PK
    Int year FK
    Int term "1, 2, 3; 0 là cả năm"
    Int fanpageFollowers "tùy chọn"
    Int fanpagePosts "tùy chọn"
    String topPost "tùy chọn"
    String strengths "tùy chọn"
    String weaknesses "tùy chọn"
    String proposals "tùy chọn"
    String retentionText "tùy chọn"
    String copiedText "tùy chọn"
    DateTime copiedAt "tùy chọn"
    String submittedDocumentId FK "tùy chọn"
    DateTime reviewsFinalizedAt "tùy chọn. BOARD chốt đánh giá của kỳ"
    DateTime updatedAt
  }
  member_reviews {
    String id PK
    Int year FK
    Int term
    String userId FK
    ReviewLevel level "HIGH / STEADY / LOW"
    String praise "tùy chọn"
    Boolean praised
    String reviewerId FK
    DateTime updatedAt
  }
  handovers {
    String id PK
    Int year UK, FK
    DateTime effectiveAt
    HandoverStatus status "DRAFT / SCHEDULED / DONE"
    String minutesDocumentId FK "tùy chọn. Biên bản họp bầu"
    String proposalDocumentId FK "tùy chọn. Tờ trình công nhận"
    String decisionDocumentId FK "tùy chọn. Quyết định công nhận"
    DateTime updatedAt
  }
  handover_items {
    String id PK
    String handoverId FK
    HandoverItemKind kind "ROLE / TASK / ASSET"
    String title
    Role role "tùy chọn. MEMBER / DEPARTMENT_MANAGER / BOARD / TECH_ADMIN / TESTER"
    OfficerPosition position "tùy chọn. CHAIR / VICE_STANDING / VICE_ACADEMIC / DEPARTMENT_HEAD"
    String departmentId FK "tùy chọn"
    String refType "tùy chọn. PROJECT, ROUND, YEAR_PROGRAM, DATA_REQUEST, ASSET"
    String refId "tùy chọn"
    String fromUserId FK "tùy chọn"
    String toUserId FK "tùy chọn"
    String note "tùy chọn"
    DateTime oldRemovedAt "tùy chọn. Đã gỡ người cũ, đã đổi mật khẩu"
    DateTime acceptedAt "tùy chọn"
    String userRoleId FK "tùy chọn. Vai đã tạo, để không tạo hai lần"
    String roleDecisionId FK "tùy chọn. Quyết định chờ TECH_ADMIN khác thực hiện"
  }
  shared_assets {
    String id PK
    String name UK
    String purpose "tùy chọn"
    String address "tùy chọn"
    String recovery "tùy chọn. Lấy lại bằng cách nào"
    String holderId FK "tùy chọn"
    String backupId FK "tùy chọn"
    DateTime expiresAt "tùy chọn"
    DateTime archivedAt "tùy chọn"
    DateTime createdAt
    DateTime updatedAt
  }
  site_pages {
    String key PK
    Json draft
    Json live "tùy chọn"
    DateTime publishedAt "tùy chọn"
    DateTime updatedAt
  }
  site_page_versions {
    String id PK
    String pageKey FK
    Json data
    String note
    String publishedById FK "tùy chọn"
    DateTime publishedAt
  }
  ledger_entries {
    String id PK
    LedgerKind kind "INCOME / EXPENSE"
    Int amount "Nguyên đồng, luôn lớn hơn 0"
    String title
    DateTime occurredOn "0 giờ Việt Nam của ngày thu, chi"
    String eventId FK "tùy chọn"
    String receiptId UK, FK "tùy chọn"
    String createdById FK
    DateTime archivedAt "tùy chọn. Đã bỏ khỏi sổ, không tính vào tổng"
    DateTime createdAt
    DateTime updatedAt
  }

  users }o--|o users : "mentor"
  users }o--|o users : "lockedBy"
  users }o--|o departments : "department"
  role_decisions }o--|| users : "user"
  role_decisions }o--|o user_roles : "userRole"
  role_decisions }o--|| users : "decidedBy"
  role_decisions }o--|o users : "executedBy"
  user_roles }o--|| users : "user"
  user_roles }o--|o departments : "department"
  user_roles }o--|o users : "grantedBy"
  user_roles }o--|o users : "revokedBy"
  sessions }o--|| users : "user"
  password_links |o--|| users : "user"
  two_factor_recovery_codes }o--|| users : "user"
  two_factor_resets }o--|| users : "user"
  two_factor_resets }o--|| users : "requestedBy"
  two_factor_resets }o--|o users : "executedBy"
  two_factor_resets }o--|o users : "cancelledBy"
  posts }o--|o departments : "audienceDepartment"
  posts }o--|| users : "author"
  posts }o--|o departments : "department"
  posts }o--|o users : "publishedBy"
  posts }o--|o events : "event"
  events }o--|o departments : "department"
  events }o--|| users : "createdBy"
  events }o--|o users : "attendanceFinalizedBy"
  events }o--|o stored_files : "rulesFile"
  event_registrations }o--|| events : "event"
  event_registrations }o--|o users : "user"
  event_registrations }o--|o users : "addedBy"
  event_registrations }o--|o users : "appealWitness"
  event_registrations }o--|o event_prizes : "prize"
  event_organizers }o--|| events : "event"
  event_organizers }o--|| users : "user"
  event_papers }o--|| events : "event"
  event_papers }o--|o stored_files : "storedFile"
  survey_responses }o--|| events : "event"
  contest_scores }o--|| event_registrations : "registration"
  event_prizes }o--|| events : "event"
  certificates }o--|o users : "user"
  certificates }o--|o event_registrations : "registration"
  certificates |o--|o member_reviews : "review"
  certificates }o--|o users : "issuedBy"
  projects }o--|o departments : "department"
  projects }o--|| users : "createdBy"
  project_members }o--|| projects : "project"
  project_members }o--|| users : "user"
  project_milestones }o--|| projects : "project"
  project_logs }o--|| projects : "project"
  project_logs }o--|| users : "author"
  recruitment_rounds }o--|| users : "createdBy"
  membership_applications }o--|| recruitment_rounds : "recruitmentRound"
  membership_applications }o--|o departments : "desiredDepartment"
  membership_applications }o--|o users : "reviewedBy"
  membership_applications }o--|o departments : "decidedDepartment"
  membership_applications }o--|o users : "decidedBy"
  membership_applications }o--|o users : "resultNotifiedBy"
  membership_applications }o--|o users : "offerRepliedBy"
  membership_applications |o--|o users : "convertedUser"
  application_status_histories }o--|| membership_applications : "application"
  application_status_histories }o--|o users : "changedBy"
  interviews }o--|| membership_applications : "application"
  interviews }o--|o users : "invitedBy"
  interviews }o--|| users : "createdBy"
  interview_assessments }o--|| interviews : "interview"
  interview_assessments }o--|| users : "interviewer"
  recruitment_invites }o--|| recruitment_rounds : "recruitmentRound"
  recruitment_invites }o--|o departments : "department"
  recruitment_invites |o--|o membership_applications : "application"
  recruitment_invites }o--|| users : "createdBy"
  notification_deliveries }o--|o departments : "department"
  mailings }o--|| users : "createdBy"
  mailings }o--|o users : "sentBy"
  message_templates }o--|| users : "updatedBy"
  audit_logs }o--|o users : "actor"
  consent_records }o--|o users : "askedBy"
  data_requests }o--|o users : "requester"
  data_requests }o--|o users : "handledBy"
  data_requests |o--|o export_files : "exportFile"
  stored_files }o--|| users : "uploadedBy"
  documents }o--|o departments : "department"
  documents }o--|| users : "createdBy"
  documents }o--|o events : "event"
  documents }o--|o projects : "project"
  documents }o--|o users : "archivedBy"
  document_versions }o--|| documents : "document"
  document_versions }o--|| stored_files : "storedFile"
  document_versions }o--|| users : "uploadedBy"
  export_files }o--|| users : "createdBy"
  export_files }o--|| users : "downloader"
  feed_posts }o--|| users : "author"
  feed_posts }o--|o departments : "department"
  feed_posts }o--|o users : "hiddenBy"
  feed_posts }o--|o events : "event"
  feed_posts |o--|o posts : "newsPost"
  feed_comments }o--|| feed_posts : "post"
  feed_comments }o--|| users : "author"
  feed_comments }o--|o feed_comments : "parent"
  feed_comments }o--|o users : "hiddenBy"
  feed_likes }o--|| feed_posts : "post"
  feed_likes }o--|| users : "user"
  feed_comment_likes }o--|| feed_comments : "comment"
  feed_comment_likes }o--|| users : "user"
  department_tasks }o--|o departments : "department"
  department_tasks }o--|o events : "event"
  department_tasks }o--|o users : "assignee"
  department_tasks }o--|| users : "createdBy"
  member_notices }o--|| users : "user"
  member_notices }o--|o users : "actor"
  member_status_changes }o--|| users : "user"
  member_status_changes }o--|| users : "createdBy"
  member_notes }o--|| users : "user"
  member_notes }o--|| users : "author"
  member_follow_ups }o--|| users : "user"
  member_follow_ups }o--|o users : "assignee"
  member_follow_ups }o--|| users : "createdBy"
  contacts |o--|o users : "user"
  contacts }o--|o users : "keeper"
  contacts }o--|o recruitment_rounds : "invitedRound"
  contacts }o--|o contacts : "mergedInto"
  event_contacts }o--|| events : "event"
  event_contacts }o--|| contacts : "contact"
  face_cards |o--|o users : "user"
  face_cards |o--|o contacts : "contact"
  face_cards }o--|o stored_files : "photoFile"
  achievements }o--|| users : "user"
  achievements }o--|o users : "reviewedBy"
  achievement_proofs }o--|| achievements : "achievement"
  achievement_proofs }o--|| stored_files : "storedFile"
  club_years }o--|o documents : "planDocument"
  year_programs }o--|| club_years : "clubYear"
  year_programs }o--|o users : "owner"
  year_programs |o--|o events : "event"
  year_programs }o--|o projects : "project"
  year_programs }o--|o recruitment_rounds : "recruitmentRound"
  year_programs }o--|o year_programs : "copiedFrom"
  club_year_officers }o--|| club_years : "clubYear"
  club_year_officers }o--|o departments : "department"
  club_year_officers }o--|o users : "user"
  club_year_members }o--|| club_years : "clubYear"
  club_year_members }o--|| users : "user"
  club_year_members }o--|o departments : "department"
  semester_reports }o--|| club_years : "clubYear"
  semester_reports }o--|o documents : "submittedDocument"
  member_reviews }o--|| club_years : "clubYear"
  member_reviews }o--|| users : "user"
  member_reviews }o--|| users : "reviewer"
  handovers |o--|| club_years : "clubYear"
  handovers }o--|o documents : "minutesDocument"
  handovers }o--|o documents : "proposalDocument"
  handovers }o--|o documents : "decisionDocument"
  handover_items }o--|| handovers : "handover"
  handover_items }o--|o departments : "department"
  handover_items }o--|o users : "fromUser"
  handover_items }o--|o users : "toUser"
  handover_items }o--|o user_roles : "userRole"
  handover_items }o--|o role_decisions : "roleDecision"
  shared_assets }o--|o users : "holder"
  shared_assets }o--|o users : "backup"
  site_page_versions }o--|| site_pages : "page"
  site_page_versions }o--|o users : "publishedBy"
  ledger_entries }o--|o events : "event"
  ledger_entries |o--|o stored_files : "receipt"
  ledger_entries }o--|| users : "createdBy"
```

## Giá trị trạng thái (enum)

| Enum | Giá trị |
| --- | --- |
| `Role` | `MEMBER`, `DEPARTMENT_MANAGER`, `BOARD`, `TECH_ADMIN`, `TESTER` |
| `AccountStatus` | `PENDING_ACTIVATION`, `ACTIVE`, `LOCKED`, `INACTIVE` |
| `MemberStatus` | `ACTIVE`, `PAUSED`, `LEFT`, `ALUMNI` |
| `DepartmentStatus` | `ACTIVE`, `ARCHIVED` |
| `DocumentScope` | `DEPARTMENT`, `CLUB` |
| `DocumentStatus` | `ACTIVE`, `ARCHIVED` |
| `ContentStatus` | `DRAFT`, `PUBLISHED`, `ARCHIVED` |
| `ContentScope` | `PUBLIC`, `INTERNAL` |
| `PostAudience` | `ALL`, `DEPARTMENT`, `ROLES` |
| `ProjectType` | `PROJECT`, `PRODUCT` |
| `ProjectStage` | `BUILDING`, `COMING_SOON`, `RUNNING`, `DONE` |
| `ApplicationStatus` | `NEW`, `REVIEWING`, `INTERVIEW`, `WAITLISTED`, `ACCEPTED`, `REJECTED`, `WITHDRAWN` |
| `ApplicationSource` | `WEB`, `IMPORT`, `INVITE` |
| `ApplicationDecision` | `ACCEPT`, `WAITLIST`, `REJECT` |
| `OfferReply` | `JOIN`, `DECLINE` |
| `InterviewMode` | `IN_PERSON`, `ONLINE` |
| `InterviewStatus` | `SCHEDULED`, `NO_SHOW`, `CANCELLED` |
| `InterviewRecommendation` | `YES`, `UNSURE`, `NO` |
| `RoleAssignmentStatus` | `PENDING`, `ACTIVE`, `EXPIRED`, `REVOKED` |
| `EventStatus` | `DRAFT`, `PUBLISHED`, `CANCELLED`, `ENDED`, `ARCHIVED` |
| `EventAudience` | `PUBLIC`, `CLUB`, `DEPARTMENT` |
| `EventRegistrationStatus` | `REGISTERED`, `CANCELLED` |
| `EventAttendanceStatus` | `NOT_MARKED`, `PRESENT`, `EXCUSED`, `ABSENT` |
| `EventClubRole` | `HOST`, `CO_HOST`, `SUPPORT` |
| `GuestKind` | `UMT`, `OTHER_SCHOOL`, `WORKING` |
| `BusyReason` | `EXAM`, `STUDY`, `HOMETOWN`, `WORK`, `OTHER` |
| `TaskPhase` | `BEFORE`, `DURING`, `AFTER` |
| `TaskAuto` | `SHOW_CODE`, `FINALIZE`, `RECAP_POST`, `SUBMIT_REPORT` |
| `EventPaperKind` | `PLAN`, `PROPOSAL`, `ROOM`, `BUDGET`, `REPORT` |
| `EventPaperStatus` | `SUBMITTED`, `APPROVED`, `RETURNED` |
| `ContestRound` | `QUALIFIER`, `FINAL` |
| `CertificateKind` | `ATTENDANCE`, `CONTEST`, `TENURE`, `PRAISE` |
| `RecruitmentRoundStatus` | `DRAFT`, `OPEN`, `CLOSED`, `ARCHIVED` |
| `DeliveryStatus` | `PENDING`, `SENDING`, `RETRY`, `SENT`, `FAILED` |
| `AuditActorType` | `USER`, `SERVICE` |
| `AuditCategory` | `BUSINESS`, `SECURITY`, `OPERATIONS` |
| `AuditResult` | `SUCCESS`, `FAILURE` |
| `ConsentSubjectType` | `APPLICATION`, `EVENT_REGISTRATION`, `USER`, `RECRUITMENT_REMINDER`, `CONTACT` |
| `ConsentPurpose` | `RECRUITMENT_PROCESSING`, `EVENT_REGISTRATION`, `PUBLIC_NAME`, `PUBLIC_PHOTO`, `PUBLIC_PROFILE`, `EVENT_MEDIA`, `RECRUITMENT_REMINDER`, `CONTACT_KEEP` |
| `DataRequestType` | `EXPORT`, `CORRECTION`, `DELETION`, `STOP_CONTACT`, `PHOTO_REMOVAL` |
| `DataRequestStatus` | `NEW`, `PROCESSING`, `COMPLETED`, `REJECTED` |
| `DataScope` | `PROFILE`, `ACTIVITY`, `RECRUITMENT`, `CONSENT` |
| `FilePurpose` | `CONTENT_IMAGE`, `AVATAR`, `DOCUMENT`, `COVER`, `FEED_IMAGE`, `EVENT_RULES`, `RECEIPT`, `ACHIEVEMENT_PROOF` |
| `FileVisibility` | `PUBLIC`, `INTERNAL` |
| `FileScanStatus` | `PENDING`, `CLEAN`, `REJECTED` |
| `ExportFileStatus` | `CREATING`, `READY`, `EXPIRED` |
| `RoleDecisionAction` | `GRANT`, `REVOKE`, `EXTEND` |
| `OfficerPosition` | `CHAIR`, `VICE_STANDING`, `VICE_ACADEMIC`, `DEPARTMENT_HEAD` |
| `RoleDecisionStatus` | `PENDING`, `EXECUTED`, `CANCELLED` |
| `TwoFactorResetStatus` | `PENDING`, `DONE`, `CANCELLED` |
| `MailingStatus` | `DRAFT`, `SENT`, `ARCHIVED` |
| `FeedAudience` | `ALL`, `DEPARTMENT` |
| `FeedPostStatus` | `ACTIVE`, `HIDDEN`, `ARCHIVED` |
| `FeedCommentStatus` | `ACTIVE`, `HIDDEN` |
| `MemberStatusAction` | `PAUSE`, `EXTEND`, `RESUME`, `GRADUATE`, `LEAVE`, `EXPEL` |
| `FollowUpSource` | `ABSENCE`, `MANUAL` |
| `FollowUpOutcome` | `BUSY_EXAM`, `BORED`, `CHANGE_DEPARTMENT`, `WANTS_PAUSE`, `OTHER` |
| `ContactGroup` | `ALUMNI`, `GUEST`, `PARTNER` |
| `PartnerKind` | `SPEAKER`, `SCHOOL`, `OUTSIDE` |
| `ContactHelp` | `TALK`, `MENTOR`, `JUDGE` |
| `AchievementStatus` | `PENDING`, `APPROVED`, `RETURNED`, `ARCHIVED` |
| `ClubYearStatus` | `PLANNED`, `RUNNING`, `CLOSED` |
| `YearProgramKind` | `PROGRAM`, `MARKER` |
| `YearProgramStatus` | `PLANNED`, `DONE`, `CANCELLED` |
| `ReviewLevel` | `HIGH`, `STEADY`, `LOW` |
| `HandoverStatus` | `DRAFT`, `SCHEDULED`, `DONE` |
| `HandoverItemKind` | `ROLE`, `TASK`, `ASSET` |
| `LedgerKind` | `INCOME`, `EXPENSE` |
