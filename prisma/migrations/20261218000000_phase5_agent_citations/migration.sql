-- CreateTable
CREATE TABLE "AgentRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "goal" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'planning',
    "planJson" TEXT NOT NULL DEFAULT '{}',
    "resultNoteId" TEXT,
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "WikiAnswer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'grounded',
    "effectiveMode" TEXT,
    "degraded" BOOLEAN NOT NULL DEFAULT false,
    "writtenNoteId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Citation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "answerId" TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    "sourceType" TEXT NOT NULL DEFAULT 'note',
    "sourceId" TEXT NOT NULL,
    "wikiSourceId" TEXT,
    "noteTitle" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL DEFAULT 0,
    "span" TEXT NOT NULL,
    "quote" TEXT NOT NULL,
    "offsetStart" INTEGER NOT NULL,
    "offsetEnd" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Citation_answerId_fkey" FOREIGN KEY ("answerId") REFERENCES "WikiAnswer" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Action" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "noteId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'fix',
    "status" TEXT NOT NULL DEFAULT 'detected',
    "summary" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "result" TEXT NOT NULL DEFAULT '',
    "agentRunId" TEXT,
    "diffJson" TEXT NOT NULL DEFAULT '{}',
    "applyOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Action_agentRunId_fkey" FOREIGN KEY ("agentRunId") REFERENCES "AgentRun" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Action" ("createdAt", "detail", "id", "kind", "noteId", "result", "status", "summary", "updatedAt") SELECT "createdAt", "detail", "id", "kind", "noteId", "result", "status", "summary", "updatedAt" FROM "Action";
DROP TABLE "Action";
ALTER TABLE "new_Action" RENAME TO "Action";
CREATE INDEX "Action_noteId_idx" ON "Action"("noteId");
CREATE INDEX "Action_status_idx" ON "Action"("status");
CREATE INDEX "Action_createdAt_idx" ON "Action"("createdAt");
CREATE INDEX "Action_agentRunId_applyOrder_idx" ON "Action"("agentRunId", "applyOrder");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "AgentRun_status_idx" ON "AgentRun"("status");

-- CreateIndex
CREATE INDEX "AgentRun_createdAt_idx" ON "AgentRun"("createdAt");

-- CreateIndex
CREATE INDEX "WikiAnswer_createdAt_idx" ON "WikiAnswer"("createdAt");

-- CreateIndex
CREATE INDEX "Citation_answerId_idx" ON "Citation"("answerId");

-- CreateIndex
CREATE INDEX "Citation_sourceId_idx" ON "Citation"("sourceId");

