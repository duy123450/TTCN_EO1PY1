import { useEffect, useRef, useState } from 'react'
import api from '../api/axios'
import toast from 'react-hot-toast'
import { Plus, Search, X } from 'lucide-react'
import EmployeeCard from '../components/EmployeeCard'
import EmployeeForm from '../components/EmployeeForm'
import {
  getEmployeeTypeLabel,
  getStatusLabel,
  getUserFacingApiError,
} from '../utils/uiText'

const Employees = () => {
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [selectedType, setSelectedType] = useState('')
  const [selectedEmploymentStatus, setSelectedEmploymentStatus] = useState('')
  const [editEmp, setEditEmp] = useState(null)
  const [showCreateModel, setShowCreateModel] = useState(false)
  const [deletingEmployeeId, setDeletingEmployeeId] = useState(null)
  const [updatingAccountStatusId, setUpdatingAccountStatusId] = useState(null)
  const deleteInProgressRef = useRef(false)
  const accountStatusInProgressRef = useRef(false)

  useEffect(() => {
    let active = true

    const fetchEmployees = async () => {
      try {
        const response = await api.get('/employees')
        const employeeList = response?.data?.data

        if (!Array.isArray(employeeList)) {
          throw new Error('The server returned an invalid employee list.')
        }

        if (active) {
          setEmployees(employeeList)
        }
      } catch (error) {
        if (active) {
          setLoadError(
            getUserFacingApiError(
              error,
              'Không thể tải danh sách nhân viên. Vui lòng thử lại.',
            ),
          )
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    fetchEmployees()
    return () => {
      active = false
    }
  }, [])

  const filtered = employees.filter((emp) => {
    const matchesType = !selectedType || emp.employee_type === selectedType
    const matchesEmploymentStatus =
      !selectedEmploymentStatus ||
      (selectedEmploymentStatus === 'PROBATION_IN_PROGRESS'
        ? emp.probation_status === 'IN_PROGRESS'
        : emp.employment_status === selectedEmploymentStatus)
    const matchesSearch = [
      emp.full_name,
      emp.phone,
      emp.employee_type,
      emp.start_date,
      emp.employment_status,
      emp.probation_status,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(search.toLowerCase())

    return matchesType && matchesEmploymentStatus && matchesSearch
  })

  const handleCreateEmployee = async (employeeData) => {
    try {
      const response = await api.post('/employees', employeeData)
      const createdEmployee = response?.data?.data

      if (!createdEmployee) {
        throw new Error('The server did not return the created employee.')
      }

      setEmployees((currentEmployees) => [...currentEmployees, createdEmployee])
      setLoadError('')
      setShowCreateModel(false)
      toast.success('Tạo nhân viên thành công.')
    } catch (error) {
      toast.error(
        getUserFacingApiError(
          error,
          'Không thể tạo nhân viên. Vui lòng thử lại.',
        ),
      )
    }
  }

  const handleUpdateEmployee = async (employeeData) => {
    try {
      const response = await api.put(
        `/employees/${editEmp.employee_id}`,
        employeeData,
      )
      const updatedEmployee = response?.data?.data

      if (!updatedEmployee) {
        throw new Error('The server did not return the updated employee.')
      }

      setEmployees((currentEmployees) =>
        currentEmployees.map((employee) =>
          employee.employee_id === updatedEmployee.employee_id
            ? updatedEmployee
            : employee,
        ),
      )
      setEditEmp(null)
      toast.success('Cập nhật thông tin nhân viên thành công.')
    } catch (error) {
      toast.error(
        getUserFacingApiError(
          error,
          'Không thể cập nhật nhân viên. Vui lòng thử lại.',
        ),
      )
    }
  }

  const handleDeleteEmployee = async (employee) => {
    if (deleteInProgressRef.current) {
      return
    }

    const employeeName = employee.full_name || 'nhân viên này'
    const confirmed = window.confirm(
      `Bạn có chắc muốn cho ${employeeName} nghỉ việc không? Tài khoản sẽ bị vô hiệu hóa và trạng thái nhân viên được chuyển thành đã nghỉ việc. Hồ sơ sẽ không bị xóa khỏi hệ thống.`,
    )
    if (!confirmed) {
      return
    }

    deleteInProgressRef.current = true
    setDeletingEmployeeId(employee.employee_id)

    try {
      const response = await api.delete(`/employees/${employee.employee_id}`)
      const deletedEmployee = response?.data?.data

      if (!deletedEmployee) {
        throw new Error('The server did not return the updated employee.')
      }

      setEmployees((currentEmployees) =>
        currentEmployees.map((currentEmployee) =>
          currentEmployee.employee_id === deletedEmployee.employee_id
            ? deletedEmployee
            : currentEmployee,
        ),
      )
      toast.success('Đã cập nhật nhân viên sang trạng thái nghỉ việc.')
    } catch (error) {
      toast.error(
        getUserFacingApiError(
          error,
          'Không thể cập nhật trạng thái nhân viên. Vui lòng thử lại.',
        ),
      )
    } finally {
      deleteInProgressRef.current = false
      setDeletingEmployeeId(null)
    }
  }

  const handleAccountStatusChange = async (employee) => {
    if (accountStatusInProgressRef.current) {
      return
    }

    const nextStatus =
      employee.account_status === 'ACTIVE'
        ? 'LOCKED'
        : employee.account_status === 'LOCKED'
          ? 'ACTIVE'
          : null
    if (!nextStatus) {
      return
    }

    const action = nextStatus === 'LOCKED' ? 'Khóa' : 'Mở khóa'
    const detail =
      nextStatus === 'LOCKED'
        ? 'Quyền truy cập sẽ bị chặn ngay lập tức và tất cả phiên đăng nhập hiện tại sẽ bị thu hồi.'
        : 'Nhân viên cần đăng nhập lại; các phiên đăng nhập trước đó sẽ không được khôi phục.'
    const confirmed = window.confirm(
      `Bạn có chắc muốn ${action.toLowerCase()} tài khoản của ${employee.full_name || 'nhân viên này'} không? ${detail}`,
    )
    if (!confirmed) {
      return
    }

    accountStatusInProgressRef.current = true
    setUpdatingAccountStatusId(employee.employee_id)

    try {
      const response = await api.patch(
        `/employees/${employee.employee_id}/account-status`,
        { account_status: nextStatus },
      )
      const updatedAccount = response?.data?.data

      if (updatedAccount?.account_status !== nextStatus) {
        throw new Error('Máy chủ không trả về trạng thái tài khoản đã cập nhật.')
      }

      setEmployees((currentEmployees) =>
        currentEmployees.map((currentEmployee) =>
          currentEmployee.employee_id === employee.employee_id
            ? { ...currentEmployee, account_status: updatedAccount.account_status }
            : currentEmployee,
        ),
      )
      toast.success(
        nextStatus === 'LOCKED'
          ? 'Đã khóa tài khoản nhân viên.'
          : 'Đã mở khóa tài khoản nhân viên. Nhân viên cần đăng nhập lại.',
      )
    } catch (error) {
      toast.error(
        getUserFacingApiError(
          error,
          'Không thể cập nhật tài khoản nhân viên. Vui lòng thử lại.',
        ),
      )
    } finally {
      accountStatusInProgressRef.current = false
      setUpdatingAccountStatusId(null)
    }
  }

  return (
    <div className='animate-fade-in'>
      {/* Header */}
      <div className='flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8'>
        <div>
          <h1 className='page-title'>Nhân viên</h1>
          <p className='page-subtitle'>Quản lý nhân viên trong cửa hàng</p>
        </div>
        <button
          onClick={() => setShowCreateModel(true)}
          className='btn-primary flex items-center gap-2 w-full sm:w-auto justify-center'
        >
          <Plus size={16} /> Thêm nhân viên
        </button>
      </div>
      {/* Search bar */}
      <div className='flex flex-col sm:flex-row gap-3 mb-6'>
        <div className='relative flex-1'>
          <Search className='absolute left-3.5 top-1/2 transform -translate-y-1/2 text-slate-400 w-4 h-4' />
          <input
            placeholder='Tìm nhân viên...'
            className='w-full pl-10!'
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          aria-label='Loại nhân viên'
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value)}
          className='max-w-40'
        >
          <option value=''>Tất cả loại nhân viên</option>
          <option value='PART_TIME'>{getEmployeeTypeLabel('PART_TIME')}</option>
          <option value='FULL_TIME'>{getEmployeeTypeLabel('FULL_TIME')}</option>
        </select>
        <select
          aria-label='Trạng thái làm việc'
          value={selectedEmploymentStatus}
          onChange={(e) => setSelectedEmploymentStatus(e.target.value)}
          className='max-w-48'
        >
          <option value=''>Tất cả trạng thái làm việc</option>
          <option value='PROBATION_IN_PROGRESS'>Đang thử việc</option>
          <option value='ACTIVE'>{getStatusLabel('ACTIVE')}</option>
          <option value='ON_LEAVE'>{getStatusLabel('ON_LEAVE')}</option>
          <option value='RESIGNED'>{getStatusLabel('RESIGNED')}</option>
        </select>
      </div>
      {/* Employee cards */}
      {loading ? (
        <div className='flex justify-center p-12'>
          <div className='animate-spin h-8 w-8 border-2 border-indigo-600 border-t-transparent rounded-full' />
        </div>
      ) : loadError ? (
        <p role='alert' className='py-8 text-center text-rose-700'>
          Không thể tải danh sách nhân viên: {loadError}
        </p>
      ) : (
        <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5'>
          {filtered.length === 0 ? (
            <p className='col-span-full text-center py-16 text-text-secondary bg-surface rounded-2xl border border-dashed border-border'>
              Không tìm thấy nhân viên
            </p>
          ) : (
            filtered.map((emp) => (
              <EmployeeCard
                key={emp.employee_id ?? emp.local_id}
                employee={emp}
                onEdit={setEditEmp}
                onDelete={handleDeleteEmployee}
                onAccountStatusChange={handleAccountStatusChange}
                isDeleting={deletingEmployeeId === emp.employee_id}
                deleteDisabled={deletingEmployeeId !== null}
                isUpdatingAccountStatus={updatingAccountStatusId === emp.employee_id}
                accountStatusDisabled={updatingAccountStatusId !== null}
              />
            ))
          )}
        </div>
      )}

      {showCreateModel && (
        <div
          className='fixed bg-black/40 backdrop-blur-sm inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto'
          onClick={() => setShowCreateModel(false)}
        >
          <div className='fixed inset-0' />
          <div
            className='relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl my-8 animate-fade-in'
            onClick={(e) => e.stopPropagation()}
          >
            <div className='flex items-center justify-between p-6 pb-0'>
              <div>
                <h2 className='text-lg font-semibold text-slate-900'>
                  Thêm nhân viên mới
                </h2>
                <p className='text-sm text-slate-500 mt-0.5'>
                  Tạo tài khoản người dùng và hồ sơ nhân viên
                </p>
              </div>
              <button
                onClick={() => setShowCreateModel(false)}
                aria-label='Đóng biểu mẫu thêm nhân viên'
                className='p-2 rounded-lg hover:bg-slate-100 transition-colors text-slate-400 hover:text-slate-600'
              >
                <X className='w-5 h-5' />
              </button>
            </div>
            <div className='p-6'>
              <EmployeeForm
                onSuccess={handleCreateEmployee}
                onCancel={() => setShowCreateModel(false)}
              />
            </div>
          </div>
        </div>
      )}

      {editEmp && (
        <div
          className='fixed bg-black/40 backdrop-blur-sm inset-0 z-50 flex items-start justify-center p-4 overflow-y-auto'
          onClick={() => setEditEmp(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className='relative bg-white rounded-2xl shadow-2xl w-full max-w-3xl my-8 animate-fade-in'
          >
            <div className='flex items-center justify-between p-6 pb-0'>
              <div>
                <h2 className='text-lg font-semibold text-slate-900'>
                  Chỉnh sửa nhân viên
                </h2>
                <p className='text-sm text-slate-500 mt-0.5'>
                  Cập nhật thông tin nhân viên
                </p>
              </div>
              <button
                onClick={() => setEditEmp(null)}
                aria-label='Đóng biểu mẫu chỉnh sửa nhân viên'
                className='p-2 rounded-lg hover:bg-slate-100 transition-colors text-slate-400 hover:text-slate-600'
              >
                <X className='w-5 h-5' />
              </button>
            </div>
            <div className='p-6'>
              <EmployeeForm
                initData={editEmp}
                onSuccess={handleUpdateEmployee}
                onCancel={() => setEditEmp(null)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Employees
