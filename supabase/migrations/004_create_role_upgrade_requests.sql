-- =============================================================================
-- 등업 요청 테이블 (role_upgrade_requests)
-- =============================================================================
-- 용도: 일반 사용자(user)가 관리자 권한(super)을 요청할 때 사용
--
-- 흐름:
-- 1. 일반 사용자가 관리자 페이지 로그인 시도
-- 2. role이 user/cleaner인 경우 -> AccessDenied 화면 표시
-- 3. "관리자에게 등업 요청하기" 버튼 클릭
-- 4. 요청 데이터가 이 테이블에 INSERT됨
-- 5. admin이 사용자 관리 페이지에서 요청 확인 및 승인/거절
-- =============================================================================

-- 테이블 생성
-- 주의: current_role은 PostgreSQL 예약어이므로 from_role로 변경
CREATE TABLE IF NOT EXISTS role_upgrade_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  from_role TEXT NOT NULL DEFAULT 'user',      -- 현재 역할 (current_role은 예약어)
  to_role TEXT NOT NULL DEFAULT 'super',       -- 요청 역할 (requested_role → to_role)
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending',      -- pending, approved, rejected
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 인덱스 생성
CREATE INDEX IF NOT EXISTS idx_role_upgrade_requests_user_id ON role_upgrade_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_role_upgrade_requests_status ON role_upgrade_requests(status);

-- RLS 활성화
ALTER TABLE role_upgrade_requests ENABLE ROW LEVEL SECURITY;

-- 기존 정책 삭제 (있다면)
DROP POLICY IF EXISTS "Users can create own requests" ON role_upgrade_requests;
DROP POLICY IF EXISTS "Users can view pending request" ON role_upgrade_requests;
DROP POLICY IF EXISTS "Admins can manage all requests" ON role_upgrade_requests;

-- =============================================================================
-- RLS 정책
-- =============================================================================

-- 1. 모든 인증된 사용자는 자신의 요청을 생성할 수 있음
--    (일반 사용자가 AccessDenied 화면에서 등업 요청 시 사용)
CREATE POLICY "Users can create own requests"
  ON role_upgrade_requests FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- 2. 모든 인증된 사용자는 자신의 대기 중인 요청만 조회 가능
--    (중복 요청 방지를 위해 기존 pending 요청 확인용)
CREATE POLICY "Users can view pending request"
  ON role_upgrade_requests FOR SELECT
  USING (auth.uid() = user_id AND status = 'pending');

-- 3. admin은 모든 요청 조회/수정 가능
CREATE POLICY "Admins can manage all requests"
  ON role_upgrade_requests FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM user_roles
      WHERE user_roles.user_id = auth.uid() AND user_roles.role = 'admin'
    )
  );

-- =============================================================================
-- 트리거: updated_at 자동 업데이트
-- =============================================================================
CREATE OR REPLACE FUNCTION update_role_upgrade_requests_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS role_upgrade_requests_updated_at ON role_upgrade_requests;
CREATE TRIGGER role_upgrade_requests_updated_at
  BEFORE UPDATE ON role_upgrade_requests
  FOR EACH ROW
  EXECUTE FUNCTION update_role_upgrade_requests_updated_at();
