import { Orders } from './Orders'

const COMPLETED_STATUSES = ['completed', 'cleaning_completed']

export function CompletedOrders() {
  return (
    <Orders
      filterStatus={COMPLETED_STATUSES}
      title="완료된 오더"
    />
  )
}
