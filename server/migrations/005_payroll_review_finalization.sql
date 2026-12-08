-- Persist payroll calculation context and review state so finalized results
-- remain distinguishable from drafts and do not depend on current employee or rate data.

ALTER TABLE PAYROLLS
    ADD COLUMN employee_name_snapshot VARCHAR(100) NULL,
    ADD COLUMN employee_type_snapshot ENUM('PART_TIME', 'FULL_TIME') NULL,
    ADD COLUMN calculation_snapshot JSON NULL,
    ADD COLUMN review_warnings JSON NULL,
    ADD COLUMN finalized_by INT NULL,
    ADD COLUMN finalized_at DATETIME NULL,
    ADD CONSTRAINT fk_payrolls_finalizer
        FOREIGN KEY (finalized_by) REFERENCES USERS(user_id)
        ON UPDATE CASCADE ON DELETE RESTRICT;

ALTER TABLE PAYROLL_DETAILS
    ADD COLUMN source_type ENUM(
        'CALCULATED',
        'MANAGER_ADJUSTMENT',
        'LEGACY_UNKNOWN'
    ) NOT NULL DEFAULT 'LEGACY_UNKNOWN';

UPDATE PAYROLLS p
INNER JOIN EMPLOYEES e ON e.employee_id = p.employee_id
SET p.employee_name_snapshot = e.full_name,
    p.employee_type_snapshot = e.employee_type
WHERE p.employee_name_snapshot IS NULL
   OR p.employee_type_snapshot IS NULL;
