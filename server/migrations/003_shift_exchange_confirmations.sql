-- Extend the existing SHIFT_SWITCHES table for employee shift exchanges.
-- Apply after migrations 001 and 002. Fresh-database definitions are in schema.sql.

DROP PROCEDURE IF EXISTS migrate_003_shift_exchange_confirmations;

DELIMITER $$

CREATE PROCEDURE migrate_003_shift_exchange_confirmations()
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'SHIFT_SWITCHES'
          AND COLUMN_NAME = 'original_start_time'
    ) THEN
        ALTER TABLE SHIFT_SWITCHES
            ADD COLUMN original_start_time TIME NULL AFTER end_time;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'SHIFT_SWITCHES'
          AND COLUMN_NAME = 'original_end_time'
    ) THEN
        ALTER TABLE SHIFT_SWITCHES
            ADD COLUMN original_end_time TIME NULL AFTER original_start_time;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'SHIFT_SWITCHES'
          AND COLUMN_NAME = 'replacement_start_time'
    ) THEN
        ALTER TABLE SHIFT_SWITCHES
            ADD COLUMN replacement_start_time DATETIME NULL
            AFTER original_end_time;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'SHIFT_SWITCHES'
          AND COLUMN_NAME = 'replacement_end_time'
    ) THEN
        ALTER TABLE SHIFT_SWITCHES
            ADD COLUMN replacement_end_time DATETIME NULL
            AFTER replacement_start_time;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'SHIFT_SWITCHES'
          AND COLUMN_NAME = 'requester_confirmed_at'
    ) THEN
        ALTER TABLE SHIFT_SWITCHES
            ADD COLUMN requester_confirmed_at DATETIME NULL
            AFTER replacement_end_time;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'SHIFT_SWITCHES'
          AND COLUMN_NAME = 'replacement_confirmed_at'
    ) THEN
        ALTER TABLE SHIFT_SWITCHES
            ADD COLUMN replacement_confirmed_at DATETIME NULL
            AFTER requester_confirmed_at;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'SHIFT_SWITCHES'
          AND COLUMN_NAME = 'updated_at'
    ) THEN
        ALTER TABLE SHIFT_SWITCHES
            ADD COLUMN updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                ON UPDATE CURRENT_TIMESTAMP;
    END IF;

    UPDATE SHIFT_SWITCHES ss
    INNER JOIN SHIFTS s ON s.shift_id = ss.shift_id
    SET ss.original_start_time = s.start_time,
        ss.original_end_time = s.end_time
    WHERE ss.original_start_time IS NULL
       OR ss.original_end_time IS NULL;

    UPDATE SHIFT_SWITCHES
    SET replacement_start_time = start_time,
        replacement_end_time = end_time
    WHERE replacement_id IS NOT NULL
      AND (
          replacement_start_time IS NULL
          OR replacement_end_time IS NULL
      );

    UPDATE SHIFT_SWITCHES
    SET requester_confirmed_at = COALESCE(requester_confirmed_at, created_at),
        replacement_confirmed_at = COALESCE(replacement_confirmed_at, created_at)
    WHERE status = 'ACCEPTED';

    ALTER TABLE SHIFT_SWITCHES
        MODIFY replacement_id INT NULL,
        MODIFY original_start_time TIME NOT NULL,
        MODIFY original_end_time TIME NOT NULL;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'SHIFT_SWITCHES'
          AND INDEX_NAME = 'idx_shift_switches_interval'
    ) THEN
        ALTER TABLE SHIFT_SWITCHES
            ADD KEY idx_shift_switches_interval (status, start_time, end_time);
    END IF;

    -- MySQL disallows CHECK constraints on columns with cascading FK actions.
    IF EXISTS (
        SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE()
          AND TABLE_NAME = 'SHIFT_SWITCHES'
          AND CONSTRAINT_NAME = 'fk_shift_switches_replacement'
          AND UPDATE_RULE = 'CASCADE'
    ) THEN
        ALTER TABLE SHIFT_SWITCHES
            DROP FOREIGN KEY fk_shift_switches_replacement;
        ALTER TABLE SHIFT_SWITCHES
            ADD CONSTRAINT fk_shift_switches_replacement
            FOREIGN KEY (replacement_id) REFERENCES EMPLOYEES(employee_id)
            ON UPDATE RESTRICT ON DELETE RESTRICT;
    ELSEIF NOT EXISTS (
        SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE()
          AND TABLE_NAME = 'SHIFT_SWITCHES'
          AND CONSTRAINT_NAME = 'fk_shift_switches_replacement'
    ) THEN
        ALTER TABLE SHIFT_SWITCHES
            ADD CONSTRAINT fk_shift_switches_replacement
            FOREIGN KEY (replacement_id) REFERENCES EMPLOYEES(employee_id)
            ON UPDATE RESTRICT ON DELETE RESTRICT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE()
          AND TABLE_NAME = 'SHIFT_SWITCHES'
          AND CONSTRAINT_NAME = 'chk_shift_switch_original_time_order'
          AND CONSTRAINT_TYPE = 'CHECK'
    ) THEN
        ALTER TABLE SHIFT_SWITCHES
            ADD CONSTRAINT chk_shift_switch_original_time_order
            CHECK (original_end_time > original_start_time);
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE()
          AND TABLE_NAME = 'SHIFT_SWITCHES'
          AND CONSTRAINT_NAME = 'chk_shift_switch_replacement_interval'
          AND CONSTRAINT_TYPE = 'CHECK'
    ) THEN
        ALTER TABLE SHIFT_SWITCHES
            ADD CONSTRAINT chk_shift_switch_replacement_interval
            CHECK (
                (
                    replacement_id IS NULL
                    AND replacement_start_time IS NULL
                    AND replacement_end_time IS NULL
                )
                OR (
                    replacement_id IS NOT NULL
                    AND replacement_start_time IS NOT NULL
                    AND replacement_end_time IS NOT NULL
                    AND replacement_end_time > replacement_start_time
                )
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE()
          AND TABLE_NAME = 'SHIFT_SWITCHES'
          AND CONSTRAINT_NAME = 'chk_shift_switch_accepted_confirmations'
          AND CONSTRAINT_TYPE = 'CHECK'
    ) THEN
        ALTER TABLE SHIFT_SWITCHES
            ADD CONSTRAINT chk_shift_switch_accepted_confirmations
            CHECK (
                status <> 'ACCEPTED'
                OR (
                    requester_confirmed_at IS NOT NULL
                    AND replacement_confirmed_at IS NOT NULL
                )
            );
    END IF;
END$$

CALL migrate_003_shift_exchange_confirmations()$$
DROP PROCEDURE migrate_003_shift_exchange_confirmations$$

DELIMITER ;
