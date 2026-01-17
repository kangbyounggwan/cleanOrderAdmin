import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { format } from 'date-fns'
import { ko } from 'date-fns/locale'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { sendBidAcceptedNotification } from '@/services/notificationService'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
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
import { formatCurrency } from '@/lib/utils'
import {
  Search,
  Filter,
  Eye,
  Calendar,
  MapPin,
  Clock,
  User,
  ChevronLeft,
  ChevronRight,
  Award,
  Phone,
  Star,
} from 'lucide-react'
import type { Tables } from '@/types/supabase'

type JobApplication = {
  id: string
  applicant_id: string
  bid_amount: number | null
  status: string | null
  introduction: string | null
  created_at: string | null
  profiles?: {
    name: string
    display_name: string | null
    phone: string
    avatar_url: string | null
    cleaning_experience: string | null
  } | null
}

type Job = Tables<'jobs'> & {
  profiles?: {
    name: string
    display_name: string | null
    phone: string
  } | null
  job_applications?: JobApplication[]
}

const IN_PROGRESS_STATUSES = [
  'registered',
  'bid_started',
  'bid_completed',
  'cleaning_started',
  'in_progress',
]

const STATUS_OPTIONS = [
  { value: 'all', label: '전체 상태' },
  { value: 'registered', label: '등록됨' },
  { value: 'bid_started', label: '입찰중' },
  { value: 'bid_completed', label: '입찰완료' },
  { value: 'cleaning_started', label: '청소시작' },
  { value: 'in_progress', label: '진행중' },
]

const STATUS_COLORS: Record<string, 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning'> = {
  registered: 'secondary',
  bid_started: 'warning',
  bid_completed: 'default',
  cleaning_started: 'default',
  cleaning_completed: 'success',
  completed: 'success',
  in_progress: 'warning',
  bid_suspended: 'destructive',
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

const ITEMS_PER_PAGE = 20

export function InProgressOrders() {
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [selectedOrder, setSelectedOrder] = useState<Job | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [selectedApplicant, setSelectedApplicant] = useState<JobApplication | null>(null)
  const [showConfirmDialog, setShowConfirmDialog] = useState(false)

  const page = parseInt(searchParams.get('page') || '1')

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['in-progress-orders', page, searchTerm, statusFilter],
    queryFn: async () => {
      // 1단계: jobs와 job_applications 조회
      let query = supabase
        .from('jobs')
        .select(`
          *,
          profiles!fk_jobs_user_id (
            name,
            display_name,
            phone
          ),
          job_applications (
            id,
            applicant_id,
            bid_amount,
            status,
            introduction,
            created_at
          )
        `, { count: 'exact' })
        .in('status', IN_PROGRESS_STATUSES)
        .order('created_at', { ascending: false })
        .range((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE - 1)

      // 상태 필터
      if (statusFilter !== 'all') {
        query = query.eq('status', statusFilter)
      }

      // 검색어 필터
      if (searchTerm) {
        query = query.or(`title.ilike.%${searchTerm}%,location.ilike.%${searchTerm}%`)
      }

      const { data: jobsData, error, count } = await query

      if (error) throw error

      // 2단계: 모든 지원자 ID 수집
      const applicantIds = new Set<string>()
      jobsData?.forEach(job => {
        job.job_applications?.forEach((app: { applicant_id: string }) => {
          if (app.applicant_id) {
            applicantIds.add(app.applicant_id)
          }
        })
      })

      // 3단계: 지원자 프로필 일괄 조회
      let profilesMap: Record<string, {
        name: string
        display_name: string | null
        phone: string
        avatar_url: string | null
        cleaning_experience: string | null
      }> = {}

      if (applicantIds.size > 0) {
        const { data: profilesData } = await supabase
          .from('profiles')
          .select('id, name, display_name, phone, avatar_url, cleaning_experience')
          .in('id', Array.from(applicantIds))

        profilesData?.forEach(profile => {
          profilesMap[profile.id] = profile
        })
      }

      // 4단계: 데이터 결합
      const orders = jobsData?.map(job => ({
        ...job,
        job_applications: job.job_applications?.map((app: {
          id: string
          applicant_id: string
          bid_amount: number | null
          status: string | null
          introduction: string | null
          created_at: string | null
        }) => ({
          ...app,
          profiles: profilesMap[app.applicant_id] || null
        }))
      })) as Job[]

      return {
        orders,
        totalCount: count || 0,
        totalPages: Math.ceil((count || 0) / ITEMS_PER_PAGE),
      }
    },
  })

  // 낙찰 처리 mutation
  const acceptApplicantMutation = useMutation({
    mutationFn: async ({ jobId, applicationId, applicantId, jobTitle }: { jobId: string; applicationId: string; applicantId: string; jobTitle: string }) => {
      // 1. 해당 지원자를 accepted로 변경
      const { error: acceptError } = await supabase
        .from('job_applications')
        .update({ status: 'accepted' })
        .eq('id', applicationId)

      if (acceptError) throw acceptError

      // 2. 다른 지원자들은 rejected로 변경
      const { error: rejectError } = await supabase
        .from('job_applications')
        .update({ status: 'rejected' })
        .eq('job_id', jobId)
        .neq('id', applicationId)

      if (rejectError) throw rejectError

      // 3. Job 상태를 bid_completed로 변경
      const { error: jobError } = await supabase
        .from('jobs')
        .update({ status: 'bid_completed' })
        .eq('id', jobId)

      if (jobError) throw jobError

      // 4. 낙찰된 지원자에게 푸시 알림 전송
      try {
        await sendBidAcceptedNotification(applicantId, jobTitle, jobId)
        console.log('낙찰 알림 전송 완료')
      } catch (notifError) {
        console.error('푸시 알림 전송 실패:', notifError)
        // 알림 실패해도 낙찰 처리는 성공으로 처리
      }

      return { success: true }
    },
    onSuccess: () => {
      toast.success('낙찰 처리가 완료되었습니다')
      setShowConfirmDialog(false)
      setSelectedApplicant(null)
      setSelectedOrder(null)
      queryClient.invalidateQueries({ queryKey: ['in-progress-orders'] })
      refetch()
    },
    onError: (error) => {
      toast.error(`낙찰 처리 실패: ${error.message}`)
    },
  })

  const handleAcceptApplicant = (applicant: JobApplication) => {
    setSelectedApplicant(applicant)
    setShowConfirmDialog(true)
  }

  const confirmAcceptApplicant = () => {
    if (selectedOrder && selectedApplicant) {
      acceptApplicantMutation.mutate({
        jobId: selectedOrder.id,
        applicationId: selectedApplicant.id,
        applicantId: selectedApplicant.applicant_id,
        jobTitle: selectedOrder.title,
      })
    }
  }

  const handlePageChange = (newPage: number) => {
    setSearchParams({ page: newPage.toString() })
  }

  // 지원자가 있는 오더인지 확인
  const hasApplicants = (order: Job) => (order.job_applications?.length || 0) > 0

  // 이미 낙찰된 지원자가 있는지 확인
  const hasAcceptedApplicant = (order: Job) =>
    order.job_applications?.some(app => app.status === 'accepted')

  return (
    <div className="flex flex-col h-full space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">진행중 오더</h1>
          <p className="text-muted-foreground">
            총 {data?.totalCount || 0}건의 진행중인 오더
          </p>
        </div>
      </div>

      {/* 필터 영역 */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-wrap gap-4">
            <div className="flex-1 min-w-[200px]">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="제목 또는 위치로 검색"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[150px]">
                <Filter className="mr-2 h-4 w-4" />
                <SelectValue placeholder="상태 선택" />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* 오더 테이블 */}
      <Card className="flex-1 flex flex-col min-h-0">
        <CardContent className="p-0 flex-1 overflow-hidden">
          <ScrollArea className="h-full">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[60px]">No.</TableHead>
                  <TableHead>제목</TableHead>
                  <TableHead>청소유형</TableHead>
                  <TableHead>위치</TableHead>
                  <TableHead>가격</TableHead>
                  <TableHead>상태</TableHead>
                  <TableHead>지원자</TableHead>
                  <TableHead>등록자</TableHead>
                  <TableHead>등록일</TableHead>
                  <TableHead className="w-[100px]">관리</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={10} className="h-24 text-center">
                      로딩중...
                    </TableCell>
                  </TableRow>
                ) : data?.orders.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="h-24 text-center">
                      진행중인 오더가 없습니다
                    </TableCell>
                  </TableRow>
                ) : (
                  data?.orders.map((order, index) => (
                    <TableRow key={order.id}>
                      <TableCell className="font-medium">
                        {(page - 1) * ITEMS_PER_PAGE + index + 1}
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate">
                        {order.title}
                      </TableCell>
                      <TableCell>{order.cleaning_type}</TableCell>
                      <TableCell className="max-w-[150px] truncate">
                        {order.location}
                      </TableCell>
                      <TableCell>{formatCurrency(order.price)}</TableCell>
                      <TableCell>
                        <Badge variant={STATUS_COLORS[order.status || 'registered']}>
                          {STATUS_LABELS[order.status || 'registered']}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <span className={hasApplicants(order) ? 'font-bold text-primary' : ''}>
                          {order.job_applications?.length || 0}명
                        </span>
                        {hasAcceptedApplicant(order) && (
                          <Badge variant="success" className="ml-1">낙찰</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {order.profiles?.display_name || order.profiles?.name || '-'}
                      </TableCell>
                      <TableCell>
                        {format(new Date(order.created_at), 'M/d HH:mm', {
                          locale: ko,
                        })}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant={hasApplicants(order) ? 'default' : 'ghost'}
                          size="sm"
                          onClick={() => setSelectedOrder(order)}
                        >
                          <Eye className="mr-1 h-4 w-4" />
                          {hasApplicants(order) ? '지원자' : '상세'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </ScrollArea>
        </CardContent>
      </Card>

      {/* 페이지네이션 */}
      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() => handlePageChange(page - 1)}
            disabled={page === 1}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm">
            {page} / {data.totalPages}
          </span>
          <Button
            variant="outline"
            size="icon"
            onClick={() => handlePageChange(page + 1)}
            disabled={page === data.totalPages}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* 상세/지원자 다이얼로그 */}
      <Dialog open={!!selectedOrder} onOpenChange={() => setSelectedOrder(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selectedOrder?.title}
              {selectedOrder && (
                <Badge variant={STATUS_COLORS[selectedOrder.status || 'registered']}>
                  {STATUS_LABELS[selectedOrder.status || 'registered']}
                </Badge>
              )}
            </DialogTitle>
            <DialogDescription>
              오더 상세 정보 및 지원자 관리
            </DialogDescription>
          </DialogHeader>
          {selectedOrder && (
            <div className="space-y-6">
              {/* 오더 정보 */}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 p-4 bg-muted/50 rounded-lg">
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">청소 유형</p>
                  <p className="font-medium">{selectedOrder.cleaning_type}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <MapPin className="h-3 w-3" /> 위치
                  </p>
                  <p className="font-medium text-sm">{selectedOrder.location}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <Calendar className="h-3 w-3" /> 날짜
                  </p>
                  <p className="font-medium">
                    {format(new Date(selectedOrder.date), 'M월 d일', { locale: ko })}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <Clock className="h-3 w-3" /> 소요시간
                  </p>
                  <p className="font-medium">{selectedOrder.duration}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">등록 가격</p>
                  <p className="font-bold text-primary">{formatCurrency(selectedOrder.price)}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <User className="h-3 w-3" /> 등록자
                  </p>
                  <p className="font-medium">
                    {selectedOrder.profiles?.display_name || selectedOrder.profiles?.name}
                  </p>
                </div>
              </div>

              {/* 지원자 목록 */}
              <div className="space-y-3">
                <h3 className="font-semibold flex items-center gap-2">
                  <Award className="h-5 w-5" />
                  지원자 목록 ({selectedOrder.job_applications?.length || 0}명)
                </h3>

                {selectedOrder.job_applications && selectedOrder.job_applications.length > 0 ? (
                  <div className="space-y-3">
                    {selectedOrder.job_applications
                      .sort((a, b) => (a.bid_amount || 0) - (b.bid_amount || 0))
                      .map((app, idx) => (
                        <div
                          key={app.id}
                          className={`rounded-lg border p-4 ${
                            app.status === 'accepted'
                              ? 'border-green-500 bg-green-50'
                              : app.status === 'rejected'
                              ? 'border-gray-300 bg-gray-50 opacity-60'
                              : 'hover:border-primary'
                          }`}
                        >
                          <div className="flex items-start justify-between">
                            <div className="flex items-start gap-3">
                              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary font-bold">
                                {idx + 1}
                              </div>
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <p className="font-semibold">
                                    {app.profiles?.display_name || app.profiles?.name}
                                  </p>
                                  {app.status === 'accepted' && (
                                    <Badge variant="success">
                                      <Star className="mr-1 h-3 w-3" />
                                      낙찰됨
                                    </Badge>
                                  )}
                                  {app.status === 'rejected' && (
                                    <Badge variant="secondary">탈락</Badge>
                                  )}
                                </div>
                                {app.profiles?.phone && (
                                  <p className="text-sm text-muted-foreground flex items-center gap-1">
                                    <Phone className="h-3 w-3" />
                                    {app.profiles.phone}
                                  </p>
                                )}
                                {app.profiles?.cleaning_experience && (
                                  <p className="text-sm text-muted-foreground">
                                    경력: {app.profiles.cleaning_experience}
                                  </p>
                                )}
                                {app.introduction && (
                                  <p className="text-sm mt-2 p-2 bg-muted rounded">
                                    "{app.introduction}"
                                  </p>
                                )}
                                <p className="text-xs text-muted-foreground">
                                  지원일: {app.created_at && format(new Date(app.created_at), 'M/d HH:mm', { locale: ko })}
                                </p>
                              </div>
                            </div>
                            <div className="text-right">
                              <p className="text-xs text-muted-foreground">입찰가</p>
                              <p className="text-xl font-bold text-primary">
                                {formatCurrency(app.bid_amount || 0)}
                              </p>
                              {app.status !== 'accepted' && app.status !== 'rejected' && (
                                <Button
                                  size="sm"
                                  className="mt-2"
                                  onClick={() => handleAcceptApplicant(app)}
                                  disabled={hasAcceptedApplicant(selectedOrder)}
                                >
                                  <Award className="mr-1 h-4 w-4" />
                                  낙찰하기
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    아직 지원자가 없습니다
                  </div>
                )}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setSelectedOrder(null)}>
                  닫기
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* 낙찰 확인 다이얼로그 */}
      <AlertDialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>낙찰 확인</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{selectedApplicant?.profiles?.display_name || selectedApplicant?.profiles?.name}</strong>님을
              <strong> {formatCurrency(selectedApplicant?.bid_amount || 0)}</strong>에 낙찰하시겠습니까?
              <br /><br />
              낙찰 처리 시 다른 지원자들은 자동으로 탈락 처리됩니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmAcceptApplicant}
              disabled={acceptApplicantMutation.isPending}
            >
              {acceptApplicantMutation.isPending ? '처리중...' : '낙찰 확정'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
