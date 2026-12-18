import { useEffect, useState } from 'react'
import api from '../api/axios'
import Loading from '../components/Loading'
import EmployeeDashboard from '../components/EmployeeDashboard'
import ManagerDashboard from '../components/ManagerDashboard'
import AdminDashboard from '../components/AdminDashboard'
import { useAuth } from '../context/AuthContext'
import { getUserFacingApiError } from '../utils/uiText'

const getVietnamMonthKey = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}`
}

const Dashboard = () => {
  const { isAuthenticated, user } = useAuth()
  const role = isAuthenticated ? user?.role : null
  const [loading, setLoading] = useState(true)
  const [employeeData, setEmployeeData] = useState(null)
  const [employeeError, setEmployeeError] = useState('')

  useEffect(() => {
    if (role !== 'EMPLOYEE') {
      return undefined
    }

    let active = true

    const fetchEmployeeData = async () => {
      setLoading(true)
      setEmployeeError('')
      setEmployeeData(null)

      const month = getVietnamMonthKey()
      const [year, monthNumber] = month.split('-').map(Number)
      const firstDay = `${year}-${String(monthNumber).padStart(2, '0')}-01`
      const lastDay = new Date(Date.UTC(year, monthNumber, 0))
        .getUTCDate()

      try {
        const results = await Promise.allSettled([
          api.get('/employees/me'),
          api.get('/attendance', {
            params: {
              start_date: firstDay,
              end_date: `${year}-${String(monthNumber).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
            },
          }),
          api.get('/leave-requests/me', { params: { status: 'PENDING' } }),
          api.get('/payroll/me'),
        ])

        const profileResponse = results[0].status === 'fulfilled'
          ? results[0].value?.data?.data
          : null
        const attendanceResponse = results[1].status === 'fulfilled'
          ? results[1].value?.data?.data
          : null
        const leaveResponse = results[2].status === 'fulfilled'
          ? results[2].value?.data?.data
          : null
        const payrollResponse = results[3].status === 'fulfilled'
          ? results[3].value?.data?.data
          : null

        if (!Array.isArray(attendanceResponse) || !Array.isArray(leaveResponse)) {
          throw new Error('The server returned incomplete employee dashboard data.')
        }

        const presentDates = new Set(
          attendanceResponse
            .filter((record) => record?.check_in && record.attendance_status !== 'ABSENT')
            .map((record) => {
              const date = new Date(record.check_in)
              if (Number.isNaN(date.getTime())) return null
              const parts = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Ho_Chi_Minh',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
              }).formatToParts(date)
              const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
              return `${values.year}-${values.month}-${values.day}`
            })
            .filter((dateKey) => dateKey?.startsWith(month)),
        )

        let latestPayslip = null
        const periods = Array.isArray(payrollResponse?.periods)
          ? payrollResponse.periods
          : []
        if (periods.length > 0) {
          const latestPeriod = periods[0]
          try {
            const payslipResponse = await api.get('/payroll/me', {
              params: { month: latestPeriod.month },
            })
            latestPayslip = payslipResponse?.data?.data?.payslip ?? null
          } catch (payslipError) {
            if (payslipError?.response?.status !== 404) {
              console.error('Failed to load latest employee payslip:', payslipError)
            }
          }
        }

        if (active) {
          setEmployeeData({
            role: 'EMPLOYEE',
            employee: profileResponse && typeof profileResponse === 'object'
              ? profileResponse
              : { full_name: user?.username },
            currentMonthAttendance: presentDates.size,
            pendingLeaves: leaveResponse.length,
            latestPayslip,
          })
        }
      } catch (error) {
        if (active) {
          setEmployeeError(
            getUserFacingApiError(
              error,
              'Không thể tải dữ liệu bảng điều khiển. Vui lòng thử lại.',
            ),
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    fetchEmployeeData()
    return () => {
      active = false
    }
  }, [role, user?.username])

  if (role === 'MANAGER') return <ManagerDashboard />
  if (role === 'ADMIN') return <AdminDashboard />
  if (loading) return <Loading />
  if (employeeError)
    return (
      <div className='py-12 text-center'>
        <p role='alert' className='text-rose-600'>{employeeError}</p>
      </div>
    )
  if (!employeeData) return null

  return <EmployeeDashboard data={employeeData} />
}

export default Dashboard
