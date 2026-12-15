# Database migrations

Set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME` in
`server/.env`, then run `npm run db:migrate` from `server/`.

Every migration run requires `DB_MIGRATION_CONFIRM_DATABASE` to exactly match
`DB_NAME`, including for loopback hosts. For a non-loopback `DB_HOST`, also set
`DB_MIGRATION_ALLOW_NON_LOOPBACK=true`. These checks are performed before the
runner connects to MySQL. A loopback host can still be a tunnel, so verify the
configured target before confirming it.

For the local development target configured in `server/.env`, run from
`server/` in PowerShell:

```powershell
$env:DB_MIGRATION_CONFIRM_DATABASE = 'crane_tea_hrm'
npm run db:migrate
```

The runner applies numbered SQL files in filename order and records each
completed file in `schema_migrations`. Existing numbered migrations are
rerunnable; when a database has no migration history, the runner executes them
in order and records them. It does not drop or recreate the database.

`001_attendance_corrections.sql` and `002_overtime_confirmed_minutes.sql`
extend `REQUESTS`; `003_shift_exchange_confirmations.sql` extends
`SHIFT_SWITCHES`; `004_weekly_schedules.sql` creates and backfills
`WEEKLY_SCHEDULES`; `005_payroll_review_finalization.sql` adds payroll review
snapshots and finalization metadata. `schema.sql` remains the fresh-database
definition.

Migration 005 checks `information_schema` before adding each column and foreign
key. This allows it to run against both older databases and fresh databases
whose `schema.sql` already contains those fields.

Migration 002 deliberately stops if approved overtime records exist without
`confirmed_minutes`. Their approved durations cannot safely be inferred; resolve
those records explicitly before retrying rather than assigning assumed values.
