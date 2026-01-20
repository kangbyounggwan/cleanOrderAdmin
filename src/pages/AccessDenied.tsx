import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Lock, LogOut } from 'lucide-react'
import { RoleUpgradeRequestModal } from '@/components/auth/RoleUpgradeRequestModal'

export function AccessDenied() {
  const { signOut, user } = useAuth()
  const navigate = useNavigate()
  const [isModalOpen, setIsModalOpen] = useState(false)

  const handleLogout = async () => {
    await signOut()
    navigate('/login')
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
            <Lock className="h-6 w-6 text-destructive" />
          </div>
          <CardTitle className="text-2xl font-bold">접근 권한 없음</CardTitle>
          <CardDescription className="mt-2">
            관리자 페이지에 접근할 권한이 없습니다.
            <br />
            관리자 권한이 필요하시면 요청해주세요.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button
            className="w-full"
            onClick={() => setIsModalOpen(true)}
          >
            관리자에게 등업 요청하기
          </Button>
          <Button
            variant="outline"
            className="w-full"
            onClick={handleLogout}
          >
            <LogOut className="mr-2 h-4 w-4" />
            로그아웃
          </Button>
        </CardContent>
      </Card>

      <RoleUpgradeRequestModal
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
        userId={user?.id}
        userEmail={user?.email}
      />
    </div>
  )
}
