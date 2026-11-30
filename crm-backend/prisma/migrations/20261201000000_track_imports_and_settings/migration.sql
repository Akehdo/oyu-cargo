-- Spreadsheets of track numbers uploaded on the Operations page.
CREATE TABLE "track_imports" (
    "id" UUID NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "track_numbers" JSONB NOT NULL,
    "track_count" INTEGER NOT NULL,
    "status" "ParcelStatus",
    "status_applied_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "track_imports_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "track_imports_created_at_idx" ON "track_imports"("created_at");

-- CRM settings (default price per kg, package prices), one JSON value per key.
-- Missing keys fall back to the defaults in the code.
CREATE TABLE "app_settings" (
    "key" VARCHAR(64) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);
