import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Loader2, CheckCircle, Clock } from 'lucide-react'

interface RoleUpgradeRequestModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  userId?: string
  userEmail?: string
}

type RequestStatus = 'idle' | 'loading' | 'already_pending' | 'success'

export function RoleUpgradeRequestModal({
  open,
  onOpenChange,
  userId,
  userEmail,
}: RoleUpgradeRequestModalProps) {
  const [reason, setReason] = useState('')
  const [status, setStatus] = useState<RequestStatus>('idle')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // 모달이 열릴 때 기존 요청 확인
  useEffect(() => {
    if (open && userId) {
      checkExistingRequest()
    }
  }, [open, userId])

  const checkExistingRequest = async () => {
    if (!userId) return

    setStatus('loading')
    try {
      const { data, error } = await supabase
        .from('role_upgrade_requests')
        .select('id, status')
        .eq('user_id', userId)
        .eq('status', 'pending')
        .maybeSingle()

      if (error) {
        console.error('기존 요청 확인 오류:', error)
        setStatus('idle')
        return
      }

      if (data) {
        setStatus('already_pending')
      } else {
        setStatus('idle')
      }
    } catch (err) {
      console.error('기존 요청 확인 중 오류:', err)
      setStatus('idle')
    }
  }

  const handleSubmit = async () => {
    if (!userId) {
      toast.error('사용자 정보를 찾을 수 없습니다.')
      return
    }

    setIsSubmitting(true)
    try {
      const { error } = await supabase
        .from('role_upgrade_requests')
        .insert({
          user_id: userId,
          from_role: 'user',    // 현재 역할 (DB 컬럼명: from_role)
          to_role: 'super',     // 요청 역할 (DB 컬럼명: to_role)
          reason: reason.trim() || null,
          status: 'pending',
        })

      if (error) {
        console.error('등업 요청 오류:', error)
        toast.error('등업 요청에 실패했습니다: ' + error.message)
        return
      }

      setStatus('success')
      toast.success('등업 요청이 접수되었습니다.')
    } catch (err) {
      console.error('등업 요청 중 오류:', err)
      toast.error('등업 요청 중 오류가 발생했습니다.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleClose = () => {
    setReason('')
    setStatus('idle')
    onOpenChange(false)
  }

  // 로딩 중
  if (status === 'loading') {
    return (
      <Dialog open={open} onOpenChange={handleClose}>
        <DialogContent className="sm:max-w-md">
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        </DialogContent>
      </Dialog>
    )
  }

  // 이미 대기 중인 요청이 있는 경우
  if (status === 'already_pending') {
    return (
      <Dialog open={open} onOpenChange={handleClose}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-yellow-100">
              <Clock className="h-6 w-6 text-yellow-600" />
            </div>
            <DialogTitle className="text-center">요청 대기 중</DialogTitle>
            <DialogDescription className="text-center">
              이미 등업 요청이 접수되어 있습니다.
              <br />
              관리자의 승인을 기다려주세요.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button className="w-full" onClick={handleClose}>
              확인
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  // 요청 성공
  if (status === 'success') {
    return (
      <Dialog open={open} onOpenChange={handleClose}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100">
              <CheckCircle className="h-6 w-6 text-green-600" />
            </div>
            <DialogTitle className="text-center">요청 완료</DialogTitle>
            <DialogDescription className="text-center">
              등업 요청이 성공적으로 접수되었습니다.
              <br />
              관리자 승인 후 관리자 페이지에 접근할 수 있습니다.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button className="w-full" onClick={handleClose}>
              확인
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  // 기본 요청 폼
  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>관리자 권한 요청</DialogTitle>
          <DialogDescription>
            관리자 페이지 접근 권한을 요청합니다.
            <br />
            요청 사유를 입력하면 승인에 도움이 됩니다.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="email">이메일</Label>
            <div className="px-3 py-2 bg-muted rounded-md text-sm">
              {userEmail || '-'}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="reason">요청 사유 (선택)</Label>
            <Textarea
              id="reason"
              placeholder="예: 클린오더 서비스 운영 업무를 담당하게 되었습니다."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
            />
          </div>
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={handleClose}>
            취소
          </Button>
          <Button onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                요청 중...
              </>
            ) : (
              '요청하기'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
