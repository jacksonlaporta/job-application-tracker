-- AlterTable
ALTER TABLE "applications" ADD COLUMN     "applied_on" DATE,
ADD COLUMN     "notes" TEXT,
ADD CONSTRAINT "application_notes_check" CHECK ("notes" ~ '\S'),
ADD CONSTRAINT "application_notes_length_check" CHECK (char_length("notes") <= 5000);
