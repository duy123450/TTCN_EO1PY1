-- Apply this migration to an existing database initialized before Milestone 3.
-- The fresh-database definition is in server/schema.sql.

DELIMITER $$

DROP PROCEDURE IF EXISTS migrate_001_attendance_corrections$$

CREATE PROCEDURE migrate_001_attendance_corrections()
BEGIN
    ALTER TABLE REQUESTS MODIFY start_time DATETIME NULL;
    ALTER TABLE REQUESTS MODIFY end_time DATETIME NULL;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'REQUESTS'
          AND COLUMN_NAME = 'attendance_id'
    ) THEN
        ALTER TABLE REQUESTS
            ADD COLUMN attendance_id INT NULL AFTER request_type;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'REQUESTS'
          AND COLUMN_NAME = 'proposed_check_in'
    ) THEN
        ALTER TABLE REQUESTS
            ADD COLUMN proposed_check_in DATETIME NULL AFTER end_time;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'REQUESTS'
          AND COLUMN_NAME = 'proposed_check_out'
    ) THEN
        ALTER TABLE REQUESTS
            ADD COLUMN proposed_check_out DATETIME NULL AFTER proposed_check_in;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'REQUESTS'
          AND COLUMN_NAME = 'rejection_reason'
    ) THEN
        ALTER TABLE REQUESTS
            ADD COLUMN rejection_reason TEXT NULL AFTER reason;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'REQUESTS'
          AND INDEX_NAME = 'idx_requests_attendance_status'
    ) THEN
        ALTER TABLE REQUESTS
            ADD KEY idx_requests_attendance_status (attendance_id, status);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'REQUESTS'
          AND CONSTRAINT_NAME = 'fk_requests_attendance'
    ) AND EXISTS (
        SELECT 1
        FROM REQUESTS r
        LEFT JOIN ATTENDANCE a ON a.attendance_id = r.attendance_id
        WHERE r.attendance_id IS NOT NULL
          AND a.attendance_id IS NULL
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Cannot add fk_requests_attendance: REQUESTS contains attendance_id values with no matching ATTENDANCE row';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'REQUESTS'
          AND CONSTRAINT_NAME = 'fk_requests_attendance'
    ) THEN
        ALTER TABLE REQUESTS
            ADD CONSTRAINT fk_requests_attendance
            FOREIGN KEY (attendance_id) REFERENCES ATTENDANCE(attendance_id)
            ON UPDATE RESTRICT ON DELETE RESTRICT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'REQUESTS'
          AND COLUMN_NAME = 'pending_correction_key'
    ) THEN
        ALTER TABLE REQUESTS
            ADD COLUMN pending_correction_key INT GENERATED ALWAYS AS (
                CASE
                    WHEN request_type = 'ATTENDANCE_CORRECTION'
                     AND status = 'PENDING'
                     AND attendance_id IS NOT NULL
                    THEN attendance_id
                    ELSE NULL
                END
            ) STORED;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'REQUESTS'
          AND INDEX_NAME = 'uq_requests_one_pending_correction'
    ) AND EXISTS (
        SELECT 1
        FROM REQUESTS
        WHERE request_type = 'ATTENDANCE_CORRECTION'
          AND status = 'PENDING'
          AND attendance_id IS NOT NULL
        GROUP BY attendance_id
        HAVING COUNT(*) > 1
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Cannot add uq_requests_one_pending_correction: duplicate pending correction requests exist for an attendance record';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'REQUESTS'
          AND INDEX_NAME = 'uq_requests_one_pending_correction'
    ) THEN
        ALTER TABLE REQUESTS
            ADD UNIQUE KEY uq_requests_one_pending_correction (pending_correction_key);
    END IF;
END$$

CALL migrate_001_attendance_corrections()$$
DROP PROCEDURE migrate_001_attendance_corrections$$

DROP TRIGGER IF EXISTS trg_requests_one_pending_correction_insert$$
DROP TRIGGER IF EXISTS trg_requests_one_pending_correction_update$$

DELIMITER $$

CREATE TRIGGER trg_requests_one_pending_correction_insert
BEFORE INSERT ON REQUESTS
FOR EACH ROW
BEGIN
    IF NEW.request_type = 'ATTENDANCE_CORRECTION'
       AND NEW.status = 'PENDING'
       AND NEW.attendance_id IS NOT NULL
    THEN
        IF EXISTS (
            SELECT 1
            FROM REQUESTS
            WHERE attendance_id = NEW.attendance_id
              AND request_type = 'ATTENDANCE_CORRECTION'
              AND status = 'PENDING'
        ) THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Attendance record already has a pending correction request';
        END IF;
    END IF;
END$$

CREATE TRIGGER trg_requests_one_pending_correction_update
BEFORE UPDATE ON REQUESTS
FOR EACH ROW
BEGIN
    IF NEW.request_type = 'ATTENDANCE_CORRECTION'
       AND NEW.status = 'PENDING'
       AND NEW.attendance_id IS NOT NULL
    THEN
        IF EXISTS (
            SELECT 1
            FROM REQUESTS
            WHERE attendance_id = NEW.attendance_id
              AND request_type = 'ATTENDANCE_CORRECTION'
              AND status = 'PENDING'
              AND request_id <> OLD.request_id
        ) THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Attendance record already has a pending correction request';
        END IF;
    END IF;
END$$

DELIMITER ;

