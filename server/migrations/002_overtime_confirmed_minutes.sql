-- Apply this migration to an existing database after 001_attendance_corrections.sql.
-- The fresh-database definition is in server/schema.sql.

DROP TEMPORARY TABLE IF EXISTS _migrate_002_preflight_assertion;

CREATE TEMPORARY TABLE _migrate_002_preflight_assertion (
    failure_code TINYINT NOT NULL,
    CONSTRAINT chk_m2_non_overtime_confirmed_minutes
            CHECK (failure_code <> 1),
    CONSTRAINT chk_m2_unapproved_overtime_confirmed_minutes
            CHECK (failure_code <> 2),
    CONSTRAINT chk_m2_approved_overtime_null_confirmed_minutes
            CHECK (failure_code <> 3),
    CONSTRAINT chk_m2_invalid_approved_overtime_minutes
            CHECK (failure_code <> 4),
    CONSTRAINT chk_m2_approved_overtime_missing_column
            CHECK (failure_code <> 5)
) ENGINE=InnoDB;

SET @migrate_002_has_confirmed_minutes = EXISTS (
    SELECT 1
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'REQUESTS'
      AND COLUMN_NAME = 'confirmed_minutes'
);

SET @migrate_002_preflight_sql = IF(
    @migrate_002_has_confirmed_minutes,
    'INSERT INTO _migrate_002_preflight_assertion (failure_code)
     SELECT CASE
             WHEN EXISTS (
                 SELECT 1 FROM REQUESTS
                 WHERE request_type <> ''OVERTIME''
                   AND confirmed_minutes IS NOT NULL
             ) THEN 1
             WHEN EXISTS (
                 SELECT 1 FROM REQUESTS
                 WHERE request_type = ''OVERTIME''
                   AND status <> ''APPROVED''
                   AND confirmed_minutes IS NOT NULL
             ) THEN 2
             WHEN EXISTS (
                 SELECT 1 FROM REQUESTS
                 WHERE request_type = ''OVERTIME''
                   AND status = ''APPROVED''
                   AND confirmed_minutes IS NULL
             ) THEN 3
             WHEN EXISTS (
                 SELECT 1 FROM REQUESTS
                 WHERE request_type = ''OVERTIME''
                   AND status = ''APPROVED''
                   AND confirmed_minutes IS NOT NULL
                   AND NOT (
                       confirmed_minutes > 0
                       AND start_time IS NOT NULL
                       AND end_time IS NOT NULL
                       AND confirmed_minutes <= TIMESTAMPDIFF(
                           MINUTE, start_time, end_time
                       )
                   )
             ) THEN 4
             ELSE 0
     END',
    'INSERT INTO _migrate_002_preflight_assertion (failure_code)
     SELECT CASE WHEN EXISTS (
             SELECT 1 FROM REQUESTS
             WHERE request_type = ''OVERTIME''
               AND status = ''APPROVED''
     ) THEN 5 ELSE 0 END'
);

PREPARE migrate_002_preflight_statement
    FROM @migrate_002_preflight_sql;
EXECUTE migrate_002_preflight_statement;
DEALLOCATE PREPARE migrate_002_preflight_statement;

DROP TEMPORARY TABLE _migrate_002_preflight_assertion;

-- Remove a helper left behind by the previous migration implementation.
-- This occurs only after legacy-data preflight succeeds.
DROP PROCEDURE IF EXISTS migrate_002_overtime_confirmed_minutes;

-- Apply persistent changes in deterministic, rerunnable steps.
SET @migrate_002_alter_column = IF(
    NOT EXISTS (
            SELECT 1 FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 'REQUESTS'
              AND COLUMN_NAME = 'confirmed_minutes'
    ),
    'ALTER TABLE REQUESTS
     ADD COLUMN confirmed_minutes INT NULL AFTER reviewed_at',
    'SELECT 1'
);
PREPARE migrate_002_column_statement
    FROM @migrate_002_alter_column;
EXECUTE migrate_002_column_statement;
DEALLOCATE PREPARE migrate_002_column_statement;

SET @migrate_002_alter_index = IF(
    NOT EXISTS (
            SELECT 1 FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 'REQUESTS'
              AND INDEX_NAME = 'idx_requests_type_status_created'
    ),
    'ALTER TABLE REQUESTS
     ADD KEY idx_requests_type_status_created
             (request_type, status, created_at)',
    'SELECT 1'
);
PREPARE migrate_002_index_statement
    FROM @migrate_002_alter_index;
EXECUTE migrate_002_index_statement;
DEALLOCATE PREPARE migrate_002_index_statement;

SET @migrate_002_alter_minutes_check = IF(
    NOT EXISTS (
            SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
            WHERE CONSTRAINT_SCHEMA = DATABASE()
              AND TABLE_NAME = 'REQUESTS'
              AND CONSTRAINT_NAME = 'chk_requests_confirmed_overtime_minutes'
              AND CONSTRAINT_TYPE = 'CHECK'
    ),
    'ALTER TABLE REQUESTS
     ADD CONSTRAINT chk_requests_confirmed_overtime_minutes
     CHECK (
             confirmed_minutes IS NULL
             OR (
                 request_type = ''OVERTIME''
                 AND status = ''APPROVED''
                 AND confirmed_minutes > 0
                 AND start_time IS NOT NULL
                 AND end_time IS NOT NULL
                 AND confirmed_minutes <= TIMESTAMPDIFF(
                     MINUTE, start_time, end_time
                 )
             )
     )',
    'SELECT 1'
);
PREPARE migrate_002_minutes_check_statement
    FROM @migrate_002_alter_minutes_check;
EXECUTE migrate_002_minutes_check_statement;
DEALLOCATE PREPARE migrate_002_minutes_check_statement;

SET @migrate_002_alter_approved_check = IF(
    NOT EXISTS (
            SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
            WHERE CONSTRAINT_SCHEMA = DATABASE()
              AND TABLE_NAME = 'REQUESTS'
              AND CONSTRAINT_NAME = 'chk_approved_overtime_has_confirmed_minutes'
              AND CONSTRAINT_TYPE = 'CHECK'
    ),
    'ALTER TABLE REQUESTS
     ADD CONSTRAINT chk_approved_overtime_has_confirmed_minutes
     CHECK (
             request_type <> ''OVERTIME''
             OR status <> ''APPROVED''
             OR confirmed_minutes IS NOT NULL
     )',
    'SELECT 1'
);
PREPARE migrate_002_approved_check_statement
    FROM @migrate_002_alter_approved_check;
EXECUTE migrate_002_approved_check_statement;
DEALLOCATE PREPARE migrate_002_approved_check_statement;
