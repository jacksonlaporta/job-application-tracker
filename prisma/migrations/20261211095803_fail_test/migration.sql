/*
  Warnings:

  - The required column `test` was added to the `applications` table with a prisma-level default value. This is not possible if the table is not empty. Please add this column as optional, then populate it before making it required.

*/
-- AlterTable
ALTER TABLE "applications" ADD COLUMN     "test" TEXT NOT NULL;
