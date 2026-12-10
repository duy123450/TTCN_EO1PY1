import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../api/axios'
import Employees from './Employees'

vi.mock('../api/axios', () => ({
  default: {
    get: vi.fn(),
  },
}))

vi.mock('react-hot-toast', () => ({
  default: {
    error: vi.fn(),
    success: vi.fn(),
  },
}))

afterEach(cleanup)

const employees = [
  {
    employee_id: 1,
    full_name: 'An Probation',
    phone: '0900000001',
    employee_type: 'PART_TIME',
    start_date: '2026-01-01',
    employment_status: 'ACTIVE',
    probation_status: 'IN_PROGRESS',
  },
  {
    employee_id: 2,
    full_name: 'Binh Working',
    phone: '0900000002',
    employee_type: 'FULL_TIME',
    start_date: '2025-01-01',
    employment_status: 'ACTIVE',
    probation_status: 'PASSED',
  },
  {
    employee_id: 3,
    full_name: 'Chi Resigned',
    phone: '0900000003',
    employee_type: 'PART_TIME',
    start_date: '2024-01-01',
    employment_status: 'RESIGNED',
    probation_status: 'PASSED',
  },
  {
    employee_id: 4,
    full_name: 'Dung On Leave',
    phone: '0900000004',
    employee_type: 'FULL_TIME',
    start_date: '2023-01-01',
    employment_status: 'ON_LEAVE',
    probation_status: 'PASSED',
  },
]

const renderEmployeeList = async () => {
  api.get.mockResolvedValue({ data: { data: employees } })
  render(<Employees />)
  await screen.findByRole('heading', { name: 'An Probation' })
}

const visibleEmployeeNames = () =>
  screen
    .queryAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent)

const changeFilter = (name, value) =>
  fireEvent.change(screen.getByRole('combobox', { name }), {
    target: { value },
  })

describe('manager employee employment-status filter', () => {
  beforeEach(() => {
    api.get.mockReset()
  })

  it('filters probation employees by the in-progress probation status', async () => {
    await renderEmployeeList()

    changeFilter('Trạng thái làm việc', 'PROBATION_IN_PROGRESS')

    expect(visibleEmployeeNames()).toEqual(['An Probation'])
  })

  it('filters employees by working status', async () => {
    await renderEmployeeList()

    changeFilter('Trạng thái làm việc', 'ACTIVE')

    expect(visibleEmployeeNames()).toEqual(['An Probation', 'Binh Working'])
  })

  it('filters employees by resigned status', async () => {
    await renderEmployeeList()

    changeFilter('Trạng thái làm việc', 'RESIGNED')

    expect(visibleEmployeeNames()).toEqual(['Chi Resigned'])
  })

  it('filters employees by on-leave status and excludes other statuses', async () => {
    await renderEmployeeList()

    changeFilter('Trạng thái làm việc', 'ON_LEAVE')

    expect(visibleEmployeeNames()).toEqual(['Dung On Leave'])
  })

  it('combines employment-status and employee-type filters', async () => {
    await renderEmployeeList()

    changeFilter('Trạng thái làm việc', 'ACTIVE')
    changeFilter('Loại nhân viên', 'FULL_TIME')

    expect(visibleEmployeeNames()).toEqual(['Binh Working'])
  })

  it('combines status and type with text search without resetting other filters', async () => {
    await renderEmployeeList()

    changeFilter('Trạng thái làm việc', 'RESIGNED')
    changeFilter('Loại nhân viên', 'PART_TIME')
    fireEvent.change(screen.getByPlaceholderText('Tìm nhân viên...'), {
      target: { value: 'chi' },
    })

    expect(visibleEmployeeNames()).toEqual(['Chi Resigned'])

    changeFilter('Trạng thái làm việc', '')

    expect(visibleEmployeeNames()).toEqual(['Chi Resigned'])

    fireEvent.change(screen.getByPlaceholderText('Tìm nhân viên...'), {
      target: { value: '' },
    })

    expect(visibleEmployeeNames()).toEqual(['An Probation', 'Chi Resigned'])

    changeFilter('Loại nhân viên', '')

    expect(visibleEmployeeNames()).toEqual([
      'An Probation',
      'Binh Working',
      'Chi Resigned',
      'Dung On Leave',
    ])
  })

  it('restores all employees when all statuses are selected', async () => {
    await renderEmployeeList()

    changeFilter('Trạng thái làm việc', 'ACTIVE')
    expect(visibleEmployeeNames()).toEqual(['An Probation', 'Binh Working'])

    changeFilter('Trạng thái làm việc', '')

    expect(visibleEmployeeNames()).toEqual([
      'An Probation',
      'Binh Working',
      'Chi Resigned',
      'Dung On Leave',
    ])
  })

  it('shows the empty state when no employees match', async () => {
    await renderEmployeeList()

    changeFilter('Trạng thái làm việc', 'RESIGNED')
    changeFilter('Loại nhân viên', 'FULL_TIME')

    expect(visibleEmployeeNames()).toEqual([])
    expect(screen.getByText('Không tìm thấy nhân viên')).toBeTruthy()
  })
})
