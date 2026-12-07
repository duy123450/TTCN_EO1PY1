import { LoaderCircle, Lock, Pencil, Trash2, Unlock } from 'lucide-react'
import { getEmployeeTypeLabel, getStatusLabel } from '../utils/uiText'

const EmployeeCard = ({
  employee,
  onEdit,
  onDelete,
  onAccountStatusChange,
  isDeleting,
  deleteDisabled,
  isUpdatingAccountStatus,
  accountStatusDisabled,
}) => {
  const accountAction =
    employee.account_status === 'ACTIVE'
      ? { label: 'Khóa tài khoản', Icon: Lock }
      : employee.account_status === 'LOCKED'
        ? { label: 'Mở khóa tài khoản', Icon: Unlock }
        : null

  return (
    <article className='group relative card card-hover overflow-hidden'>
      <div className='flex aspect-4/3 items-center justify-center bg-background'>
        <div className='flex size-20 items-center justify-center rounded-full bg-gold-light text-2xl font-medium text-brand'>
          {employee.full_name?.trim().charAt(0) || '—'}
        </div>
      </div>
      <div className='absolute right-3 top-3 flex gap-2'>
        <button
          type='button'
          onClick={() => onEdit(employee)}
          aria-label={`Chỉnh sửa ${employee.full_name || 'nhân viên'}`}
          className='rounded-lg bg-surface/90 p-2.5 text-text-secondary shadow-sm transition-colors hover:text-brand'
        >
          <Pencil className='h-4 w-4' />
        </button>
        <button
          type='button'
          onClick={() => onDelete(employee)}
          aria-label={`Xóa ${employee.full_name || 'nhân viên'}`}
          disabled={deleteDisabled}
          className='rounded-lg bg-surface/90 p-2.5 text-text-secondary shadow-sm transition-colors hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-50'
        >
          {isDeleting ? (
            <LoaderCircle className='h-4 w-4 animate-spin' />
          ) : (
            <Trash2 className='h-4 w-4' />
          )}
        </button>
        {accountAction && (
          <button
            type='button'
            onClick={() => onAccountStatusChange(employee)}
            aria-label={`${accountAction.label} cho ${employee.full_name || 'nhân viên'}`}
            title={accountAction.label}
            disabled={accountStatusDisabled}
            className='rounded-lg bg-surface/90 p-2.5 text-text-secondary shadow-sm transition-colors hover:text-amber-700 disabled:cursor-not-allowed disabled:opacity-50'
          >
            {isUpdatingAccountStatus ? (
              <LoaderCircle className='h-4 w-4 animate-spin' />
            ) : (
              <accountAction.Icon className='h-4 w-4' />
            )}
          </button>
        )}
      </div>
      <div className='p-5'>
        <h3 className='font-medium text-text-primary'>
          {employee.full_name || 'Chưa có tên'}
        </h3>
        <p className='mt-1 text-xs text-text-secondary'>
          {getEmployeeTypeLabel(employee.employee_type)}
        </p>
        <p className='mt-3 text-xs text-text-secondary'>
          Trạng thái tài khoản: {getStatusLabel(employee.account_status)}
        </p>
        <p className='mt-1 text-xs text-text-secondary'>
          Trạng thái làm việc: {getStatusLabel(employee.employment_status)}
        </p>
      </div>
    </article>
  )
}

export default EmployeeCard
