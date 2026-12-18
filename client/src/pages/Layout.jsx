import { Outlet } from 'react-router-dom'
import Sidebar from '../components/Sidebar'
import { AttendancePreviewProvider } from '../context/AttendancePreviewContext'
import { useAuth } from '../context/AuthContext'

const Layout = () => {
  const { user } = useAuth()
  const role = user?.role

  return (
    <AttendancePreviewProvider>
      <div className='flex h-screen bg-background'>
        <Sidebar role={role} />
        <main className='flex-1 overflow-y-auto'>
          <div className='p-4 pt-16 sm:p-6 sm:pt-6 lg:p-8 max-w-400 mx-auto'>
            <Outlet context={{ role }} />
          </div>
        </main>
      </div>
    </AttendancePreviewProvider>
  )
}

export default Layout
