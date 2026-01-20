import { Navigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { AccessDenied } from '@/pages/AccessDenied'

interface ProtectedRouteProps {
  children: React.ReactNode
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, loading, hasAdminAccess } = useAuth()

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

  // super 또는 admin이 아닌 경우 접근 거부 페이지 표시
  if (!hasAdminAccess) {
    return <AccessDenied />
  }

  return <>{children}</>
}
