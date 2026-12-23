-- AlterEnum
ALTER TYPE "CertificateKind" ADD VALUE 'PRAISE';

-- AlterTable
ALTER TABLE "certificates" ADD COLUMN     "reviewId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "certificates_reviewId_key" ON "certificates"("reviewId");

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "member_reviews"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Viết tay từ đây.

-- registrationId trống không chặn trùng được, nên giấy thời gian và vai cần index riêng.
CREATE UNIQUE INDEX "certificates_one_tenure" ON "certificates" ("userId") WHERE "kind" = 'TENURE';
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_tenure_user_check" CHECK ("kind" <> 'TENURE' OR "userId" IS NOT NULL);

-- Migration trước lấy người chốt từ reviewedBy, cột này đổi mỗi lần sửa ghi chú. Lấy lại từ lịch sử trạng thái.
-- Dòng do migration trước ghi có giờ chốt trùng giờ báo.
UPDATE "membership_applications" a SET
  "decidedById" = h."changedById",
  "decidedAt" = h."changedAt",
  "resultNotifiedById" = h."changedById",
  "resultNotifiedAt" = h."changedAt"
FROM (
  SELECT DISTINCT ON ("applicationId", "toStatus") "applicationId", "toStatus", "changedById", "changedAt"
  FROM "application_status_histories"
  ORDER BY "applicationId", "toStatus", "changedAt" DESC
) h
WHERE h."applicationId" = a."id" AND h."toStatus" = a."status" AND a."status" IN ('ACCEPTED', 'REJECTED')
  AND a."decidedAt" = a."resultNotifiedAt" AND a."decidedById" IS NOT DISTINCT FROM a."resultNotifiedById";

-- Đơn đã thành tài khoản thì ban nhận là ban của tài khoản đó.
UPDATE "membership_applications" a SET "decidedDepartmentId" = u."departmentId"
FROM "users" u
WHERE u."id" = a."convertedUserId" AND u."departmentId" IS NOT NULL AND a."decidedAt" = a."resultNotifiedAt";

-- Khách trường khác trước đây cũng phải khai MSSV, nên chỉ email trường mới cho biết là khách UMT.
UPDATE "event_registrations" SET "guestKind" = NULL
WHERE "guestKind" = 'UMT' AND "guestEmail" !~* '@(st\.)?umt\.edu\.vn$';

-- Người vào CLB qua đơn trên cổng thì đã biết ngày vào.
UPDATE "users" u SET "joinedAt" = a."convertedAt"
FROM "membership_applications" a
WHERE a."convertedUserId" = u."id" AND u."joinedAt" IS NULL AND a."convertedAt" IS NOT NULL;
