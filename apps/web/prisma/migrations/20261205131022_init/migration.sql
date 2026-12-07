-- CreateTable
CREATE TABLE "Diagram" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "graph" JSONB NOT NULL,
    "schemaVersion" INTEGER NOT NULL,
    "editTokenHash" TEXT NOT NULL,
    "forkedFrom" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Diagram_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Diagram_slug_key" ON "Diagram"("slug");
