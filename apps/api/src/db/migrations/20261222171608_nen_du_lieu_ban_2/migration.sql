-- CreateEnum
CREATE TYPE "ProjectStage" AS ENUM ('BUILDING', 'COMING_SOON', 'RUNNING', 'DONE');

-- CreateEnum
CREATE TYPE "ApplicationSource" AS ENUM ('WEB', 'IMPORT', 'INVITE');

-- CreateEnum
CREATE TYPE "ApplicationDecision" AS ENUM ('ACCEPT', 'WAITLIST', 'REJECT');

-- CreateEnum
CREATE TYPE "OfferReply" AS ENUM ('JOIN', 'DECLINE');

-- CreateEnum
CREATE TYPE "InterviewMode" AS ENUM ('IN_PERSON', 'ONLINE');

-- CreateEnum
CREATE TYPE "InterviewStatus" AS ENUM ('SCHEDULED', 'NO_SHOW', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InterviewRecommendation" AS ENUM ('YES', 'UNSURE', 'NO');

-- CreateEnum
CREATE TYPE "EventClubRole" AS ENUM ('HOST', 'CO_HOST', 'SUPPORT');

-- CreateEnum
CREATE TYPE "GuestKind" AS ENUM ('UMT', 'OTHER_SCHOOL', 'WORKING');

-- CreateEnum
CREATE TYPE "BusyReason" AS ENUM ('EXAM', 'STUDY', 'HOMETOWN', 'WORK', 'OTHER');

-- CreateEnum
CREATE TYPE "TaskPhase" AS ENUM ('BEFORE', 'DURING', 'AFTER');

-- CreateEnum
CREATE TYPE "TaskAuto" AS ENUM ('SHOW_CODE', 'FINALIZE', 'RECAP_POST', 'SUBMIT_REPORT');

-- CreateEnum
CREATE TYPE "EventPaperKind" AS ENUM ('PLAN', 'PROPOSAL', 'ROOM', 'BUDGET', 'REPORT');

-- CreateEnum
CREATE TYPE "EventPaperStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'RETURNED');

-- CreateEnum
CREATE TYPE "ContestRound" AS ENUM ('QUALIFIER', 'FINAL');

-- CreateEnum
CREATE TYPE "CertificateKind" AS ENUM ('ATTENDANCE', 'CONTEST', 'TENURE');

-- CreateEnum
CREATE TYPE "OfficerPosition" AS ENUM ('CHAIR', 'VICE_STANDING', 'VICE_ACADEMIC', 'DEPARTMENT_HEAD');

-- CreateEnum
CREATE TYPE "MemberStatusAction" AS ENUM ('PAUSE', 'EXTEND', 'RESUME', 'GRADUATE', 'LEAVE', 'EXPEL');

-- CreateEnum
CREATE TYPE "FollowUpSource" AS ENUM ('ABSENCE', 'MANUAL');

-- CreateEnum
CREATE TYPE "FollowUpOutcome" AS ENUM ('BUSY_EXAM', 'BORED', 'CHANGE_DEPARTMENT', 'WANTS_PAUSE', 'OTHER');

-- CreateEnum
CREATE TYPE "ContactGroup" AS ENUM ('ALUMNI', 'GUEST', 'PARTNER');

-- CreateEnum
CREATE TYPE "PartnerKind" AS ENUM ('SPEAKER', 'SCHOOL', 'OUTSIDE');

-- CreateEnum
CREATE TYPE "ContactHelp" AS ENUM ('TALK', 'MENTOR', 'JUDGE');

-- CreateEnum
CREATE TYPE "ClubYearStatus" AS ENUM ('PLANNED', 'RUNNING', 'CLOSED');

-- CreateEnum
CREATE TYPE "YearProgramKind" AS ENUM ('PROGRAM', 'MARKER');

-- CreateEnum
CREATE TYPE "YearProgramStatus" AS ENUM ('PLANNED', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReviewLevel" AS ENUM ('HIGH', 'STEADY', 'LOW');

-- CreateEnum
CREATE TYPE "HandoverStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'DONE');

-- CreateEnum
CREATE TYPE "HandoverItemKind" AS ENUM ('ROLE', 'TASK', 'ASSET');

-- AlterEnum
ALTER TYPE "ApplicationStatus" ADD VALUE 'WAITLISTED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ConsentPurpose" ADD VALUE 'EVENT_MEDIA';
ALTER TYPE "ConsentPurpose" ADD VALUE 'RECRUITMENT_REMINDER';
ALTER TYPE "ConsentPurpose" ADD VALUE 'CONTACT_KEEP';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ConsentSubjectType" ADD VALUE 'RECRUITMENT_REMINDER';
ALTER TYPE "ConsentSubjectType" ADD VALUE 'CONTACT';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DataRequestType" ADD VALUE 'STOP_CONTACT';
ALTER TYPE "DataRequestType" ADD VALUE 'PHOTO_REMOVAL';

-- AlterEnum
ALTER TYPE "FeedPostStatus" ADD VALUE 'HIDDEN';

-- AlterEnum
ALTER TYPE "FilePurpose" ADD VALUE 'EVENT_RULES';

-- AlterEnum
ALTER TYPE "MemberStatus" ADD VALUE 'ALUMNI';

-- AlterEnum
ALTER TYPE "RoleDecisionAction" ADD VALUE 'EXTEND';

-- DropIndex
DROP INDEX "projects_status_idx";

-- AlterTable
ALTER TABLE "consent_records" ADD COLUMN     "askedAt" TIMESTAMP(3),
ADD COLUMN     "askedById" TEXT,
ADD COLUMN     "evidence" TEXT;

-- AlterTable
ALTER TABLE "data_requests" ADD COLUMN     "executedAt" TIMESTAMP(3),
ADD COLUMN     "imageUrl" TEXT,
ADD COLUMN     "subjectEmail" TEXT,
ADD COLUMN     "subjectName" TEXT,
ADD COLUMN     "subjectPhone" TEXT,
ADD COLUMN     "subjectStudentId" TEXT,
ALTER COLUMN "requesterId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "department_tasks" ADD COLUMN     "assigneeId" TEXT,
ADD COLUMN     "auto" "TaskAuto",
ADD COLUMN     "eventId" TEXT,
ADD COLUMN     "phase" "TaskPhase",
ALTER COLUMN "departmentId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "departments" ADD COLUMN     "fitFor" TEXT,
ADD COLUMN     "jobDescriptionUrl" TEXT,
ADD COLUMN     "zaloGroupUrl" TEXT;

-- AlterTable
ALTER TABLE "document_versions" ADD COLUMN     "note" TEXT;

-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" TEXT,
ADD COLUMN     "eventId" TEXT,
ADD COLUMN     "linkUrl" TEXT,
ADD COLUMN     "projectId" TEXT;

-- AlterTable
ALTER TABLE "event_registrations" ADD COLUMN     "addedById" TEXT,
ADD COLUMN     "answers" JSONB,
ADD COLUMN     "appealAt" TIMESTAMP(3),
ADD COLUMN     "appealNote" TEXT,
ADD COLUMN     "appealResolvedAt" TIMESTAMP(3),
ADD COLUMN     "appealWitnessId" TEXT,
ADD COLUMN     "busyAt" TIMESTAMP(3),
ADD COLUMN     "busyNote" TEXT,
ADD COLUMN     "busyReason" "BusyReason",
ADD COLUMN     "checkedInAt" TIMESTAMP(3),
ADD COLUMN     "guestClass" TEXT,
ADD COLUMN     "guestCohort" TEXT,
ADD COLUMN     "guestFaculty" TEXT,
ADD COLUMN     "guestKind" "GuestKind",
ADD COLUMN     "guestPhone" TEXT,
ADD COLUMN     "guestSchool" TEXT,
ADD COLUMN     "judgeAccount" TEXT,
ADD COLUMN     "noPhoto" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "notForPrize" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "notifiedAt" TIMESTAMP(3),
ADD COLUMN     "prizeId" TEXT,
ADD COLUMN     "roleLabel" TEXT,
ADD COLUMN     "surveyAnswered" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "teamName" TEXT;

-- AlterTable
ALTER TABLE "events" ADD COLUMN     "agenda" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "albumUrl" TEXT,
ADD COLUMN     "arriveAt" TIMESTAMP(3),
ADD COLUMN     "bringNote" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "checkInCode" TEXT,
ADD COLUMN     "checkInOpenedAt" TIMESTAMP(3),
ADD COLUMN     "clubRole" "EventClubRole" NOT NULL DEFAULT 'HOST',
ADD COLUMN     "dossierUrl" TEXT,
ADD COLUMN     "groupUrl" TEXT,
ADD COLUMN     "guestCertificate" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "handoverNote" TEXT,
ADD COLUMN     "mapUrl" TEXT,
ADD COLUMN     "noticeAt" TIMESTAMP(3),
ADD COLUMN     "partner" JSONB,
ADD COLUMN     "postponeReason" TEXT,
ADD COLUMN     "postponedAt" TIMESTAMP(3),
ADD COLUMN     "previousStartAt" TIMESTAMP(3),
ADD COLUMN     "publicNote" TEXT,
ADD COLUMN     "publishRequestedAt" TIMESTAMP(3),
ADD COLUMN     "qualifierEndAt" TIMESTAMP(3),
ADD COLUMN     "qualifierStartAt" TIMESTAMP(3),
ADD COLUMN     "questions" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "resultsPublishedAt" TIMESTAMP(3),
ADD COLUMN     "rulesFileId" TEXT,
ADD COLUMN     "seriesName" TEXT,
ADD COLUMN     "speaker" TEXT,
ADD COLUMN     "speakerNote" TEXT,
ADD COLUMN     "summary" TEXT,
ADD COLUMN     "surveyEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "surveyToken" TEXT,
ADD COLUMN     "teamSize" INTEGER;

-- AlterTable
ALTER TABLE "feed_posts" ADD COLUMN     "eventId" TEXT,
ADD COLUMN     "newsPostId" TEXT;

-- AlterTable
ALTER TABLE "membership_applications" ADD COLUMN     "decidedAt" TIMESTAMP(3),
ADD COLUMN     "decidedById" TEXT,
ADD COLUMN     "decidedDepartmentId" TEXT,
ADD COLUMN     "decision" "ApplicationDecision",
ADD COLUMN     "offerRepliedAt" TIMESTAMP(3),
ADD COLUMN     "offerRepliedById" TEXT,
ADD COLUMN     "offerReply" "OfferReply",
ADD COLUMN     "phoneNumber" TEXT,
ADD COLUMN     "replyDueAt" TIMESTAMP(3),
ADD COLUMN     "resultNotifiedAt" TIMESTAMP(3),
ADD COLUMN     "resultNotifiedById" TEXT,
ADD COLUMN     "source" "ApplicationSource" NOT NULL DEFAULT 'WEB';

-- AlterTable
ALTER TABLE "posts" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "draft" JSONB,
ADD COLUMN     "eventId" TEXT,
ADD COLUMN     "pinnedAt" TIMESTAMP(3),
ADD COLUMN     "submittedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "project_members" ADD COLUMN     "doneItems" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "isMentor" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "leftAt" TIMESTAMP(3),
ADD COLUMN     "part" TEXT,
ADD COLUMN     "since" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "draft" JSONB,
ADD COLUMN     "features" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "internal" JSONB,
ADD COLUMN     "order" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "problem" TEXT,
ADD COLUMN     "stage" "ProjectStage" NOT NULL DEFAULT 'BUILDING',
ADD COLUMN     "stageNote" TEXT,
ADD COLUMN     "summary" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "recruitment_rounds" ADD COLUMN     "allowUndecided" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "clubYear" INTEGER,
ADD COLUMN     "firstMeetingAt" TIMESTAMP(3),
ADD COLUMN     "importedStats" JSONB,
ADD COLUMN     "interviewFrom" TIMESTAMP(3),
ADD COLUMN     "interviewMode" "InterviewMode",
ADD COLUMN     "interviewQuestions" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "interviewTo" TIMESTAMP(3),
ADD COLUMN     "questionsDraft" JSONB,
ADD COLUMN     "replyDueAt" TIMESTAMP(3),
ADD COLUMN     "resultsBy" TIMESTAMP(3),
ADD COLUMN     "targetCount" INTEGER;

-- AlterTable
ALTER TABLE "site_settings" ADD COLUMN     "internal" JSONB;

-- AlterTable
ALTER TABLE "user_roles" ADD COLUMN     "position" "OfficerPosition";

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "bio" TEXT,
ADD COLUMN     "className" TEXT,
ADD COLUMN     "joinedAt" TIMESTAMP(3),
ADD COLUMN     "linkUrl" TEXT,
ADD COLUMN     "lockReason" TEXT,
ADD COLUMN     "lockedAt" TIMESTAMP(3),
ADD COLUMN     "lockedById" TEXT,
ADD COLUMN     "mentorId" TEXT,
ADD COLUMN     "onboarding" JSONB,
ADD COLUMN     "showZalo" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tagline" TEXT;

-- CreateTable
CREATE TABLE "event_organizers" (
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "isLead" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "event_organizers_pkey" PRIMARY KEY ("eventId","userId")
);

-- CreateTable
CREATE TABLE "event_papers" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "kind" "EventPaperKind" NOT NULL,
    "status" "EventPaperStatus" NOT NULL DEFAULT 'SUBMITTED',
    "statusDate" TIMESTAMP(3) NOT NULL,
    "place" TEXT,
    "note" TEXT,
    "storedFileId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "event_papers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "survey_responses" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,

    CONSTRAINT "survey_responses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contest_scores" (
    "registrationId" TEXT NOT NULL,
    "round" "ContestRound" NOT NULL,
    "points" INTEGER NOT NULL,
    "seconds" INTEGER NOT NULL,

    CONSTRAINT "contest_scores_pkey" PRIMARY KEY ("registrationId","round")
);

-- CreateTable
CREATE TABLE "event_prizes" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "order" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "event_prizes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "certificates" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "kind" "CertificateKind" NOT NULL,
    "userId" TEXT,
    "registrationId" TEXT,
    "recipientName" TEXT NOT NULL,
    "roleLabel" TEXT,
    "signerName" TEXT,
    "content" JSONB NOT NULL,
    "issuedById" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_milestones" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "doneAt" TIMESTAMP(3),

    CONSTRAINT "project_milestones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_logs" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interviews" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "mode" "InterviewMode" NOT NULL,
    "location" TEXT,
    "onlineUrl" TEXT,
    "status" "InterviewStatus" NOT NULL DEFAULT 'SCHEDULED',
    "inviteText" TEXT,
    "previousStartAt" TIMESTAMP(3),
    "rescheduleReason" TEXT,
    "rescheduleRequest" TEXT,
    "invitedAt" TIMESTAMP(3),
    "invitedById" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "interviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interview_assessments" (
    "interviewId" TEXT NOT NULL,
    "interviewerId" TEXT NOT NULL,
    "answers" JSONB,
    "recommendation" "InterviewRecommendation",
    "comment" TEXT,
    "submittedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "interview_assessments_pkey" PRIMARY KEY ("interviewId","interviewerId")
);

-- CreateTable
CREATE TABLE "recruitment_reminders" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phoneNumber" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "source" TEXT,
    "contactedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recruitment_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recruitment_invites" (
    "id" TEXT NOT NULL,
    "recruitmentRoundId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phoneNumber" TEXT NOT NULL,
    "departmentId" TEXT,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "applicationId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recruitment_invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_templates" (
    "key" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "message_templates_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "member_notices" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "actorId" TEXT,
    "refType" TEXT NOT NULL,
    "refId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_notices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_status_changes" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "action" "MemberStatusAction" NOT NULL,
    "reasonKind" TEXT,
    "note" TEXT,
    "effectiveAt" TIMESTAMP(3) NOT NULL,
    "returnAt" TIMESTAMP(3),
    "handover" JSONB,
    "appliedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_status_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_notes" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_follow_ups" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "source" "FollowUpSource" NOT NULL,
    "reason" TEXT,
    "assigneeId" TEXT,
    "messagedAt" TIMESTAMP(3),
    "outcome" "FollowUpOutcome",
    "outcomeNote" TEXT,
    "reviewAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "member_follow_ups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contacts" (
    "id" TEXT NOT NULL,
    "groups" "ContactGroup"[],
    "partnerKind" "PartnerKind",
    "userId" TEXT,
    "fullName" TEXT NOT NULL,
    "email" TEXT,
    "otherEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "phoneNumber" TEXT,
    "affiliation" TEXT,
    "cohort" TEXT,
    "major" TEXT,
    "graduatedYear" INTEGER,
    "pastRole" TEXT,
    "currentJob" TEXT,
    "currentCity" TEXT,
    "quote" TEXT,
    "helpWith" "ContactHelp"[] DEFAULT ARRAY[]::"ContactHelp"[],
    "answeredAt" TIMESTAMP(3),
    "note" TEXT,
    "keeperId" TEXT,
    "invitedAt" TIMESTAMP(3),
    "invitedRoundId" TEXT,
    "doNotContactAt" TIMESTAMP(3),
    "notSameIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "mergedIntoId" TEXT,
    "mergedAt" TIMESTAMP(3),
    "mergeBackup" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_contacts" (
    "eventId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "part" TEXT NOT NULL,

    CONSTRAINT "event_contacts_pkey" PRIMARY KEY ("eventId","contactId")
);

-- CreateTable
CREATE TABLE "face_cards" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "contactId" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "label" TEXT,
    "link" TEXT,
    "photoFileId" TEXT,
    "invitedAt" TIMESTAMP(3),
    "answeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "face_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "club_years" (
    "startYear" INTEGER NOT NULL,
    "status" "ClubYearStatus" NOT NULL DEFAULT 'PLANNED',
    "isManual" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "tag" TEXT,
    "headline" TEXT,
    "highlights" JSONB NOT NULL DEFAULT '[]',
    "semester2StartsAt" TIMESTAMP(3),
    "semester3StartsAt" TIMESTAMP(3),
    "targetPrograms" INTEGER,
    "targetVisits" INTEGER,
    "targetMembers" INTEGER,
    "targetPosts" INTEGER,
    "advisors" TEXT,
    "planDocumentId" TEXT,
    "manualStats" JSONB,
    "finalStats" JSONB,
    "closedAt" TIMESTAMP(3),
    "lockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "club_years_pkey" PRIMARY KEY ("startYear")
);

-- CreateTable
CREATE TABLE "year_programs" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "kind" "YearProgramKind" NOT NULL DEFAULT 'PROGRAM',
    "status" "YearProgramStatus" NOT NULL DEFAULT 'PLANNED',
    "inPlan" BOOLEAN NOT NULL DEFAULT true,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "month" DATE NOT NULL,
    "dateLabel" TEXT,
    "ownerId" TEXT,
    "eventId" TEXT,
    "projectId" TEXT,
    "recruitmentRoundId" TEXT,
    "attendeeText" TEXT,
    "rating" DECIMAL(2,1),
    "lesson" TEXT,
    "copiedFromId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "year_programs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "club_year_officers" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "position" "OfficerPosition" NOT NULL,
    "departmentId" TEXT,
    "userId" TEXT,
    "fullName" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),

    CONSTRAINT "club_year_officers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "club_year_members" (
    "year" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "departmentId" TEXT,
    "stayConfirmedAt" TIMESTAMP(3),

    CONSTRAINT "club_year_members_pkey" PRIMARY KEY ("year","userId")
);

-- CreateTable
CREATE TABLE "semester_reports" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "term" INTEGER NOT NULL,
    "fanpageFollowers" INTEGER,
    "fanpagePosts" INTEGER,
    "topPost" TEXT,
    "strengths" TEXT,
    "weaknesses" TEXT,
    "proposals" TEXT,
    "retentionText" TEXT,
    "copiedText" TEXT,
    "copiedAt" TIMESTAMP(3),
    "submittedDocumentId" TEXT,
    "reviewsFinalizedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "semester_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_reviews" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "term" INTEGER NOT NULL,
    "userId" TEXT NOT NULL,
    "level" "ReviewLevel" NOT NULL,
    "praise" TEXT,
    "praised" BOOLEAN NOT NULL DEFAULT false,
    "reviewerId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "member_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "handovers" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "effectiveAt" TIMESTAMP(3) NOT NULL,
    "status" "HandoverStatus" NOT NULL DEFAULT 'DRAFT',
    "minutesDocumentId" TEXT,
    "proposalDocumentId" TEXT,
    "decisionDocumentId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "handovers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "handover_items" (
    "id" TEXT NOT NULL,
    "handoverId" TEXT NOT NULL,
    "kind" "HandoverItemKind" NOT NULL,
    "title" TEXT NOT NULL,
    "role" "Role",
    "position" "OfficerPosition",
    "departmentId" TEXT,
    "refType" TEXT,
    "refId" TEXT,
    "fromUserId" TEXT,
    "toUserId" TEXT,
    "note" TEXT,
    "oldRemovedAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "userRoleId" TEXT,
    "roleDecisionId" TEXT,

    CONSTRAINT "handover_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shared_assets" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "purpose" TEXT,
    "address" TEXT,
    "recovery" TEXT,
    "holderId" TEXT,
    "backupId" TEXT,
    "expiresAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shared_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "site_pages" (
    "key" TEXT NOT NULL,
    "draft" JSONB NOT NULL,
    "live" JSONB,
    "publishedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_pages_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "site_page_versions" (
    "id" TEXT NOT NULL,
    "pageKey" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "note" TEXT NOT NULL,
    "publishedById" TEXT,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_page_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "event_organizers_userId_idx" ON "event_organizers"("userId");

-- CreateIndex
CREATE INDEX "event_papers_storedFileId_idx" ON "event_papers"("storedFileId");

-- CreateIndex
CREATE UNIQUE INDEX "event_papers_eventId_kind_key" ON "event_papers"("eventId", "kind");

-- CreateIndex
CREATE INDEX "survey_responses_eventId_idx" ON "survey_responses"("eventId");

-- CreateIndex
CREATE INDEX "event_prizes_eventId_idx" ON "event_prizes"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_code_key" ON "certificates"("code");

-- CreateIndex
CREATE INDEX "certificates_userId_issuedAt_idx" ON "certificates"("userId", "issuedAt");

-- CreateIndex
CREATE INDEX "certificates_issuedById_idx" ON "certificates"("issuedById");

-- CreateIndex
CREATE UNIQUE INDEX "certificates_registrationId_kind_key" ON "certificates"("registrationId", "kind");

-- CreateIndex
CREATE INDEX "project_milestones_projectId_date_idx" ON "project_milestones"("projectId", "date");

-- CreateIndex
CREATE INDEX "project_logs_projectId_createdAt_idx" ON "project_logs"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "project_logs_authorId_idx" ON "project_logs"("authorId");

-- CreateIndex
CREATE INDEX "interviews_applicationId_idx" ON "interviews"("applicationId");

-- CreateIndex
CREATE INDEX "interviews_startAt_idx" ON "interviews"("startAt");

-- CreateIndex
CREATE INDEX "interviews_invitedById_idx" ON "interviews"("invitedById");

-- CreateIndex
CREATE INDEX "interviews_createdById_idx" ON "interviews"("createdById");

-- CreateIndex
CREATE INDEX "interview_assessments_interviewerId_idx" ON "interview_assessments"("interviewerId");

-- CreateIndex
CREATE UNIQUE INDEX "recruitment_reminders_phoneNumber_key" ON "recruitment_reminders"("phoneNumber");

-- CreateIndex
CREATE UNIQUE INDEX "recruitment_reminders_code_key" ON "recruitment_reminders"("code");

-- CreateIndex
CREATE INDEX "recruitment_reminders_contactedAt_idx" ON "recruitment_reminders"("contactedAt");

-- CreateIndex
CREATE UNIQUE INDEX "recruitment_invites_tokenHash_key" ON "recruitment_invites"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "recruitment_invites_applicationId_key" ON "recruitment_invites"("applicationId");

-- CreateIndex
CREATE INDEX "recruitment_invites_recruitmentRoundId_idx" ON "recruitment_invites"("recruitmentRoundId");

-- CreateIndex
CREATE INDEX "recruitment_invites_departmentId_idx" ON "recruitment_invites"("departmentId");

-- CreateIndex
CREATE INDEX "recruitment_invites_createdById_idx" ON "recruitment_invites"("createdById");

-- CreateIndex
CREATE INDEX "message_templates_updatedById_idx" ON "message_templates"("updatedById");

-- CreateIndex
CREATE INDEX "member_notices_userId_createdAt_idx" ON "member_notices"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "member_notices_actorId_idx" ON "member_notices"("actorId");

-- CreateIndex
CREATE UNIQUE INDEX "member_notices_userId_type_refType_refId_key" ON "member_notices"("userId", "type", "refType", "refId");

-- CreateIndex
CREATE INDEX "member_status_changes_userId_effectiveAt_idx" ON "member_status_changes"("userId", "effectiveAt");

-- CreateIndex
CREATE INDEX "member_status_changes_appliedAt_effectiveAt_idx" ON "member_status_changes"("appliedAt", "effectiveAt");

-- CreateIndex
CREATE INDEX "member_status_changes_createdById_idx" ON "member_status_changes"("createdById");

-- CreateIndex
CREATE INDEX "member_notes_userId_createdAt_idx" ON "member_notes"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "member_notes_authorId_idx" ON "member_notes"("authorId");

-- CreateIndex
CREATE INDEX "member_follow_ups_userId_closedAt_idx" ON "member_follow_ups"("userId", "closedAt");

-- CreateIndex
CREATE INDEX "member_follow_ups_assigneeId_idx" ON "member_follow_ups"("assigneeId");

-- CreateIndex
CREATE INDEX "member_follow_ups_createdById_idx" ON "member_follow_ups"("createdById");

-- CreateIndex
CREATE UNIQUE INDEX "contacts_userId_key" ON "contacts"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "contacts_email_key" ON "contacts"("email");

-- CreateIndex
CREATE INDEX "contacts_mergedIntoId_idx" ON "contacts"("mergedIntoId");

-- CreateIndex
CREATE INDEX "contacts_keeperId_idx" ON "contacts"("keeperId");

-- CreateIndex
CREATE INDEX "contacts_invitedRoundId_idx" ON "contacts"("invitedRoundId");

-- CreateIndex
CREATE INDEX "event_contacts_contactId_idx" ON "event_contacts"("contactId");

-- CreateIndex
CREATE UNIQUE INDEX "face_cards_userId_key" ON "face_cards"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "face_cards_contactId_key" ON "face_cards"("contactId");

-- CreateIndex
CREATE INDEX "face_cards_order_idx" ON "face_cards"("order");

-- CreateIndex
CREATE INDEX "face_cards_photoFileId_idx" ON "face_cards"("photoFileId");

-- CreateIndex
CREATE INDEX "club_years_planDocumentId_idx" ON "club_years"("planDocumentId");

-- CreateIndex
CREATE UNIQUE INDEX "year_programs_eventId_key" ON "year_programs"("eventId");

-- CreateIndex
CREATE INDEX "year_programs_year_month_idx" ON "year_programs"("year", "month");

-- CreateIndex
CREATE INDEX "year_programs_ownerId_idx" ON "year_programs"("ownerId");

-- CreateIndex
CREATE INDEX "year_programs_projectId_idx" ON "year_programs"("projectId");

-- CreateIndex
CREATE INDEX "year_programs_recruitmentRoundId_idx" ON "year_programs"("recruitmentRoundId");

-- CreateIndex
CREATE INDEX "year_programs_copiedFromId_idx" ON "year_programs"("copiedFromId");

-- CreateIndex
CREATE UNIQUE INDEX "year_programs_year_copiedFromId_key" ON "year_programs"("year", "copiedFromId");

-- CreateIndex
CREATE INDEX "club_year_officers_year_idx" ON "club_year_officers"("year");

-- CreateIndex
CREATE INDEX "club_year_officers_departmentId_idx" ON "club_year_officers"("departmentId");

-- CreateIndex
CREATE INDEX "club_year_officers_userId_idx" ON "club_year_officers"("userId");

-- CreateIndex
CREATE INDEX "club_year_members_userId_idx" ON "club_year_members"("userId");

-- CreateIndex
CREATE INDEX "club_year_members_departmentId_idx" ON "club_year_members"("departmentId");

-- CreateIndex
CREATE INDEX "semester_reports_submittedDocumentId_idx" ON "semester_reports"("submittedDocumentId");

-- CreateIndex
CREATE UNIQUE INDEX "semester_reports_year_term_key" ON "semester_reports"("year", "term");

-- CreateIndex
CREATE INDEX "member_reviews_userId_idx" ON "member_reviews"("userId");

-- CreateIndex
CREATE INDEX "member_reviews_reviewerId_idx" ON "member_reviews"("reviewerId");

-- CreateIndex
CREATE UNIQUE INDEX "member_reviews_year_term_userId_key" ON "member_reviews"("year", "term", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "handovers_year_key" ON "handovers"("year");

-- CreateIndex
CREATE INDEX "handovers_minutesDocumentId_idx" ON "handovers"("minutesDocumentId");

-- CreateIndex
CREATE INDEX "handovers_proposalDocumentId_idx" ON "handovers"("proposalDocumentId");

-- CreateIndex
CREATE INDEX "handovers_decisionDocumentId_idx" ON "handovers"("decisionDocumentId");

-- CreateIndex
CREATE INDEX "handover_items_departmentId_idx" ON "handover_items"("departmentId");

-- CreateIndex
CREATE INDEX "handover_items_fromUserId_idx" ON "handover_items"("fromUserId");

-- CreateIndex
CREATE INDEX "handover_items_toUserId_idx" ON "handover_items"("toUserId");

-- CreateIndex
CREATE INDEX "handover_items_userRoleId_idx" ON "handover_items"("userRoleId");

-- CreateIndex
CREATE INDEX "handover_items_roleDecisionId_idx" ON "handover_items"("roleDecisionId");

-- CreateIndex
CREATE UNIQUE INDEX "handover_items_handoverId_refType_refId_key" ON "handover_items"("handoverId", "refType", "refId");

-- CreateIndex
CREATE UNIQUE INDEX "shared_assets_name_key" ON "shared_assets"("name");

-- CreateIndex
CREATE INDEX "shared_assets_archivedAt_expiresAt_idx" ON "shared_assets"("archivedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "shared_assets_holderId_idx" ON "shared_assets"("holderId");

-- CreateIndex
CREATE INDEX "shared_assets_backupId_idx" ON "shared_assets"("backupId");

-- CreateIndex
CREATE INDEX "site_page_versions_pageKey_publishedAt_idx" ON "site_page_versions"("pageKey", "publishedAt");

-- CreateIndex
CREATE INDEX "site_page_versions_publishedById_idx" ON "site_page_versions"("publishedById");

-- CreateIndex
CREATE INDEX "consent_records_askedById_idx" ON "consent_records"("askedById");

-- CreateIndex
CREATE INDEX "department_tasks_eventId_archivedAt_idx" ON "department_tasks"("eventId", "archivedAt");

-- CreateIndex
CREATE INDEX "department_tasks_assigneeId_doneAt_idx" ON "department_tasks"("assigneeId", "doneAt");

-- CreateIndex
CREATE INDEX "documents_eventId_idx" ON "documents"("eventId");

-- CreateIndex
CREATE INDEX "documents_projectId_idx" ON "documents"("projectId");

-- CreateIndex
CREATE INDEX "documents_archivedById_idx" ON "documents"("archivedById");

-- CreateIndex
CREATE INDEX "event_registrations_userId_idx" ON "event_registrations"("userId");

-- CreateIndex
CREATE INDEX "event_registrations_addedById_idx" ON "event_registrations"("addedById");

-- CreateIndex
CREATE INDEX "event_registrations_appealWitnessId_idx" ON "event_registrations"("appealWitnessId");

-- CreateIndex
CREATE INDEX "event_registrations_prizeId_idx" ON "event_registrations"("prizeId");

-- CreateIndex
CREATE UNIQUE INDEX "event_registrations_eventId_judgeAccount_key" ON "event_registrations"("eventId", "judgeAccount");

-- CreateIndex
CREATE UNIQUE INDEX "events_checkInCode_key" ON "events"("checkInCode");

-- CreateIndex
CREATE UNIQUE INDEX "events_surveyToken_key" ON "events"("surveyToken");

-- CreateIndex
CREATE INDEX "events_startAt_idx" ON "events"("startAt");

-- CreateIndex
CREATE INDEX "events_departmentId_startAt_idx" ON "events"("departmentId", "startAt");

-- CreateIndex
CREATE INDEX "events_seriesName_idx" ON "events"("seriesName");

-- CreateIndex
CREATE INDEX "events_rulesFileId_idx" ON "events"("rulesFileId");

-- CreateIndex
CREATE UNIQUE INDEX "feed_posts_newsPostId_key" ON "feed_posts"("newsPostId");

-- CreateIndex
CREATE INDEX "feed_posts_eventId_idx" ON "feed_posts"("eventId");

-- CreateIndex
CREATE INDEX "membership_applications_recruitmentRoundId_decision_idx" ON "membership_applications"("recruitmentRoundId", "decision");

-- CreateIndex
CREATE INDEX "membership_applications_desiredDepartmentId_idx" ON "membership_applications"("desiredDepartmentId");

-- CreateIndex
CREATE INDEX "membership_applications_decidedDepartmentId_idx" ON "membership_applications"("decidedDepartmentId");

-- CreateIndex
CREATE INDEX "membership_applications_decidedById_idx" ON "membership_applications"("decidedById");

-- CreateIndex
CREATE INDEX "membership_applications_resultNotifiedById_idx" ON "membership_applications"("resultNotifiedById");

-- CreateIndex
CREATE INDEX "membership_applications_offerRepliedById_idx" ON "membership_applications"("offerRepliedById");

-- CreateIndex
CREATE INDEX "posts_status_pinnedAt_idx" ON "posts"("status", "pinnedAt");

-- CreateIndex
CREATE INDEX "posts_eventId_idx" ON "posts"("eventId");

-- CreateIndex
CREATE INDEX "projects_status_order_idx" ON "projects"("status", "order");

-- CreateIndex
CREATE INDEX "recruitment_rounds_clubYear_idx" ON "recruitment_rounds"("clubYear");

-- CreateIndex
CREATE INDEX "users_departmentId_idx" ON "users"("departmentId");

-- CreateIndex
CREATE INDEX "users_mentorId_idx" ON "users"("mentorId");

-- CreateIndex
CREATE INDEX "users_lockedById_idx" ON "users"("lockedById");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_mentorId_fkey" FOREIGN KEY ("mentorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_lockedById_fkey" FOREIGN KEY ("lockedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "posts" ADD CONSTRAINT "posts_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_rulesFileId_fkey" FOREIGN KEY ("rulesFileId") REFERENCES "stored_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_addedById_fkey" FOREIGN KEY ("addedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_appealWitnessId_fkey" FOREIGN KEY ("appealWitnessId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_prizeId_fkey" FOREIGN KEY ("prizeId") REFERENCES "event_prizes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_organizers" ADD CONSTRAINT "event_organizers_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_organizers" ADD CONSTRAINT "event_organizers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_papers" ADD CONSTRAINT "event_papers_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_papers" ADD CONSTRAINT "event_papers_storedFileId_fkey" FOREIGN KEY ("storedFileId") REFERENCES "stored_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contest_scores" ADD CONSTRAINT "contest_scores_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "event_registrations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_prizes" ADD CONSTRAINT "event_prizes_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "event_registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_milestones" ADD CONSTRAINT "project_milestones_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_logs" ADD CONSTRAINT "project_logs_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_logs" ADD CONSTRAINT "project_logs_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_applications" ADD CONSTRAINT "membership_applications_decidedDepartmentId_fkey" FOREIGN KEY ("decidedDepartmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_applications" ADD CONSTRAINT "membership_applications_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_applications" ADD CONSTRAINT "membership_applications_resultNotifiedById_fkey" FOREIGN KEY ("resultNotifiedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_applications" ADD CONSTRAINT "membership_applications_offerRepliedById_fkey" FOREIGN KEY ("offerRepliedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "membership_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interview_assessments" ADD CONSTRAINT "interview_assessments_interviewId_fkey" FOREIGN KEY ("interviewId") REFERENCES "interviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interview_assessments" ADD CONSTRAINT "interview_assessments_interviewerId_fkey" FOREIGN KEY ("interviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruitment_invites" ADD CONSTRAINT "recruitment_invites_recruitmentRoundId_fkey" FOREIGN KEY ("recruitmentRoundId") REFERENCES "recruitment_rounds"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruitment_invites" ADD CONSTRAINT "recruitment_invites_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruitment_invites" ADD CONSTRAINT "recruitment_invites_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "membership_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruitment_invites" ADD CONSTRAINT "recruitment_invites_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_templates" ADD CONSTRAINT "message_templates_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_askedById_fkey" FOREIGN KEY ("askedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_archivedById_fkey" FOREIGN KEY ("archivedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feed_posts" ADD CONSTRAINT "feed_posts_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feed_posts" ADD CONSTRAINT "feed_posts_newsPostId_fkey" FOREIGN KEY ("newsPostId") REFERENCES "posts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department_tasks" ADD CONSTRAINT "department_tasks_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "department_tasks" ADD CONSTRAINT "department_tasks_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_notices" ADD CONSTRAINT "member_notices_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_notices" ADD CONSTRAINT "member_notices_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_status_changes" ADD CONSTRAINT "member_status_changes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_status_changes" ADD CONSTRAINT "member_status_changes_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_notes" ADD CONSTRAINT "member_notes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_notes" ADD CONSTRAINT "member_notes_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_follow_ups" ADD CONSTRAINT "member_follow_ups_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_follow_ups" ADD CONSTRAINT "member_follow_ups_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_follow_ups" ADD CONSTRAINT "member_follow_ups_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_keeperId_fkey" FOREIGN KEY ("keeperId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_invitedRoundId_fkey" FOREIGN KEY ("invitedRoundId") REFERENCES "recruitment_rounds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_mergedIntoId_fkey" FOREIGN KEY ("mergedIntoId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_contacts" ADD CONSTRAINT "event_contacts_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_contacts" ADD CONSTRAINT "event_contacts_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "face_cards" ADD CONSTRAINT "face_cards_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "face_cards" ADD CONSTRAINT "face_cards_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "face_cards" ADD CONSTRAINT "face_cards_photoFileId_fkey" FOREIGN KEY ("photoFileId") REFERENCES "stored_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_years" ADD CONSTRAINT "club_years_planDocumentId_fkey" FOREIGN KEY ("planDocumentId") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "year_programs" ADD CONSTRAINT "year_programs_year_fkey" FOREIGN KEY ("year") REFERENCES "club_years"("startYear") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "year_programs" ADD CONSTRAINT "year_programs_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "year_programs" ADD CONSTRAINT "year_programs_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "year_programs" ADD CONSTRAINT "year_programs_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "year_programs" ADD CONSTRAINT "year_programs_recruitmentRoundId_fkey" FOREIGN KEY ("recruitmentRoundId") REFERENCES "recruitment_rounds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "year_programs" ADD CONSTRAINT "year_programs_copiedFromId_fkey" FOREIGN KEY ("copiedFromId") REFERENCES "year_programs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_year_officers" ADD CONSTRAINT "club_year_officers_year_fkey" FOREIGN KEY ("year") REFERENCES "club_years"("startYear") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_year_officers" ADD CONSTRAINT "club_year_officers_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_year_officers" ADD CONSTRAINT "club_year_officers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_year_members" ADD CONSTRAINT "club_year_members_year_fkey" FOREIGN KEY ("year") REFERENCES "club_years"("startYear") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_year_members" ADD CONSTRAINT "club_year_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_year_members" ADD CONSTRAINT "club_year_members_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "semester_reports" ADD CONSTRAINT "semester_reports_year_fkey" FOREIGN KEY ("year") REFERENCES "club_years"("startYear") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "semester_reports" ADD CONSTRAINT "semester_reports_submittedDocumentId_fkey" FOREIGN KEY ("submittedDocumentId") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_reviews" ADD CONSTRAINT "member_reviews_year_fkey" FOREIGN KEY ("year") REFERENCES "club_years"("startYear") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_reviews" ADD CONSTRAINT "member_reviews_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_reviews" ADD CONSTRAINT "member_reviews_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_year_fkey" FOREIGN KEY ("year") REFERENCES "club_years"("startYear") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_minutesDocumentId_fkey" FOREIGN KEY ("minutesDocumentId") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_proposalDocumentId_fkey" FOREIGN KEY ("proposalDocumentId") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_decisionDocumentId_fkey" FOREIGN KEY ("decisionDocumentId") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_handoverId_fkey" FOREIGN KEY ("handoverId") REFERENCES "handovers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_fromUserId_fkey" FOREIGN KEY ("fromUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_toUserId_fkey" FOREIGN KEY ("toUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_userRoleId_fkey" FOREIGN KEY ("userRoleId") REFERENCES "user_roles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_items" ADD CONSTRAINT "handover_items_roleDecisionId_fkey" FOREIGN KEY ("roleDecisionId") REFERENCES "role_decisions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_assets" ADD CONSTRAINT "shared_assets_holderId_fkey" FOREIGN KEY ("holderId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_assets" ADD CONSTRAINT "shared_assets_backupId_fkey" FOREIGN KEY ("backupId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "site_page_versions" ADD CONSTRAINT "site_page_versions_pageKey_fkey" FOREIGN KEY ("pageKey") REFERENCES "site_pages"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "site_page_versions" ADD CONSTRAINT "site_page_versions_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

