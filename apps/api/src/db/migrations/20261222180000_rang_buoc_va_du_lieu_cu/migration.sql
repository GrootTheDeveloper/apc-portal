-- Prisma chưa khai báo được các ràng buộc này nên viết tay.
CREATE UNIQUE INDEX "club_years_one_running" ON "club_years" ("status") WHERE "status" = 'RUNNING';
CREATE UNIQUE INDEX "interviews_one_scheduled" ON "interviews" ("applicationId") WHERE "status" = 'SCHEDULED';
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_rating_check" CHECK ("rating" BETWEEN 1 AND 5);
ALTER TABLE "semester_reports" ADD CONSTRAINT "semester_reports_term_check" CHECK ("term" BETWEEN 0 AND 3);
ALTER TABLE "member_reviews" ADD CONSTRAINT "member_reviews_term_check" CHECK ("term" BETWEEN 1 AND 3);
ALTER TABLE "contest_scores" ADD CONSTRAINT "contest_scores_value_check" CHECK ("points" >= 0 AND "seconds" >= 0);
ALTER TABLE "face_cards" ADD CONSTRAINT "face_cards_owner_check" CHECK (num_nonnulls("userId", "contactId") = 1);
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_owner_check" CHECK (num_nonnulls("userId", "registrationId") >= 1);
ALTER TABLE "department_tasks" ADD CONSTRAINT "department_tasks_owner_check" CHECK (num_nonnulls("departmentId", "eventId") = 1);
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_subject_check" CHECK (num_nonnulls("requesterId", "subjectName") >= 1);

-- Dữ liệu đang có. Các mốc lấy updatedAt vì trước đây không ghi riêng.
UPDATE "events" SET "cancelledAt" = "updatedAt" WHERE "status" = 'CANCELLED' AND "cancelledAt" IS NULL;
UPDATE "posts" SET "archivedAt" = "updatedAt" WHERE "status" = 'ARCHIVED' AND "archivedAt" IS NULL;
UPDATE "documents" SET "archivedAt" = "updatedAt" WHERE "status" = 'ARCHIVED' AND "archivedAt" IS NULL;

-- Dự án đã công khai và có link dùng thử là đang chạy; còn lại giữ mặc định "Đang làm".
UPDATE "projects" SET "stage" = 'RUNNING' WHERE "status" = 'PUBLISHED' AND "projectUrl" IS NOT NULL;

-- Đơn đã có kết quả thì coi như đã chốt và đã báo, vì trước đây đổi trạng thái là gửi thư luôn.
UPDATE "membership_applications" SET
  "decision" = CASE "status" WHEN 'ACCEPTED' THEN 'ACCEPT'::"ApplicationDecision" ELSE 'REJECT'::"ApplicationDecision" END,
  "decidedDepartmentId" = CASE "status" WHEN 'ACCEPTED' THEN "desiredDepartmentId" END,
  "decidedAt" = COALESCE("reviewedAt", "updatedAt"),
  "decidedById" = "reviewedById",
  "resultNotifiedAt" = COALESCE("reviewedAt", "updatedAt"),
  "resultNotifiedById" = "reviewedById"
WHERE "status" IN ('ACCEPTED', 'REJECTED') AND "decision" IS NULL;
UPDATE "membership_applications" SET "offerReply" = 'JOIN', "offerRepliedAt" = "convertedAt" WHERE "convertedUserId" IS NOT NULL AND "offerReply" IS NULL;

-- Trước đây khách bắt buộc khai MSSV, nên có MSSV là khách UMT.
UPDATE "event_registrations" SET "guestKind" = 'UMT' WHERE "guestStudentId" IS NOT NULL AND "guestKind" IS NULL;

-- Năm học bắt đầu 01/09 giờ Việt Nam.
UPDATE "recruitment_rounds" SET "clubYear" = EXTRACT(YEAR FROM "opensAt" + INTERVAL '7 hours' - INTERVAL '8 months')::int WHERE "clubYear" IS NULL;

-- Năm đang chạy lúc cổng mở; các năm khác nhập ở trang Các năm.
INSERT INTO "club_years" ("startYear", "status", "updatedAt")
SELECT 2026, 'RUNNING', CURRENT_TIMESTAMP WHERE NOT EXISTS (SELECT 1 FROM "club_years" WHERE "status" = 'RUNNING')
ON CONFLICT ("startYear") DO NOTHING;
