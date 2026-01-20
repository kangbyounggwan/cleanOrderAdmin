import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format, startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns'
import { ko } from 'date-fns/locale'
import { supabase } from '@/lib/supabase'
import { useAuth, UserRole } from '@/contexts/AuthContext'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { Search, Users, Shield, ShieldCheck, User, Loader2, Eye, Calendar, ClipboardList, MapPin, Banknote, Clock, CheckCircle2, TrendingUp, UserPlus, Check, X } from 'lucide-react'

interface UserWithRole {
  id: string
  email: string
  name: string | null
  display_name: string | null
  phone: string | null
  user_type: string | null
  created_at: string
  role: UserRole
}

const roleOptions: { value: UserRole; label: string; description: string }[] = [
  { value: 'admin', label: '관리자', description: 'CS 및 전체 현황 관리' },
  { value: 'super', label: '중간관리자', description: '카톡관리자, 오더 대행업자' },
  { value: 'cleaner', label: '청소부', description: '청소 서비스 제공자' },
  { value: 'user', label: '일반유저', description: '일반 사용자' },
]

interface UserJob {
  id: string
  title: string
  location: string
  date: string
  price: number
  status: string
  created_at: string
}

interface RoleUpgradeRequest {
  id: string
  user_id: string
  from_role: string      // 현재 역할 (DB 컬럼명: from_role)
  to_role: string        // 요청 역할 (DB 컬럼명: to_role)
  reason: string | null
  status: 'pending' | 'approved' | 'rejected'
  created_at: string
  user_email?: string
  user_name?: string
}

const getRoleBadge = (role: UserRole) => {
  switch (role) {
    case 'admin':
      return <Badge className="bg-primary"><ShieldCheck className="h-3 w-3 mr-1" />관리자</Badge>
    case 'super':
      return <Badge className="bg-blue-500"><Shield className="h-3 w-3 mr-1" />중간관리자</Badge>
    case 'cleaner':
      return <Badge variant="secondary">청소부</Badge>
    default:
      return <Badge variant="outline"><User className="h-3 w-3 mr-1" />일반유저</Badge>
  }
}

const getStatusBadge = (status: string) => {
  switch (status) {
    case 'registered':
      return <Badge variant="outline">등록</Badge>
    case 'bid_started':
      return <Badge className="bg-blue-500">입찰중</Badge>
    case 'bid_completed':
      return <Badge className="bg-green-500">낙찰</Badge>
    case 'cleaning_started':
      return <Badge className="bg-yellow-500">청소중</Badge>
    case 'cleaning_completed':
    case 'completed':
      return <Badge className="bg-primary">완료</Badge>
    default:
      return <Badge variant="secondary">{status}</Badge>
  }
}

const formatPrice = (price: number): string => {
  return new Intl.NumberFormat('ko-KR').format(price) + '원'
}

export function UserManagement() {
  const { role: currentUserRole, user: currentUser } = useAuth()
  const queryClient = useQueryClient()
  const [searchTerm, setSearchTerm] = useState('')
  const [roleFilter, setRoleFilter] = useState<string>('all')
  const [selectedUser, setSelectedUser] = useState<UserWithRole | null>(null)
  const [newRole, setNewRole] = useState<UserRole>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)

  // 상세 조회 관련 상태
  const [detailUser, setDetailUser] = useState<UserWithRole | null>(null)
  const [isDetailOpen, setIsDetailOpen] = useState(false)
  const [detailTab, setDetailTab] = useState<'daily' | 'weekly' | 'monthly'>('daily')

  // 메인 탭 (사용자 목록 / 등업 요청)
  const [mainTab, setMainTab] = useState<'users' | 'requests'>('users')

  // admin만 사용자 관리 가능
  const isAdmin = currentUserRole === 'admin'

  const { data: users, isLoading } = useQuery({
    queryKey: ['users', searchTerm, roleFilter],
    queryFn: async () => {
      // 1. profiles 조회
      let profilesQuery = supabase
        .from('profiles')
        .select('id, email, name, display_name, phone, user_type, created_at')
        .order('created_at', { ascending: false })

      if (searchTerm) {
        profilesQuery = profilesQuery.or(`name.ilike.%${searchTerm}%,display_name.ilike.%${searchTerm}%,phone.ilike.%${searchTerm}%,email.ilike.%${searchTerm}%`)
      }

      const { data: profiles, error: profilesError } = await profilesQuery

      if (profilesError) throw profilesError

      // 2. user_roles 조회
      const { data: userRoles, error: rolesError } = await supabase
        .from('user_roles')
        .select('user_id, role')

      if (rolesError) throw rolesError

      const rolesMap = new Map(userRoles?.map(r => [r.user_id, r.role]) || [])

      // 3. 데이터 결합
      const usersWithRoles: UserWithRole[] = (profiles || []).map(profile => ({
        id: profile.id,
        email: profile.email,
        name: profile.name,
        display_name: profile.display_name,
        phone: profile.phone,
        user_type: profile.user_type,
        created_at: profile.created_at,
        role: (rolesMap.get(profile.id) as UserRole) || 'user',
      }))

      // 역할 필터링
      if (roleFilter !== 'all') {
        return usersWithRoles.filter(u => u.role === roleFilter)
      }

      return usersWithRoles
    },
    enabled: isAdmin,
  })

  // 등업 요청 목록 조회 (admin 전용)
  const { data: upgradeRequests, isLoading: requestsLoading } = useQuery({
    queryKey: ['upgrade-requests'],
    queryFn: async () => {
      // 요청 목록 조회
      const { data: requests, error: requestsError } = await supabase
        .from('role_upgrade_requests')
        .select('*')
        .eq('status', 'pending')
        .order('created_at', { ascending: false })

      if (requestsError) throw requestsError

      if (!requests || requests.length === 0) return []

      // 요청자 정보 조회
      const userIds = requests.map(r => r.user_id)
      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('id, email, name, display_name')
        .in('id', userIds)

      if (profilesError) throw profilesError

      const profilesMap = new Map(profiles?.map(p => [p.id, p]) || [])

      return requests.map(r => ({
        ...r,
        user_email: profilesMap.get(r.user_id)?.email || '-',
        user_name: profilesMap.get(r.user_id)?.name || profilesMap.get(r.user_id)?.display_name || '-',
      })) as RoleUpgradeRequest[]
    },
    enabled: isAdmin,
  })

  // 등업 요청 승인 mutation
  const approveRequestMutation = useMutation({
    mutationFn: async (request: RoleUpgradeRequest) => {
      // 1. user_roles 테이블 업데이트
      const { data: existingRole } = await supabase
        .from('user_roles')
        .select('id')
        .eq('user_id', request.user_id)
        .single()

      if (existingRole) {
        const { error: roleError } = await supabase
          .from('user_roles')
          .update({ role: request.to_role })
          .eq('user_id', request.user_id)
        if (roleError) throw roleError
      } else {
        const { error: roleError } = await supabase
          .from('user_roles')
          .insert({ user_id: request.user_id, role: request.to_role })
        if (roleError) throw roleError
      }

      // 2. 요청 상태 업데이트
      const { error: requestError } = await supabase
        .from('role_upgrade_requests')
        .update({
          status: 'approved',
          reviewed_by: currentUser?.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', request.id)

      if (requestError) throw requestError
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['upgrade-requests'] })
      queryClient.invalidateQueries({ queryKey: ['users'] })
      toast.success('등업 요청이 승인되었습니다.')
    },
    onError: (error) => {
      toast.error('승인 실패: ' + (error as Error).message)
    },
  })

  // 등업 요청 거절 mutation
  const rejectRequestMutation = useMutation({
    mutationFn: async (requestId: string) => {
      const { error } = await supabase
        .from('role_upgrade_requests')
        .update({
          status: 'rejected',
          reviewed_by: currentUser?.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', requestId)

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['upgrade-requests'] })
      toast.success('등업 요청이 거절되었습니다.')
    },
    onError: (error) => {
      toast.error('거절 실패: ' + (error as Error).message)
    },
  })

  // 사용자 오더 조회 (상세 모달용)
  const { data: userJobsData, isLoading: jobsLoading } = useQuery({
    queryKey: ['user-jobs', detailUser?.id, detailTab],
    queryFn: async () => {
      if (!detailUser?.id) return { jobs: [], totalRevenue: 0 }

      const now = new Date()
      let startDate: Date
      let endDate: Date = now

      if (detailTab === 'daily') {
        // 금일
        startDate = startOfDay(now)
        endDate = endOfDay(now)
      } else if (detailTab === 'weekly') {
        // 이번 주
        startDate = startOfWeek(now, { weekStartsOn: 1 })
        endDate = endOfWeek(now, { weekStartsOn: 1 })
      } else {
        // 이번 달
        startDate = startOfMonth(now)
        endDate = endOfMonth(now)
      }

      const { data, error } = await supabase
        .from('jobs')
        .select('id, title, location, date, price, status, created_at')
        .eq('user_id', detailUser.id)
        .gte('created_at', startDate.toISOString())
        .lte('created_at', endDate.toISOString())
        .order('created_at', { ascending: false })

      if (error) throw error

      const jobs = data as UserJob[]

      // 해당 기간 jobs의 id 목록
      const jobIds = jobs.map((job) => job.id)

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

      return { jobs, totalRevenue }
    },
    enabled: !!detailUser?.id && isDetailOpen,
  })

  const userJobs = userJobsData?.jobs || []

  // 기간별 통계 계산
  const jobStats = {
    totalCount: userJobs.length,
    totalPrice: userJobsData?.totalRevenue || 0,
    completedCount: userJobs.filter(job => job.status === 'completed' || job.status === 'cleaning_completed').length,
    inProgressCount: userJobs.filter(job => ['in_progress', 'cleaning_started', 'bid_started', 'bid_completed'].includes(job.status)).length,
  }

  const periodLabels = {
    daily: '금일',
    weekly: '금주',
    monthly: '금월',
  }

  const handleOpenDetail = (user: UserWithRole) => {
    setDetailUser(user)
    setDetailTab('daily')
    setIsDetailOpen(true)
  }

  const updateRoleMutation = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: UserRole }) => {
      // 먼저 기존 역할이 있는지 확인
      const { data: existing } = await supabase
        .from('user_roles')
        .select('id')
        .eq('user_id', userId)
        .single()

      if (existing) {
        // 기존 데이터 업데이트
        const { error } = await supabase
          .from('user_roles')
          .update({ role })
          .eq('user_id', userId)

        if (error) throw error
      } else {
        // 새로 삽입
        const { error } = await supabase
          .from('user_roles')
          .insert({ user_id: userId, role })

        if (error) throw error
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] })
      toast.success('역할이 변경되었습니다')
      setIsDialogOpen(false)
      setSelectedUser(null)
      setNewRole(null)
    },
    onError: (error) => {
      toast.error('역할 변경 실패: ' + (error as Error).message)
    },
  })

  const handleRoleChange = (user: UserWithRole, role: UserRole) => {
    setSelectedUser(user)
    setNewRole(role)
    setIsDialogOpen(true)
  }

  const confirmRoleChange = () => {
    if (selectedUser && newRole) {
      updateRoleMutation.mutate({ userId: selectedUser.id, role: newRole })
    }
  }

  if (!isAdmin) {
    return (
      <div className="flex items-center justify-center h-full">
        <Card className="max-w-md">
          <CardContent className="pt-6 text-center">
            <Shield className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h2 className="text-xl font-bold mb-2">접근 권한 없음</h2>
            <p className="text-muted-foreground">
              사용자 관리는 admin 권한이 필요합니다.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">사용자 관리</h1>
        <p className="text-muted-foreground">사용자 역할을 관리하고 권한을 설정합니다.</p>
      </div>

      {/* 메인 탭 */}
      <Tabs value={mainTab} onValueChange={(v) => setMainTab(v as 'users' | 'requests')}>
        <TabsList>
          <TabsTrigger value="users" className="gap-2">
            <Users className="h-4 w-4" />
            사용자 목록
          </TabsTrigger>
          <TabsTrigger value="requests" className="gap-2">
            <UserPlus className="h-4 w-4" />
            등업 요청
            {upgradeRequests && upgradeRequests.length > 0 && (
              <Badge variant="destructive" className="ml-1 h-5 w-5 p-0 flex items-center justify-center text-xs">
                {upgradeRequests.length}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        {/* 사용자 목록 탭 */}
        <TabsContent value="users" className="space-y-6 mt-6">
          {/* 통계 카드 */}
          <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">전체 사용자</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{users?.length || 0}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">관리자</CardTitle>
            <ShieldCheck className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {users?.filter(u => u.role === 'admin').length || 0}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">중간관리자</CardTitle>
            <Shield className="h-4 w-4 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {users?.filter(u => u.role === 'super').length || 0}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">청소부</CardTitle>
            <User className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {users?.filter(u => u.role === 'cleaner').length || 0}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 필터 및 검색 */}
      <Card>
        <CardHeader>
          <CardTitle>사용자 목록</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-4 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="이름, 이메일, 전화번호로 검색..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="역할 필터" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">전체</SelectItem>
                <SelectItem value="admin">관리자</SelectItem>
                <SelectItem value="super">중간관리자</SelectItem>
                <SelectItem value="cleaner">청소부</SelectItem>
                <SelectItem value="user">일반유저</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>이름</TableHead>
                  <TableHead>이메일</TableHead>
                  <TableHead>전화번호</TableHead>
                  <TableHead>유형</TableHead>
                  <TableHead>현재 역할</TableHead>
                  <TableHead>가입일</TableHead>
                  <TableHead>역할 변경</TableHead>
                  <TableHead className="text-center">조회</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users?.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell className="font-medium">{user.name || '-'}</TableCell>
                    <TableCell className="text-sm">{user.email || '-'}</TableCell>
                    <TableCell>{user.phone || '-'}</TableCell>
                    <TableCell>{user.user_type || '-'}</TableCell>
                    <TableCell>{getRoleBadge(user.role)}</TableCell>
                    <TableCell>
                      {new Date(user.created_at).toLocaleDateString('ko-KR')}
                    </TableCell>
                    <TableCell>
                      <Select
                        value={user.role || 'user'}
                        onValueChange={(value) => handleRoleChange(user, value as UserRole)}
                      >
                        <SelectTrigger className="w-[140px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {roleOptions.map((option) => (
                            <SelectItem key={option.value} value={option.value || 'user'}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell className="text-center">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenDetail(user)}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {users?.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                      사용자가 없습니다.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
        </TabsContent>

        {/* 등업 요청 탭 */}
        <TabsContent value="requests" className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserPlus className="h-5 w-5" />
                대기 중인 등업 요청
              </CardTitle>
            </CardHeader>
            <CardContent>
              {requestsLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : upgradeRequests && upgradeRequests.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>이름</TableHead>
                      <TableHead>이메일</TableHead>
                      <TableHead>현재 역할</TableHead>
                      <TableHead>요청 역할</TableHead>
                      <TableHead>요청 사유</TableHead>
                      <TableHead>요청일</TableHead>
                      <TableHead className="text-center">액션</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {upgradeRequests.map((request) => (
                      <TableRow key={request.id}>
                        <TableCell className="font-medium">{request.user_name}</TableCell>
                        <TableCell className="text-sm">{request.user_email}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{request.from_role}</Badge>
                        </TableCell>
                        <TableCell>
                          <Badge className="bg-blue-500">{request.to_role}</Badge>
                        </TableCell>
                        <TableCell className="max-w-[200px] truncate">
                          {request.reason || '-'}
                        </TableCell>
                        <TableCell>
                          {new Date(request.created_at).toLocaleDateString('ko-KR')}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-center gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-green-600 hover:text-green-700 hover:bg-green-50"
                              onClick={() => approveRequestMutation.mutate(request)}
                              disabled={approveRequestMutation.isPending || rejectRequestMutation.isPending}
                            >
                              <Check className="h-4 w-4 mr-1" />
                              승인
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-600 hover:text-red-700 hover:bg-red-50"
                              onClick={() => rejectRequestMutation.mutate(request.id)}
                              disabled={approveRequestMutation.isPending || rejectRequestMutation.isPending}
                            >
                              <X className="h-4 w-4 mr-1" />
                              거절
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <UserPlus className="h-12 w-12 mb-2" />
                  <p>대기 중인 등업 요청이 없습니다</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* 역할 변경 확인 다이얼로그 */}
      <AlertDialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>역할 변경 확인</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{selectedUser?.name || selectedUser?.display_name || '사용자'}</strong>의 역할을{' '}
              <strong>{roleOptions.find(r => r.value === selectedUser?.role)?.label}</strong>에서{' '}
              <strong>{roleOptions.find(r => r.value === newRole)?.label}</strong>(으)로 변경하시겠습니까?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmRoleChange}
              disabled={updateRoleMutation.isPending}
            >
              {updateRoleMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : null}
              변경
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 사용자 상세 조회 모달 */}
      <Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <User className="h-5 w-5" />
              {detailUser?.name || detailUser?.display_name || '사용자'} 상세 조회
            </DialogTitle>
          </DialogHeader>

          {/* 사용자 정보 요약 */}
          <div className="grid grid-cols-3 gap-4 py-4 border-b">
            <div className="text-center">
              <p className="text-sm text-muted-foreground">이메일</p>
              <p className="font-medium text-sm truncate">{detailUser?.email || '-'}</p>
            </div>
            <div className="text-center">
              <p className="text-sm text-muted-foreground">연락처</p>
              <p className="font-medium">{detailUser?.phone || '-'}</p>
            </div>
            <div className="text-center">
              <p className="text-sm text-muted-foreground">가입일</p>
              <p className="font-medium">
                {detailUser?.created_at ? format(new Date(detailUser.created_at), 'yyyy.MM.dd') : '-'}
              </p>
            </div>
          </div>

          {/* 일별/주별/월별 탭 */}
          <Tabs value={detailTab} onValueChange={(v) => setDetailTab(v as any)} className="flex-1 flex flex-col overflow-hidden">
            <TabsList className="w-fit">
              <TabsTrigger value="daily">일별</TabsTrigger>
              <TabsTrigger value="weekly">주별</TabsTrigger>
              <TabsTrigger value="monthly">월별</TabsTrigger>
            </TabsList>

            {/* 통계 카드 4개 - 대시보드 스타일 */}
            <div className="grid grid-cols-4 gap-3 mt-4">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-xs font-medium">
                    {periodLabels[detailTab]} 등록 오더
                  </CardTitle>
                  <ClipboardList className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{jobStats.totalCount}건</div>
                  <p className="text-xs text-muted-foreground">총 등록 건수</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-xs font-medium">
                    진행중 오더
                  </CardTitle>
                  <Clock className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{jobStats.inProgressCount}건</div>
                  <p className="text-xs text-muted-foreground">입찰/청소 진행중</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-xs font-medium">
                    완료된 오더
                  </CardTitle>
                  <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{jobStats.completedCount}건</div>
                  <p className="text-xs text-muted-foreground">청소 완료</p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-xs font-medium">
                    총 매출
                  </CardTitle>
                  <TrendingUp className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{formatPrice(jobStats.totalPrice)}</div>
                  <p className="text-xs text-muted-foreground">낙찰 금액 기준</p>
                </CardContent>
              </Card>
            </div>

            <TabsContent value={detailTab} className="flex-1 mt-4 overflow-hidden">
              <ScrollArea className="h-[350px]">
                {jobsLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                ) : userJobs && userJobs.length > 0 ? (
                  <div className="space-y-3 pr-4">
                    {userJobs.map((job) => (
                      <div key={job.id} className="p-3 border rounded-lg hover:bg-muted/50 transition-colors">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <h4 className="font-medium text-sm truncate">{job.title}</h4>
                              {getStatusBadge(job.status)}
                            </div>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                              <div className="flex items-center gap-1">
                                <MapPin className="h-3 w-3" />
                                <span>{job.location}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                <span>{job.date}</span>
                              </div>
                              <div className="flex items-center gap-1">
                                <Banknote className="h-3 w-3" />
                                <span className="font-medium text-foreground">{formatPrice(job.price)}</span>
                              </div>
                            </div>
                          </div>
                          <div className="text-xs text-muted-foreground shrink-0">
                            {format(new Date(job.created_at), 'MM.dd HH:mm')}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                    <ClipboardList className="h-12 w-12 mb-2" />
                    <p>해당 기간에 등록된 오더가 없습니다</p>
                  </div>
                )}
              </ScrollArea>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
    </div>
  )
}
