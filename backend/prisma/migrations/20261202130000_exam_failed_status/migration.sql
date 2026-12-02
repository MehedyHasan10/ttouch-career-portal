-- AlterEnum: "Exam failed" sits right after "Exam passed".
ALTER TYPE "ApplicationStatus" ADD VALUE IF NOT EXISTS 'EXAM_FAILED' AFTER 'EXAM_PASSED';
