import { useState, useCallback, useMemo } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { format } from 'date-fns'
import { toast } from 'sonner'
import * as XLSX from 'xlsx'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Plus,
  Trash2,
  Upload,
  Download,
  FileSpreadsheet,
  Check,
  AlertCircle,
} from 'lucide-react'
import { formatCurrency } from '@/lib/utils'

// 실제 서비스에서 사용하는 청소유형 (입주, 에어컨, 기타)
const CLEANING_TYPES = [
  { value: '입주', label: '입주' },
  { value: '에어컨', label: '에어컨' },
  { value: '기타', label: '기타' },
]

// 오전/오후 선택
const TIME_OF_DAY = [
  { value: 'AM', label: '오전' },
  { value: 'PM', label: '오후' },
]

// 시작 시간 옵션 생성
const generateTimeOptions = () => {
  const times: { value: string; label: string }[] = []
  for (let hour = 6; hour <= 21; hour++) {
    for (let min = 0; min < 60; min += 30) {
      const h = hour.toString().padStart(2, '0')
      const m = min.toString().padStart(2, '0')
      times.push({ value: `${h}:${m}`, label: `${h}:${m}` })
    }
  }
  return times
}

const TIME_OPTIONS = generateTimeOptions()

const orderSchema = z.object({
  title: z.string().optional(),
  cleaning_type: z.enum(['입주', '에어컨', '기타']).default('입주'),
  province: z.string().min(1, '시/도를 선택해주세요'),
  city: z.string().min(1, '시/군/구를 선택해주세요'),
  date: z.string().min(1, '날짜를 입력해주세요'),
  timeOfDay: z.enum(['AM', 'PM']).default('AM'),
  cleaning_start_time: z.string().min(1, '시작 시간을 선택해주세요'),
  price: z.number().min(1, '가격을 입력해주세요'),
  description: z.string().optional(),
})

const formSchema = z.object({
  orders: z.array(orderSchema).min(1, '최소 1개 이상의 오더를 입력해주세요'),
})

type FormData = z.infer<typeof formSchema>

const emptyOrder = {
  title: '',
  cleaning_type: '입주' as const,
  province: '',
  city: '',
  date: format(new Date(), 'yyyy-MM-dd'),
  timeOfDay: 'AM' as const,
  cleaning_start_time: '09:00',
  price: 0,
  description: '',
}

export function BulkUpload() {
  const [showConfirmDialog, setShowConfirmDialog] = useState(false)
  const [uploadResult, setUploadResult] = useState<{
    success: number
    failed: number
    errors: string[]
  } | null>(null)

  // 관리자 유저 ID 조회 (기본 user_id로 사용)
  const { data: adminUser } = useQuery({
    queryKey: ['admin-user'],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser()
      return user
    },
  })

  // regions 데이터 조회
  const { data: regions = [], isLoading: regionsLoading, error: regionsError } = useQuery({
    queryKey: ['regions'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('regions')
        .select('province, city')
        .order('province', { ascending: true })

      if (error) {
        console.error('regions 조회 에러:', error)
        throw error
      }

      return data as { province: string; city: string }[]
    },
    // 로그인된 사용자가 있을 때만 조회
    enabled: !!adminUser,
  })

  // 시/도 목록 추출
  const provinces = useMemo(() => {
    return Array.from(new Set(regions.map(r => r.province)))
  }, [regions])

  // 시/도별 시/군/구 맵
  const citiesByProvince = useMemo(() => {
    const map: Record<string, string[]> = {}
    regions.forEach(r => {
      if (!map[r.province]) map[r.province] = []
      if (!map[r.province].includes(r.city)) {
        map[r.province].push(r.city)
      }
    })
    return map
  }, [regions])


  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      orders: [{ ...emptyOrder }],
    },
  })

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'orders',
  })

  const bulkCreateMutation = useMutation({
    mutationFn: async (data: FormData) => {
      if (!adminUser?.id) {
        throw new Error('관리자 로그인이 필요합니다')
      }

      const results = {
        success: 0,
        failed: 0,
        errors: [] as string[],
      }

      for (let i = 0; i < data.orders.length; i++) {
        const order = data.orders[i]
        try {
          // 제목 자동 생성 (실제 서비스와 동일한 형식)
          const dateStr = order.date ? order.date.substring(5).replace('-', '/') : ''
          const timeOfDayLabel = order.timeOfDay === 'AM' ? '오전' : '오후'
          const autoTitle = order.title || `${dateStr} ${timeOfDayLabel} ${order.cleaning_start_time} ${order.city}${order.description ? ` ${order.description.substring(0, 10)}` : ''}`

          // location은 province + city 조합
          const location = `${order.province} ${order.city}`

          // duration은 시작시간 기반으로 계산 (기본값 설정)
          const duration = '4시간'

          const { error } = await supabase.from('jobs').insert({
            title: autoTitle,
            cleaning_type: order.cleaning_type,
            location: location,
            date: order.date,
            duration: duration,
            price: order.price,
            description: order.description || '',
            user_id: adminUser.id,
            status: 'registered',
          })

          if (error) {
            results.failed++
            results.errors.push(`${i + 1}번 오더: ${error.message}`)
          } else {
            results.success++
          }
        } catch (err) {
          results.failed++
          results.errors.push(`${i + 1}번 오더: ${err instanceof Error ? err.message : '알 수 없는 오류'}`)
        }
      }

      return results
    },
    onSuccess: (results) => {
      setUploadResult(results)
      if (results.success > 0) {
        toast.success(`${results.success}건의 오더가 등록되었습니다`)
        form.reset({ orders: [{ ...emptyOrder }] })
      }
      if (results.failed > 0) {
        toast.error(`${results.failed}건의 오더 등록에 실패했습니다`)
      }
      setShowConfirmDialog(false)
    },
    onError: (error) => {
      toast.error(error.message)
    },
  })

  const handleAddOrder = () => {
    append({ ...emptyOrder })
  }

  const handleRemoveOrder = (index: number) => {
    if (fields.length > 1) {
      remove(index)
    }
  }

  const handleSubmit = (data: FormData) => {
    setShowConfirmDialog(true)
  }

  const handleConfirmUpload = () => {
    bulkCreateMutation.mutate(form.getValues())
  }

  // 엑셀 템플릿 다운로드
  const handleDownloadTemplate = () => {
    const templateData = [
      {
        제목: '',
        '시/도': '서울특별시',
        '시/군/구': '강남구',
        청소유형: '입주',
        날짜: format(new Date(), 'yyyy-MM-dd'),
        '오전/오후': '오전',
        시작시간: '09:00',
        가격: 150000,
        설명: '32평 아파트 입주청소입니다.',
      },
    ]

    const ws = XLSX.utils.json_to_sheet(templateData)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, '오더목록')
    XLSX.writeFile(wb, `오더_일괄등록_템플릿_${format(new Date(), 'yyyyMMdd')}.xlsx`)
    toast.success('템플릿 파일이 다운로드되었습니다')
  }

  // 엑셀 파일 업로드
  const handleFileUpload = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      if (!file) return

      const reader = new FileReader()
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target?.result as ArrayBuffer)
          const workbook = XLSX.read(data, { type: 'array' })
          const sheetName = workbook.SheetNames[0]
          const worksheet = workbook.Sheets[sheetName]
          const jsonData = XLSX.utils.sheet_to_json(worksheet)

          const orders = jsonData.map((row: any) => {
            // 오전/오후 변환
            const timeOfDayRaw = row['오전/오후'] || '오전'
            const timeOfDay = timeOfDayRaw === '오후' ? 'PM' : 'AM'

            // 청소유형 유효성 검사
            const cleaningTypeRaw = row['청소유형'] || '입주'
            const validTypes = ['입주', '에어컨', '기타']
            const cleaning_type = validTypes.includes(cleaningTypeRaw) ? cleaningTypeRaw : '입주'

            return {
              title: row['제목'] || '',
              cleaning_type: cleaning_type as '입주' | '에어컨' | '기타',
              province: row['시/도'] || '',
              city: row['시/군/구'] || '',
              date: row['날짜'] || format(new Date(), 'yyyy-MM-dd'),
              timeOfDay: timeOfDay as 'AM' | 'PM',
              cleaning_start_time: row['시작시간'] || '09:00',
              price: Number(row['가격']) || 0,
              description: row['설명'] || '',
            }
          })

          if (orders.length > 0) {
            form.setValue('orders', orders)
            toast.success(`${orders.length}건의 오더를 불러왔습니다`)
          } else {
            toast.error('유효한 데이터가 없습니다')
          }
        } catch (err) {
          toast.error('파일을 읽는 중 오류가 발생했습니다')
        }
      }
      reader.readAsArrayBuffer(file)
      event.target.value = ''
    },
    [form]
  )

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">오더 일괄 등록</h1>
          <p className="text-muted-foreground">
            여러 개의 오더를 한 번에 등록할 수 있습니다
            {regionsLoading && ' (지역 데이터 로딩중...)'}
            {regionsError && ' (지역 데이터 로드 실패)'}
            {!regionsLoading && !regionsError && provinces.length > 0 && ` (${provinces.length}개 시/도 로드됨)`}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleDownloadTemplate}>
            <Download className="mr-2 h-4 w-4" />
            템플릿 다운로드
          </Button>
          <div className="relative">
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={handleFileUpload}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            <Button variant="outline">
              <FileSpreadsheet className="mr-2 h-4 w-4" />
              엑셀 업로드
            </Button>
          </div>
        </div>
      </div>

      {regionsError && (
        <Card className="border-destructive">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-lg text-destructive">
              <AlertCircle className="h-5 w-5" />
              지역 데이터 로드 실패
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              지역 데이터를 불러오지 못했습니다. 페이지를 새로고침 해주세요.
            </p>
            <p className="text-xs text-destructive mt-1">
              에러: {regionsError instanceof Error ? regionsError.message : '알 수 없는 에러'}
            </p>
          </CardContent>
        </Card>
      )}

      {uploadResult && (
        <Card className={uploadResult.failed > 0 ? 'border-destructive' : 'border-green-500'}>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-lg">
              {uploadResult.failed > 0 ? (
                <AlertCircle className="h-5 w-5 text-destructive" />
              ) : (
                <Check className="h-5 w-5 text-green-500" />
              )}
              업로드 결과
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex gap-4">
              <Badge variant="success">성공: {uploadResult.success}건</Badge>
              {uploadResult.failed > 0 && (
                <Badge variant="destructive">실패: {uploadResult.failed}건</Badge>
              )}
            </div>
            {uploadResult.errors.length > 0 && (
              <div className="mt-2 text-sm text-destructive">
                {uploadResult.errors.map((error, i) => (
                  <p key={i}>{error}</p>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <form onSubmit={form.handleSubmit(handleSubmit)}>
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>오더 목록</CardTitle>
                <CardDescription>
                  등록할 오더 정보를 입력하세요. 총 {fields.length}건
                </CardDescription>
              </div>
              <Button type="button" onClick={handleAddOrder}>
                <Plus className="mr-2 h-4 w-4" />
                오더 추가
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-[500px]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[50px]">No.</TableHead>
                    <TableHead className="min-w-[150px]">제목</TableHead>
                    <TableHead className="min-w-[120px]">시/도</TableHead>
                    <TableHead className="min-w-[120px]">시/군/구</TableHead>
                    <TableHead className="min-w-[100px]">청소유형</TableHead>
                    <TableHead className="min-w-[120px]">날짜</TableHead>
                    <TableHead className="min-w-[90px]">오전/오후</TableHead>
                    <TableHead className="min-w-[90px]">시작시간</TableHead>
                    <TableHead className="min-w-[100px]">가격</TableHead>
                    <TableHead className="min-w-[150px]">설명</TableHead>
                    <TableHead className="w-[50px]"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {fields.map((field, index) => {
                    const selectedProvince = form.watch(`orders.${index}.province`)
                    const availableCities = selectedProvince ? (citiesByProvince[selectedProvince] || []) : []

                    return (
                      <TableRow key={field.id}>
                        <TableCell className="font-medium">{index + 1}</TableCell>
                        <TableCell>
                          <Input
                            {...form.register(`orders.${index}.title`)}
                            placeholder="제목 (미입력시 자동생성)"
                            className="min-w-[150px]"
                          />
                        </TableCell>
                        <TableCell>
                          <Select
                            value={form.watch(`orders.${index}.province`)}
                            onValueChange={(value) => {
                              form.setValue(`orders.${index}.province`, value)
                              form.setValue(`orders.${index}.city`, '')
                            }}
                          >
                            <SelectTrigger className="min-w-[120px]">
                              <SelectValue placeholder="시/도" />
                            </SelectTrigger>
                            <SelectContent>
                              {provinces.map((province) => (
                                <SelectItem key={province} value={province}>
                                  {province}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Select
                            value={form.watch(`orders.${index}.city`)}
                            onValueChange={(value) =>
                              form.setValue(`orders.${index}.city`, value)
                            }
                            disabled={!selectedProvince}
                          >
                            <SelectTrigger className="min-w-[120px]">
                              <SelectValue placeholder="시/군/구" />
                            </SelectTrigger>
                            <SelectContent>
                              {availableCities.map((city) => (
                                <SelectItem key={city} value={city}>
                                  {city}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Select
                            value={form.watch(`orders.${index}.cleaning_type`)}
                            onValueChange={(value) =>
                              form.setValue(`orders.${index}.cleaning_type`, value as '입주' | '에어컨' | '기타')
                            }
                          >
                            <SelectTrigger className="min-w-[100px]">
                              <SelectValue placeholder="선택" />
                            </SelectTrigger>
                            <SelectContent>
                              {CLEANING_TYPES.map((type) => (
                                <SelectItem key={type.value} value={type.value}>
                                  {type.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input
                            type="date"
                            {...form.register(`orders.${index}.date`)}
                            className="min-w-[120px]"
                          />
                        </TableCell>
                        <TableCell>
                          <Select
                            value={form.watch(`orders.${index}.timeOfDay`)}
                            onValueChange={(value) =>
                              form.setValue(`orders.${index}.timeOfDay`, value as 'AM' | 'PM')
                            }
                          >
                            <SelectTrigger className="min-w-[90px]">
                              <SelectValue placeholder="선택" />
                            </SelectTrigger>
                            <SelectContent>
                              {TIME_OF_DAY.map((time) => (
                                <SelectItem key={time.value} value={time.value}>
                                  {time.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Select
                            value={form.watch(`orders.${index}.cleaning_start_time`)}
                            onValueChange={(value) =>
                              form.setValue(`orders.${index}.cleaning_start_time`, value)
                            }
                          >
                            <SelectTrigger className="min-w-[90px]">
                              <SelectValue placeholder="선택" />
                            </SelectTrigger>
                            <SelectContent>
                              {TIME_OPTIONS.map((time) => (
                                <SelectItem key={time.value} value={time.value}>
                                  {time.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            {...form.register(`orders.${index}.price`, {
                              valueAsNumber: true,
                            })}
                            placeholder="가격"
                            className="min-w-[100px]"
                          />
                        </TableCell>
                        <TableCell>
                          <Textarea
                            {...form.register(`orders.${index}.description`)}
                            placeholder="상세 설명 (선택)"
                            className="min-h-[40px] min-w-[150px]"
                            rows={1}
                          />
                        </TableCell>
                        <TableCell>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleRemoveOrder(index)}
                            disabled={fields.length === 1}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </ScrollArea>

            {form.formState.errors.orders && (
              <p className="mt-2 text-sm text-destructive">
                {form.formState.errors.orders.message}
              </p>
            )}
          </CardContent>
        </Card>

        <div className="mt-4 flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => form.reset({ orders: [{ ...emptyOrder }] })}
          >
            초기화
          </Button>
          <Button type="submit" disabled={bulkCreateMutation.isPending}>
            <Upload className="mr-2 h-4 w-4" />
            {fields.length}건 일괄 등록
          </Button>
        </div>
      </form>

      {/* 확인 다이얼로그 */}
      <Dialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>오더 일괄 등록 확인</DialogTitle>
            <DialogDescription>
              총 {fields.length}건의 오더를 등록하시겠습니까?
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <div className="space-y-2 text-sm">
              {form.getValues().orders.slice(0, 5).map((order, i) => (
                <div key={i} className="flex justify-between border-b pb-2">
                  <span>
                    {i + 1}. {order.province} {order.city} ({order.cleaning_type})
                  </span>
                  <span className="text-muted-foreground">
                    {formatCurrency(order.price)}
                  </span>
                </div>
              ))}
              {form.getValues().orders.length > 5 && (
                <p className="text-muted-foreground">
                  외 {form.getValues().orders.length - 5}건...
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowConfirmDialog(false)}
            >
              취소
            </Button>
            <Button
              onClick={handleConfirmUpload}
              disabled={bulkCreateMutation.isPending}
            >
              {bulkCreateMutation.isPending ? '등록중...' : '확인'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
