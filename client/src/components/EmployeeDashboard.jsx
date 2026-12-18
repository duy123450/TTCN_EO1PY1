import {
  ArrowRightIcon,
  CalendarIcon,
  DollarSignIcon,
  FileTextIcon,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { getEmployeeTypeLabel } from '../utils/uiText'

const EmployeeDashboard = ({ data }) => {
  const emp = data.employee

  const cards = [
    {
      icon: CalendarIcon,
      value: data.currentMonthAttendance,
      title: 'Ngày có mặt',
      subtitle: 'Tháng này',
    },
    {
      icon: FileTextIcon,
      value: data.pendingLeaves,
      title: 'Đơn nghỉ phép đang chờ',
      subtitle: 'Chờ phê duyệt',
    },
    {
      icon: DollarSignIcon,
      value: data.latestPayslip
        ? `${new Intl.NumberFormat('vi-VN').format(data.latestPayslip.net_salary)} ₫`
        : 'Không có dữ liệu',
      title: 'Phiếu lương gần nhất',
      subtitle: 'Kỳ thanh toán mới nhất',
    },
  ]
  return (
    <div className='animate-fade-in'>
      <div className='page-header'>
        <h1 className='page-title'>
          Xin chào, {emp?.firstName ?? emp?.full_name ?? 'Nhân viên'}!
        </h1>
        <p className='page-subtitle'>
          {emp?.employee_type
            ? getEmployeeTypeLabel(emp.employee_type)
            : emp?.position || 'Chưa có loại nhân viên'}
        </p>
      </div>
      <div className='grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5 mb-8'>
        {cards.map((card, index) => (
          <div
            key={index}
            className='card card-hover p-5 sm:p-6 relative overflow-hidden group flex items-center justify-between'
          >
            <div>
              <div className='absolute left-0 top-0 bottom-0 w-1 rounded-r-full bg-slate-500/70 group-hover:bg-indigo-500/70' />
              <p className='text-sm font-medium text-slate-700'>{card.title}</p>
              <p className='text-2xl font-bold text-slate-900 mt-1'>
                {card.value}
              </p>
            </div>
            <card.icon className='size-10 p-2.5 rounded-lg bg-slate-100 text-slate-600 group-hover:bg-indigo-50 group-hover:text-indigo-600 transition-colors duration-200' />
          </div>
        ))}
      </div>
      <div className='flex flex-col sm:flex-row gap-3'>
        <Link
          to='/attendance'
          className='btn-primary text-center inline-flex items-center justify-center gap-2'
        >
          Chấm công <ArrowRightIcon className='w-4 h-4' />
        </Link>
        <Link to='/request' className='btn-secondary text-center'>
          Gửi đơn nghỉ phép
        </Link>
      </div>
    </div>
  )
}

export default EmployeeDashboard
