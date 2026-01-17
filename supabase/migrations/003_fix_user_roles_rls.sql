-- user_roles RLS 순환 참조 문제 해결
-- Supabase SQL Editor에서 실행

-- ============================================
-- 방법 1: user_roles RLS 비활성화 (권장 - 간단함)
-- ============================================
ALTER TABLE user_roles DISABLE ROW LEVEL SECURITY;

-- ============================================
-- 방법 2: 또는 기존 정책 삭제 후 새로 생성
-- ============================================
-- DROP POLICY IF EXISTS "Admin can view all user_roles" ON user_roles;
-- DROP POLICY IF EXISTS "Admin can update user_roles" ON user_roles;
-- DROP POLICY IF EXISTS "Admin can insert user_roles" ON user_roles;

-- 본인 역할은 항상 조회 가능
-- CREATE POLICY "Users can view own role"
-- ON user_roles
-- FOR SELECT
-- USING (user_id = auth.uid());

-- admin은 모든 역할 조회/수정 가능
-- CREATE POLICY "Admin can manage all user_roles"
-- ON user_roles
-- FOR ALL
-- USING (
--     user_id = auth.uid()
--     OR
--     EXISTS (
--         SELECT 1 FROM user_roles ur
--         WHERE ur.user_id = auth.uid() AND ur.role = 'admin'
--     )
-- );
