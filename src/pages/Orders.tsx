import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { format } from 'date-fns'
import { ko } from 'date-fns/locale'
import { supabase } from '@/lib/supabase'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
import { toast } from 'sonner'
import { formatCurrency } from '@/lib/utils'
import {
  Search,
  Filter,
  Eye,
  Trash2,
  Calendar,
  MapPin,
  Clock,
  User,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from 'lucide-react'
import type { Tables } from '@/types/supabase'

type Job = Tables<'jobs'> & {
  profiles?: {
    name: string
    display_name: string | null
    phone: string
  } | null
  job_applications?: {
    id: string
    applicant_id: string
    bid_amount: number | null
    status: string | null
    profiles?: {
      name: string
      display_name: string | null
    } | null
  }[]
}

const STATUS_OPTIONS = [
  { value: 'all', label: '전체 상태' },
  { value: 'registered', label: '등록됨' },
  { value: 'bid_started', label: '입찰중' },
  { value: 'bid_completed', label: '입찰완료' },
  { value: 'cleaning_started', label: '청소시작' },
  { value: 'cleaning_completed', label: '청소완료' },
  { value: 'completed', label: '완료' },
  { value: 'in_progress', label: '진행중' },
  { value: 'bid_suspended', label: '입찰중단' },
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

interface OrdersProps {
  filterStatus?: string[]
  title?: string
}

export function Orders({ filterStatus, title = '전체 오더' }: OrdersProps) {
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [selectedOrder, setSelectedOrder] = useState<Job | null>(null)
  const [orderToDelete, setOrderToDelete] = useState<Job | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  const page = parseInt(searchParams.get('page') || '1')

  const { data, isLoading } = useQuery({
    queryKey: ['orders', page, filterStatus, searchTerm, statusFilter],
    queryFn: async () => {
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
            profiles:applicant_id (
              name,
              display_name
            )
          )
        `, { count: 'exact' })
        .order('created_at', { ascending: false })
        .range((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE - 1)

      // 상태 필터
      if (filterStatus && filterStatus.length > 0) {
        query = query.in('status', filterStatus)
      } else if (statusFilter !== 'all') {
        query = query.eq('status', statusFilter)
      }

      // 검색어 필터
      if (searchTerm) {
        query = query.or(`title.ilike.%${searchTerm}%,location.ilike.%${searchTerm}%`)
      }

      const { data, error, count } = await query

      if (error) throw error

      return {
        orders: data as Job[],
        totalCount: count || 0,
        totalPages: Math.ceil((count || 0) / ITEMS_PER_PAGE),
      }
    },
  })

  const handlePageChange = (newPage: number) => {
    setSearchParams({ page: newPage.toString() })
  }

  // 삭제 mutation
  const deleteMutation = useMutation({
    mutationFn: async (jobId: string) => {
      // 먼저 관련 job_applications 삭제
      const { error: appError } = await supabase
        .from('job_applications')
        .delete()
        .eq('job_id', jobId)

      if (appError) throw appError

      // job_images 삭제
      const { error: imgError } = await supabase
        .from('job_images')
        .delete()
        .eq('job_id', jobId)

      if (imgError) throw imgError

      // cleaner_ratings 삭제
      const { error: ratingError } = await supabase
        .from('cleaner_ratings')
        .delete()
        .eq('job_id', jobId)

      if (ratingError) throw ratingError

      // job_completion_messages 삭제
      const { error: msgError } = await supabase
        .from('job_completion_messages')
        .delete()
        .eq('job_id', jobId)

      if (msgError) throw msgError

      // jobs 삭제
      const { error } = await supabase
        .from('jobs')
        .delete()
        .eq('id', jobId)

      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] })
      toast.success('오더가 삭제되었습니다')
      setOrderToDelete(null)
    },
    onError: (error) => {
      toast.error('삭제 실패: ' + (error as Error).message)
    },
  })

  const handleDelete = (order: Job) => {
    setOrderToDelete(order)
  }

  const confirmDelete = () => {
    if (orderToDelete) {
      deleteMutation.mutate(orderToDelete.id)
    }
  }

  return (
    <div className="flex flex-col h-full space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">{title}</h1>
          <p className="text-muted-foreground">
            총 {data?.totalCount || 0}건의 오더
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
            {!filterStatus && (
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
            )}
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
                  <TableHead className="w-[80px]">No.</TableHead>
                  <TableHead>제목</TableHead>
                  <TableHead>청소유형</TableHead>
                  <TableHead>위치</TableHead>
                  <TableHead>가격</TableHead>
                  <TableHead>상태</TableHead>
                  <TableHead>지원자</TableHead>
                  <TableHead>등록자</TableHead>
                  <TableHead>등록일</TableHead>
                  <TableHead className="w-[80px]"></TableHead>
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
                      오더가 없습니다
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
                        {order.job_applications?.length || 0}명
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
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setSelectedOrder(order)}
                            title="상세 보기"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(order)}
                            title="삭제"
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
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

      {/* 상세 다이얼로그 */}
      <Dialog open={!!selectedOrder} onOpenChange={() => setSelectedOrder(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{selectedOrder?.title}</DialogTitle>
            <DialogDescription>
              오더 상세 정보
            </DialogDescription>
          </DialogHeader>
          {selectedOrder && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">청소 유형</p>
                  <p className="font-medium">{selectedOrder.cleaning_type}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">상태</p>
                  <Badge variant={STATUS_COLORS[selectedOrder.status || 'registered']}>
                    {STATUS_LABELS[selectedOrder.status || 'registered']}
                  </Badge>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground flex items-center gap-1">
                    <MapPin className="h-4 w-4" /> 위치
                  </p>
                  <p className="font-medium">{selectedOrder.location}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground flex items-center gap-1">
                    <Calendar className="h-4 w-4" /> 날짜
                  </p>
                  <p className="font-medium">
                    {format(new Date(selectedOrder.date), 'yyyy년 M월 d일', {
                      locale: ko,
                    })}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground flex items-center gap-1">
                    <Clock className="h-4 w-4" /> 소요시간
                  </p>
                  <p className="font-medium">{selectedOrder.duration}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">가격</p>
                  <p className="text-xl font-bold text-primary">
                    {formatCurrency(selectedOrder.price)}
                  </p>
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">설명</p>
                <p className="whitespace-pre-wrap rounded-md bg-muted p-3 text-sm">
                  {selectedOrder.description}
                </p>
              </div>

              <div className="space-y-1">
                <p className="text-sm text-muted-foreground flex items-center gap-1">
                  <User className="h-4 w-4" /> 등록자
                </p>
                <p className="font-medium">
                  {selectedOrder.profiles?.display_name || selectedOrder.profiles?.name}
                  {selectedOrder.profiles?.phone && (
                    <span className="ml-2 text-muted-foreground">
                      ({selectedOrder.profiles.phone})
                    </span>
                  )}
                </p>
              </div>

              {selectedOrder.job_applications && selectedOrder.job_applications.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">
                    지원자 ({selectedOrder.job_applications.length}명)
                  </p>
                  <div className="space-y-2">
                    {selectedOrder.job_applications.map((app) => (
                      <div
                        key={app.id}
                        className="flex items-center justify-between rounded-md border p-3"
                      >
                        <div>
                          <p className="font-medium">
                            {app.profiles?.display_name || app.profiles?.name}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            입찰가: {formatCurrency(app.bid_amount || 0)}
                          </p>
                        </div>
                        <Badge
                          variant={
                            app.status === 'accepted'
                              ? 'success'
                              : app.status === 'rejected'
                              ? 'destructive'
                              : 'secondary'
                          }
                        >
                          {app.status === 'accepted'
                            ? '선정됨'
                            : app.status === 'rejected'
                            ? '거절됨'
                            : '대기중'}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-between text-sm text-muted-foreground">
                <span>
                  등록일:{' '}
                  {format(new Date(selectedOrder.created_at), 'yyyy-MM-dd HH:mm', {
                    locale: ko,
                  })}
                </span>
                <span>
                  수정일:{' '}
                  {format(new Date(selectedOrder.updated_at), 'yyyy-MM-dd HH:mm', {
                    locale: ko,
                  })}
                </span>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* 삭제 확인 다이얼로그 */}
      <AlertDialog open={!!orderToDelete} onOpenChange={() => setOrderToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>오더 삭제 확인</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>"{orderToDelete?.title}"</strong> 오더를 삭제하시겠습니까?
              <br /><br />
              이 작업은 되돌릴 수 없으며, 관련된 모든 지원 정보도 함께 삭제됩니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deleteMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : null}
              삭제
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
