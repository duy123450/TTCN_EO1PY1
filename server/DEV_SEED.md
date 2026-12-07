# Local development dataset

The development seeder is separate from application startup and migrations. It
does not drop, truncate, or update existing business data. It accepts only
`localhost`/loopback on port `3306` with database `crane_tea_hrm`, and refuses a
read-only or mismatched MySQL connection.

Run from the `server` directory:

```powershell
npm run db:seed:dev
```

The first successful run creates a manifest in `activity_logs`. Re-running the
command verifies the manifest and reuses the same records without inserting or
changing data. If a reserved username, phone number, or planned weekly schedule
already exists without a seed manifest, the script stops without modifying it.
Do not use the older `seed.js` script for this dataset.

To remove only records recorded in the development-seed manifest:

```powershell
npm run db:seed:dev -- --cleanup
```

Cleanup is transactional and deletes only the manifest's primary-key
references, in foreign-key-safe order. If another record now references seeded
data, cleanup fails and rolls back rather than deleting that record.

## Test accounts

All seeded accounts use the development-only password `CraneTeaDev!2026`.
Passwords are stored as bcrypt hashes. These fictional accounts and contact
numbers are for local testing only.

| Username | Role | Notes |
| --- | --- | --- |
| `devseed26_admin` | ADMIN | Active; system-level manager-account access |
| `devseed26_manager` | MANAGER | Active; primary manager test account |
| `devseed26_manager_locked` | MANAGER | Locked; use to test account status management |
| `devseed26_employee01`–`devseed26_employee08` | EMPLOYEE | Active; schedules, requests, exchanges, and payroll |
| `devseed26_employee09` | EMPLOYEE | Active new hire; no attendance records |
| `devseed26_employee10` | EMPLOYEE | Active account; profile is on leave |
| `devseed26_employee11` | EMPLOYEE | Inactive account; profile is resigned |

No employee job-position field exists in the current schema, so the seed does
not invent position data. ADMIN and MANAGER accounts do not receive employee
profiles, consistent with the application's role boundaries.

## Included scenarios

- One published Crane Tea store schedule spanning November and December 2026,
  plus an unpublished draft week. Existing weeks are not changed.
- PT/FT availability for representative weeks, including off days.
- Complete, corrected, incomplete, and pending-correction attendance records.
- Leave, overtime, and attendance-correction requests in pending, approved,
  and rejected states.
- Confirmed overtime has manager/review metadata and `confirmed_minutes`;
  pending and rejected overtime have no confirmed minutes.
- A partial exchange completed by both employees, a request with no volunteer,
  a volunteered request awaiting the other confirmation, and rejected and
  cancelled exchanges.
- Draft payrolls for November and December 2026. Working minutes include only
  complete attendance not held by a pending correction; overtime minutes
  include only manager-approved requests. Existing applicable salary
  configurations are reused and never overwritten. If a configuration is
  missing for a seeded employee type, the script creates a tracked 2026 fallback
  (PT 23,000 VND/hour, FT 25,000 VND/hour, probation 20,000 VND/hour).
- Audit examples for account creation, request reviews, and exchange
  confirmations.

The seed manifest is stored in `activity_logs` with action
`DEV_SEED_MANIFEST_V1`; it lists the exact rows owned by this seed. The seed does
not modify `schema_migrations` or pre-existing salary configurations.

## Limitations

Payroll rows are drafts, not finalized payslips. The current schema has no
storage for monthly revenue, responsibility-bonus eligibility, or approved
penalty records, and the report leaves some pay-policy details unresolved.
Accordingly, draft totals include hourly attendance pay and manager-confirmed
overtime at the configured hourly rate, but do not assume missing bonuses,
deductions, or other policy values. The current backend also has no payroll
read/write API; database visibility through a payroll API cannot be verified.

The database is single-store and has no job-position column. All records use
that existing model; the seeder does not add schema or application features.
