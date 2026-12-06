export const hasOverlappingAssignedShift = async (
    connection,
    employeeId,
    localStart,
    localEnd,
) => {
    const [shifts] = await connection.execute(
        `SELECT shift_id
         FROM shifts
         WHERE employee_id = ?
           AND shift_status <> 'CANCELLED'
           AND work_date BETWEEN ? AND ?
           AND CONCAT(
               DATE_FORMAT(work_date, '%Y-%m-%d'), ' ',
               TIME_FORMAT(start_time, '%H:%i:%s')
           ) < ?
           AND CONCAT(
               DATE_FORMAT(work_date, '%Y-%m-%d'), ' ',
               TIME_FORMAT(end_time, '%H:%i:%s')
           ) > ?
         LIMIT 1
         FOR UPDATE`,
        [
            employeeId,
            localStart.slice(0, 10),
            localEnd.slice(0, 10),
            localEnd,
            localStart,
        ],
    )
    return shifts.length > 0
}
