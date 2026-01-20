# 클린오더 관리자 로그인 및 권한 시스템

## 1. 개요

클린오더 관리자 시스템의 로그인 흐름, 권한 관리, 등업 요청 시스템을 정의합니다.

---

## 2. 로그인 방식

### 2.1 소셜 로그인
| 제공자 | 설명 |
|--------|------|
| **Google OAuth** | Google 계정으로 로그인 |
| **Apple OAuth** | Apple ID로 로그인 |

### 2.2 이메일 로그인
- 이메일 + 비밀번호 조합으로 로그인

---

## 3. 사용자 역할 (Role)

| 역할 | 설명 | 관리자 페이지 접근 |
|------|------|-------------------|
| `user` | 일반 사용자 | ❌ 불가 |
| `cleaner` | 청소 담당자 | ❌ 불가 |
| `super` | 중간 관리자 | ✅ 가능 (제한된 기능) |
| `admin` | 최고 관리자 | ✅ 가능 (전체 기능) |

---

## 4. 로그인 흐름도

```
┌─────────────────────────────────────────────────────────────────────┐
│                         로그인 페이지 (/login)                        │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │              소셜 로그인 (Google / Apple)                     │   │
│  └─────────────────────────────────────────────────────────────┘   │
│                              또는                                   │
│  ┌─────────────────────────────────────────────────────────────┐   │
│  │              이메일 / 비밀번호 로그인                          │   │
│  └─────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────┘
                                 │
                                 ▼
                    ┌────────────────────────┐
                    │   Supabase 인증 처리    │
                    │   (signInWithPassword  │
                    │    또는 OAuth)         │
                    └────────────────────────┘
                                 │
                                 ▼
                    ┌────────────────────────┐
                    │   AuthContext          │
                    │   - 세션 저장          │
                    │   - user_roles 조회    │
                    │   - role 상태 설정     │
                    └────────────────────────┘
                                 │
                                 ▼
                    ┌────────────────────────┐
                    │   ProtectedRoute       │
                    │   hasAdminAccess 확인  │
                    └────────────────────────┘
                                 │
              ┌──────────────────┴──────────────────┐
              ▼                                     ▼
    ┌─────────────────────┐             ┌─────────────────────┐
    │  role: user/cleaner │             │  role: super/admin  │
    │  hasAdminAccess:    │             │  hasAdminAccess:    │
    │  false              │             │  true               │
    └─────────────────────┘             └─────────────────────┘
              │                                     │
              ▼                                     ▼
    ┌─────────────────────┐             ┌─────────────────────┐
    │   AccessDenied      │             │   대시보드 (/)      │
    │   페이지 표시        │             │   정상 접근         │
    │                     │             │                     │
    │   "관리자에게       │             │   super: 제한된 기능 │
    │    등업 요청하기"   │             │   admin: 전체 기능   │
    │   버튼 제공         │             │                     │
    └─────────────────────┘             └─────────────────────┘
```

---

## 5. 상세 로그인 흐름

### 5.1 이메일 로그인

```typescript
// 1. 사용자 입력
const email = "user@example.com"
const password = "password123"

// 2. Supabase 인증
const { data, error } = await supabase.auth.signInWithPassword({
  email,
  password,
})

// 3. 성공 시 AuthContext에서 자동 처리
// - onAuthStateChange 이벤트 발생
// - user_roles 테이블에서 역할 조회
// - role 상태 업데이트

// 4. ProtectedRoute에서 권한 확인
// - hasAdminAccess = (role === 'super' || role === 'admin')
// - false면 AccessDenied, true면 대시보드
```

### 5.2 소셜 로그인 (Google/Apple)

```typescript
// 1. OAuth 요청
const { data, error } = await supabase.auth.signInWithOAuth({
  provider: 'google', // 또는 'apple'
  options: {
    redirectTo: `${window.location.origin}/auth/callback`,
  },
})

// 2. 사용자가 Google/Apple에서 인증

// 3. /auth/callback으로 리다이렉트
// - URL 파라미터에서 토큰 추출
// - supabase.auth.setSession() 호출

// 4. AuthContext에서 자동 처리
// - 이메일 로그인과 동일한 흐름
```

### 5.3 OAuth 콜백 처리

```
브라우저 URL: /auth/callback#access_token=xxx&refresh_token=xxx
                    │
                    ▼
          ┌─────────────────────┐
          │  AuthCallback.tsx   │
          │  - URL 파싱         │
          │  - 토큰 추출        │
          │  - setSession()     │
          └─────────────────────┘
                    │
                    ▼
          ┌─────────────────────┐
          │  세션 확인          │
          │  - getSession()     │
          └─────────────────────┘
                    │
         ┌──────────┴──────────┐
         ▼                     ▼
    세션 있음               세션 없음
    navigate('/')          navigate('/login')
```

---

## 6. 역할별 권한

### 6.1 user / cleaner (일반 사용자)

```
┌─────────────────────────────────────────────────────────────┐
│                    AccessDenied 화면                         │
│                                                              │
│                    🔒 접근 권한 없음                          │
│                                                              │
│     관리자 페이지에 접근할 권한이 없습니다.                    │
│     관리자 권한이 필요하시면 요청해주세요.                     │
│                                                              │
│     ┌─────────────────────────────────────┐                 │
│     │     관리자에게 등업 요청하기          │                 │
│     └─────────────────────────────────────┘                 │
│                                                              │
│     ┌─────────────────────────────────────┐                 │
│     │           로그아웃                    │                 │
│     └─────────────────────────────────────┘                 │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

- 관리자 페이지 접근 **불가**
- 로그인 후 AccessDenied 화면 표시
- **"관리자에게 등업 요청하기"** 버튼 제공

### 6.2 super (중간 관리자)

| 기능 | 가능 여부 |
|------|----------|
| 대시보드 조회 | ✅ |
| 주문 관리 (조회, 상태 변경) | ✅ |
| 채팅 관리 | ✅ |
| 사용자 목록 조회 | ✅ |
| **역할 변경** | ❌ 불가 |
| **등업 요청 승인/거절** | ❌ 불가 |

### 6.3 admin (최고 관리자)

| 기능 | 가능 여부 |
|------|----------|
| 모든 super 기능 | ✅ |
| **사용자 역할 변경** | ✅ admin 전용 |
| **등업 요청 승인/거절** | ✅ admin 전용 |
| 사용자 삭제/정지 | ✅ admin 전용 |

---

## 7. 등업 요청 시스템

### 7.1 등업 요청 흐름

```
┌─────────────────────────────────────────────────────────────────┐
│  [1단계] 일반 사용자 - AccessDenied 화면                          │
│                                                                  │
│         "관리자에게 등업 요청하기" 버튼 클릭                       │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│  [2단계] RoleUpgradeRequestModal                                 │
│                                                                  │
│  ┌─ 기존 대기 요청 확인 ─────────────────────────────────────┐   │
│  │  SELECT * FROM role_upgrade_requests                       │   │
│  │  WHERE user_id = :userId AND status = 'pending'            │   │
│  └────────────────────────────────────────────────────────────┘   │
│                              │                                    │
│              ┌───────────────┴───────────────┐                   │
│              ▼                               ▼                    │
│       이미 요청 있음                    요청 없음                  │
│       "요청 대기 중"                   요청 폼 표시                │
│       안내 표시                                                   │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼ (요청 없는 경우)
┌─────────────────────────────────────────────────────────────────┐
│  [3단계] 요청 제출                                                │
│                                                                  │
│  INSERT INTO role_upgrade_requests (                             │
│    user_id,                                                      │
│    current_role,    -- 'user'                                    │
│    requested_role,  -- 'super'                                   │
│    reason,          -- 사용자 입력 (선택)                         │
│    status           -- 'pending'                                 │
│  )                                                               │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│  [4단계] Admin - 사용자 관리 페이지                               │
│                                                                  │
│  ┌─ 등업 요청 탭 ───────────────────────────────────────────┐    │
│  │                                                          │    │
│  │  이름     │ 이메일        │ 요청 사유   │ 요청일  │ 액션 │    │
│  │  홍길동   │ user@ex.com  │ 업무용...   │ 01-20  │ ✅ ❌│    │
│  │                                                          │    │
│  └──────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
                              │
              ┌───────────────┴───────────────┐
              ▼                               ▼
┌──────────────────────┐         ┌──────────────────────┐
│  [5-A] 승인           │         │  [5-B] 거절           │
│                      │         │                      │
│  1. user_roles       │         │  1. 요청 상태만       │
│     UPDATE/INSERT    │         │     'rejected'로     │
│     role = 'super'   │         │     변경             │
│                      │         │                      │
│  2. 요청 상태        │         │                      │
│     'approved'로     │         │                      │
│     변경             │         │                      │
└──────────────────────┘         └──────────────────────┘
```

### 7.2 등업 요청 상태

| 상태 | 설명 |
|------|------|
| `pending` | 대기 중 (요청 후 기본 상태) |
| `approved` | 승인됨 (역할이 super로 변경됨) |
| `rejected` | 거절됨 |

### 7.3 데이터베이스 테이블

```sql
-- 주의: current_role은 PostgreSQL 예약어이므로 from_role 사용
CREATE TABLE role_upgrade_requests (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL,         -- 요청자 ID
  from_role TEXT DEFAULT 'user', -- 현재 역할 (예약어 회피)
  to_role TEXT DEFAULT 'super',  -- 요청 역할
  reason TEXT,                   -- 요청 사유 (선택)
  status TEXT DEFAULT 'pending', -- pending, approved, rejected
  reviewed_by UUID,              -- 처리한 admin ID
  reviewed_at TIMESTAMPTZ,       -- 처리 일시
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);
```

### 7.4 RLS 정책

```sql
-- 1. 모든 인증된 사용자는 자신의 요청을 생성할 수 있음
--    (AccessDenied 화면에서 등업 요청 시 사용)
CREATE POLICY "Users can create own requests"
  ON role_upgrade_requests FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- 2. 사용자는 자신의 대기 중인 요청만 조회 가능
--    (중복 요청 방지를 위한 확인용)
CREATE POLICY "Users can view pending request"
  ON role_upgrade_requests FOR SELECT
  USING (auth.uid() = user_id AND status = 'pending');

-- 3. admin은 모든 요청 조회/수정 가능
CREATE POLICY "Admins can manage all requests"
  ON role_upgrade_requests FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM user_roles
      WHERE user_roles.user_id = auth.uid() AND role = 'admin'
    )
  );
```

---

## 8. 구현된 파일 목록

### 8.1 신규 생성 파일

| 파일 | 설명 |
|------|------|
| `src/components/auth/SocialLoginButtons.tsx` | Google/Apple 소셜 로그인 버튼 |
| `src/components/auth/RoleUpgradeRequestModal.tsx` | 등업 요청 모달 |
| `src/pages/AccessDenied.tsx` | 접근 불가 화면 |
| `src/pages/AuthCallback.tsx` | OAuth 콜백 처리 |
| `supabase/migrations/004_create_role_upgrade_requests.sql` | 등업 요청 테이블 |

### 8.2 수정된 파일

| 파일 | 변경 내용 |
|------|----------|
| `src/pages/Login.tsx` | 소셜 로그인 버튼 추가, 로딩 상태 처리 |
| `src/components/ProtectedRoute.tsx` | AccessDenied 컴포넌트 연동 |
| `src/pages/UserManagement.tsx` | 등업 요청 탭 추가 (admin 전용) |
| `src/App.tsx` | `/auth/callback` 라우트 추가 |

---

## 9. 라우트 구조

```
/login              → Login.tsx (공개)
                      - 소셜 로그인 (Google, Apple)
                      - 이메일/비밀번호 로그인

/auth/callback      → AuthCallback.tsx (공개)
                      - OAuth 콜백 처리
                      - 토큰 파싱 및 세션 설정

/                   → Dashboard.tsx (보호됨)
                      - ProtectedRoute로 감싸짐
                      - hasAdminAccess 확인
                      - false → AccessDenied 표시
                      - true → 대시보드 표시

/users              → UserManagement.tsx (보호됨, admin 전용 기능 포함)
                      - 사용자 목록 탭: 모든 관리자
                      - 등업 요청 탭: admin만 표시/처리
```

---

## 10. 핵심 컴포넌트 설명

### 10.1 AuthContext

```typescript
interface AuthContextType {
  user: User | null           // 현재 로그인한 사용자
  session: Session | null     // Supabase 세션
  loading: boolean            // 초기 로딩 상태
  role: UserRole              // 'user' | 'super' | 'admin' | 'cleaner' | null
  hasAdminAccess: boolean     // super 또는 admin이면 true
  signIn: (email, password) => Promise<{ error }>
  signOut: () => Promise<void>
}
```

### 10.2 ProtectedRoute

```typescript
export function ProtectedRoute({ children }) {
  const { user, loading, hasAdminAccess } = useAuth()

  if (loading) return <로딩 스피너>

  if (!user) return <Navigate to="/login" />

  if (!hasAdminAccess) return <AccessDenied />  // 👈 핵심

  return children
}
```

### 10.3 AccessDenied

```typescript
export function AccessDenied() {
  return (
    <Card>
      <h1>🔒 접근 권한 없음</h1>
      <p>관리자 페이지에 접근할 권한이 없습니다.</p>

      <Button onClick={() => setIsModalOpen(true)}>
        관리자에게 등업 요청하기
      </Button>

      <Button onClick={handleLogout}>
        로그아웃
      </Button>

      <RoleUpgradeRequestModal ... />
    </Card>
  )
}
```

---

## 11. Supabase 설정 필요 사항

### 11.1 OAuth 설정 (Supabase Dashboard)

1. **Authentication > Providers**에서 Google, Apple 활성화
2. 각 Provider의 Client ID, Secret 설정
3. **Redirect URLs**에 추가:
   - 개발: `http://localhost:5174/auth/callback`
   - 프로덕션: `https://your-domain.com/auth/callback`

### 11.2 마이그레이션 적용

```bash
# Supabase CLI 사용 시
supabase db push

# 또는 Supabase Dashboard > SQL Editor에서 직접 실행
# 파일: supabase/migrations/004_create_role_upgrade_requests.sql
```

---

## 12. 테스트 시나리오

### 12.1 일반 사용자 로그인 테스트

1. user_roles에 역할이 없거나 `user`인 계정으로 로그인
2. AccessDenied 화면이 표시되는지 확인
3. "등업 요청하기" 버튼 클릭
4. 요청 모달이 열리는지 확인
5. 사유 입력 후 요청 제출
6. 다시 버튼 클릭 시 "이미 요청 대기 중" 표시되는지 확인

### 12.2 Admin 등업 처리 테스트

1. admin 계정으로 로그인
2. 사용자 관리 > 등업 요청 탭 이동
3. 대기 중인 요청 목록 확인
4. 승인 버튼 클릭 → user_roles 업데이트 확인
5. 거절 버튼 클릭 → 요청 상태만 변경 확인

### 12.3 소셜 로그인 테스트

1. Google 로그인 버튼 클릭
2. Google 인증 페이지로 리다이렉트 확인
3. 인증 완료 후 `/auth/callback`으로 돌아오는지 확인
4. 세션 설정 후 권한에 따라 대시보드/AccessDenied 표시 확인

---

## 13. 향후 개선 사항

- [ ] 이메일 알림: 등업 요청 시 admin에게 알림
- [ ] 푸시 알림: 요청 승인/거절 시 사용자에게 알림
- [ ] 요청 이력 조회: 사용자가 자신의 요청 이력 확인
- [ ] 요청 사유 템플릿 제공
- [ ] 등업 요청 만료 기능 (일정 기간 후 자동 거절)
