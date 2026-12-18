ALTER TABLE "Citation" ADD COLUMN "supportScore" REAL;
ALTER TABLE "Citation" ADD COLUMN "verifier" TEXT;
ALTER TABLE "Note" ADD COLUMN "origin" TEXT NOT NULL DEFAULT 'user';
CREATE INDEX "Note_origin_idx" ON "Note"("origin");
UPDATE "Note" SET "origin" = 'wiki-answer' WHERE "folderId" IN (SELECT "id" FROM "Folder" WHERE "name" = 'Wiki Answers');
ALTER TABLE "AgentRun" ADD COLUMN "leaseOwner" TEXT;
ALTER TABLE "AgentRun" ADD COLUMN "leaseExpiresAt" DATETIME;
