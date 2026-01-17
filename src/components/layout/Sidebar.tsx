import { NavLink, useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import {
  LayoutDashboard,
  ClipboardList,
  FileUp,
  CheckSquare,
  Clock,
  Settings,
  LogOut,
  Users,
  MessageSquare,
} from 'lucide-react'

type NavItem = {
  title: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  children?: NavItem[]
  adminOnly?: boolean // admin 전용 메뉴
}

const navItems: NavItem[] = [
  {
    title: '대시보드',
    href: '/',
    icon: LayoutDashboard,
  },
  {
    title: '오더 일괄 등록',
    href: '/bulk-upload',
    icon: FileUp,
  },
  {
    title: '전체 오더',
    href: '/orders',
    icon: ClipboardList,
    children: [
      {
        title: '진행중 오더',
        href: '/orders/in-progress',
        icon: Clock,
      },
      {
        title: '완료된 오더',
        href: '/orders/completed',
        icon: CheckSquare,
      },
    ],
  },
  {
    title: '사용자 관리',
    href: '/users',
    icon: Users,
    adminOnly: true,
  },
  {
    title: '채팅 관리',
    href: '/chat',
    icon: MessageSquare,
  },
]

const roleLabels: Record<string, string> = {
  admin: '관리자',
  super: '중간관리자',
  user: '일반유저',
  cleaner: '청소부',
}

export function Sidebar() {
  const { user, signOut, role } = useAuth()
  const navigate = useNavigate()

  const handleLogout = async () => {
    await signOut()
    navigate('/login')
  }

  return (
    <div className="flex h-full w-64 flex-col border-r bg-background">
      <div className="flex h-16 items-center border-b px-6">
        <h1 className="text-xl font-bold text-primary">클린오더 관리자</h1>
      </div>
      <nav className="flex-1 space-y-1 p-4">
        {navItems
          .filter((item) => !item.adminOnly || role === 'admin' || role === 'super')
          .map((item) => (
          <div key={item.href}>
            <NavLink
              to={item.href}
              end={!!item.children}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )
              }
            >
              <item.icon className="h-5 w-5" />
              {item.title}
            </NavLink>
            {item.children && (
              <div className="ml-4 mt-1 space-y-1 border-l pl-4">
                {item.children.map((child) => (
                  <NavLink
                    key={child.href}
                    to={child.href}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      )
                    }
                  >
                    <child.icon className="h-4 w-4" />
                    {child.title}
                  </NavLink>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>
      <div className="border-t p-4 space-y-2">
        {user && (
          <div>
            <div className="px-3 mb-2 flex items-center gap-2">
              <p className="text-xs text-muted-foreground truncate">
                {user.email}
              </p>
              {role && (
                <span className={cn(
                  "shrink-0 px-2 py-0.5 text-xs font-medium rounded-full",
                  role === 'admin' ? "bg-primary text-primary-foreground" :
                  role === 'super' ? "bg-blue-100 text-blue-800" :
                  "bg-muted text-muted-foreground"
                )}>
                  {roleLabels[role] || role}
                </span>
              )}
            </div>
            <Button
              variant="ghost"
              className="w-full justify-start gap-3 text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={handleLogout}
            >
              <LogOut className="h-5 w-5" />
              로그아웃
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
