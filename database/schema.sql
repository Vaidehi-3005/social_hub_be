-- AMS Social Hub - Plain SQL Schema for MySQL 8 (Aiven compatible)
-- Run this directly in Aiven MySQL console / MySQL Workbench / DBeaver if not using npm run db:migrate.

CREATE TABLE IF NOT EXISTS `Client` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(191) NOT NULL,
  `businessType` VARCHAR(191) NOT NULL,
  `email` VARCHAR(191) NULL,
  `passwordHash` VARCHAR(255) NULL,
  `tokenVersion` INT NOT NULL DEFAULT 0,
  `startDate` DATE NOT NULL,
  `endDate` DATE NOT NULL,
  `reelsTarget` INT NOT NULL DEFAULT 0,
  `postsTarget` INT NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `Client_email_key` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `Event` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `clientId` INT NOT NULL,
  `date` DATE NOT NULL,
  `time` VARCHAR(20) NULL,
  `type` ENUM('REEL', 'CAROUSEL', 'POST', 'STORY', 'OTHER') NOT NULL,
  `customName` VARCHAR(191) NULL,
  `title` VARCHAR(191) NOT NULL,
  `concept` TEXT NULL,
  `notes` TEXT NULL,
  `link` TEXT NULL,
  `status` ENUM('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'POSTED') NOT NULL DEFAULT 'NOT_STARTED',
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `Event_clientId_idx` (`clientId`),
  INDEX `Event_date_idx` (`date`),
  CONSTRAINT `Event_clientId_fkey`
    FOREIGN KEY (`clientId`) REFERENCES `Client` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `Campaign` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `clientId` INT NOT NULL,
  `title` VARCHAR(191) NOT NULL,
  `budget` VARCHAR(100) NULL,
  `objective` VARCHAR(191) NULL,
  `cta` VARCHAR(191) NULL,
  `duration` VARCHAR(100) NULL,
  `startDate` DATE NULL,
  `endDate` DATE NULL,
  `platform` VARCHAR(100) NULL,
  `status` ENUM('PLANNED', 'ACTIVE', 'PAUSED', 'COMPLETED') NOT NULL DEFAULT 'PLANNED',
  `notes` TEXT NULL,
  `link` TEXT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `Campaign_clientId_idx` (`clientId`),
  CONSTRAINT `Campaign_clientId_fkey`
    FOREIGN KEY (`clientId`) REFERENCES `Client` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `Admin` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(191) NOT NULL,
  `passwordHash` VARCHAR(255) NOT NULL,
  `tokenVersion` INT NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `Admin_email_key` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
