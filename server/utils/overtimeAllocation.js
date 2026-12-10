const MINUTE_MILLISECONDS = 60 * 1000

export const allocateConfirmedOvertimeMinutes = ({
    start,
    end,
    confirmedMinutes,
    periodStart,
    periodEndExclusive,
}) => {
    const startMilliseconds = start.getTime()
    const confirmedEndMilliseconds =
        startMilliseconds + confirmedMinutes * MINUTE_MILLISECONDS
    const clippedStartMilliseconds = Math.max(
        startMilliseconds,
        periodStart.getTime(),
    )
    const clippedEndMilliseconds = Math.min(
        end.getTime(),
        confirmedEndMilliseconds,
        periodEndExclusive.getTime(),
    )

    if (clippedEndMilliseconds <= clippedStartMilliseconds) return 0

    // Start-anchored minute units partition adjacent periods without duplication.
    return (
        Math.floor(
            (clippedEndMilliseconds - startMilliseconds) / MINUTE_MILLISECONDS,
        ) -
        Math.floor(
            (clippedStartMilliseconds - startMilliseconds) /
                MINUTE_MILLISECONDS,
        )
    )
}
