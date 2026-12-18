CREATE TABLE "Trigger" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "name" TEXT NOT NULL,
 "goal" TEXT NOT NULL,
 "cadence" TEXT NOT NULL,
 "timeOfDay" TEXT,
 "weekday" INTEGER,
 "enabled" BOOLEAN NOT NULL DEFAULT true,
 "lastRunAt" DATETIME,
 "nextRunAt" DATETIME NOT NULL,
 "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "Trigger_nextRunAt_enabled_idx" ON "Trigger"("nextRunAt", "enabled");
