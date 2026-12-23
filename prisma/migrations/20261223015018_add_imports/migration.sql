-- CreateEnum
CREATE TYPE "import_states" AS ENUM ('InProgress', 'Finished', 'Refused');

-- AlterTable
ALTER TABLE "applications" ADD COLUMN     "import_id" INTEGER,
ADD COLUMN     "row_number" INTEGER,
ADD CONSTRAINT "application_import_row_check" CHECK (("import_id" IS NULL) = ("row_number" IS NULL));

-- CreateTable
CREATE TABLE "imports" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "file_key" TEXT NOT NULL,
    "state" "import_states" NOT NULL DEFAULT 'InProgress',
    "row_count" INTEGER,
    "file_problems" JSONB,
    "invalid_rows" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "imports_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "import_state_check" CHECK (
        CASE "state"
            WHEN 'InProgress' THEN num_nonnulls("row_count", "file_problems", "invalid_rows") = 0
            WHEN 'Finished' THEN "row_count" IS NOT NULL AND "row_count" >= 1 AND num_nonnulls("file_problems", "invalid_rows") = 0
            WHEN 'Refused' THEN "row_count" IS NULL AND num_nonnulls("file_problems", "invalid_rows") = 1
            ELSE false
        END
    )
);

-- CreateIndex
CREATE UNIQUE INDEX "imports_file_key_key" ON "imports"("file_key");

-- CreateIndex
CREATE UNIQUE INDEX "imports_id_user_id_key" ON "imports"("id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "applications_import_id_row_number_key" ON "applications"("import_id", "row_number");

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_import_id_user_id_fkey" FOREIGN KEY ("import_id", "user_id") REFERENCES "imports"("id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imports" ADD CONSTRAINT "imports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
