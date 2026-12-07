import { useEffect, useState } from 'react'
import api from '../api/axios'
import { getUserFacingApiError } from '../utils/uiText'

const today = () => {
  const date = new Date()
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const defaultRates = (employeeType) =>
  employeeType === 'PART_TIME'
    ? { hourly_rate: 23000, probation_hourly_rate: 20000 }
    : { hourly_rate: 25000, probation_hourly_rate: 20000 }

const initialForm = () => ({
  employee_type: 'PART_TIME',
  ...defaultRates('PART_TIME'),
  effective_from: today(),
  effective_to: '',
})

const formatRate = (rate) =>
  `${new Intl.NumberFormat('vi-VN').format(Number(rate))} ₫/giờ`

const formatDate = (date) => {
  if (!date) return 'Không thời hạn'
  const [year, month, day] = date.split('-')
  return `${day}/${month}/${year}`
}

const sortConfigs = (configs) =>
  [...configs].sort(
    (left, right) =>
      left.employee_type.localeCompare(right.employee_type) ||
      right.effective_from.localeCompare(left.effective_from),
  )

const SalaryConfigs = () => {
  const [configs, setConfigs] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [success, setSuccess] = useState('')
  const [form, setForm] = useState(initialForm)
  const [editingId, setEditingId] = useState(null)
  const [endingId, setEndingId] = useState(null)
  const [endingDate, setEndingDate] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    api.get('/salary-configs')
      .then((response) => {
        const data = response?.data?.data
        if (!Array.isArray(data)) {
          throw new Error('Dữ liệu cấu hình lương không hợp lệ.')
        }
        if (active) {
          setConfigs(sortConfigs(data))
          setLoadError('')
        }
      })
      .catch((error) => {
        if (active) {
          setLoadError(
            getUserFacingApiError(
              error,
              'Không thể tải cấu hình lương. Vui lòng thử lại.',
            ),
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const updateForm = (event) => {
    const { name, value } = event.target
    setForm((current) => ({
      ...current,
      ...(name === 'employee_type' ? defaultRates(value) : {}),
      [name]: value,
    }))
  }

  const startEditing = (config) => {
    setEditingId(config.config_id)
    setEndingId(null)
    setForm({
      employee_type: config.employee_type,
      hourly_rate: config.hourly_rate,
      probation_hourly_rate: config.probation_hourly_rate,
      effective_from: config.effective_from,
      effective_to: config.effective_to ?? '',
    })
    setSuccess('')
    setSaveError('')
  }

  const cancelEditing = () => {
    setEditingId(null)
    setForm(initialForm())
    setSaveError('')
  }

  const handleSave = async (event) => {
    event.preventDefault()
    setSaving(true)
    setSaveError('')
    setSuccess('')
    const payload = {
      ...form,
      hourly_rate: Number(form.hourly_rate),
      probation_hourly_rate: Number(form.probation_hourly_rate),
      effective_to: form.effective_to || null,
    }

    try {
      const response = editingId
        ? await api.put(`/salary-configs/${editingId}`, payload)
        : await api.post('/salary-configs', payload)
      const config = response?.data?.data
      if (!config || !Number.isInteger(Number(config.config_id))) {
        throw new Error('Phản hồi cấu hình lương không hợp lệ.')
      }
      setConfigs((current) =>
        sortConfigs([
          ...current.filter(
            (item) => Number(item.config_id) !== Number(config.config_id),
          ),
          config,
        ]),
      )
      setSuccess(
        editingId
          ? 'Đã cập nhật cấu hình lương.'
          : 'Đã thêm cấu hình lương mới.',
      )
      setEditingId(null)
      setForm(initialForm())
    } catch (error) {
      setSaveError(
        getUserFacingApiError(
          error,
          'Không thể lưu cấu hình lương. Vui lòng kiểm tra thông tin và thử lại.',
        ),
      )
    } finally {
      setSaving(false)
    }
  }

  const handleEndPeriod = async (config) => {
    setSaving(true)
    setSaveError('')
    setSuccess('')
    try {
      const response = await api.patch(
        `/salary-configs/${config.config_id}/effective-period`,
        { effective_to: endingDate || null },
      )
      const updatedConfig = response?.data?.data
      if (!updatedConfig) {
        throw new Error('Phản hồi kỳ hiệu lực không hợp lệ.')
      }
      setConfigs((current) =>
        sortConfigs(
          current.map((item) =>
            Number(item.config_id) === Number(updatedConfig.config_id)
              ? updatedConfig
              : item,
          ),
        ),
      )
      setEndingId(null)
      setEndingDate('')
      setSuccess('Đã cập nhật thời gian hiệu lực.')
    } catch (error) {
      setSaveError(
        getUserFacingApiError(
          error,
          'Không thể cập nhật thời gian hiệu lực. Vui lòng thử lại.',
        ),
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className='animate-fade-in space-y-6'>
      <header className='page-header'>
        <h1 className='page-title'>Cấu hình lương</h1>
        <p className='page-subtitle'>
          Quản lý mức lương theo giờ và thời gian áp dụng cho từng loại nhân viên.
          Lương thử việc áp dụng trong tháng đầu tiên.
        </p>
      </header>

      {success && (
        <p role='status' className='rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800'>
          {success}
        </p>
      )}
      {saveError && (
        <p role='alert' className='rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700'>
          {saveError}
        </p>
      )}
      {loadError && (
        <p role='alert' className='rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700'>
          {loadError}
        </p>
      )}

      <section className='card p-4 sm:p-6'>
        <h2 className='text-lg font-semibold text-text-primary'>
          {editingId ? 'Chỉnh sửa cấu hình sắp có hiệu lực' : 'Thêm cấu hình lương'}
        </h2>
        <p className='mt-1 text-sm text-text-secondary'>
          Mức tham khảo: bán thời gian 23.000 ₫/giờ, toàn thời gian 25.000 ₫/giờ;
          thử việc 20.000 ₫/giờ.
        </p>
        <form className='mt-5 grid gap-4 sm:grid-cols-2' onSubmit={handleSave}>
          <label className='flex flex-col gap-2 text-sm font-medium'>
            Loại nhân viên
            <select
              name='employee_type'
              aria-label='Loại nhân viên'
              value={form.employee_type}
              onChange={updateForm}
              required
            >
              <option value='PART_TIME'>Bán thời gian</option>
              <option value='FULL_TIME'>Toàn thời gian</option>
            </select>
          </label>
          <label className='flex flex-col gap-2 text-sm font-medium'>
            Lương chính thức (₫/giờ)
            <input
              name='hourly_rate'
              aria-label='Lương chính thức (₫/giờ)'
              type='number'
              min='0'
              step='0.01'
              value={form.hourly_rate}
              onChange={updateForm}
              required
            />
          </label>
          <label className='flex flex-col gap-2 text-sm font-medium'>
            Lương thử việc (₫/giờ)
            <input
              name='probation_hourly_rate'
              aria-label='Lương thử việc (₫/giờ)'
              type='number'
              min='0'
              step='0.01'
              value={form.probation_hourly_rate}
              onChange={updateForm}
              required
            />
          </label>
          <label className='flex flex-col gap-2 text-sm font-medium'>
            Có hiệu lực từ
            <input
              name='effective_from'
              aria-label='Có hiệu lực từ'
              type='date'
              value={form.effective_from}
              onChange={updateForm}
              required
            />
          </label>
          <label className='flex flex-col gap-2 text-sm font-medium sm:col-span-2'>
            Có hiệu lực đến (để trống nếu chưa xác định)
            <input
              name='effective_to'
              aria-label='Có hiệu lực đến'
              type='date'
              min={form.effective_from}
              value={form.effective_to}
              onChange={updateForm}
            />
          </label>
          <div className='flex flex-wrap gap-3 sm:col-span-2'>
            <button type='submit' className='btn-primary' disabled={saving}>
              {saving
                ? 'Đang lưu…'
                : editingId
                  ? 'Lưu thay đổi'
                  : 'Thêm cấu hình'}
            </button>
            {editingId && (
              <button
                type='button'
                className='btn-secondary'
                onClick={cancelEditing}
                disabled={saving}
              >
                Hủy chỉnh sửa
              </button>
            )}
          </div>
        </form>
      </section>

      <section className='card overflow-hidden'>
        <div className='border-b border-border px-4 py-4 sm:px-6'>
          <h2 className='font-semibold text-text-primary'>Lịch sử cấu hình</h2>
          <p className='mt-1 text-sm text-text-secondary'>
            Các mức lương cũ được lưu lại; cấu hình mới không ghi đè lịch sử.
          </p>
        </div>
        {loading ? (
          <p role='status' className='px-5 py-10 text-center text-sm text-text-secondary'>
            Đang tải cấu hình lương…
          </p>
        ) : loadError ? (
          <p className='px-5 py-10 text-center text-sm text-text-secondary'>
            Chưa thể hiển thị danh sách cấu hình.
          </p>
        ) : configs.length === 0 ? (
          <p className='px-5 py-10 text-center text-sm text-text-secondary'>
            Chưa có cấu hình lương nào.
          </p>
        ) : (
          <div className='overflow-x-auto'>
            <table className='table-modern min-w-[850px]'>
              <thead>
                <tr>
                  <th>Loại nhân viên</th>
                  <th>Lương chính thức</th>
                  <th>Lương thử việc</th>
                  <th>Thời gian hiệu lực</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {configs.map((config) => {
                  const isFuture = config.effective_from > today()
                  const canAdjustPeriod =
                    config.effective_to === null || config.effective_to >= today()
                  return (
                    <tr key={config.config_id}>
                      <td className='font-medium text-text-primary'>
                        {config.employee_type === 'PART_TIME'
                          ? 'Bán thời gian'
                          : 'Toàn thời gian'}
                      </td>
                      <td className='whitespace-nowrap text-text-secondary'>
                        {formatRate(config.hourly_rate)}
                      </td>
                      <td className='whitespace-nowrap text-text-secondary'>
                        {formatRate(config.probation_hourly_rate)}
                      </td>
                      <td className='whitespace-nowrap text-text-secondary'>
                        {formatDate(config.effective_from)} – {formatDate(config.effective_to)}
                      </td>
                      <td>
                        <div className='flex flex-wrap gap-2'>
                          {isFuture && (
                            <button
                              type='button'
                              className='btn-secondary px-3 py-1.5'
                              onClick={() => startEditing(config)}
                            >
                              Chỉnh sửa
                            </button>
                          )}
                          {canAdjustPeriod && (
                            <button
                              type='button'
                              className='btn-secondary px-3 py-1.5'
                              onClick={() => {
                                setEndingId(config.config_id)
                                setEndingDate(config.effective_to ?? '')
                                setSaveError('')
                              }}
                            >
                              Điều chỉnh thời hạn
                            </button>
                          )}
                        </div>
                        {Number(endingId) === Number(config.config_id) && (
                          <div className='mt-3 flex flex-wrap items-end gap-2'>
                            <label className='flex flex-col gap-1 text-xs text-text-secondary'>
                              Ngày kết thúc
                              <input
                                aria-label={`Ngày kết thúc ${config.employee_type}`}
                                type='date'
                                min={config.effective_from}
                                value={endingDate}
                                onChange={(event) => setEndingDate(event.target.value)}
                                disabled={saving}
                              />
                            </label>
                            <button
                              type='button'
                              className='btn-primary px-3 py-1.5'
                              onClick={() => handleEndPeriod(config)}
                              disabled={saving}
                            >
                              Lưu thời hạn
                            </button>
                            <button
                              type='button'
                              className='btn-secondary px-3 py-1.5'
                              onClick={() => setEndingId(null)}
                              disabled={saving}
                            >
                              Hủy
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

export default SalaryConfigs
