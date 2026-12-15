-- Persist payroll calculation context and review state so finalized results
-- remain distinguishable from drafts and do not depend on current employee or rate data.
--
-- This migration supports both:
--   1. Existing databases created before these columns were added.
--   2. Fresh databases initialized from server/schema.sql, where they already exist.

DROP PROCEDURE IF EXISTS migrate_005_payroll_review_finalization;

DELIMITER $$

CREATE PROCEDURE migrate_005_payroll_review_finalization()
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'PAYROLLS'
          AND COLUMN_NAME = 'employee_name_snapshot'
    ) THEN
        ALTER TABLE PAYROLLS
            ADD COLUMN employee_name_snapshot VARCHAR(100) NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'PAYROLLS'
          AND COLUMN_NAME = 'employee_type_snapshot'
    ) THEN
        ALTER TABLE PAYROLLS
            ADD COLUMN employee_type_snapshot ENUM('PART_TIME', 'FULL_TIME') NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'PAYROLLS'
          AND COLUMN_NAME = 'calculation_snapshot'
    ) THEN
        ALTER TABLE PAYROLLS
            ADD COLUMN calculation_snapshot JSON NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'PAYROLLS'
          AND COLUMN_NAME = 'review_warnings'
    ) THEN
        ALTER TABLE PAYROLLS
            ADD COLUMN review_warnings JSON NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'PAYROLLS'
          AND COLUMN_NAME = 'finalized_by'
    ) THEN
        ALTER TABLE PAYROLLS
            ADD COLUMN finalized_by INT NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'PAYROLLS'
          AND COLUMN_NAME = 'finalized_at'
    ) THEN
        ALTER TABLE PAYROLLS
            ADD COLUMN finalized_at DATETIME NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE()
          AND TABLE_NAME = 'PAYROLLS'
          AND CONSTRAINT_NAME = 'fk_payrolls_finalizer'
          AND CONSTRAINT_TYPE = 'FOREIGN KEY'
    ) THEN
        ALTER TABLE PAYROLLS
            ADD CONSTRAINT fk_payrolls_finalizer
            FOREIGN KEY (finalized_by) REFERENCES USERS(user_id)
            ON UPDATE CASCADE ON DELETE RESTRICT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'PAYROLL_DETAILS'
          AND COLUMN_NAME = 'source_type'
    ) THEN
        ALTER TABLE PAYROLL_DETAILS
            ADD COLUMN source_type ENUM(
                'CALCULATED',
                'MANAGER_ADJUSTMENT',
                'LEGACY_UNKNOWN'
            ) NOT NULL DEFAULT 'LEGACY_UNKNOWN';
    END IF;

    UPDATE PAYROLLS p
    INNER JOIN EMPLOYEES e ON e.employee_id = p.employee_id
    SET p.employee_name_snapshot = e.full_name,
        p.employee_type_snapshot = e.employee_type
    WHERE p.employee_name_snapshot IS NULL
       OR p.employee_type_snapshot IS NULL;
END$$

CALL migrate_005_payroll_review_finalization()$$
DROP PROCEDURE migrate_005_payroll_review_finalization$$

DELIMITER ;
