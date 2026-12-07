-- Add the week-level publication marker required by schedule and availability APIs.
-- Published shifts are retained and used to backfill existing published weeks.

CREATE TABLE IF NOT EXISTS WEEKLY_SCHEDULES (
    week_start DATE NOT NULL,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    published_by INT NULL,
    PRIMARY KEY (week_start),
    CONSTRAINT fk_weekly_schedules_publisher
        FOREIGN KEY (published_by) REFERENCES USERS(user_id)
        ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

INSERT INTO WEEKLY_SCHEDULES (week_start, is_published)
SELECT DATE_SUB(work_date, INTERVAL WEEKDAY(work_date) DAY), TRUE
FROM SHIFTS
WHERE shift_status = 'PUBLISHED'
GROUP BY DATE_SUB(work_date, INTERVAL WEEKDAY(work_date) DAY)
ON DUPLICATE KEY UPDATE is_published = TRUE;
