import { useEffect, useState } from 'react'
import {
  dummyEmployeeDashboardData,
  dummyManagerDashboardData,
} from '../assets/mockup-data'
import Loading from '../components/Loading'
import EmployeeDashboard from '../components/EmployeeDashboard'
import ManagerDashboard from '../components/ManagerDashboard'
import AdminDashboard from '../components/AdminDashboard'
import { useAuth } from '../context/AuthContext'

const PREVIEW_ROLE = 'MANAGER'
const previewDataByRole = {
  [dummyManagerDashboardData.role]: dummyManagerDashboardData,
  [dummyEmployeeDashboardData.role]: dummyEmployeeDashboardData,
}

const Dashboard = () => {
  const { isAuthenticated, user } = useAuth()
  const role = isAuthenticated ? user?.role : PREVIEW_ROLE
  const data = previewDataByRole[role]
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (role === 'MANAGER') return undefined
    const timer = setTimeout(() => setLoading(false), 1000)
    return () => clearTimeout(timer)
  }, [role])

  if (role === 'MANAGER') return <ManagerDashboard />
  if (role === 'ADMIN') return <AdminDashboard />
  if (loading) return <Loading />
  if (!data)
    return (
      <p className='text-center text-slate-500 py-12'>
        Không thể tải bảng điều khiển.
      </p>
    )

  if (data.role === 'EMPLOYEE') {
    return <EmployeeDashboard data={data} />
  }

  return (
    <p className='py-12 text-center text-text-secondary'>
      Bảng điều khiển không khả dụng cho vai trò này.
    </p>
  )
}

export default Dashboard
