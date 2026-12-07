const formatCurrency = (amount) =>
  typeof amount === 'number' && Number.isFinite(amount)
    ? new Intl.NumberFormat('vi-VN', {
        style: 'currency',
        currency: 'VND',
        maximumFractionDigits: 0,
      }).format(amount)
    : 'Không có dữ liệu'

const getThresholdLabel = (thresholdReached) => {
  if (thresholdReached == null) return 'Không có dữ liệu'
  return thresholdReached ? 'Đạt ngưỡng' : 'Chưa đạt ngưỡng'
}

const PayrollKpiOverview = ({ kpi, config }) => (
  <section aria-labelledby='payroll-kpi-heading' className='space-y-3'>
    <div>
      <h2
        id='payroll-kpi-heading'
        className='text-lg font-semibold text-text-primary'
      >
        Doanh thu tháng và KPI
      </h2>
      <p className='mt-1 text-sm text-text-secondary'>
        Tổng quan bản xem trước dành cho quản lý trong tháng {kpi.payrollMonth}.
      </p>
    </div>
    <div className='grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5'>
      <KpiCard
        label='Doanh thu tháng'
        value={formatCurrency(kpi.monthlyRevenue)}
        note={
          kpi.revenueStatus === 'AVAILABLE'
            ? 'Có dữ liệu xem trước'
            : 'Chưa có dữ liệu doanh thu bắt buộc'
        }
      />
      <KpiCard
        label='Ngưỡng doanh thu'
        value={getThresholdLabel(kpi.thresholdReached)}
        note={formatCurrency(config.kpiBonus.minimumMonthlyRevenue)}
      />
      <KpiCard label='Quỹ KPI' value={formatCurrency(kpi.totalPool)} />
      <KpiCard
        label='Mức chia đều'
        value={formatCurrency(kpi.perEmployeeShare)}
        note='Cho mỗi nhân viên đủ điều kiện'
      />
      <KpiCard
        label='Nhân viên đủ điều kiện'
        value={
          kpi.eligibleEmployeeCount == null
            ? 'Không có dữ liệu'
            : String(kpi.eligibleEmployeeCount)
        }
        note={`Đã xác định: ${kpi.knownEligibleEmployeeCount}`}
      />
    </div>
  </section>
)

const KpiCard = ({ label, value, note }) => (
  <article className='card min-w-0 p-4'>
    <p className='text-xs font-medium text-text-secondary'>{label}</p>
    <p className='mt-2 break-words text-lg font-semibold text-text-primary'>
      {value}
    </p>
    {note && <p className='mt-1 text-xs text-text-secondary'>{note}</p>}
  </article>
)

export default PayrollKpiOverview
