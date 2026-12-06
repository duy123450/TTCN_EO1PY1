import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Request from './Request'

const state = vi.hoisted(() => ({
  role: 'EMPLOYEE',
  employeeRequests: [],
  managerRequests: [],
  overtimeRequests: [],
  managerOvertimeRequests: [],
  employeeCorrections: [],
  managerCorrections: [],
  attendanceRecords: [],
  correctionAudit: [],
  correctionSubmissionSucceeded: false,
  correctionReviewSucceeded: false,
  correctionRefreshFailureAfterSubmission: false,
  correctionRefreshFailureAfterReview: false,
  auditRefreshFailureAfterReview: false,
  previewRequests: [],
  previewReview: vi.fn(),
  authUser: { user_id: 101 },
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    useOutletContext: () => ({ role: state.role }),
  }
})

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: state.authUser }),
}))

vi.mock('../context/AttendancePreviewContext', () => ({
  useAttendancePreview: () => ({
    attendanceRecords: [],
    requests: state.previewRequests,
    reviewRequest: state.previewReview,
    submitRequest: vi.fn(() => ({ ok: true })),
  }),
}))

vi.mock('../api/axios', () => ({ default: state.api }))

const createDeferred = () => {
  let resolve
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

afterEach(cleanup)

beforeEach(() => {
  state.role = 'EMPLOYEE'
  state.employeeRequests = []
  state.managerRequests = []
  state.overtimeRequests = []
  state.managerOvertimeRequests = []
  state.employeeCorrections = []
  state.managerCorrections = []
  state.attendanceRecords = []
  state.correctionAudit = []
  state.correctionSubmissionSucceeded = false
  state.correctionReviewSucceeded = false
  state.correctionRefreshFailureAfterSubmission = false
  state.correctionRefreshFailureAfterReview = false
  state.auditRefreshFailureAfterReview = false
  state.previewRequests = []
  state.previewReview.mockReset()
  state.previewReview.mockResolvedValue({ ok: true })
  state.api.get.mockReset()
  state.api.post.mockReset()
  state.api.get.mockImplementation(async (path) => {
    if (path === '/attendance/corrections/audit') {
      if (
        state.correctionReviewSucceeded &&
        state.auditRefreshFailureAfterReview
      ) {
        throw new Error('audit history unavailable')
      }
      return { data: { data: state.correctionAudit } }
    }
    if (path === '/attendance/corrections/me') {
      if (
        state.correctionSubmissionSucceeded &&
        state.correctionRefreshFailureAfterSubmission
      ) {
        throw new Error('correction history unavailable')
      }
      return {
        data: { data: state.employeeCorrections.map((item) => ({ ...item })) },
      }
    }
    if (path === '/attendance/corrections') {
      if (
        state.correctionReviewSucceeded &&
        state.correctionRefreshFailureAfterReview
      ) {
        throw new Error('correction history unavailable')
      }
      return {
        data: { data: state.managerCorrections.map((item) => ({ ...item })) },
      }
    }
    if (path === '/attendance') {
      return { data: { data: state.attendanceRecords.map((item) => ({ ...item })) } }
    }
    if (path === '/leave-requests/me') {
      return { data: { data: state.employeeRequests.map((item) => ({ ...item })) } }
    }
    if (path === '/leave-requests') {
      return { data: { data: state.managerRequests.map((item) => ({ ...item })) } }
    }
    if (path === '/overtime-requests/me') {
      return { data: { data: state.overtimeRequests.map((item) => ({ ...item })) } }
    }
    if (path === '/overtime-requests') {
      return { data: { data: state.managerOvertimeRequests.map((item) => ({ ...item })) } }
    }
    return { data: { data: [] } }
  })
  state.api.post.mockImplementation(async (path, body) => {
    if (path === '/attendance/corrections') {
      const request = {
        request_id: 93,
        employee_id: 12,
        request_type: 'ATTENDANCE_CORRECTION',
        attendance_id: 9,
        original_check_in: '2026-11-20T08:00:00.000Z',
        original_check_out: '2026-11-20T16:00:00.000Z',
        proposed_check_in: body.check_in,
        proposed_check_out: body.check_out ?? null,
        reason: body.reason,
        status: 'PENDING',
      }
      state.employeeCorrections.unshift(request)
      state.correctionSubmissionSucceeded = true
      return { data: { success: true, data: { ...request } } }
    }
    if (path.startsWith('/attendance/corrections/')) {
      const requestId = Number(path.match(/\/attendance\/corrections\/(\d+)\//)?.[1])
      const status = path.endsWith('/approve') ? 'APPROVED' : 'REJECTED'
      state.managerCorrections = state.managerCorrections.map((request) =>
        request.request_id === requestId
          ? {
              ...request,
              status,
              reviewed_by: 202,
              reviewer_name: 'store-manager',
              ...(status === 'REJECTED'
                ? { rejection_reason: body.reason }
                : {}),
            }
          : request,
      )
      state.correctionReviewSucceeded = true
      if (!state.auditRefreshFailureAfterReview) {
        state.correctionAudit = [{
          log_id: 94,
          user_id: 202,
          reviewer_name: 'store-manager',
          employee_name: 'Taylor Employee',
          action: `ATTENDANCE_CORRECTION_${status}`,
          entity_id: 41,
          created_at: '2026-12-06 04:23:00',
          old_value: { request_id: requestId, employee_id: 12, attendance: {} },
          new_value: { request_id: requestId, status, reason: 'Corrected time' },
        }]
      }
      return { data: { success: true } }
    }
    if (path === '/leave-requests') {
      const request = {
        request_id: 81,
        employee_id: 12,
        request_type: 'LEAVE',
        ...body,
        status: 'PENDING',
        reviewed_by: null,
        reviewed_at: null,
      }
      state.employeeRequests.push(request)
      return { data: { success: true, data: { ...request } } }
    }
    if (path === '/overtime-requests') {
      const request = {
        request_id: 82,
        employee_id: 12,
        request_type: 'OVERTIME',
        ...body,
        status: 'PENDING',
        reviewed_by: null,
        reviewed_at: null,
        confirmed_minutes: null,
      }
      state.overtimeRequests.push(request)
      return { data: { success: true, data: { ...request } } }
    }
    if (path.startsWith('/overtime-requests/')) {
      const requestId = Number(path.match(/\/overtime-requests\/(\d+)\//)?.[1])
      const status = path.endsWith('/approve') ? 'APPROVED' : 'REJECTED'
      state.managerOvertimeRequests = state.managerOvertimeRequests.map(
        (request) =>
          request.request_id === requestId
            ? {
                ...request,
                status,
                confirmed_minutes:
                  status === 'APPROVED' ? body.confirmed_minutes : null,
                reviewed_by: 202,
                reviewer_name: 'store-manager',
                reviewed_at: '2026-11-19 10:00:00',
              }
            : request,
      )
      return {
        data: {
          success: true,
          data: {
            request_id: requestId,
            request_type: 'OVERTIME',
            status,
            confirmed_minutes:
              status === 'APPROVED' ? body.confirmed_minutes : null,
            reviewed_by: 202,
            reviewed_at: '2026-11-19 10:00:00',
          },
        },
      }
    }
    const requestId = Number(path.match(/\/leave-requests\/(\d+)\//)?.[1])
    const status = path.endsWith('/approve') ? 'APPROVED' : 'REJECTED'
    state.managerRequests = state.managerRequests.map((request) =>
      request.request_id === requestId
        ? {
            ...request,
            status,
            reviewed_by: 202,
            reviewer_name: 'store-manager',
            reviewed_at: '2026-11-19 10:00:00',
          }
        : request,
    )
    return {
      data: {
        success: true,
        data: {
          request_id: requestId,
          status,
          reviewed_by: 202,
        },
      },
    }
  })

})

describe('leave request page', () => {
  it('displays attendance selector timestamps in Vietnam local time', async () => {
    state.attendanceRecords = [{
      attendance_id: 9,
      check_in: '2026-11-20T08:00:00.000Z',
      check_out: '2026-11-20T16:00:00.000Z',
    }]
    const { container } = render(<Request />)
    fireEvent.click(await screen.findByRole('button', { name: 'Submit a request' }))
    fireEvent.change(container.querySelector('select[name="request_type"]'), {
      target: { value: 'ATTENDANCE_CORRECTION' },
    })

    expect(
      await screen.findByRole('option', {
        name: 'Attendance #9 · Nov 20, 2026, 3:00 PM – Nov 20, 2026, 11:00 PM',
      }),
    ).toBeTruthy()
  })

  it('keeps a successful correction submission visible when history refresh fails', async () => {
    state.attendanceRecords = [{
      attendance_id: 9,
      check_in: '2026-11-20T08:00:00.000Z',
      check_out: '2026-11-20T16:00:00.000Z',
    }]
    state.correctionRefreshFailureAfterSubmission = true
    const { container } = render(<Request />)
    fireEvent.click(await screen.findByRole('button', { name: 'Submit a request' }))
    fireEvent.change(container.querySelector('select[name="request_type"]'), {
      target: { value: 'ATTENDANCE_CORRECTION' },
    })
    fireEvent.change(container.querySelectorAll('select')[1], {
      target: { value: '9' },
    })
    fireEvent.change(container.querySelector('input[name="proposed_check_in"]'), {
      target: { value: '2026-11-20T15:15' },
    })
    fireEvent.change(screen.getByPlaceholderText('Briefly describe your request...'), {
      target: { value: 'Correction remains visible' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

    expect(await screen.findByText('Correction remains visible')).toBeTruthy()
    expect(
      await screen.findByText(
        /correction request was submitted successfully, but request history could not be refreshed/i,
      ),
    ).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Submit a Request' })).toBeNull()
  })

  it('keeps a successful correction review reflected when history refresh fails', async () => {
    state.role = 'MANAGER'
    state.managerCorrections = [{
      request_id: 92,
      employee_id: 12,
      employee_name: 'Taylor Employee',
      request_type: 'ATTENDANCE_CORRECTION',
      attendance_id: 41,
      original_check_in: '2026-11-20 08:00:00',
      proposed_check_in: '2026-11-20 07:30:00',
      reason: 'Incorrect check-in',
      status: 'PENDING',
    }]
    state.correctionRefreshFailureAfterReview = true

    render(<Request />)
    const row = (await screen.findByText('Incorrect check-in')).closest('tr')
    fireEvent.click(
      within(row).getByRole('button', { name: 'Approve request 92' }),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm approval' }))

    await waitFor(() => expect(within(row).getByText('APPROVED')).toBeTruthy())
    expect(
      await screen.findByText(
        /correction request was approved successfully, but request history could not be refreshed/i,
      ),
    ).toBeTruthy()
    expect(within(row).queryByRole('button', { name: 'Approve request 92' })).toBeNull()
  })

  it('refreshes correction audit history after a successful review', async () => {
    state.role = 'MANAGER'
    state.managerCorrections = [{
      request_id: 92,
      employee_id: 12,
      employee_name: 'Taylor Employee',
      request_type: 'ATTENDANCE_CORRECTION',
      attendance_id: 41,
      original_check_in: '2026-11-20 08:00:00',
      proposed_check_in: '2026-11-20 07:30:00',
      reason: 'Incorrect check-in',
      status: 'PENDING',
    }]

    render(<Request />)
    const row = (await screen.findByText('Incorrect check-in')).closest('tr')
    fireEvent.click(
      within(row).getByRole('button', { name: 'Approve request 92' }),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm approval' }))

    expect(
      await screen.findByText('Persistent attendance correction audit'),
    ).toBeTruthy()
    expect(
      await screen.findByText('Action: ATTENDANCE_CORRECTION_APPROVED'),
    ).toBeTruthy()
    expect(state.api.get.mock.calls.filter(
      ([path]) => path === '/attendance/corrections/audit',
    )).toHaveLength(2)
  })

  it('does not report a successful review as failed when audit refresh fails', async () => {
    state.role = 'MANAGER'
    state.managerCorrections = [{
      request_id: 92,
      employee_id: 12,
      employee_name: 'Taylor Employee',
      request_type: 'ATTENDANCE_CORRECTION',
      attendance_id: 41,
      original_check_in: '2026-11-20 08:00:00',
      proposed_check_in: '2026-11-20 07:30:00',
      reason: 'Incorrect check-in',
      status: 'PENDING',
    }]
    state.auditRefreshFailureAfterReview = true

    render(<Request />)
    const row = (await screen.findByText('Incorrect check-in')).closest('tr')
    fireEvent.click(
      within(row).getByRole('button', { name: 'Approve request 92' }),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm approval' }))

    await waitFor(() => expect(within(row).getByText('APPROVED')).toBeTruthy())
    expect(
      await screen.findByText(
        /correction review succeeded, but audit history could not be refreshed/i,
      ),
    ).toBeTruthy()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('ignores an older correction list response after a successful review refresh', async () => {
    state.role = 'MANAGER'
    state.managerCorrections = [{
      request_id: 92,
      employee_id: 12,
      employee_name: 'Taylor Employee',
      request_type: 'ATTENDANCE_CORRECTION',
      attendance_id: 41,
      original_check_in: '2026-11-20 08:00:00',
      proposed_check_in: '2026-11-20 07:30:00',
      reason: 'Incorrect check-in',
      status: 'PENDING',
    }]
    const staleListResponse = createDeferred()
    const getHistory = state.api.get.getMockImplementation()
    let correctionListCalls = 0
    state.api.get.mockImplementation((path, ...args) => {
      if (path === '/attendance/corrections') {
        correctionListCalls += 1
        if (correctionListCalls === 2) return staleListResponse.promise
      }
      return getHistory(path, ...args)
    })

    render(<Request />)
    const row = (await screen.findByText('Incorrect check-in')).closest('tr')
    await waitFor(() => expect(correctionListCalls).toBe(1))
    fireEvent.change(screen.getByLabelText('Status'), {
      target: { value: 'APPROVED' },
    })
    await waitFor(() => expect(correctionListCalls).toBe(2))

    fireEvent.click(
      within(row).getByRole('button', { name: 'Approve request 92' }),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm approval' }))
    await waitFor(() => expect(correctionListCalls).toBe(3))
    await waitFor(() => expect(within(row).getByText('APPROVED')).toBeTruthy())

    await act(async () => {
      staleListResponse.resolve({
        data: {
          data: [{
            ...state.managerCorrections[0],
            status: 'PENDING',
          }],
        },
      })
      await staleListResponse.promise
    })
    expect(within(row).getByText('APPROVED')).toBeTruthy()
  })

  it('ignores an older audit response after a newer post-review audit refresh', async () => {
    state.role = 'MANAGER'
    state.managerCorrections = [{
      request_id: 92,
      employee_id: 12,
      employee_name: 'Taylor Employee',
      request_type: 'ATTENDANCE_CORRECTION',
      attendance_id: 41,
      original_check_in: '2026-11-20 08:00:00',
      proposed_check_in: '2026-11-20 07:30:00',
      reason: 'Incorrect check-in',
      status: 'PENDING',
    }]
    const staleAuditResponse = createDeferred()
    const getHistory = state.api.get.getMockImplementation()
    let auditCalls = 0
    state.api.get.mockImplementation((path, ...args) => {
      if (path === '/attendance/corrections/audit') {
        auditCalls += 1
        if (auditCalls === 1) return staleAuditResponse.promise
      }
      return getHistory(path, ...args)
    })

    render(<Request />)
    const row = (await screen.findByText('Incorrect check-in')).closest('tr')
    await waitFor(() => expect(auditCalls).toBe(1))
    fireEvent.click(
      within(row).getByRole('button', { name: 'Approve request 92' }),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm approval' }))

    expect(
      await screen.findByText('Action: ATTENDANCE_CORRECTION_APPROVED'),
    ).toBeTruthy()
    expect(auditCalls).toBe(2)
    await act(async () => {
      staleAuditResponse.resolve({ data: { data: [] } })
      await staleAuditResponse.promise
    })
    expect(
      screen.getByText('Action: ATTENDANCE_CORRECTION_APPROVED'),
    ).toBeTruthy()
  })

  it('does not refresh correction audit after unmount during review list refresh', async () => {
    state.role = 'MANAGER'
    state.managerCorrections = [{
      request_id: 92,
      employee_id: 12,
      employee_name: 'Taylor Employee',
      request_type: 'ATTENDANCE_CORRECTION',
      attendance_id: 41,
      original_check_in: '2026-11-20 08:00:00',
      proposed_check_in: '2026-11-20 07:30:00',
      reason: 'Incorrect check-in',
      status: 'PENDING',
    }]
    const pendingListRefresh = createDeferred()
    const getHistory = state.api.get.getMockImplementation()
    let correctionListCalls = 0
    let auditCalls = 0
    state.api.get.mockImplementation((path, ...args) => {
      if (path === '/attendance/corrections') {
        correctionListCalls += 1
        if (correctionListCalls === 2) return pendingListRefresh.promise
      }
      if (path === '/attendance/corrections/audit') auditCalls += 1
      return getHistory(path, ...args)
    })

    const { unmount } = render(<Request />)
    const row = (await screen.findByText('Incorrect check-in')).closest('tr')
    await waitFor(() => expect(auditCalls).toBe(1))

    fireEvent.click(
      within(row).getByRole('button', { name: 'Approve request 92' }),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm approval' }))
    await waitFor(() => expect(correctionListCalls).toBe(2))
    expect(state.api.post).toHaveBeenCalledWith(
      '/attendance/corrections/92/approve',
      {},
    )

    unmount()
    await act(async () => {
      pendingListRefresh.resolve({
        data: {
          data: [{
            ...state.managerCorrections[0],
            status: 'APPROVED',
          }],
        },
      })
      await pendingListRefresh.promise
    })

    expect(auditCalls).toBe(1)
  })

  it('submits a manual overnight overtime request to the persistent API', async () => {
    const { container } = render(<Request />)
    fireEvent.click(await screen.findByRole('button', { name: 'Submit a request' }))
    fireEvent.change(container.querySelector('select[name="request_type"]'), {
      target: { value: 'OVERTIME' },
    })
    fireEvent.change(container.querySelector('input[name="start_time"]'), {
      target: { value: '2026-11-19T22:00' },
    })
    fireEvent.change(container.querySelector('input[name="end_time"]'), {
      target: { value: '2026-11-20T01:00' },
    })
    fireEvent.change(screen.getByPlaceholderText('Briefly describe your request...'), {
      target: { value: 'After-hours inventory' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

    await waitFor(() => {
      expect(state.api.post).toHaveBeenCalledWith('/overtime-requests', {
        start_time: '2026-11-19T22:00',
        end_time: '2026-11-20T01:00',
        reason: 'After-hours inventory',
      })
    })
    expect(await screen.findByText('After-hours inventory')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Submit a Request' })).toBeNull()
  })

  it('submits inclusive leave dates and does not display the old overtime preview', async () => {
    state.previewRequests = [
      {
        request_id: 1,
        request_type: 'LEAVE',
        reason: 'Mock leave preview',
        status: 'PENDING',
      },
      {
        request_id: 2,
        request_type: 'OVERTIME',
        start_time: '2026-11-19 18:00:00',
        end_time: '2026-11-19 20:00:00',
        reason: 'Overtime preview',
        status: 'PENDING',
      },
    ]

    render(<Request />)
    await screen.findByRole('button', { name: 'Submit a request' })
    expect(screen.queryByText('Overtime preview')).toBeNull()
    expect(screen.queryByText('Mock leave preview')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Submit a request' }))
    fireEvent.change(screen.getByLabelText('Start date'), {
      target: { value: '2026-11-20' },
    })
    fireEvent.change(screen.getByLabelText('End date (inclusive)'), {
      target: { value: '2026-11-22' },
    })
    fireEvent.change(screen.getByPlaceholderText('Briefly describe your request...'), {
      target: { value: 'Personal leave' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

    await waitFor(() => {
      expect(state.api.post).toHaveBeenCalledWith('/leave-requests', {
        start_date: '2026-11-20',
        end_date: '2026-11-22',
        reason: 'Personal leave',
      })
    })
    expect(await screen.findByText('Personal leave')).toBeTruthy()
    expect(screen.getAllByText('PENDING').length).toBeGreaterThan(0)
  })

  it('shows submission errors without closing the leave form', async () => {
    state.api.post.mockRejectedValueOnce({
      response: { data: { message: 'Leave request was not saved' } },
    })
    render(<Request />)
    fireEvent.click(await screen.findByRole('button', { name: 'Submit a request' }))
    fireEvent.change(screen.getByLabelText('Start date'), {
      target: { value: '2026-11-20' },
    })
    fireEvent.change(screen.getByLabelText('End date (inclusive)'), {
      target: { value: '2026-11-20' },
    })
    fireEvent.change(screen.getByPlaceholderText('Briefly describe your request...'), {
      target: { value: 'Personal leave' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Leave request was not saved',
    )
    expect(screen.getByRole('heading', { name: 'Submit a Request' })).toBeTruthy()
  })

  it('keeps a successful submission visible when the history refresh fails', async () => {
    const getHistory = state.api.get.getMockImplementation()
    const submitRequest = state.api.post.getMockImplementation()
    let submissionSucceeded = false
    state.api.get.mockImplementation(async (path, ...args) => {
      if (submissionSucceeded && path === '/leave-requests/me') {
        throw new Error('history unavailable')
      }
      return getHistory(path, ...args)
    })
    state.api.post.mockImplementation(async (...args) => {
      const response = await submitRequest(...args)
      if (args[0] === '/leave-requests') submissionSucceeded = true
      return response
    })

    render(<Request />)
    fireEvent.click(await screen.findByRole('button', { name: 'Submit a request' }))
    fireEvent.change(screen.getByLabelText('Start date'), {
      target: { value: '2026-11-20' },
    })
    fireEvent.change(screen.getByLabelText('End date (inclusive)'), {
      target: { value: '2026-11-20' },
    })
    fireEvent.change(screen.getByPlaceholderText('Briefly describe your request...'), {
      target: { value: 'Saved despite refresh failure' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

    expect(await screen.findByText('Saved despite refresh failure')).toBeTruthy()
    expect(
      await screen.findByText(
        /submitted successfully, but request history could not be refreshed/i,
      ),
    ).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Submit a Request' })).toBeNull()
    expect(state.api.post).toHaveBeenCalledTimes(1)
  })

  it('lets managers approve and reject pending leave requests and refreshes statuses', async () => {
    state.role = 'MANAGER'
    state.managerRequests = [
      {
        request_id: 71,
        employee_id: 12,
        employee_name: 'Taylor Employee',
        request_type: 'LEAVE',
        start_date: '2026-11-20',
        end_date: '2026-11-21',
        reason: 'Family event',
        status: 'PENDING',
      },
      {
        request_id: 72,
        employee_id: 13,
        employee_name: 'Jordan Employee',
        request_type: 'LEAVE',
        start_date: '2026-11-24',
        end_date: '2026-11-24',
        reason: 'Personal matter',
        status: 'PENDING',
      },
    ]

    render(<Request />)
    const approvalRow = (await screen.findByText('Taylor Employee')).closest('tr')
    fireEvent.click(
      within(approvalRow).getByRole('button', { name: 'Approve request 71' }),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm approval' }))
    await waitFor(() => expect(within(approvalRow).getByText('APPROVED')).toBeTruthy())

    const rejectionRow = screen.getByText('Jordan Employee').closest('tr')
    fireEvent.click(
      within(rejectionRow).getByRole('button', { name: 'Reject request 72' }),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm rejection' }))
    await waitFor(() => expect(within(rejectionRow).getByText('REJECTED')).toBeTruthy())
    expect(state.api.post).toHaveBeenCalledWith('/leave-requests/71/approve', {})
    expect(state.api.post).toHaveBeenCalledWith('/leave-requests/72/reject', {})
  })

  it('routes identical leave and overtime IDs by type and uses distinct row keys', async () => {
    state.role = 'MANAGER'
    state.managerRequests = [
      {
        request_id: 2,
        employee_id: 12,
        employee_name: 'Leave employee',
        request_type: 'LEAVE',
        start_date: '2026-11-20',
        end_date: '2026-11-20',
        reason: 'Persistent leave',
        status: 'PENDING',
      },
    ]
    state.managerOvertimeRequests = [
      {
        request_id: 2,
        employee_id: 13,
        employee_name: 'Overtime employee',
        request_type: 'OVERTIME',
        start_time: '2026-11-19 11:00:00',
        end_time: '2026-11-19 13:00:00',
        reason: 'Overtime preview',
        status: 'PENDING',
      },
    ]
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      render(<Request />)
      const overtimeRow = (await screen.findByText('Overtime preview')).closest('tr')
      const leaveRow = screen.getByText('Persistent leave').closest('tr')
      expect(overtimeRow).not.toBe(leaveRow)

      fireEvent.click(
        within(overtimeRow).getByRole('button', { name: 'Approve request 2' }),
      )
      fireEvent.change(screen.getByLabelText('Confirmed actual overtime minutes'), {
        target: { value: '60' },
      })
      fireEvent.click(await screen.findByRole('button', { name: 'Confirm approval' }))
      await waitFor(() =>
        expect(state.api.post).toHaveBeenCalledWith(
          '/overtime-requests/2/approve',
          { confirmed_minutes: 60 },
        ),
      )
      expect(state.api.post).not.toHaveBeenCalledWith(
        '/leave-requests/2/approve',
        {},
      )
      expect(state.previewReview).not.toHaveBeenCalled()

      fireEvent.click(
        within(leaveRow).getByRole('button', { name: 'Approve request 2' }),
      )
      fireEvent.click(await screen.findByRole('button', { name: 'Confirm approval' }))
      await waitFor(() =>
        expect(state.api.post).toHaveBeenCalledWith(
          '/leave-requests/2/approve',
          {},
        ),
      )
      expect(
        consoleError.mock.calls.flat().join(' '),
      ).not.toMatch(/same key|unique "key"/i)
    } finally {
      consoleError.mockRestore()
    }
  })

  it('updates a successful review locally when the history refresh fails', async () => {
    state.role = 'MANAGER'
    state.managerRequests = [
      {
        request_id: 71,
        employee_id: 12,
        employee_name: 'Taylor Employee',
        request_type: 'LEAVE',
        start_date: '2026-11-20',
        end_date: '2026-11-21',
        reason: 'Family event',
        status: 'PENDING',
      },
    ]
    const getHistory = state.api.get.getMockImplementation()
    const reviewRequest = state.api.post.getMockImplementation()
    let reviewSucceeded = false
    state.api.get.mockImplementation(async (path, ...args) => {
      if (reviewSucceeded && path === '/leave-requests') {
        throw new Error('history unavailable')
      }
      return getHistory(path, ...args)
    })
    state.api.post.mockImplementation(async (...args) => {
      const response = await reviewRequest(...args)
      if (args[0].startsWith('/leave-requests/')) reviewSucceeded = true
      return response
    })

    render(<Request />)
    const row = (await screen.findByText('Taylor Employee')).closest('tr')
    fireEvent.click(
      within(row).getByRole('button', { name: 'Approve request 71' }),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm approval' }))

    await waitFor(() => expect(within(row).getByText('APPROVED')).toBeTruthy())
    expect(within(row).queryByRole('button', { name: 'Approve request 71' })).toBeNull()
    expect(
      await screen.findByText(
        /approved successfully, but request history could not be refreshed/i,
      ),
    ).toBeTruthy()
  })

  it('lets managers confirm fewer overtime minutes than submitted and reject without a reason', async () => {
    state.role = 'MANAGER'
    state.managerOvertimeRequests = [
      {
        request_id: 73,
        employee_id: 12,
        employee_name: 'Taylor Employee',
        request_type: 'OVERTIME',
        start_time: '2026-11-19 11:00:00',
        end_time: '2026-11-19 14:00:00',
        reason: 'Stocktaking',
        status: 'PENDING',
      },
      {
        request_id: 74,
        employee_id: 14,
        employee_name: 'Morgan Employee',
        request_type: 'OVERTIME',
        start_time: '2026-11-19 11:00:00',
        end_time: '2026-11-19 12:00:00',
        reason: 'Rejected submission',
        status: 'PENDING',
      },
    ]

    render(<Request />)
    const row = (await screen.findByText('Stocktaking')).closest('tr')
    fireEvent.click(
      within(row).getByRole('button', { name: 'Approve request 73' }),
    )
    expect(screen.getByLabelText('Confirmed actual overtime minutes').value).toBe('180')
    fireEvent.change(screen.getByLabelText('Confirmed actual overtime minutes'), {
      target: { value: '90' },
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm approval' }))
    await waitFor(() =>
      expect(state.api.post).toHaveBeenCalledWith(
        '/overtime-requests/73/approve',
        { confirmed_minutes: 90 },
      ),
    )
    await waitFor(() => expect(within(row).getByText('90')).toBeTruthy())

    const rejectionRow = screen.getByText('Rejected submission').closest('tr')
    fireEvent.click(
      within(rejectionRow).getByRole('button', { name: 'Reject request 74' }),
    )
    expect(screen.queryByLabelText('Rejection reason')).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm rejection' }))
    await waitFor(() =>
      expect(state.api.post).toHaveBeenCalledWith(
        '/overtime-requests/74/reject',
        {},
      ),
    )
  })

  it('displays UTC correction audit timestamps in Vietnam local time', async () => {
    state.role = 'MANAGER'
    state.correctionAudit = [
      {
        log_id: 91,
        user_id: 202,
        reviewer_name: 'store-manager',
        employee_name: 'Taylor Employee',
        action: 'ATTENDANCE_CORRECTION_REJECTED',
        entity_id: 41,
        created_at: '2026-12-06 04:23:00',
        old_value: { request_id: 92, employee_id: 12, attendance: {} },
        new_value: { request_id: 92, status: 'REJECTED', reason: 'Wrong time' },
      },
    ]

    render(<Request />)

    expect(
      await screen.findByText(
        'Reviewed by store-manager at Dec 6, 2026, 11:23 AM',
      ),
    ).toBeTruthy()
  })
})
