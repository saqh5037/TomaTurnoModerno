-- screen-content: educational videos/images shown on the queue-v2 waiting-room screen
-- ScreenContentItem: one uploaded media file, its playback settings and its position in the playlist
-- Idempotent (IF NOT EXISTS) so it can be applied by hand more than once without failing

-- CreateTable ScreenContentItem
CREATE TABLE IF NOT EXISTS "ScreenContentItem" (
    id SERIAL NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    "durationMs" INTEGER,
    width INTEGER,
    height INTEGER,
    "imageSeconds" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdBy" INTEGER,
    "updatedBy" INTEGER,

    CONSTRAINT "ScreenContentItem_pkey" PRIMARY KEY (id)
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ScreenContentItem_fileName_key" ON "ScreenContentItem"("fileName");
CREATE INDEX IF NOT EXISTS "ScreenContentItem_active_sortOrder_idx" ON "ScreenContentItem"(active, "sortOrder");
