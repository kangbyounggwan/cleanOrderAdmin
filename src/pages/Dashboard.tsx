import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { BarChart3, CalendarDays } from 'lucide-react'
import { ChartDashboard } from '@/components/dashboard/ChartDashboard'
import { CalendarDashboard } from '@/components/dashboard/CalendarDashboard'

type DashboardViewType = 'chart' | 'calendar'

export function Dashboard() {
  const [view, setView] = useState<DashboardViewType>('chart')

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

  return (
    <div className="space-y-6">
      {/* 헤더: 제목 + 뷰 선택 탭 (한 줄) */}
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold">대시보드</h1>
        <Tabs value={view} onValueChange={(v) => setView(v as DashboardViewType)}>
          <TabsList>
            <TabsTrigger value="chart" className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4" />
              차트
            </TabsTrigger>
            <TabsTrigger value="calendar" className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4" />
              달력
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* 대시보드 컨텐츠 */}
      {view === 'chart' ? (
        <ChartDashboard currentUserData={currentUserData} />
      ) : (
        <CalendarDashboard currentUserData={currentUserData} />
      )}
    </div>
  )
}
