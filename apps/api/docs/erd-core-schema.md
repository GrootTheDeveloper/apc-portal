# Sơ đồ database (ERD)

> Sinh tự động từ `src/db/schema.prisma` bằng `pnpm --filter @apc/api db:erd`. Không sửa tay; sửa schema rồi chạy lại lệnh.

Ký hiệu: `PK` khóa chính, `FK` khóa ngoại, `UK` không được trùng. Đường nối: `||` bắt buộc đúng 1, `|o` 0 hoặc 1, `}o` 0 hoặc nhiều.

## Tổng quan

Chỉ có tên bảng và quan hệ, để nhìn nhanh bảng nào nối với bảng nào.

```mermaid
erDiagram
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
  two_factor_recovery_codes }o--|| users : "user"
  two_factor_resets }o--|| users : "user"
  two_factor_resets }o--|| users : "requestedBy"
  two_factor_resets }o--|o users : "executedBy"
  two_factor_resets }o--|o users : "cancelledBy"
  posts }o--|o departments : "audienceDepartment"
  posts }o--|| users : "author"
  posts }o--|o departments : "department"
  posts }o--|o users : "publishedBy"
  events }o--|o departments : "department"
  events }o--|| users : "createdBy"
  events }o--|o users : "attendanceFinalizedBy"
  event_registrations }o--|| events : "event"
  event_registrations }o--|o users : "user"
  projects }o--|o departments : "department"
  projects }o--|| users : "createdBy"
  project_members }o--|| projects : "project"
  project_members }o--|| users : "user"
  recruitment_rounds }o--|| users : "createdBy"
  membership_applications }o--|| recruitment_rounds : "recruitmentRound"
  membership_applications }o--|o departments : "desiredDepartment"
  membership_applications }o--|o users : "reviewedBy"
  membership_applications |o--|o users : "convertedUser"
  application_status_histories }o--|| membership_applications : "application"
  application_status_histories }o--|o users : "changedBy"
  notification_deliveries }o--|o departments : "department"
  audit_logs }o--|o users : "actor"
  data_requests }o--|| users : "requester"
  data_requests }o--|o users : "handledBy"
  data_requests |o--|o export_files : "exportFile"
  stored_files }o--|| users : "uploadedBy"
  documents }o--|o departments : "department"
  documents }o--|| users : "createdBy"
  document_versions }o--|| documents : "document"
  document_versions }o--|| stored_files : "storedFile"
  document_versions }o--|| users : "uploadedBy"
  export_files }o--|| users : "createdBy"
  export_files }o--|| users : "downloader"
  feed_posts }o--|| users : "author"
  feed_posts }o--|o departments : "department"
  feed_comments }o--|| feed_posts : "post"
  feed_comments }o--|| users : "author"
  feed_comments }o--|o feed_comments : "parent"
  feed_likes }o--|| feed_posts : "post"
  feed_likes }o--|| users : "user"
  feed_comment_likes }o--|| feed_comments : "comment"
  feed_comment_likes }o--|| users : "user"
  department_tasks }o--|| departments : "department"
  department_tasks }o--|| users : "createdBy"
```

## Chi tiết từng bảng

```mermaid
erDiagram
  site_settings {
    String id PK
    Json info "{ name, description, mission, contactEmail, fanpage, officialLinks }"
    DateTime termEndsAt "tùy chọn"
    DateTime updatedAt
  }
  departments {
    String id PK
    String name
    String code UK
    String description "tùy chọn"
    String contactPoint "tùy chọn"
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
    String coverUrl "tùy chọn. Ảnh bìa hồ sơ trong portal, chỉ người đã đăng nhập xem được"
    String phoneNumber "tùy chọn"
    Json skills "tùy chọn"
    Json interestAreas "tùy chọn"
    String shareCode UK "tùy chọn. Mã trên link/QR thẻ thành viên /m/:code, sinh lười, đổi được (có chủ đích nằm trên URL công khai)"
    String departmentId FK "tùy chọn. Ban đang hoạt động; khác phạm vi quản lý trong user_roles"
    MemberStatus memberStatus "ACTIVE / PAUSED / LEFT. MEM-11: độc lập AccountStatus, trừ LEFT kéo theo INACTIVE"
    DateTime deactivatedAt "tùy chọn. A5: lúc chuyển INACTIVE; B7 dùng để tính hạn lưu giữ dữ liệu"
    DateTime createdAt
    DateTime updatedAt
  }
  role_decisions {
    String id PK
    RoleDecisionAction action "GRANT / REVOKE"
    Role role "MEMBER / DEPARTMENT_MANAGER / BOARD / TECH_ADMIN. hiện chỉ dùng cho TECH_ADMIN"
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
    Role role "MEMBER / DEPARTMENT_MANAGER / BOARD / TECH_ADMIN"
    String departmentId FK "tùy chọn. Bắt buộc khi role = DEPARTMENT_MANAGER (RP-02)"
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
    PostAudience audience "tùy chọn"
    String audienceDepartmentId FK "tùy chọn"
    Role audienceRoles "MEMBER / DEPARTMENT_MANAGER / BOARD / TECH_ADMIN. Rỗng khi audience khác ROLES"
    String authorId FK
    String departmentId FK "tùy chọn"
    String publishedById FK "tùy chọn"
    DateTime publishedAt "tùy chọn"
    String metaTitle "tùy chọn. SEO-01"
    String metaDescription "tùy chọn"
    DateTime createdAt
    DateTime updatedAt
  }
  events {
    String id PK
    String title
    String slug UK
    String description
    String coverImageUrl "tùy chọn"
    String eventType "Loại/chuyên mục: Workshop, Training, Contest..."
    EventStatus status "DRAFT / PUBLISHED / CANCELLED / ENDED / ARCHIVED"
    EventAudience audience "EVT-02; departmentId bên dưới là ban quản lý, không phải đối tượng"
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
    DateTime createdAt
    DateTime updatedAt
  }
  project_members {
    String projectId FK
    String userId FK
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
    ApplicationStatus status "NEW / REVIEWING / INTERVIEW / ACCEPTED / REJECTED / WITHDRAWN"
    String internalNote "tùy chọn. BR-07: không hiển thị cho ứng viên"
    String reviewedById FK "tùy chọn"
    DateTime reviewedAt "tùy chọn"
    String convertedUserId UK, FK "tùy chọn"
    DateTime convertedAt "tùy chọn"
    DateTime submittedAt
    DateTime updatedAt
  }
  application_status_histories {
    String id PK
    String applicationId FK
    ApplicationStatus fromStatus "NEW / REVIEWING / INTERVIEW / ACCEPTED / REJECTED / WITHDRAWN"
    ApplicationStatus toStatus "NEW / REVIEWING / INTERVIEW / ACCEPTED / REJECTED / WITHDRAWN"
    String reason "tùy chọn. Bắt buộc khi Ban Chủ nhiệm rút đơn thay ứng viên"
    String changedById FK "tùy chọn"
    DateTime changedAt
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
  audit_logs {
    String id PK
    AuditActorType actorType "USER / SERVICE"
    String actorId FK "tùy chọn"
    String serviceName "tùy chọn"
    Role actorRole "tùy chọn. MEMBER / DEPARTMENT_MANAGER / BOARD / TECH_ADMIN"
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
    ConsentSubjectType subjectType "APPLICATION / EVENT_REGISTRATION / USER"
    String subjectId
    ConsentPurpose purpose "RECRUITMENT_PROCESSING / EVENT_REGISTRATION / PUBLIC_NAME / PUBLIC_PHOTO"
    String targetType "tùy chọn"
    String targetId "tùy chọn"
    String policyVersion
    DateTime grantedAt
    DateTime revokedAt "tùy chọn"
  }
  data_requests {
    String id PK
    String requesterId FK
    DataRequestType type "EXPORT / CORRECTION / DELETION"
    String reason
    DataScope scopes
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
    FilePurpose purpose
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
    Role allowedRoles "MEMBER / DEPARTMENT_MANAGER / BOARD / TECH_ADMIN. Rỗng: mọi thành viên trong phạm vi; nếu có thì cần một vai…"
    DocumentStatus status "ACTIVE / ARCHIVED"
    String createdById FK
    DateTime createdAt
    DateTime updatedAt
  }
  document_versions {
    String id PK
    String documentId FK
    Int versionNumber
    String storedFileId FK
    String uploadedById FK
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
    FeedPostStatus status "ACTIVE / ARCHIVED"
    DateTime createdAt
    DateTime updatedAt
  }
  feed_comments {
    String id PK
    String postId FK
    String authorId FK
    String parentId FK "tùy chọn. Trả lời một bình luận gốc; chỉ một cấp"
    String body "Tối đa 500 ký tự"
    FeedCommentStatus status "ACTIVE / HIDDEN"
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
    String departmentId FK
    String title "Tối đa 200 ký tự"
    DateTime dueAt "tùy chọn"
    DateTime doneAt "tùy chọn"
    DateTime archivedAt "tùy chọn. Không xóa vật lý (BR-13)"
    String createdById FK
    DateTime createdAt
    DateTime updatedAt
  }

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
  two_factor_recovery_codes }o--|| users : "user"
  two_factor_resets }o--|| users : "user"
  two_factor_resets }o--|| users : "requestedBy"
  two_factor_resets }o--|o users : "executedBy"
  two_factor_resets }o--|o users : "cancelledBy"
  posts }o--|o departments : "audienceDepartment"
  posts }o--|| users : "author"
  posts }o--|o departments : "department"
  posts }o--|o users : "publishedBy"
  events }o--|o departments : "department"
  events }o--|| users : "createdBy"
  events }o--|o users : "attendanceFinalizedBy"
  event_registrations }o--|| events : "event"
  event_registrations }o--|o users : "user"
  projects }o--|o departments : "department"
  projects }o--|| users : "createdBy"
  project_members }o--|| projects : "project"
  project_members }o--|| users : "user"
  recruitment_rounds }o--|| users : "createdBy"
  membership_applications }o--|| recruitment_rounds : "recruitmentRound"
  membership_applications }o--|o departments : "desiredDepartment"
  membership_applications }o--|o users : "reviewedBy"
  membership_applications |o--|o users : "convertedUser"
  application_status_histories }o--|| membership_applications : "application"
  application_status_histories }o--|o users : "changedBy"
  notification_deliveries }o--|o departments : "department"
  audit_logs }o--|o users : "actor"
  data_requests }o--|| users : "requester"
  data_requests }o--|o users : "handledBy"
  data_requests |o--|o export_files : "exportFile"
  stored_files }o--|| users : "uploadedBy"
  documents }o--|o departments : "department"
  documents }o--|| users : "createdBy"
  document_versions }o--|| documents : "document"
  document_versions }o--|| stored_files : "storedFile"
  document_versions }o--|| users : "uploadedBy"
  export_files }o--|| users : "createdBy"
  export_files }o--|| users : "downloader"
  feed_posts }o--|| users : "author"
  feed_posts }o--|o departments : "department"
  feed_comments }o--|| feed_posts : "post"
  feed_comments }o--|| users : "author"
  feed_comments }o--|o feed_comments : "parent"
  feed_likes }o--|| feed_posts : "post"
  feed_likes }o--|| users : "user"
  feed_comment_likes }o--|| feed_comments : "comment"
  feed_comment_likes }o--|| users : "user"
  department_tasks }o--|| departments : "department"
  department_tasks }o--|| users : "createdBy"
```

## Giá trị trạng thái (enum)

| Enum | Giá trị |
| --- | --- |
| `Role` | `MEMBER`, `DEPARTMENT_MANAGER`, `BOARD`, `TECH_ADMIN` |
| `AccountStatus` | `PENDING_ACTIVATION`, `ACTIVE`, `LOCKED`, `INACTIVE` |
| `MemberStatus` | `ACTIVE`, `PAUSED`, `LEFT` |
| `DepartmentStatus` | `ACTIVE`, `ARCHIVED` |
| `DocumentScope` | `DEPARTMENT`, `CLUB` |
| `DocumentStatus` | `ACTIVE`, `ARCHIVED` |
| `ContentStatus` | `DRAFT`, `PUBLISHED`, `ARCHIVED` |
| `ContentScope` | `PUBLIC`, `INTERNAL` |
| `PostAudience` |  |
| `ProjectType` | `PROJECT`, `PRODUCT` |
| `ApplicationStatus` | `NEW`, `REVIEWING`, `INTERVIEW`, `ACCEPTED`, `REJECTED`, `WITHDRAWN` |
| `RoleAssignmentStatus` | `PENDING`, `ACTIVE`, `EXPIRED`, `REVOKED` |
| `EventStatus` | `DRAFT`, `PUBLISHED`, `CANCELLED`, `ENDED`, `ARCHIVED` |
| `EventAudience` |  |
| `EventRegistrationStatus` | `REGISTERED`, `CANCELLED` |
| `EventAttendanceStatus` | `NOT_MARKED`, `PRESENT`, `EXCUSED`, `ABSENT` |
| `RecruitmentRoundStatus` | `DRAFT`, `OPEN`, `CLOSED`, `ARCHIVED` |
| `DeliveryStatus` | `PENDING`, `SENDING`, `RETRY`, `SENT`, `FAILED` |
| `AuditActorType` | `USER`, `SERVICE` |
| `AuditCategory` | `BUSINESS`, `SECURITY`, `OPERATIONS` |
| `AuditResult` | `SUCCESS`, `FAILURE` |
| `ConsentSubjectType` | `APPLICATION`, `EVENT_REGISTRATION`, `USER` |
| `ConsentPurpose` | `RECRUITMENT_PROCESSING`, `EVENT_REGISTRATION`, `PUBLIC_NAME`, `PUBLIC_PHOTO` |
| `DataRequestType` | `EXPORT`, `CORRECTION`, `DELETION` |
| `DataRequestStatus` | `NEW`, `PROCESSING`, `COMPLETED`, `REJECTED` |
| `DataScope` |  |
| `FilePurpose` |  |
| `FileVisibility` | `PUBLIC`, `INTERNAL` |
| `FileScanStatus` | `PENDING`, `CLEAN`, `REJECTED` |
| `ExportFileStatus` | `CREATING`, `READY`, `EXPIRED` |
| `RoleDecisionAction` | `GRANT`, `REVOKE` |
| `RoleDecisionStatus` | `PENDING`, `EXECUTED`, `CANCELLED` |
| `TwoFactorResetStatus` | `PENDING`, `DONE`, `CANCELLED` |
| `FeedAudience` | `ALL`, `DEPARTMENT` |
| `FeedPostStatus` | `ACTIVE`, `ARCHIVED` |
| `FeedCommentStatus` | `ACTIVE`, `HIDDEN` |
