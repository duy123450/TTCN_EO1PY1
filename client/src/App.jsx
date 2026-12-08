import { Toaster } from 'react-hot-toast'
import { Routes, Route, Navigate } from 'react-router-dom'
import ProtectedRoute, { PublicRoute } from './components/ProtectedRoute'
import LoginLanding from './pages/LoginLanding'
import Layout from './pages/Layout'
import Dashboard from './pages/Dashboard'
import Employees from './pages/Employees'
import Attendance from './pages/Attendance'
import Request from './pages/Request'
import Payroll from './pages/Payroll'
import LoginForm from './components/LoginForm'
import Availability from './pages/Availability'
import WorkSchedule from './pages/WorkSchedule'
import Profile from './pages/Profile'
import AttendanceHours from './pages/AttendanceHours'
import SalaryConfigs from './pages/SalaryConfigs'
import ManagerReports from './pages/ManagerReports'

const workScheduleElement = <WorkSchedule />

const App = () => {
  return (
    <>
      <Toaster />
      <Routes>
        <Route
          path='/login'
          element={
            <PublicRoute>
              <LoginLanding />
            </PublicRoute>
          }
        />

        <Route
          path='/login/employee'
          element={
            <PublicRoute>
              <LoginForm
                role='EMPLOYEE'
                title='Cổng Nhân viên'
                subtitle='Đăng nhập để truy cập tài khoản của bạn'
              />
            </PublicRoute>
          }
        />
        <Route
          path='/login/manager'
          element={
            <PublicRoute>
              <LoginForm
                role='MANAGER'
                title='Cổng Quản lý'
                subtitle='Theo dõi hoạt động của đội ngũ và xử lý các yêu cầu phê duyệt.'
              />
            </PublicRoute>
          }
        />
        <Route
          path='/login/admin'
          element={
            <PublicRoute>
              <LoginForm
                role='ADMIN'
                title='Cổng Quản trị viên'
                subtitle='Quản lý tài khoản hệ thống, vai trò và quyền truy cập.'
              />
            </PublicRoute>
          }
        />

        <Route
          element={
            <ProtectedRoute allowedRoles={['ADMIN', 'MANAGER', 'EMPLOYEE']}>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route
            path='/admin-dashboard'
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <Dashboard />
              </ProtectedRoute>
            }
          />

          <Route
            element={
              <ProtectedRoute allowedRoles={['MANAGER', 'EMPLOYEE']} />
            }
          >
            <Route path='/dashboard' element={<Dashboard />} />
            <Route
              path='/employees'
              element={
                <ProtectedRoute allowedRoles={['MANAGER']}>
                  <Employees />
                </ProtectedRoute>
              }
            />
            <Route
              path='/profile'
              element={
                <ProtectedRoute allowedRoles={['EMPLOYEE']}>
                  <Profile />
                </ProtectedRoute>
              }
            />
            <Route path='/attendance' element={<Attendance />} />
            <Route
              path='/attendance-hours'
              element={
                <ProtectedRoute allowedRoles={['MANAGER']}>
                  <AttendanceHours />
                </ProtectedRoute>
              }
            />
            <Route
              path='/salary-configs'
              element={
                <ProtectedRoute allowedRoles={['MANAGER']}>
                  <SalaryConfigs />
                </ProtectedRoute>
              }
            />
            <Route
              path='/reports'
              element={
                <ProtectedRoute allowedRoles={['MANAGER']}>
                  <ManagerReports />
                </ProtectedRoute>
              }
            />
            <Route path='/request' element={<Request />} />
            <Route path='/payroll' element={<Payroll />} />
            <Route
              path='/availability'
              element={
                <ProtectedRoute allowedRoles={['MANAGER']}>
                  <Availability />
                </ProtectedRoute>
              }
            />
            <Route
              path='/my-availability'
              element={
                <ProtectedRoute allowedRoles={['EMPLOYEE']}>
                  <Availability />
                </ProtectedRoute>
              }
            />
            <Route
              path='/work-schedule'
              element={
                <ProtectedRoute allowedRoles={['MANAGER']}>
                  {workScheduleElement}
                </ProtectedRoute>
              }
            />
            <Route
              path='/my-schedule'
              element={
                <ProtectedRoute allowedRoles={['EMPLOYEE']}>
                  {workScheduleElement}
                </ProtectedRoute>
              }
            />
          </Route>
        </Route>

        <Route path='*' element={<Navigate to='/dashboard' replace />} />
      </Routes>
    </>
  )
}

export default App
