import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  format,
  isSameMonth,
  isSameDay,
  addMonths,
  subMonths,
  startOfWeek,
  endOfWeek,
  isToday,
} from 'date-fns'
import { ko } from 'date-fns/locale'
import { supabase } from '@/lib/supabase'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { formatNumber, formatCurrency } from '@/lib/utils'
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  TrendingUp,
  Calendar as CalendarIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface CalendarDashboardProps {
  currentUserData: {
    userId: string
    role: string
  } | null | undefined
}

interface DayStatsData {
  orders: number
  revenue: number
  completed: number
  avgBidAmount: number
  cleaningTypes: Record<string, number>
  jobIds: string[]
}

export function CalendarDashboard({ currentUserData }: CalendarDashboardProps) {
  const [currentMonth, setCurrentMonth] = useState(new Date())
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)

  const isSuper = currentUserData?.role === 'super'

  // 월별 데이터 조회
  const { data: monthlyStats, isLoading } = useQuery({
    queryKey: ['calendar-stats', format(currentMonth, 'yyyy-MM'), currentUserData?.role, currentUserData?.userId],
    queryFn: async () => {
      const monthStart = startOfMonth(currentMonth)
      const monthEnd = endOfMonth(currentMonth)

      let query = supabase
        .from('jobs')
        .select('id, status, price, created_at, cleaning_type')
        .gte('created_at', monthStart.toISOString())
        .lte('created_at', monthEnd.toISOString())

      if (isSuper && currentUserData?.userId) {
        query = query.eq('user_id', currentUserData.userId)
      }

      const { data: jobs, error } = await query

      if (error) throw error

      // 일별 통계 계산
      const dayStatsMap = new Map<string, DayStatsData>()

      jobs?.forEach((job) => {
        const dateKey = format(new Date(job.created_at), 'yyyy-MM-dd')
        const existing = dayStatsMap.get(dateKey) || {
          orders: 0,
          revenue: 0,
          completed: 0,
          avgBidAmount: 0,
          cleaningTypes: {},
          jobIds: [],
        }

        existing.orders++
        existing.jobIds.push(job.id)

        // 청소 타입별 카운트
        const cleaningType = job.cleaning_type || '기타'
        existing.cleaningTypes[cleaningType] = (existing.cleaningTypes[cleaningType] || 0) + 1

        if (job.status === 'completed' || job.status === 'cleaning_completed') {
          existing.completed++
        }

        dayStatsMap.set(dateKey, existing)
      })

      // 낙찰 금액 조회
      const allJobIds = jobs?.map((job) => job.id) || []
      if (allJobIds.length > 0) {
        const { data: acceptedBids } = await supabase
          .from('job_applications')
          .select('job_id, bid_amount')
          .in('job_id', allJobIds)
          .eq('status', 'accepted')

        // 일별 낙찰 금액 및 평균 계산
        const dayBidCounts = new Map<string, number>()

        acceptedBids?.forEach((bid) => {
          const job = jobs?.find((j) => j.id === bid.job_id)
          if (job) {
            const dateKey = format(new Date(job.created_at), 'yyyy-MM-dd')
            const existing = dayStatsMap.get(dateKey)
            if (existing) {
              existing.revenue += bid.bid_amount || 0
              dayBidCounts.set(dateKey, (dayBidCounts.get(dateKey) || 0) + 1)
            }
          }
        })

        // 평균 낙찰가 계산
        dayBidCounts.forEach((count, dateKey) => {
          const existing = dayStatsMap.get(dateKey)
          if (existing && count > 0) {
            existing.avgBidAmount = Math.round(existing.revenue / count)
          }
        })
      }

      // 월 합계 계산
      let totalOrders = 0
      let totalRevenue = 0
      let totalCompleted = 0

      dayStatsMap.forEach((stats) => {
        totalOrders += stats.orders
        totalRevenue += stats.revenue
        totalCompleted += stats.completed
      })

      return {
        dayStats: dayStatsMap,
        totalOrders,
        totalRevenue,
        totalCompleted,
      }
    },
    enabled: currentUserData !== undefined,
  })

  // 달력 날짜 생성
  const calendarStart = startOfWeek(startOfMonth(currentMonth), { locale: ko })
  const calendarEnd = endOfWeek(endOfMonth(currentMonth), { locale: ko })
  const calendarDays = eachDayOfInterval({ start: calendarStart, end: calendarEnd })

  const getDayStats = (date: Date): DayStatsData | null => {
    const dateKey = format(date, 'yyyy-MM-dd')
    return monthlyStats?.dayStats.get(dateKey) || null
  }

  const handlePrevMonth = () => setCurrentMonth(subMonths(currentMonth, 1))
  const handleNextMonth = () => setCurrentMonth(addMonths(currentMonth, 1))
  const handleToday = () => {
    setCurrentMonth(new Date())
    setSelectedDate(new Date())
  }

  const selectedDayStats = selectedDate ? getDayStats(selectedDate) : null

  // 청소 타입 한글 매핑
  const getCleaningTypeLabel = (type: string): string => {
    const labels: Record<string, string> = {
      'move_in': '입주',
      'move_out': '이사',
      'regular': '정기',
      'deep': '특수',
      'office': '사무실',
      'commercial': '상업',
    }
    return labels[type] || type
  }

  return (
    <div className="h-full flex flex-col space-y-6">
      {/* 월 합계 카드 */}
      <div className="grid gap-4 md:grid-cols-3 flex-shrink-0">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">이번 달 총 오더</CardTitle>
            <ClipboardList className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatNumber(monthlyStats?.totalOrders || 0)}건
            </div>
            <p className="text-xs text-muted-foreground">
              {format(currentMonth, 'yyyy년 M월', { locale: ko })}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">이번 달 완료</CardTitle>
            <CalendarIcon className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatNumber(monthlyStats?.totalCompleted || 0)}건
            </div>
            <p className="text-xs text-muted-foreground">
              완료율 {monthlyStats?.totalOrders ? ((monthlyStats.totalCompleted / monthlyStats.totalOrders) * 100).toFixed(1) : 0}%
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">이번 달 매출</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatCurrency(monthlyStats?.totalRevenue || 0)}
            </div>
            <p className="text-xs text-muted-foreground">
              낙찰 금액 기준
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 달력 */}
      <Card className="flex-1 flex flex-col min-h-0">
        <CardHeader className="flex flex-row items-center justify-between flex-shrink-0">
          <CardTitle>
            {format(currentMonth, 'yyyy년 M월', { locale: ko })}
          </CardTitle>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleToday}>
              오늘
            </Button>
            <Button variant="outline" size="icon" onClick={handlePrevMonth}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="icon" onClick={handleNextMonth}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex-1 flex flex-col min-h-0">
          {isLoading ? (
            <div className="flex flex-1 items-center justify-center">
              <p className="text-muted-foreground">로딩중...</p>
            </div>
          ) : (
            <div className="flex flex-col h-full">
              {/* 요일 헤더 */}
              <div className="grid grid-cols-7 gap-1 mb-2 flex-shrink-0">
                {['일', '월', '화', '수', '목', '금', '토'].map((day, index) => (
                  <div
                    key={day}
                    className={cn(
                      'text-center text-sm font-medium py-2',
                      index === 0 && 'text-red-500',
                      index === 6 && 'text-blue-500'
                    )}
                  >
                    {day}
                  </div>
                ))}
              </div>

              {/* 날짜 그리드 */}
              <div className="grid grid-cols-7 gap-1 flex-1">
                {calendarDays.map((day) => {
                  const dayStats = getDayStats(day)
                  const isCurrentMonth = isSameMonth(day, currentMonth)
                  const isSelected = selectedDate && isSameDay(day, selectedDate)
                  const isDayToday = isToday(day)
                  const dayOfWeek = day.getDay()

                  return (
                    <button
                      key={day.toISOString()}
                      onClick={() => setSelectedDate(day)}
                      className={cn(
                        'relative p-2 min-h-[100px] text-left rounded-lg border transition-colors',
                        isCurrentMonth ? 'bg-background' : 'bg-muted/30',
                        isSelected && 'ring-2 ring-primary',
                        isDayToday && 'border-primary',
                        !isCurrentMonth && 'opacity-50',
                        'hover:bg-muted/50'
                      )}
                    >
                      <div className={cn(
                        'text-sm font-medium',
                        dayOfWeek === 0 && 'text-red-500',
                        dayOfWeek === 6 && 'text-blue-500',
                        isDayToday && 'text-primary font-bold'
                      )}>
                        {format(day, 'd')}
                      </div>

                      {dayStats && isCurrentMonth && (
                        <div className="mt-1 space-y-0.5 text-[11px]">
                          {/* 예약 수 */}
                          <div className="text-muted-foreground">
                            예약: <span className="font-semibold text-foreground">{dayStats.orders}건</span>
                          </div>
                          {/* 매출 */}
                          {dayStats.revenue > 0 && (
                            <div className="text-muted-foreground">
                              매출: <span className="font-semibold text-green-600">{formatCurrency(dayStats.revenue)}</span>
                            </div>
                          )}
                          {/* 평균 낙찰가 */}
                          {dayStats.avgBidAmount > 0 && (
                            <div className="text-muted-foreground">
                              평균: <span className="font-semibold text-blue-600">{formatCurrency(dayStats.avgBidAmount)}</span>
                            </div>
                          )}
                          {/* 청소 타입별 (최대 2개만 표시) */}
                          {Object.entries(dayStats.cleaningTypes).slice(0, 2).map(([type, count]) => (
                            <div key={type} className="text-muted-foreground truncate">
                              {getCleaningTypeLabel(type)}: <span className="font-semibold">{count}건</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 선택된 날짜 상세 */}
      {selectedDate && (
        <Card className="flex-shrink-0">
          <CardHeader>
            <CardTitle>
              {format(selectedDate, 'yyyy년 M월 d일 (EEEE)', { locale: ko })} 상세
            </CardTitle>
          </CardHeader>
          <CardContent>
            {selectedDayStats ? (
              <div className="space-y-4">
                {/* 기본 통계 */}
                <div className="grid gap-4 md:grid-cols-4">
                  <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50">
                    <ClipboardList className="h-8 w-8 text-blue-500" />
                    <div>
                      <p className="text-sm text-muted-foreground">예약 수</p>
                      <p className="text-xl font-bold">{formatNumber(selectedDayStats.orders)}건</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50">
                    <TrendingUp className="h-8 w-8 text-green-500" />
                    <div>
                      <p className="text-sm text-muted-foreground">매출</p>
                      <p className="text-xl font-bold">{formatCurrency(selectedDayStats.revenue)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50">
                    <CalendarIcon className="h-8 w-8 text-purple-500" />
                    <div>
                      <p className="text-sm text-muted-foreground">평균 낙찰가</p>
                      <p className="text-xl font-bold">{formatCurrency(selectedDayStats.avgBidAmount)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 p-4 rounded-lg bg-muted/50">
                    <CalendarIcon className="h-8 w-8 text-emerald-500" />
                    <div>
                      <p className="text-sm text-muted-foreground">완료</p>
                      <p className="text-xl font-bold">{formatNumber(selectedDayStats.completed)}건</p>
                    </div>
                  </div>
                </div>

                {/* 청소 타입별 통계 */}
                {Object.keys(selectedDayStats.cleaningTypes).length > 0 && (
                  <div>
                    <h4 className="text-sm font-medium mb-2">청소 타입별</h4>
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(selectedDayStats.cleaningTypes).map(([type, count]) => (
                        <div
                          key={type}
                          className="px-3 py-1.5 rounded-full bg-muted text-sm"
                        >
                          {getCleaningTypeLabel(type)}: <span className="font-semibold">{count}건</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-center text-muted-foreground py-8">
                해당 날짜에 등록된 오더가 없습니다.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
