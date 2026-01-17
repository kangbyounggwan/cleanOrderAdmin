import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { LogOut } from 'lucide-react'

interface ProtectedRouteProps {
  children: React.ReactNode
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, loading, hasAdminAccess, role, signOut } = useAuth()
  const navigate = useNavigate()

  const handleLogout = async () => {
    await signOut()
    navigate('/login')
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    )
  }

  // 로그인하지 않은 경우
  if (!user) {
    return <Navigate to="/login" replace />
  }

  // super 또는 admin이 아닌 경우 접근 거부
  if (!hasAdminAccess) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30">
        <div className="text-center p-8 bg-background rounded-lg shadow-lg max-w-md">
          <h1 className="text-2xl font-bold text-destructive mb-4">접근 권한 없음</h1>
          <p className="text-muted-foreground mb-2">
            관리자 페이지에 접근할 권한이 없습니다.
          </p>
          <p className="text-sm text-muted-foreground mb-4">
            현재 역할: <span className="font-medium">{role || '일반 유저'}</span>
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            super 또는 admin 권한이 필요합니다.
          </p>
          <Button onClick={handleLogout} variant="outline" className="gap-2">
            <LogOut className="h-4 w-4" />
            다른 계정으로 로그인
          </Button>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
