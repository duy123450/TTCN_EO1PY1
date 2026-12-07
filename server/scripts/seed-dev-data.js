import bcrypt from 'bcryptjs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import pool from '../config/db.js'

const DATABASE_NAME = 'crane_tea_hrm'
const DATABASE_PORT = 3306
const LOCAL_DATABASE_HOSTS = new Set(['localhost', '127.0.0.1', '::1'])
const SEED_VERSION = 'crane-tea-dev-seed-v1'
const MANIFEST_ACTION = 'DEV_SEED_MANIFEST_V1'
const MANIFEST_ENTITY = 'DEV_SEED_MANIFEST'
const DEVELOPMENT_PASSWORD = 'CraneTeaDev!2026'
const VIETNAM_OFFSET_HOURS = 7

const USERNAMES = {
    admin: 'devseed26_admin',
    manager: 'devseed26_manager',
    lockedManager: 'devseed26_manager_locked',
}

const employees = [
    {
        key: 'employee01',
        username: 'devseed26_employee01',
        fullName: 'Nguyễn Minh Anh',
        phone: '0900002601',
        dateOfBirth: '1999-04-12',
        employeeType: 'PART_TIME',
        startDate: '2024-06-01',
        employmentStatus: 'ACTIVE',
        probationStatus: 'PASSED',
        accountStatus: 'ACTIVE',
    },
    {
        key: 'employee02',
        username: 'devseed26_employee02',
        fullName: 'Trần Quốc Bảo',
        phone: '0900002602',
        dateOfBirth: '1996-08-25',
        employeeType: 'FULL_TIME',
        startDate: '2022-09-12',
        employmentStatus: 'ACTIVE',
        probationStatus: 'PASSED',
        accountStatus: 'ACTIVE',
    },
    {
        key: 'employee03',
        username: 'devseed26_employee03',
        fullName: 'Lê Thu Hà',
        phone: '0900002603',
        dateOfBirth: '2001-02-08',
        employeeType: 'PART_TIME',
        startDate: '2023-11-06',
        employmentStatus: 'ACTIVE',
        probationStatus: 'PASSED',
        accountStatus: 'ACTIVE',
    },
    {
        key: 'employee04',
        username: 'devseed26_employee04',
        fullName: 'Phạm Gia Huy',
        phone: '0900002604',
        dateOfBirth: '1998-06-18',
        employeeType: 'FULL_TIME',
        startDate: '2024-05-20',
        employmentStatus: 'ACTIVE',
        probationStatus: 'PASSED',
        accountStatus: 'ACTIVE',
    },
    {
        key: 'employee05',
        username: 'devseed26_employee05',
        fullName: 'Võ Ngọc Linh',
        phone: '0900002605',
        dateOfBirth: '2002-10-03',
        employeeType: 'PART_TIME',
        startDate: '2025-10-01',
        employmentStatus: 'ACTIVE',
        probationStatus: 'PASSED',
        accountStatus: 'ACTIVE',
    },
    {
        key: 'employee06',
        username: 'devseed26_employee06',
        fullName: 'Đặng Hoàng Nam',
        phone: '0900002606',
        dateOfBirth: '1995-01-29',
        employeeType: 'FULL_TIME',
        startDate: '2021-04-15',
        employmentStatus: 'ACTIVE',
        probationStatus: 'PASSED',
        accountStatus: 'ACTIVE',
    },
    {
        key: 'employee07',
        username: 'devseed26_employee07',
        fullName: 'Bùi Khánh Vy',
        phone: '0900002607',
        dateOfBirth: '2000-12-17',
        employeeType: 'PART_TIME',
        startDate: '2026-12-01',
        employmentStatus: 'ACTIVE',
        probationStatus: 'IN_PROGRESS',
        accountStatus: 'ACTIVE',
    },
    {
        key: 'employee08',
        username: 'devseed26_employee08',
        fullName: 'Nguyễn Đức Tín',
        phone: '0900002608',
        dateOfBirth: '1997-03-09',
        employeeType: 'FULL_TIME',
        startDate: '2024-12-02',
        employmentStatus: 'ACTIVE',
        probationStatus: 'PASSED',
        accountStatus: 'ACTIVE',
    },
    {
        key: 'employee09',
        username: 'devseed26_employee09',
        fullName: 'Đỗ Mỹ Duyên',
        phone: '0900002609',
        dateOfBirth: '2001-07-14',
        employeeType: 'FULL_TIME',
        startDate: '2026-12-21',
        employmentStatus: 'ACTIVE',
        probationStatus: 'NOT_STARTED',
        accountStatus: 'ACTIVE',
    },
    {
        key: 'employee10',
        username: 'devseed26_employee10',
        fullName: 'Hoàng Thanh Tâm',
        phone: '0900002610',
        dateOfBirth: '1998-11-22',
        employeeType: 'PART_TIME',
        startDate: '2023-12-04',
        employmentStatus: 'ON_LEAVE',
        probationStatus: 'PASSED',
        accountStatus: 'ACTIVE',
    },
    {
        key: 'employee11',
        username: 'devseed26_employee11',
        fullName: 'Phan Nhật Minh',
        phone: '0900002611',
        dateOfBirth: '1994-05-06',
        employeeType: 'FULL_TIME',
        startDate: '2020-02-10',
        employmentStatus: 'RESIGNED',
        probationStatus: 'FAILED',
        accountStatus: 'INACTIVE',
    },
]

const userSpecs = [
    {
        key: 'admin',
        username: USERNAMES.admin,
        role: 'ADMIN',
        accountStatus: 'ACTIVE',
    },
    {
        key: 'manager',
        username: USERNAMES.manager,
        role: 'MANAGER',
        accountStatus: 'ACTIVE',
    },
    {
        key: 'lockedManager',
        username: USERNAMES.lockedManager,
        role: 'MANAGER',
        accountStatus: 'LOCKED',
    },
    ...employees.map((employee) => ({
        key: employee.key,
        username: employee.username,
        role: 'EMPLOYEE',
        accountStatus: employee.accountStatus,
    })),
]

const scheduleWeeks = [
    { weekStart: '2026-11-02', published: true },
    { weekStart: '2026-11-30', published: true },
    { weekStart: '2026-12-07', published: true },
    { weekStart: '2026-12-14', published: true },
    { weekStart: '2026-12-21', published: true },
    { weekStart: '2026-12-28', published: true },
    { weekStart: '2027-01-04', published: false },
]

const shiftSpecs = [
    {
        key: 'nov-employee01',
        employee: 'employee01',
        date: '2026-11-03',
        start: '09:00:00',
        end: '14:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'nov-employee02',
        employee: 'employee02',
        date: '2026-11-04',
        start: '14:00:00',
        end: '22:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'nov-employee03',
        employee: 'employee03',
        date: '2026-11-05',
        start: '10:00:00',
        end: '16:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'nov-employee04',
        employee: 'employee04',
        date: '2026-11-06',
        start: '09:00:00',
        end: '17:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee01-first',
        employee: 'employee01',
        date: '2026-12-02',
        start: '09:00:00',
        end: '15:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee02-first',
        employee: 'employee02',
        date: '2026-12-02',
        start: '14:00:00',
        end: '22:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee03-first',
        employee: 'employee03',
        date: '2026-12-03',
        start: '09:00:00',
        end: '17:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee05-first',
        employee: 'employee05',
        date: '2026-12-08',
        start: '09:00:00',
        end: '17:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee06-first',
        employee: 'employee06',
        date: '2026-12-09',
        start: '09:00:00',
        end: '17:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee07-first',
        employee: 'employee07',
        date: '2026-12-10',
        start: '09:00:00',
        end: '17:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee08-first',
        employee: 'employee08',
        date: '2026-12-11',
        start: '09:00:00',
        end: '17:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee01-second',
        employee: 'employee01',
        date: '2026-12-15',
        start: '09:00:00',
        end: '15:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee02-second',
        employee: 'employee02',
        date: '2026-12-15',
        start: '14:00:00',
        end: '22:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee03-incomplete',
        employee: 'employee03',
        date: '2026-12-16',
        start: '10:00:00',
        end: '16:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee04-pending-correction',
        employee: 'employee04',
        date: '2026-12-17',
        start: '09:00:00',
        end: '17:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee05-second',
        employee: 'employee05',
        date: '2026-12-18',
        start: '12:00:00',
        end: '18:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee06-second',
        employee: 'employee06',
        date: '2026-12-19',
        start: '09:00:00',
        end: '17:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee08-third',
        employee: 'employee08',
        date: '2026-12-21',
        start: '09:00:00',
        end: '17:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'exchange-source-partial',
        employee: 'employee01',
        date: '2026-12-22',
        start: '09:00:00',
        end: '15:00:00',
        status: 'CANCELLED',
    },
    {
        key: 'exchange-remainder-morning',
        employee: 'employee01',
        date: '2026-12-22',
        start: '09:00:00',
        end: '11:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'exchange-remainder-afternoon',
        employee: 'employee01',
        date: '2026-12-22',
        start: '13:00:00',
        end: '15:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'exchange-replacement-partial',
        employee: 'employee02',
        date: '2026-12-22',
        start: '11:00:00',
        end: '13:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee03-exchange',
        employee: 'employee03',
        date: '2026-12-23',
        start: '09:00:00',
        end: '17:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee04-late',
        employee: 'employee04',
        date: '2026-12-24',
        start: '09:00:00',
        end: '17:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee05-late',
        employee: 'employee05',
        date: '2026-12-25',
        start: '09:00:00',
        end: '17:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee06-late',
        employee: 'employee06',
        date: '2026-12-26',
        start: '09:00:00',
        end: '17:00:00',
        status: 'PUBLISHED',
    },
    {
        key: 'dec-employee01-draft',
        employee: 'employee01',
        date: '2027-01-05',
        start: '09:00:00',
        end: '14:00:00',
        status: 'DRAFT',
    },
]

const attendanceSpecs = [
    {
        key: 'attendance-nov-employee01',
        shift: 'nov-employee01',
        checkIn: '09:00:00',
        checkOut: '14:00:00',
        workingMinutes: 300,
        status: 'VALID',
        note: 'Bản ghi giờ công mẫu tháng 11.',
    },
    {
        key: 'attendance-nov-employee02',
        shift: 'nov-employee02',
        checkIn: '14:00:00',
        checkOut: '22:00:00',
        workingMinutes: 480,
        status: 'VALID',
        note: null,
    },
    {
        key: 'attendance-nov-employee03',
        shift: 'nov-employee03',
        checkIn: '10:00:00',
        checkOut: '16:00:00',
        workingMinutes: 360,
        status: 'VALID',
        note: null,
    },
    {
        key: 'attendance-nov-employee04',
        shift: 'nov-employee04',
        checkIn: '09:00:00',
        checkOut: '17:00:00',
        workingMinutes: 480,
        status: 'VALID',
        note: null,
    },
    {
        key: 'attendance-dec-employee01-first',
        shift: 'dec-employee01-first',
        checkIn: '09:00:00',
        checkOut: '15:00:00',
        workingMinutes: 360,
        status: 'VALID',
        note: null,
    },
    {
        key: 'attendance-dec-employee02-first',
        shift: 'dec-employee02-first',
        checkIn: '14:00:00',
        checkOut: '22:00:00',
        workingMinutes: 480,
        status: 'VALID',
        note: null,
    },
    {
        key: 'attendance-dec-employee03-corrected',
        shift: 'dec-employee03-first',
        checkIn: '09:00:00',
        checkOut: '17:00:00',
        workingMinutes: 480,
        status: 'CORRECTED',
        note: 'Đã điều chỉnh theo yêu cầu được duyệt.',
    },
    {
        key: 'attendance-dec-employee05-first',
        shift: 'dec-employee05-first',
        checkIn: '09:00:00',
        checkOut: '17:00:00',
        workingMinutes: 480,
        status: 'VALID',
        note: null,
    },
    {
        key: 'attendance-dec-employee06-first',
        shift: 'dec-employee06-first',
        checkIn: '09:00:00',
        checkOut: '17:00:00',
        workingMinutes: 480,
        status: 'VALID',
        note: null,
    },
    {
        key: 'attendance-dec-employee07-first',
        shift: 'dec-employee07-first',
        checkIn: '09:00:00',
        checkOut: '17:00:00',
        workingMinutes: 480,
        status: 'VALID',
        note: null,
    },
    {
        key: 'attendance-dec-employee08-first',
        shift: 'dec-employee08-first',
        checkIn: '09:00:00',
        checkOut: '17:00:00',
        workingMinutes: 480,
        status: 'VALID',
        note: null,
    },
    {
        key: 'attendance-dec-employee01-second',
        shift: 'dec-employee01-second',
        checkIn: '09:00:00',
        checkOut: '15:00:00',
        workingMinutes: 360,
        status: 'VALID',
        note: null,
    },
    {
        key: 'attendance-dec-employee02-second',
        shift: 'dec-employee02-second',
        checkIn: '14:00:00',
        checkOut: '22:00:00',
        workingMinutes: 480,
        status: 'VALID',
        note: null,
    },
    {
        key: 'attendance-dec-employee03-incomplete',
        shift: 'dec-employee03-incomplete',
        checkIn: '10:00:00',
        checkOut: null,
        workingMinutes: null,
        status: 'INCOMPLETE',
        note: 'Thiếu giờ ra; cần quản lý rà soát.',
    },
    {
        key: 'attendance-dec-employee04-pending-correction',
        shift: 'dec-employee04-pending-correction',
        checkIn: '09:00:00',
        checkOut: '17:00:00',
        workingMinutes: 480,
        status: 'VALID',
        pendingCorrection: true,
        note: null,
    },
    {
        key: 'attendance-dec-employee05-second',
        shift: 'dec-employee05-second',
        checkIn: '09:00:00',
        checkOut: '17:00:00',
        workingMinutes: 480,
        status: 'VALID',
        note: null,
    },
    {
        key: 'attendance-dec-employee06-second',
        shift: 'dec-employee06-second',
        checkIn: '09:00:00',
        checkOut: '17:00:00',
        workingMinutes: 480,
        status: 'VALID',
        note: null,
    },
    {
        key: 'attendance-dec-employee08-third',
        shift: 'dec-employee08-third',
        checkIn: '09:00:00',
        checkOut: '17:00:00',
        workingMinutes: 480,
        status: 'VALID',
        note: null,
    },
]

const requestSpecs = [
    {
        key: 'leave-pending-employee05',
        employee: 'employee05',
        type: 'LEAVE',
        startDate: '2026-12-28',
        endDate: '2026-12-29',
        reason: 'Có việc gia đình, xin nghỉ hai ngày.',
        status: 'PENDING',
        createdAt: ['2026-12-20', '09:00:00'],
    },
    {
        key: 'leave-approved-employee02',
        employee: 'employee02',
        type: 'LEAVE',
        startDate: '2026-12-06',
        endDate: '2026-12-06',
        reason: 'Xin nghỉ một ngày theo kế hoạch cá nhân.',
        status: 'APPROVED',
        reviewedAt: ['2026-12-01', '10:00:00'],
        createdAt: ['2026-11-28', '09:00:00'],
    },
    {
        key: 'leave-rejected-employee07',
        employee: 'employee07',
        type: 'LEAVE',
        startDate: '2026-12-18',
        endDate: '2026-12-18',
        reason: 'Xin nghỉ một ngày.',
        rejectionReason: 'Ngày này đã có lịch làm việc cần bố trí nhân sự.',
        status: 'REJECTED',
        reviewedAt: ['2026-12-10', '08:00:00'],
        createdAt: ['2026-12-08', '08:00:00'],
    },
    {
        key: 'overtime-pending-employee01',
        employee: 'employee01',
        type: 'OVERTIME',
        startAt: ['2026-12-02', '15:00:00'],
        endAt: ['2026-12-02', '16:00:00'],
        reason: 'Hỗ trợ kiểm kê sau ca.',
        status: 'PENDING',
        createdAt: ['2026-12-02', '16:30:00'],
    },
    {
        key: 'overtime-approved-employee01',
        employee: 'employee01',
        type: 'OVERTIME',
        startAt: ['2026-12-15', '15:30:00'],
        endAt: ['2026-12-15', '17:00:00'],
        reason: 'Hỗ trợ chuẩn bị hàng sau ca.',
        status: 'APPROVED',
        confirmedMinutes: 90,
        reviewedAt: ['2026-12-15', '10:00:00'],
        createdAt: ['2026-12-15', '09:00:00'],
    },
    {
        key: 'overtime-rejected-employee02',
        employee: 'employee02',
        type: 'OVERTIME',
        startAt: ['2026-12-02', '22:30:00'],
        endAt: ['2026-12-02', '23:30:00'],
        reason: 'Đề nghị ghi nhận thời gian làm thêm.',
        rejectionReason: 'Không có xác nhận thời gian làm thêm.',
        status: 'REJECTED',
        reviewedAt: ['2026-12-03', '08:00:00'],
        createdAt: ['2026-12-02', '23:40:00'],
    },
    {
        key: 'overtime-approved-employee04',
        employee: 'employee04',
        type: 'OVERTIME',
        startAt: ['2026-12-17', '17:30:00'],
        endAt: ['2026-12-17', '18:30:00'],
        reason: 'Hỗ trợ bàn giao hàng sau ca.',
        status: 'APPROVED',
        confirmedMinutes: 60,
        reviewedAt: ['2026-12-18', '09:00:00'],
        createdAt: ['2026-12-17', '18:45:00'],
    },
    {
        key: 'overtime-pending-employee07',
        employee: 'employee07',
        type: 'OVERTIME',
        startAt: ['2026-12-10', '17:00:00'],
        endAt: ['2026-12-10', '18:00:00'],
        reason: 'Đề nghị xác nhận thời gian hỗ trợ cuối ngày.',
        status: 'PENDING',
        createdAt: ['2026-12-10', '18:10:00'],
    },
    {
        key: 'correction-approved-employee03',
        employee: 'employee03',
        type: 'ATTENDANCE_CORRECTION',
        attendance: 'attendance-dec-employee03-corrected',
        proposedCheckIn: ['2026-12-03', '09:00:00'],
        proposedCheckOut: ['2026-12-03', '17:00:00'],
        reason: 'Đã ghi nhận thiếu giờ vào; quản lý đã xác minh.',
        status: 'APPROVED',
        reviewedAt: ['2026-12-04', '09:00:00'],
        createdAt: ['2026-12-03', '17:00:00'],
    },
    {
        key: 'correction-pending-employee04',
        employee: 'employee04',
        type: 'ATTENDANCE_CORRECTION',
        attendance: 'attendance-dec-employee04-pending-correction',
        proposedCheckIn: ['2026-12-17', '08:55:00'],
        proposedCheckOut: ['2026-12-17', '17:00:00'],
        reason: 'Đề nghị điều chỉnh giờ vào sớm hơn năm phút.',
        status: 'PENDING',
        createdAt: ['2026-12-17', '18:00:00'],
    },
    {
        key: 'correction-rejected-employee05',
        employee: 'employee05',
        type: 'ATTENDANCE_CORRECTION',
        attendance: 'attendance-dec-employee05-second',
        proposedCheckIn: ['2026-12-18', '08:55:00'],
        proposedCheckOut: ['2026-12-18', '17:00:00'],
        reason: 'Đề nghị điều chỉnh giờ vào.',
        rejectionReason: 'Không có thông tin xác minh phù hợp.',
        status: 'REJECTED',
        reviewedAt: ['2026-12-19', '09:00:00'],
        createdAt: ['2026-12-18', '19:00:00'],
    },
]

const exchangeSpecs = [
    {
        key: 'exchange-accepted-partial',
        shift: 'exchange-source-partial',
        requester: 'employee01',
        replacement: 'employee02',
        date: '2026-12-22',
        start: '11:00:00',
        end: '13:00:00',
        originalStart: '09:00:00',
        originalEnd: '15:00:00',
        replacementStart: '11:00:00',
        replacementEnd: '13:00:00',
        requesterConfirmedAt: ['2026-12-21', '15:00:00'],
        replacementConfirmedAt: ['2026-12-21', '15:05:00'],
        status: 'ACCEPTED',
        reason: 'Đổi một phần ca để giải quyết việc cá nhân.',
        createdAt: ['2026-12-20', '10:00:00'],
    },
    {
        key: 'exchange-pending-open',
        shift: 'dec-employee03-exchange',
        requester: 'employee03',
        replacement: null,
        date: '2026-12-23',
        start: '10:00:00',
        end: '12:00:00',
        originalStart: '09:00:00',
        originalEnd: '17:00:00',
        status: 'PENDING',
        reason: 'Cần người nhận thay hai giờ đầu ca.',
        createdAt: ['2026-12-21', '09:00:00'],
    },
    {
        key: 'exchange-pending-confirmation',
        shift: 'dec-employee06-late',
        requester: 'employee06',
        replacement: 'employee07',
        date: '2026-12-26',
        start: '09:00:00',
        end: '17:00:00',
        originalStart: '09:00:00',
        originalEnd: '17:00:00',
        replacementStart: '09:00:00',
        replacementEnd: '17:00:00',
        replacementConfirmedAt: ['2026-12-25', '10:00:00'],
        status: 'PENDING',
        reason: 'Cần người nhận thay toàn bộ ca.',
        createdAt: ['2026-12-24', '10:00:00'],
    },
    {
        key: 'exchange-rejected',
        shift: 'dec-employee05-late',
        requester: 'employee05',
        replacement: 'employee08',
        date: '2026-12-25',
        start: '12:00:00',
        end: '16:00:00',
        originalStart: '09:00:00',
        originalEnd: '17:00:00',
        replacementStart: '12:00:00',
        replacementEnd: '16:00:00',
        status: 'REJECTED',
        reason: 'Cần người nhận thay một phần ca.',
        createdAt: ['2026-12-22', '10:00:00'],
    },
    {
        key: 'exchange-cancelled',
        shift: 'dec-employee03-exchange',
        requester: 'employee03',
        replacement: null,
        date: '2026-12-23',
        start: '14:00:00',
        end: '16:00:00',
        originalStart: '09:00:00',
        originalEnd: '17:00:00',
        status: 'CANCELLED',
        reason: 'Nhân viên không còn cần đổi khoảng thời gian này.',
        createdAt: ['2026-12-21', '11:00:00'],
    },
]

const addDecemberCoverage = () => {
    const blockedShiftDates = {
        employee05: new Set(['2026-12-28', '2026-12-29']),
        employee07: new Set(['2026-12-26']),
        employee08: new Set(['2026-12-25']),
    }
    const coverageEmployees = employees.filter((employee) =>
        [
            'employee01',
            'employee02',
            'employee03',
            'employee04',
            'employee05',
            'employee06',
            'employee07',
            'employee08',
        ].includes(employee.key),
    )

    for (const employee of coverageEmployees) {
        const scheduledDates = new Set(
            shiftSpecs
                .filter(
                    (shift) =>
                        shift.employee === employee.key &&
                        shift.date >= '2026-12-01' &&
                        shift.date <= '2026-12-31' &&
                        shift.status !== 'CANCELLED',
                )
                .map((shift) => shift.date),
        )
        const dates = Array.from({ length: 31 }, (_, index) => {
            const day = String(index + 1).padStart(2, '0')
            return `2026-12-${day}`
        })

        if (employee.employeeType === 'FULL_TIME') {
            const fullShiftDates = new Set(
                shiftSpecs
                    .filter(
                        (shift) =>
                            shift.employee === employee.key &&
                            shift.date >= '2026-12-01' &&
                            shift.date <= '2026-12-31' &&
                            shift.status !== 'CANCELLED' &&
                            ((shift.start === '09:00:00' &&
                                shift.end === '17:00:00') ||
                                (shift.start === '14:00:00' &&
                                    shift.end === '22:00:00')),
                    )
                    .map((shift) => shift.date),
            )
            const targetDays = 26
            for (const date of dates) {
                if (fullShiftDates.size >= targetDays) break
                const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
                if (
                    weekday === 0 ||
                    scheduledDates.has(date) ||
                    blockedShiftDates[employee.key]?.has(date)
                ) {
                    continue
                }
                const shift = {
                    key: `coverage-${employee.key}-${date}`,
                    employee: employee.key,
                    date,
                    start: '09:00:00',
                    end: '17:00:00',
                    status: 'PUBLISHED',
                }
                shiftSpecs.push(shift)
                attendanceSpecs.push({
                    key: `attendance-${shift.key}`,
                    shift: shift.key,
                    checkIn: '09:00:00',
                    checkOut: '17:00:00',
                    workingMinutes: 480,
                    status: 'VALID',
                    note: null,
                })
                scheduledDates.add(date)
                fullShiftDates.add(date)
            }
            if (fullShiftDates.size !== targetDays) {
                throw new Error(
                    `Could not create ${targetDays} full-time shifts for ${employee.key}.`,
                )
            }
            continue
        }

        const completeAttendanceMinutes = attendanceSpecs
            .filter((record) => {
                const shift = shiftSpecs.find(
                    ({ key }) => key === record.shift,
                )
                return (
                    shift.employee === employee.key &&
                    shift.date >= '2026-12-01' &&
                    shift.date <= '2026-12-31' &&
                    ['VALID', 'CORRECTED'].includes(record.status) &&
                    !record.pendingCorrection &&
                    record.checkIn &&
                    record.checkOut
                )
            })
            .reduce((total, record) => total + record.workingMinutes, 0)
        const targetMinutes = 104 * 60
        let remainingMinutes = targetMinutes - completeAttendanceMinutes
        for (const date of dates) {
            if (remainingMinutes <= 0) break
            const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
            if (
                weekday === 0 ||
                scheduledDates.has(date) ||
                blockedShiftDates[employee.key]?.has(date)
            ) {
                continue
            }
            const duration = Math.min(480, remainingMinutes)
            if (duration < 240) {
                throw new Error(
                    `Could not fit a valid PT shift for ${employee.key} on ${date}.`,
                )
            }
            const endHour = String(9 + duration / 60).padStart(2, '0')
            const end = `${endHour}:00:00`
            const shift = {
                key: `coverage-${employee.key}-${date}`,
                employee: employee.key,
                date,
                start: '09:00:00',
                end,
                status: 'PUBLISHED',
            }
            shiftSpecs.push(shift)
            attendanceSpecs.push({
                key: `attendance-${shift.key}`,
                shift: shift.key,
                checkIn: '09:00:00',
                checkOut: end,
                workingMinutes: duration,
                status: 'VALID',
                note: null,
            })
            scheduledDates.add(date)
            remainingMinutes -= duration
        }
        if (remainingMinutes !== 0) {
            throw new Error(
                `Could not reach ${targetMinutes} PT attendance minutes for ${employee.key}.`,
            )
        }
    }
}

addDecemberCoverage()

const activeAvailabilityWeekStarts = scheduleWeeks.map(
    ({ weekStart }) => weekStart,
)

const payrollMonths = [
    {
        start: '2026-11-01',
        end: '2026-11-30',
        employeeKeys: ['employee01', 'employee02', 'employee03', 'employee04'],
    },
    {
        start: '2026-12-01',
        end: '2026-12-31',
        employeeKeys: employees
            .filter((employee) =>
                ['employee01', 'employee02', 'employee03', 'employee04',
                    'employee05', 'employee06', 'employee07', 'employee08']
                    .includes(employee.key),
            )
            .map((employee) => employee.key),
    },
]

const cleanupOrder = [
    ['payroll_details', 'detail_id'],
    ['payrolls', 'payroll_id'],
    ['requests', 'request_id'],
    ['shift_switches', 'switch_id'],
    ['attendance', 'attendance_id'],
    ['shifts', 'shift_id'],
    ['availability', 'availability_id'],
    ['weekly_schedules', 'week_start'],
    ['salary_configs', 'config_id'],
    ['employees', 'employee_id'],
    ['activity_logs', 'log_id'],
    ['users', 'user_id'],
]

const validManifestTables = new Map([
    ['users', 'user_id'],
    ['employees', 'employee_id'],
    ['availability', 'availability_id'],
    ['shifts', 'shift_id'],
    ['weekly_schedules', 'week_start'],
    ['attendance', 'attendance_id'],
    ['requests', 'request_id'],
    ['shift_switches', 'switch_id'],
    ['salary_configs', 'config_id'],
    ['payrolls', 'payroll_id'],
    ['payroll_details', 'detail_id'],
    ['activity_logs', 'log_id'],
])

export const validateSeedTarget = ({ host, port, database }) => {
    const normalizedHost = String(host ?? '').trim().toLowerCase()
    if (!LOCAL_DATABASE_HOSTS.has(normalizedHost)) {
        throw new Error('Development seeding is permitted only for a loopback MySQL host.')
    }
    if (Number(port) !== DATABASE_PORT || database !== DATABASE_NAME) {
        throw new Error(
            `Development seeding requires localhost:${DATABASE_PORT}/${DATABASE_NAME}.`,
        )
    }
}

const sqlDate = (value) =>
    value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)

export const vietnamLocalToUtcMysql = (date, time) => {
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
    const timeMatch = /^([01]\d|2[0-3]):([0-5]\d):([0-5]\d)$/.exec(time)
    if (!dateMatch || !timeMatch) {
        throw new Error(`Invalid Vietnam local date/time: ${date} ${time}`)
    }
    const [, yearText, monthText, dayText] = dateMatch
    const [, hourText, minuteText, secondText] = timeMatch
    const year = Number(yearText)
    const month = Number(monthText)
    const day = Number(dayText)
    const calendarDate = new Date(Date.UTC(year, month - 1, day))
    if (
        year < 1000 ||
        calendarDate.getUTCFullYear() !== year ||
        calendarDate.getUTCMonth() !== month - 1 ||
        calendarDate.getUTCDate() !== day
    ) {
        throw new Error(`Invalid Vietnam local date/time: ${date} ${time}`)
    }
    return new Date(
        Date.UTC(
            year,
            month - 1,
            day,
            Number(hourText) - VIETNAM_OFFSET_HOURS,
            Number(minuteText),
            Number(secondText),
        ),
    )
        .toISOString()
        .slice(0, 19)
        .replace('T', ' ')
}

const localToUtc = ([date, time]) => vietnamLocalToUtcMysql(date, time)
const localWallDateTime = (date, time) => `${date} ${time}`

const getRows = async (connection, sql, params = []) => {
    const [rows] = await connection.execute(sql, params)
    return rows
}

const insertTracked = async (
    connection,
    records,
    {
        table,
        primaryKeyColumn,
        primaryKeyValue,
        recordKey,
        collisionSql,
        collisionParams,
        insertSql,
        insertParams,
    },
) => {
    const existing = await getRows(connection, collisionSql, collisionParams)
    if (existing.length > 0) {
        throw new Error(
            `Refusing to overwrite pre-existing ${table} data for seed key "${recordKey}".`,
        )
    }

    const [result] = await connection.execute(insertSql, insertParams)
    const keyValue = primaryKeyValue ?? Number(result.insertId)
    if (
        keyValue == null ||
        (primaryKeyColumn !== 'week_start' &&
            (!Number.isSafeInteger(keyValue) || keyValue <= 0))
    ) {
        throw new Error(`Could not determine the new ${table} primary key.`)
    }
    records.push({
        table,
        primaryKeyColumn,
        primaryKeyValue: keyValue,
        recordKey,
    })
    return keyValue
}

const getSeedManifestRows = (connection) =>
    getRows(
        connection,
        `SELECT log_id, new_value
         FROM activity_logs
         WHERE action = ? AND entity_type = ? AND entity_id IS NULL
         ORDER BY log_id`,
        [MANIFEST_ACTION, MANIFEST_ENTITY],
    )

const parseJson = (value) => {
    if (typeof value === 'string') return JSON.parse(value)
    if (Buffer.isBuffer(value)) return JSON.parse(value.toString('utf8'))
    return value
}

const assertManifest = async (connection, row) => {
    const manifest = parseJson(row.new_value)
    if (
        manifest?.seed_version !== SEED_VERSION ||
        !Array.isArray(manifest.records)
    ) {
        throw new Error(
            'A development seed manifest exists but is not recognized; no data was changed.',
        )
    }
    for (const record of manifest.records) {
        const expectedPrimaryKey = validManifestTables.get(record.table)
        if (
            !expectedPrimaryKey ||
            expectedPrimaryKey !== record.primaryKeyColumn ||
            record.primaryKeyValue == null
        ) {
            throw new Error('The development seed manifest contains an invalid record reference.')
        }
        const [matches] = await connection.execute(
            `SELECT \`${expectedPrimaryKey}\`
             FROM \`${record.table}\`
             WHERE \`${expectedPrimaryKey}\` = ?
             LIMIT 1`,
            [record.primaryKeyValue],
        )
        if (matches.length !== 1) {
            throw new Error(
                `Seeded record "${record.recordKey}" is missing; clean up or repair the seed manifest before rerunning.`,
            )
        }
    }
    return manifest
}

const summarizeByTable = (records) =>
    Object.fromEntries(
        [...new Set(records.map((record) => record.table))]
            .sort()
            .map((table) => [
                table,
                records.filter((record) => record.table === table).length,
            ]),
    )

const removeManifestData = async (connection, manifestRow, manifest) => {
    const deletedByTable = {}
    for (const [table, primaryKeyColumn] of cleanupOrder) {
        const tableRecords = manifest.records.filter(
            (record) =>
                record.table === table &&
                record.primaryKeyColumn === primaryKeyColumn,
        )
        for (const record of tableRecords) {
            const [result] = await connection.execute(
                `DELETE FROM \`${table}\`
                 WHERE \`${primaryKeyColumn}\` = ?`,
                [record.primaryKeyValue],
            )
            deletedByTable[table] =
                (deletedByTable[table] ?? 0) + result.affectedRows
        }
    }
    const [manifestDelete] = await connection.execute(
        `DELETE FROM activity_logs
         WHERE log_id = ? AND action = ? AND entity_type = ?`,
        [manifestRow.log_id, MANIFEST_ACTION, MANIFEST_ENTITY],
    )
    if (manifestDelete.affectedRows !== 1) {
        throw new Error('The seed manifest changed during cleanup.')
    }
    return deletedByTable
}

const preflight = async (connection) => {
    const usernames = userSpecs.map(({ username }) => username)
    const usernamePlaceholders = usernames.map(() => '?').join(', ')
    const existingUsers = await getRows(
        connection,
        `SELECT username FROM users WHERE username IN (${usernamePlaceholders})`,
        usernames,
    )
    if (existingUsers.length > 0) {
        throw new Error(
            `Reserved seed username already exists (${existingUsers.map((row) => row.username).join(', ')}); existing accounts were left unchanged.`,
        )
    }

    const phones = employees.map(({ phone }) => phone)
    const phonePlaceholders = phones.map(() => '?').join(', ')
    const existingPhones = await getRows(
        connection,
        `SELECT phone FROM employees WHERE phone IN (${phonePlaceholders})`,
        phones,
    )
    if (existingPhones.length > 0) {
        throw new Error(
            `Reserved seed phone number already exists (${existingPhones.map((row) => row.phone).join(', ')}); no data was changed.`,
        )
    }

    const weekStarts = scheduleWeeks.map(({ weekStart }) => weekStart)
    const weekPlaceholders = weekStarts.map(() => '?').join(', ')
    const existingWeeks = await getRows(
        connection,
        `SELECT DATE_FORMAT(week_start, '%Y-%m-%d') AS week_start
         FROM weekly_schedules
         WHERE week_start IN (${weekPlaceholders})`,
        weekStarts,
    )
    if (existingWeeks.length > 0) {
        throw new Error(
            `A planned seed week already exists (${existingWeeks.map((row) => row.week_start).join(', ')}); existing schedules were left unchanged.`,
        )
    }
}

const seedUsers = async (connection, records) => {
    const userIds = new Map()
    for (const spec of userSpecs) {
        const passwordHash = await bcrypt.hash(DEVELOPMENT_PASSWORD, 10)
        const userId = await insertTracked(connection, records, {
            table: 'users',
            primaryKeyColumn: 'user_id',
            recordKey: `user:${spec.username}`,
            collisionSql: 'SELECT user_id FROM users WHERE username = ?',
            collisionParams: [spec.username],
            insertSql: `INSERT INTO users (username, password_hash, role, account_status)
                        VALUES (?, ?, ?, ?)`,
            insertParams: [
                spec.username,
                passwordHash,
                spec.role,
                spec.accountStatus,
            ],
        })
        userIds.set(spec.key, userId)
    }
    return userIds
}

const seedEmployees = async (connection, records, userIds) => {
    const employeeIds = new Map()
    for (const spec of employees) {
        const employeeId = await insertTracked(connection, records, {
            table: 'employees',
            primaryKeyColumn: 'employee_id',
            recordKey: `employee:${spec.username}`,
            collisionSql: 'SELECT employee_id FROM employees WHERE user_id = ? OR phone = ?',
            collisionParams: [userIds.get(spec.key), spec.phone],
            insertSql: `INSERT INTO employees
                            (user_id, full_name, phone, date_of_birth,
                             employee_type, start_date, employment_status,
                             probation_status)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            insertParams: [
                userIds.get(spec.key),
                spec.fullName,
                spec.phone,
                spec.dateOfBirth,
                spec.employeeType,
                spec.startDate,
                spec.employmentStatus,
                spec.probationStatus,
            ],
        })
        employeeIds.set(spec.key, employeeId)
    }
    return employeeIds
}

const seedSalaryConfigurations = async (connection, records) => {
    const applicableConfigs = new Map()
    const defaultRates = {
        PART_TIME: 23000,
        FULL_TIME: 25000,
    }

    for (const employeeType of Object.keys(defaultRates)) {
        let rows = await getRows(
            connection,
            `SELECT config_id, employee_type, hourly_rate,
                    probation_hourly_rate,
                    DATE_FORMAT(effective_from, '%Y-%m-%d') AS effective_from,
                    DATE_FORMAT(effective_to, '%Y-%m-%d') AS effective_to
             FROM salary_configs
             WHERE employee_type = ?
               AND effective_from <= '2026-12-31'
               AND (effective_to IS NULL OR effective_to >= '2026-11-01')
             ORDER BY effective_from`,
            [employeeType],
        )

        if (rows.length === 0) {
            const configId = await insertTracked(connection, records, {
                table: 'salary_configs',
                primaryKeyColumn: 'config_id',
                recordKey: `salary-config:${employeeType}:2026`,
                collisionSql: `SELECT config_id FROM salary_configs
                               WHERE employee_type = ?
                                 AND effective_from = '2026-01-01'`,
                collisionParams: [employeeType],
                insertSql: `INSERT INTO salary_configs
                                (employee_type, hourly_rate,
                                 probation_hourly_rate, effective_from,
                                 effective_to)
                            VALUES (?, ?, 20000, '2026-01-01', '2026-12-31')`,
                insertParams: [employeeType, defaultRates[employeeType]],
            })
            rows = [{
                config_id: configId,
                employee_type: employeeType,
                hourly_rate: defaultRates[employeeType],
                probation_hourly_rate: 20000,
                effective_from: '2026-01-01',
                effective_to: '2026-12-31',
            }]
        }

        const neededDates = [
            '2026-11-01',
            '2026-11-30',
            '2026-12-01',
            '2026-12-31',
        ]
        for (const date of neededDates) {
            const matches = rows.filter(
                (row) =>
                    row.effective_from <= date &&
                    (row.effective_to == null || row.effective_to >= date),
            )
            if (matches.length !== 1) {
                throw new Error(
                    `Expected exactly one ${employeeType} salary configuration on ${date}; found ${matches.length}.`,
                )
            }
        }
        applicableConfigs.set(employeeType, rows)
    }
    return applicableConfigs
}

const rateForDate = (configs, employeeType, date) => {
    const matches = configs.get(employeeType).filter(
        (row) =>
            row.effective_from <= date &&
            (row.effective_to == null || row.effective_to >= date),
    )
    if (matches.length !== 1) {
        throw new Error(
            `Cannot determine one ${employeeType} rate for ${date}; refusing to guess.`,
        )
    }
    return matches[0]
}

const isProbationDate = (employee, date) => {
    if (employee.probationStatus !== 'IN_PROGRESS') return false
    const elapsedDays =
        (Date.parse(`${date}T00:00:00Z`) -
            Date.parse(`${employee.startDate}T00:00:00Z`)) /
        86400000
    return elapsedDays >= 0 && elapsedDays < 30
}

const hourlyRateForWorkDate = (employee, configs, date) => {
    const config = rateForDate(configs, employee.employeeType, date)
    return Number(
        isProbationDate(employee, date)
            ? config.probation_hourly_rate
            : config.hourly_rate,
    )
}

const seedAvailability = async (connection, records, employeeIds) => {
    const employeesWithAvailability = employees.filter(
        (employee) =>
            employee.employmentStatus === 'ACTIVE' &&
            employee.startDate <= '2026-12-28',
    )
    for (const employee of employeesWithAvailability) {
        for (const weekStart of activeAvailabilityWeekStarts) {
            if (employee.startDate > weekStart) continue
            for (let dayOfWeek = 1; dayOfWeek <= 7; dayOfWeek += 1) {
                const isOff = dayOfWeek === 7
                const availabilityId = await insertTracked(connection, records, {
                    table: 'availability',
                    primaryKeyColumn: 'availability_id',
                    recordKey: `availability:${employee.key}:${weekStart}:${dayOfWeek}`,
                    collisionSql: `SELECT availability_id FROM availability
                                   WHERE employee_id = ? AND week_start = ?
                                     AND day_of_week = ?`,
                    collisionParams: [
                        employeeIds.get(employee.key),
                        weekStart,
                        dayOfWeek,
                    ],
                    insertSql: `INSERT INTO availability
                                    (employee_id, week_start, day_of_week,
                                     start_time, end_time, is_off)
                                VALUES (?, ?, ?, ?, ?, ?)`,
                    insertParams: [
                        employeeIds.get(employee.key),
                        weekStart,
                        dayOfWeek,
                        isOff
                            ? null
                            : employee.employeeType === 'PART_TIME'
                              ? '09:00:00'
                              : '08:00:00',
                        isOff
                            ? null
                            : employee.employeeType === 'PART_TIME'
                              ? '18:00:00'
                              : '22:00:00',
                        isOff,
                    ],
                })
                if (!availabilityId) {
                    throw new Error('Could not create an availability record.')
                }
            }
        }
    }
}

const seedWeeklySchedules = async (connection, records, userIds) => {
    for (const week of scheduleWeeks) {
        await insertTracked(connection, records, {
            table: 'weekly_schedules',
            primaryKeyColumn: 'week_start',
            primaryKeyValue: week.weekStart,
            recordKey: `weekly-schedule:${week.weekStart}`,
            collisionSql: 'SELECT week_start FROM weekly_schedules WHERE week_start = ?',
            collisionParams: [week.weekStart],
            insertSql: `INSERT INTO weekly_schedules
                            (week_start, is_published, published_by)
                        VALUES (?, ?, ?)`,
            insertParams: [
                week.weekStart,
                week.published,
                week.published ? userIds.get('manager') : null,
            ],
        })
    }
}

const seedShifts = async (connection, records, employeeIds) => {
    const shiftIds = new Map()
    for (const shift of shiftSpecs) {
        const shiftId = await insertTracked(connection, records, {
            table: 'shifts',
            primaryKeyColumn: 'shift_id',
            recordKey: `shift:${shift.key}`,
            collisionSql: `SELECT shift_id FROM shifts
                           WHERE employee_id = ? AND work_date = ?
                             AND start_time = ? AND end_time = ?`,
            collisionParams: [
                employeeIds.get(shift.employee),
                shift.date,
                shift.start,
                shift.end,
            ],
            insertSql: `INSERT INTO shifts
                            (employee_id, work_date, start_time, end_time,
                             shift_status)
                        VALUES (?, ?, ?, ?, ?)`,
            insertParams: [
                employeeIds.get(shift.employee),
                shift.date,
                shift.start,
                shift.end,
                shift.status,
            ],
        })
        shiftIds.set(shift.key, shiftId)
    }
    return shiftIds
}

const seedAttendance = async (
    connection,
    records,
    employeeIds,
    shiftIds,
) => {
    const attendanceIds = new Map()
    const shiftByKey = new Map(shiftSpecs.map((shift) => [shift.key, shift]))
    for (const attendance of attendanceSpecs) {
        const shift = shiftByKey.get(attendance.shift)
        const attendanceId = await insertTracked(connection, records, {
            table: 'attendance',
            primaryKeyColumn: 'attendance_id',
            recordKey: `attendance:${attendance.key}`,
            collisionSql: 'SELECT attendance_id FROM attendance WHERE shift_id = ?',
            collisionParams: [shiftIds.get(attendance.shift)],
            insertSql: `INSERT INTO attendance
                            (employee_id, shift_id, check_in, check_out,
                             working_minutes, attendance_status, note)
                        VALUES (?, ?, ?, ?, ?, ?, ?)`,
            insertParams: [
                employeeIds.get(shift.employee),
                shiftIds.get(attendance.shift),
                attendance.checkIn
                    ? vietnamLocalToUtcMysql(shift.date, attendance.checkIn)
                    : null,
                attendance.checkOut
                    ? vietnamLocalToUtcMysql(shift.date, attendance.checkOut)
                    : null,
                attendance.workingMinutes,
                attendance.status,
                attendance.note,
            ],
        })
        attendanceIds.set(attendance.key, attendanceId)
    }
    return attendanceIds
}

const requestValues = (request, employeeIds, attendanceIds, managerId) => {
    let startTime = null
    let endTime = null
    let attendanceId = null
    let proposedCheckIn = null
    let proposedCheckOut = null
    if (request.type === 'LEAVE') {
        startTime = `${request.startDate} 00:00:00`
        endTime = `${request.endDate} 23:59:59`
    } else if (request.type === 'OVERTIME') {
        startTime = localToUtc(request.startAt)
        endTime = localToUtc(request.endAt)
    } else {
        attendanceId = attendanceIds.get(request.attendance)
        proposedCheckIn = request.proposedCheckIn
            ? localToUtc(request.proposedCheckIn)
            : null
        proposedCheckOut = request.proposedCheckOut
            ? localToUtc(request.proposedCheckOut)
            : null
    }

    return {
        employeeId: employeeIds.get(request.employee),
        attendanceId,
        startTime,
        endTime,
        proposedCheckIn,
        proposedCheckOut,
        reviewedBy: request.status === 'PENDING' ? null : managerId,
        reviewedAt: request.reviewedAt ? localToUtc(request.reviewedAt) : null,
        createdAt: localToUtc(request.createdAt),
    }
}

const seedRequests = async (
    connection,
    records,
    employeeIds,
    attendanceIds,
    managerId,
) => {
    const requestIds = new Map()
    for (const request of requestSpecs) {
        const values = requestValues(
            request,
            employeeIds,
            attendanceIds,
            managerId,
        )
        const requestId = await insertTracked(connection, records, {
            table: 'requests',
            primaryKeyColumn: 'request_id',
            recordKey: `request:${request.key}`,
            collisionSql: `SELECT request_id FROM requests
                           WHERE employee_id = ? AND request_type = ?
                             AND reason = ?`,
            collisionParams: [
                values.employeeId,
                request.type,
                request.reason,
            ],
            insertSql: `INSERT INTO requests
                            (employee_id, request_type, attendance_id,
                             start_time, end_time, proposed_check_in,
                             proposed_check_out, reason, rejection_reason,
                             status, reviewed_by, reviewed_at,
                             confirmed_minutes, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            insertParams: [
                values.employeeId,
                request.type,
                values.attendanceId,
                values.startTime,
                values.endTime,
                values.proposedCheckIn,
                values.proposedCheckOut,
                request.reason,
                request.rejectionReason ?? null,
                request.status,
                values.reviewedBy,
                values.reviewedAt,
                request.confirmedMinutes ?? null,
                values.createdAt,
            ],
        })
        requestIds.set(request.key, requestId)
    }
    return requestIds
}

const seedShiftExchanges = async (
    connection,
    records,
    employeeIds,
    shiftIds,
) => {
    const switchIds = new Map()
    for (const exchange of exchangeSpecs) {
        const startAt = localWallDateTime(exchange.date, exchange.start)
        const endAt = localWallDateTime(exchange.date, exchange.end)
        const replacementStart = exchange.replacementStart
            ? localWallDateTime(exchange.date, exchange.replacementStart)
            : null
        const replacementEnd = exchange.replacementEnd
            ? localWallDateTime(exchange.date, exchange.replacementEnd)
            : null
        const switchId = await insertTracked(connection, records, {
            table: 'shift_switches',
            primaryKeyColumn: 'switch_id',
            recordKey: `shift-exchange:${exchange.key}`,
            collisionSql: `SELECT switch_id FROM shift_switches
                           WHERE shift_id = ? AND requester_id = ?
                             AND start_time = ? AND end_time = ?`,
            collisionParams: [
                shiftIds.get(exchange.shift),
                employeeIds.get(exchange.requester),
                startAt,
                endAt,
            ],
            insertSql: `INSERT INTO shift_switches
                            (shift_id, requester_id, replacement_id,
                             start_time, end_time, original_start_time,
                             original_end_time, replacement_start_time,
                             replacement_end_time, requester_confirmed_at,
                             replacement_confirmed_at, reason, status,
                             created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            insertParams: [
                shiftIds.get(exchange.shift),
                employeeIds.get(exchange.requester),
                exchange.replacement
                    ? employeeIds.get(exchange.replacement)
                    : null,
                startAt,
                endAt,
                exchange.originalStart,
                exchange.originalEnd,
                replacementStart,
                replacementEnd,
                exchange.requesterConfirmedAt
                    ? localToUtc(exchange.requesterConfirmedAt)
                    : null,
                exchange.replacementConfirmedAt
                    ? localToUtc(exchange.replacementConfirmedAt)
                    : null,
                exchange.reason,
                exchange.status,
                localToUtc(exchange.createdAt),
            ],
        })
        switchIds.set(exchange.key, switchId)
    }
    return switchIds
}

const roundMoney = (value) => Number(value.toFixed(2))

const buildPayrollSpecs = (salaryConfigs) => {
    const payrolls = []
    for (const period of payrollMonths) {
        for (const employeeKey of period.employeeKeys) {
            const employee = employees.find(({ key }) => key === employeeKey)
            const attendance = attendanceSpecs
                .filter((record) => {
                    const shift = shiftSpecs.find(
                        ({ key }) => key === record.shift,
                    )
                    return (
                        shift.employee === employeeKey &&
                        shift.date >= period.start &&
                        shift.date <= period.end &&
                        ['VALID', 'CORRECTED'].includes(record.status) &&
                        !record.pendingCorrection &&
                        record.checkIn &&
                        record.checkOut
                    )
                })
            const overtime = requestSpecs.filter(
                (request) =>
                    request.employee === employeeKey &&
                    request.type === 'OVERTIME' &&
                    request.status === 'APPROVED' &&
                    request.startAt[0] >= period.start &&
                    request.startAt[0] <= period.end,
            )
            let regularMinutes = 0
            let overtimeMinutes = 0
            let regularPay = 0
            let overtimePay = 0
            for (const record of attendance) {
                const shift = shiftSpecs.find(
                    ({ key }) => key === record.shift,
                )
                regularMinutes += record.workingMinutes
                regularPay +=
                    (record.workingMinutes / 60) *
                    hourlyRateForWorkDate(employee, salaryConfigs, shift.date)
            }
            for (const record of overtime) {
                overtimeMinutes += record.confirmedMinutes
                overtimePay +=
                    (record.confirmedMinutes / 60) *
                    hourlyRateForWorkDate(
                        employee,
                        salaryConfigs,
                        record.startAt[0],
                    )
            }
            payrolls.push({
                key: `payroll:${employee.username}:${period.start}`,
                employeeKey,
                periodStart: period.start,
                periodEnd: period.end,
                regularMinutes,
                overtimeMinutes,
                regularPay: roundMoney(regularPay),
                overtimePay: roundMoney(overtimePay),
            })
        }
    }
    return payrolls
}

const seedPayrolls = async (
    connection,
    records,
    employeeIds,
    salaryConfigs,
) => {
    const payrollIds = new Map()
    const payrollSpecs = buildPayrollSpecs(salaryConfigs)
    for (const payroll of payrollSpecs) {
        const gross = roundMoney(payroll.regularPay + payroll.overtimePay)
        const payrollId = await insertTracked(connection, records, {
            table: 'payrolls',
            primaryKeyColumn: 'payroll_id',
            recordKey: payroll.key,
            collisionSql: `SELECT payroll_id FROM payrolls
                           WHERE employee_id = ? AND period_start = ?
                             AND period_end = ?`,
            collisionParams: [
                employeeIds.get(payroll.employeeKey),
                payroll.periodStart,
                payroll.periodEnd,
            ],
            insertSql: `INSERT INTO payrolls
                            (employee_id, period_start, period_end,
                             total_working_minutes, total_overtime_minutes,
                             gross_salary, total_deductions, net_salary,
                             payment_status)
                        VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'DRAFT')`,
            insertParams: [
                employeeIds.get(payroll.employeeKey),
                payroll.periodStart,
                payroll.periodEnd,
                payroll.regularMinutes,
                payroll.overtimeMinutes,
                gross.toFixed(2),
                gross.toFixed(2),
            ],
        })
        payrollIds.set(payroll.key, payrollId)

        const detailSpecs = [
            {
                key: 'regular',
                name: 'Lương giờ công (bản nháp)',
                amount: payroll.regularPay,
                description:
                    'Tạm tính theo giờ công hợp lệ và cấu hình lương; chưa gồm khoản thưởng hoặc khấu trừ chưa có dữ liệu.',
            },
        ]
        if (payroll.overtimeMinutes > 0) {
            detailSpecs.push({
                key: 'overtime',
                name: 'Lương tăng ca đã xác nhận (bản nháp)',
                amount: payroll.overtimePay,
                description:
                    'Tạm tính theo phút tăng ca đã được quản lý xác nhận và mức lương giờ; chưa gồm khoản thưởng hoặc khấu trừ chưa có dữ liệu.',
            })
        }

        for (const detail of detailSpecs) {
            await insertTracked(connection, records, {
                table: 'payroll_details',
                primaryKeyColumn: 'detail_id',
                recordKey: `${payroll.key}:detail:${detail.key}`,
                collisionSql: `SELECT detail_id FROM payroll_details
                               WHERE payroll_id = ? AND item_name = ?`,
                collisionParams: [payrollId, detail.name],
                insertSql: `INSERT INTO payroll_details
                                (payroll_id, item_name, item_type, amount,
                                 description)
                            VALUES (?, ?, 'INCOME', ?, ?)`,
                insertParams: [
                    payrollId,
                    detail.name,
                    detail.amount.toFixed(2),
                    detail.description,
                ],
            })
        }
    }
}

const seedActivityLogs = async (
    connection,
    records,
    userIds,
    employeeIds,
    attendanceIds,
    requestIds,
    switchIds,
) => {
    const managerId = userIds.get('manager')
    const adminId = userIds.get('admin')
    const approvedCorrectionId = requestIds.get(
        'correction-approved-employee03',
    )
    const approvedOvertimeId = requestIds.get(
        'overtime-approved-employee01',
    )
    const approvedLeaveId = requestIds.get('leave-approved-employee02')
    const acceptedSwitchId = switchIds.get('exchange-accepted-partial')
    const attendanceId = attendanceIds.get(
        'attendance-dec-employee03-corrected',
    )

    const logs = [
        {
            key: 'manager-account-created',
            userId: adminId,
            action: 'MANAGER_ACCOUNT_CREATED',
            entityType: 'USER',
            entityId: managerId,
            oldValue: null,
            newValue: {
                username: USERNAMES.manager,
                role: 'MANAGER',
                account_status: 'ACTIVE',
            },
            timestamp: ['2026-11-01', '09:00:00'],
        },
        {
            key: 'leave-approved',
            userId: managerId,
            action: 'LEAVE_REQUEST_APPROVED',
            entityType: 'REQUEST',
            entityId: approvedLeaveId,
            oldValue: { status: 'PENDING' },
            newValue: {
                request_id: approvedLeaveId,
                status: 'APPROVED',
                reviewed_by: managerId,
            },
            timestamp: ['2026-12-01', '10:00:00'],
        },
        {
            key: 'overtime-approved',
            userId: managerId,
            action: 'OVERTIME_REQUEST_APPROVED',
            entityType: 'REQUEST',
            entityId: approvedOvertimeId,
            oldValue: { status: 'PENDING', confirmed_minutes: null },
            newValue: {
                request_id: approvedOvertimeId,
                status: 'APPROVED',
                reviewed_by: managerId,
                confirmed_minutes: 90,
            },
            timestamp: ['2026-12-15', '10:00:00'],
        },
        {
            key: 'attendance-correction-approved',
            userId: managerId,
            action: 'ATTENDANCE_CORRECTION_APPROVED',
            entityType: 'ATTENDANCE',
            entityId: attendanceId,
            oldValue: {
                attendance_status: 'VALID',
                working_minutes: 475,
            },
            newValue: {
                request_id: approvedCorrectionId,
                employee_id: employeeIds.get('employee03'),
                attendance_status: 'CORRECTED',
                working_minutes: 480,
            },
            timestamp: ['2026-12-04', '09:00:00'],
        },
        {
            key: 'shift-exchange-requested',
            userId: userIds.get('employee01'),
            action: 'SHIFT_EXCHANGE_REQUESTED',
            entityType: 'SHIFT_SWITCH',
            entityId: acceptedSwitchId,
            oldValue: null,
            newValue: { switch_id: acceptedSwitchId, status: 'PENDING' },
            timestamp: ['2026-12-20', '10:00:00'],
        },
        {
            key: 'shift-exchange-confirmed-requester',
            userId: userIds.get('employee01'),
            action: 'SHIFT_EXCHANGE_CONFIRMED',
            entityType: 'SHIFT_SWITCH',
            entityId: acceptedSwitchId,
            oldValue: { status: 'PENDING' },
            newValue: {
                status: 'PENDING',
                confirmed_by: employeeIds.get('employee01'),
                awaiting_other_confirmation: true,
            },
            timestamp: ['2026-12-21', '15:00:00'],
        },
        {
            key: 'shift-exchange-confirmed-replacement',
            userId: userIds.get('employee02'),
            action: 'SHIFT_EXCHANGE_CONFIRMED',
            entityType: 'SHIFT_SWITCH',
            entityId: acceptedSwitchId,
            oldValue: { status: 'PENDING' },
            newValue: {
                status: 'ACCEPTED',
                confirmed_by: employeeIds.get('employee02'),
                requester_id: employeeIds.get('employee01'),
                replacement_id: employeeIds.get('employee02'),
            },
            timestamp: ['2026-12-21', '15:05:00'],
        },
    ]

    for (const log of logs) {
        await insertTracked(connection, records, {
            table: 'activity_logs',
            primaryKeyColumn: 'log_id',
            recordKey: `activity-log:${log.key}`,
            collisionSql: `SELECT log_id FROM activity_logs
                           WHERE user_id = ? AND action = ?
                             AND entity_type = ? AND entity_id = ?
                             AND created_at = ?`,
            collisionParams: [
                log.userId,
                log.action,
                log.entityType,
                log.entityId,
                localToUtc(log.timestamp),
            ],
            insertSql: `INSERT INTO activity_logs
                            (user_id, action, entity_type, entity_id,
                             old_value, new_value, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)`,
            insertParams: [
                log.userId,
                log.action,
                log.entityType,
                log.entityId,
                log.oldValue == null ? null : JSON.stringify(log.oldValue),
                JSON.stringify(log.newValue),
                localToUtc(log.timestamp),
            ],
        })
    }
}

const seedDatabase = async (connection) => {
    await preflight(connection)
    const records = []
    const userIds = await seedUsers(connection, records)
    const employeeIds = await seedEmployees(connection, records, userIds)
    const salaryConfigs = await seedSalaryConfigurations(connection, records)

    await seedWeeklySchedules(connection, records, userIds)
    await seedAvailability(connection, records, employeeIds)
    const shiftIds = await seedShifts(connection, records, employeeIds)
    const attendanceIds = await seedAttendance(
        connection,
        records,
        employeeIds,
        shiftIds,
    )
    const requestIds = await seedRequests(
        connection,
        records,
        employeeIds,
        attendanceIds,
        userIds.get('manager'),
    )
    const switchIds = await seedShiftExchanges(
        connection,
        records,
        employeeIds,
        shiftIds,
    )
    await seedPayrolls(connection, records, employeeIds, salaryConfigs)
    await seedActivityLogs(
        connection,
        records,
        userIds,
        employeeIds,
        attendanceIds,
        requestIds,
        switchIds,
    )

    const [manifestResult] = await connection.execute(
        `INSERT INTO activity_logs
            (user_id, action, entity_type, entity_id, old_value, new_value)
         VALUES (?, ?, ?, NULL, NULL, ?)`,
        [
            userIds.get('admin'),
            MANIFEST_ACTION,
            MANIFEST_ENTITY,
            JSON.stringify({
                seed_version: SEED_VERSION,
                created_at: new Date().toISOString(),
                records,
            }),
        ],
    )

    return {
        records,
        manifestLogId: Number(manifestResult.insertId),
    }
}

const assertConfiguredTarget = () =>
    validateSeedTarget({
        host: process.env.DB_HOST,
        port: process.env.DB_PORT,
        database: process.env.DB_NAME,
    })

const assertDatabaseTarget = async (connection) => {
    const [rows] = await connection.query(
        'SELECT DATABASE() AS database_name, @@port AS server_port, @@read_only AS read_only',
    )
    const identity = rows[0]
    if (
        identity?.database_name !== DATABASE_NAME ||
        Number(identity.server_port) !== DATABASE_PORT ||
        Number(identity.read_only) !== 0
    ) {
        throw new Error(
            'Connected MySQL instance does not match the writable local development target; no data was changed.',
        )
    }
}

export const runDevelopmentSeed = async ({
    database = pool,
    cleanup = false,
    env = process.env,
} = {}) => {
    validateSeedTarget({
        host: env.DB_HOST,
        port: env.DB_PORT,
        database: env.DB_NAME,
    })

    const connection = await database.getConnection()
    let lockAcquired = false
    let transactionStarted = false
    try {
        await assertDatabaseTarget(connection)
        const [locks] = await connection.query(
            `SELECT GET_LOCK(CONCAT(DATABASE(), ':${SEED_VERSION}'), 30) AS acquired`,
        )
        if (Number(locks[0]?.acquired) !== 1) {
            throw new Error('Could not acquire the development seed lock.')
        }
        lockAcquired = true
        await connection.beginTransaction()
        transactionStarted = true

        const manifestRows = await getSeedManifestRows(connection)
        if (manifestRows.length > 1) {
            throw new Error(
                'Multiple development seed manifests exist; refusing to modify data.',
            )
        }

        if (manifestRows.length === 1) {
            const manifest = await assertManifest(connection, manifestRows[0])
            if (cleanup) {
                const deleted = await removeManifestData(
                    connection,
                    manifestRows[0],
                    manifest,
                )
                await connection.commit()
                transactionStarted = false
                return { action: 'cleaned', deleted }
            }
            await connection.commit()
            transactionStarted = false
            return {
                action: 'reused',
                counts: summarizeByTable(manifest.records),
                manifestLogId: Number(manifestRows[0].log_id),
            }
        }

        if (cleanup) {
            await connection.commit()
            transactionStarted = false
            return { action: 'nothing-to-clean', deleted: {} }
        }

        const seeded = await seedDatabase(connection)
        await connection.commit()
        transactionStarted = false
        return {
            action: 'created',
            counts: summarizeByTable(seeded.records),
            manifestLogId: seeded.manifestLogId,
        }
    } catch (error) {
        if (transactionStarted) {
            await connection.rollback()
        }
        throw error
    } finally {
        if (lockAcquired) {
            await connection.query(
                `SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':${SEED_VERSION}'))`,
            )
        }
        connection.release()
    }
}

const main = async () => {
    const args = process.argv.slice(2)
    if (args.length > 1 || (args.length === 1 && args[0] !== '--cleanup')) {
        throw new Error('Usage: node scripts/seed-dev-data.js [--cleanup]')
    }

    const result = await runDevelopmentSeed({ cleanup: args[0] === '--cleanup' })
    console.log(JSON.stringify(result, null, 2))
}

const invokedPath = process.argv[1]
if (
    invokedPath &&
    pathToFileURL(resolve(invokedPath)).href === import.meta.url
) {
    try {
        assertConfiguredTarget()
        await main()
    } catch (error) {
        console.error('Development seed failed:', error.message)
        process.exitCode = 1
    } finally {
        await pool.end()
    }
}
