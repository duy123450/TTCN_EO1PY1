
const AdminDashboard = () => {
  return (
    <div className='min-h-screen bg-background p-6 sm:p-10'>
      <div className='max-w-6xl mx-auto'>
        <div className='mb-8'>
          <p className='text-sm font-medium text-brand mb-2'>
            CRANE TEA · SYSTEM ADMINISTRATION
          </p>
          <h1 className='text-3xl font-semibold text-text-primary'>
            Admin Dashboard
          </h1>
          <p className='mt-2 text-text-secondary'>
            Manage system accounts, roles, and access permissions.
          </p>
        </div>

        <div className='bg-surface border border-border rounded-xl p-6'>
          <h2 className='text-lg font-semibold text-text-primary'>
            Welcome, Administrator
          </h2>
          <p className='mt-2 text-sm text-text-secondary'>
            The system administration area is ready. Admin management
            features will be added here.
          </p>
        </div>
      </div>
    </div>
  )
}

export default AdminDashboard
