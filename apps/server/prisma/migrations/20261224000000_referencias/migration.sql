CREATE TABLE "Attachment" (
  "projectId" UUID NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "position" INTEGER NOT NULL,
  "extension" TEXT NOT NULL,
  "content" BYTEA NOT NULL,
  PRIMARY KEY ("projectId", "position")
);
