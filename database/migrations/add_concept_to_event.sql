-- AMS Social Hub Migration: Add `concept` column to `Event` table after `title`
-- Safe to run directly in Aiven MySQL console / MySQL Workbench / DBeaver.

ALTER TABLE `Event`
  ADD COLUMN `concept` TEXT NULL AFTER `title`;
