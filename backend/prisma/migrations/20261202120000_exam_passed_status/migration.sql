-- AlterEnum: "Exam passed" sits between "Exam completed" and "Interview".
ALTER TYPE "ApplicationStatus" ADD VALUE IF NOT EXISTS 'EXAM_PASSED' AFTER 'EXAM_COMPLETED';
