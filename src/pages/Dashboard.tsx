import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  startOfDay,
  endOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  format,
  subDays,
  subWeeks,
  subMonths,
} from 'date-fns'
import { ko } from 'date-fns/locale'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts'
import { supabase } from '@/lib/supabase'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { formatNumber, formatCurrency } from '@/lib/utils'
import {
  ClipboardList,
  Clock,
  CheckCircle2,
  TrendingUp,
  Calendar,
} from 'lucide-react'

type PeriodType = 'daily' | 'weekly' | 'monthly'

const STATUS_COLORS: Record<string, string> = {
  registered: '#3b82f6',
  bid_started: '#f59e0b',
  bid_completed: '#8b5cf6',
  cleaning_started: '#06b6d4',
  cleaning_completed: '#22c55e',
  completed: '#10b981',
  in_progress: '#f97316',
  bid_suspended: '#ef4444',
}

const STATUS_LABELS: Record<string, string> = {
  registered: '등록됨',
  bid_started: '입찰중',
  bid_completed: '입찰완료',
  cleaning_started: '청소시작',
  cleaning_completed: '청소완료',
  completed: '완료',
  in_progress: '진행중',
  bid_suspended: '입찰중단',
}

// 기간 선택 탭은 차트용으로만 사용

function getDateRange(period: PeriodType, offset: number = 0) {
  const now = new Date()

  switch (period) {
    case 'daily':
      // 일별: 최근 7일을 각각 하루씩 (offset 0 = 오늘, offset 1 = 어제, ...)
      const targetDay = subDays(now, offset)
      return {
        start: startOfDay(targetDay),
        end: endOfDay(targetDay),
        label: format(targetDay, 'M.d (EEE)', { locale: ko }),
      }
    case 'weekly':
      const weekStart = subWeeks(startOfWeek(now, { locale: ko }), offset)
      return {
        start: weekStart,
        end: endOfWeek(weekStart, { locale: ko }),
        label: `${format(weekStart, 'M월 d일', { locale: ko })} ~ ${format(endOfWeek(weekStart, { locale: ko }), 'M월 d일', { locale: ko })}`,
      }
    case 'monthly':
      const monthStart = subMonths(startOfMonth(now), offset)
      return {
        start: monthStart,
        end: endOfMonth(monthStart),
        label: format(monthStart, 'yyyy년 M월', { locale: ko }),
      }
  }
}

export function Dashboard() {
  const [period, setPeriod] = useState<PeriodType>('daily')

  // 현재 사용자 정보 및 역할 확인
  const { data: currentUserData } = useQuery({
    queryKey: ['current-user-data'],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return null

      const { data: roleData } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .single()

      return {
        userId: user.id,
        role: roleData?.role || 'user'
      }
    },
  })

  const isAdmin = currentUserData?.role === 'admin'
  const isSuper = currentUserData?.role === 'super'

  // 현재 기간 데이터 조회 (차트용)
  const { data: currentStats, isLoading } = useQuery({
    queryKey: ['dashboard-stats', period, currentUserData?.role, currentUserData?.userId],
    queryFn: async () => {
      // 월별은 6개, 일별/주별은 7개
      const rangeCount = period === 'monthly' ? 6 : 7
      const ranges = Array.from({ length: rangeCount }, (_, i) => getDateRange(period, i))

      const results = await Promise.all(
        ranges.map(async (range) => {
          let query = supabase
            .from('jobs')
            .select('id, status, price, created_at')
            .gte('created_at', range.start.toISOString())
            .lte('created_at', range.end.toISOString())

          // super는 본인이 등록한 오더만 조회
          if (isSuper && currentUserData?.userId) {
            query = query.eq('user_id', currentUserData.userId)
          }

          const { data: jobs, error } = await query

          if (error) throw error

          // 해당 기간 jobs의 id 목록
          const jobIds = jobs?.map((job) => job.id) || []

          // 낙찰된 입찰 금액 조회 (status === 'accepted')
          let totalRevenue = 0
          if (jobIds.length > 0) {
            const { data: acceptedBids, error: bidsError } = await supabase
              .from('job_applications')
              .select('bid_amount')
              .in('job_id', jobIds)
              .eq('status', 'accepted')

            if (!bidsError && acceptedBids) {
              totalRevenue = acceptedBids.reduce((sum, app) => sum + (app.bid_amount || 0), 0)
            }
          }

          const statusCounts: Record<string, number> = {}
          let completedCount = 0
          let inProgressCount = 0

          jobs?.forEach((job) => {
            const status = job.status || 'registered'
            statusCounts[status] = (statusCounts[status] || 0) + 1

            if (status === 'completed' || status === 'cleaning_completed') {
              completedCount++
            }

            if (['in_progress', 'cleaning_started', 'bid_started', 'bid_completed'].includes(status)) {
              inProgressCount++
            }
          })

          return {
            label: range.label,
            total: jobs?.length || 0,
            completed: completedCount,
            inProgress: inProgressCount,
            revenue: totalRevenue,
            statusCounts,
          }
        })
      )

      return results.reverse()
    },
  })

  // 카드 통계 - 탭에 따라 다른 기간, admin: 전체 오더, super: 본인 오더
  const { data: periodStats } = useQuery({
    queryKey: ['period-stats', currentUserData?.role, currentUserData?.userId, period],
    queryFn: async () => {
      const now = new Date()
      let startDate: Date
      let endDate: Date = now
      let label: string

      // 탭에 따라 기간 설정
      if (period === 'daily') {
        // 일별: 최근 7일
        startDate = subDays(now, 7)
        label = '최근 7일'
      } else if (period === 'weekly') {
        // 주별: 최근 7주
        startDate = subWeeks(now, 7)
        label = '최근 7주'
      } else {
        // 월별: 최근 6개월
        startDate = subMonths(now, 6)
        label = '최근 6개월'
      }

      let query = supabase
        .from('jobs')
        .select('id, status, price, created_at')
        .gte('created_at', startDate.toISOString())
        .lte('created_at', endDate.toISOString())

      // super는 본인이 등록한 오더만 조회
      if (isSuper && currentUserData?.userId) {
        query = query.eq('user_id', currentUserData.userId)
      }

      const { data: jobs, error } = await query

      if (error) throw error

      // 해당 기간 jobs의 id 목록
      const jobIds = jobs?.map((job) => job.id) || []

      // 낙찰된 입찰 금액 조회 (status === 'accepted')
      let periodRevenue = 0
      if (jobIds.length > 0) {
        const { data: acceptedBids, error: bidsError } = await supabase
          .from('job_applications')
          .select('bid_amount')
          .in('job_id', jobIds)
          .eq('status', 'accepted')

        if (!bidsError && acceptedBids) {
          periodRevenue = acceptedBids.reduce((sum, app) => sum + (app.bid_amount || 0), 0)
        }
      }

      let totalOrders = 0
      let completedCount = 0
      let inProgressCount = 0

      jobs?.forEach((job) => {
        totalOrders++
        const status = job.status || 'registered'

        if (status === 'completed' || status === 'cleaning_completed') {
          completedCount++
        }

        if (['in_progress', 'cleaning_started', 'bid_started', 'bid_completed'].includes(status)) {
          inProgressCount++
        }
      })

      return {
        total: totalOrders,
        completed: completedCount,
        inProgress: inProgressCount,
        revenue: periodRevenue,
        label,
      }
    },
    enabled: currentUserData !== undefined,
  })

  // 전체 오더 상태별 통계 (탭 기간 및 역할에 따라 필터링)
  const { data: overallStats } = useQuery({
    queryKey: ['overall-stats', period, currentUserData?.role, currentUserData?.userId],
    queryFn: async () => {
      const now = new Date()
      let startDate: Date

      // 탭에 따라 기간 설정
      if (period === 'daily') {
        startDate = subDays(now, 7)
      } else if (period === 'weekly') {
        startDate = subWeeks(now, 7)
      } else {
        startDate = subMonths(now, 6)
      }

      let query = supabase
        .from('jobs')
        .select('id, status, price, created_at')
        .gte('created_at', startDate.toISOString())
        .lte('created_at', now.toISOString())

      // super는 본인이 등록한 오더만 조회
      if (isSuper && currentUserData?.userId) {
        query = query.eq('user_id', currentUserData.userId)
      }

      const { data: jobs, error } = await query

      if (error) throw error

      // 해당 기간 jobs의 id 목록
      const jobIds = jobs?.map((job) => job.id) || []

      // 낙찰된 입찰 금액 조회 (status === 'accepted')
      let totalRevenue = 0
      if (jobIds.length > 0) {
        const { data: acceptedBids, error: bidsError } = await supabase
          .from('job_applications')
          .select('bid_amount')
          .in('job_id', jobIds)
          .eq('status', 'accepted')

        if (!bidsError && acceptedBids) {
          totalRevenue = acceptedBids.reduce((sum, app) => sum + (app.bid_amount || 0), 0)
        }
      }

      const statusCounts: Record<string, number> = {}
      let totalOrders = 0

      jobs?.forEach((job) => {
        totalOrders++
        const status = job.status || 'registered'
        statusCounts[status] = (statusCounts[status] || 0) + 1
      })

      return {
        totalOrders,
        statusCounts,
        totalRevenue,
      }
    },
    enabled: currentUserData !== undefined,
  })

  const pieChartData = overallStats
    ? Object.entries(overallStats.statusCounts).map(([status, count]) => ({
        name: STATUS_LABELS[status] || status,
        value: count,
        color: STATUS_COLORS[status] || '#94a3b8',
      }))
    : []

  return (
    <div className="space-y-6">
      {/* 헤더: 제목 + 기간 선택 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <h1 className="text-3xl font-bold">대시보드</h1>
          <Tabs value={period} onValueChange={(v) => setPeriod(v as PeriodType)}>
            <TabsList>
              <TabsTrigger value="daily">일별</TabsTrigger>
              <TabsTrigger value="weekly">주별</TabsTrigger>
              <TabsTrigger value="monthly">월별</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <Badge variant="outline" className="text-sm">
          <Calendar className="mr-1 h-4 w-4" />
          {format(new Date(), 'yyyy년 M월 d일 (EEEE)', { locale: ko })}
        </Badge>
      </div>

      {/* 요약 카드 - admin: 전체 오더, super: 내 오더 (최근 6개월 기준) */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {isAdmin ? '전체 등록된 오더' : '내 등록 오더'}
            </CardTitle>
            <ClipboardList className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatNumber(periodStats?.total || 0)}건
            </div>
            <p className="text-xs text-muted-foreground">
              {periodStats?.label} 기준
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {isAdmin ? '전체 진행중 오더' : '내 진행중 오더'}
            </CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatNumber(periodStats?.inProgress || 0)}건
            </div>
            <p className="text-xs text-muted-foreground">
              {periodStats?.label} 기준
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {isAdmin ? '전체 완료된 오더' : '내 완료된 오더'}
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatNumber(periodStats?.completed || 0)}건
            </div>
            <p className="text-xs text-muted-foreground">
              {periodStats?.label} 기준
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {isAdmin ? '전체 매출' : '내 매출'}
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatCurrency(periodStats?.revenue || 0)}
            </div>
            <p className="text-xs text-muted-foreground">
              {periodStats?.label} 기준
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 기간별 통계 차트 */}
      <Card>
        <CardHeader>
          <CardTitle>기간별 오더 현황</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex h-[300px] items-center justify-center">
              <p className="text-muted-foreground">로딩중...</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={currentStats}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip
                  formatter={(value: number, name: string) => {
                    if (name === 'revenue') return formatCurrency(value)
                    return `${value}건`
                  }}
                  labelFormatter={(label) => `기간: ${label}`}
                />
                <Bar
                  dataKey="total"
                  name="전체"
                  fill="#3b82f6"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="completed"
                  name="완료"
                  fill="#22c55e"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="inProgress"
                  name="진행중"
                  fill="#f59e0b"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* 상태별 분포 */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>오더 상태별 분포</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie
                  data={pieChartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={100}
                  paddingAngle={2}
                  dataKey="value"
                  label={({ name, percent }) =>
                    `${name} ${(percent * 100).toFixed(0)}%`
                  }
                  labelLine={false}
                >
                  {pieChartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip formatter={(value: number) => `${value}건`} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>상태별 오더 수</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {overallStats &&
                Object.entries(overallStats.statusCounts)
                  .sort((a, b) => b[1] - a[1])
                  .map(([status, count]) => (
                    <div
                      key={status}
                      className="flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className="h-3 w-3 rounded-full"
                          style={{
                            backgroundColor: STATUS_COLORS[status] || '#94a3b8',
                          }}
                        />
                        <span className="text-sm">
                          {STATUS_LABELS[status] || status}
                        </span>
                      </div>
                      <span className="font-medium">{formatNumber(count)}건</span>
                    </div>
                  ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
