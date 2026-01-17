-- 마이그레이션: Admin RLS 정책 추가
-- Supabase SQL Editor에서 실행

-- ============================================
-- 1. admin이 모든 job_applications 조회 가능
-- ============================================
CREATE POLICY "Admin can view all job_applications"
ON job_applications
FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM user_roles
        WHERE user_id = auth.uid()
        AND role = 'admin'
    )
);

-- ============================================
-- 2. admin이 모든 jobs 조회 가능
-- ============================================
CREATE POLICY "Admin can view all jobs"
ON jobs
FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM user_roles
        WHERE user_id = auth.uid()
        AND role = 'admin'
    )
);

-- ============================================
-- 3. admin이 모든 profiles 조회 가능
-- ============================================
CREATE POLICY "Admin can view all profiles"
ON profiles
FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM user_roles
        WHERE user_id = auth.uid()
        AND role = 'admin'
    )
);

-- ============================================
-- 4. admin이 user_roles 조회/수정 가능
-- ============================================
CREATE POLICY "Admin can view all user_roles"
ON user_roles
FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM user_roles
        WHERE user_id = auth.uid()
        AND role = 'admin'
    )
);

CREATE POLICY "Admin can update user_roles"
ON user_roles
FOR UPDATE
USING (
    EXISTS (
        SELECT 1 FROM user_roles
        WHERE user_id = auth.uid()
        AND role = 'admin'
    )
);

CREATE POLICY "Admin can insert user_roles"
ON user_roles
FOR INSERT
WITH CHECK (
    EXISTS (
        SELECT 1 FROM user_roles
        WHERE user_id = auth.uid()
        AND role = 'admin'
    )
);

-- ============================================
-- 5. super도 jobs, job_applications 조회 가능
-- ============================================
CREATE POLICY "Super can view all job_applications"
ON job_applications
FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM user_roles
        WHERE user_id = auth.uid()
        AND role = 'super'
    )
);

CREATE POLICY "Super can view all jobs"
ON jobs
FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM user_roles
        WHERE user_id = auth.uid()
        AND role = 'super'
    )
);

-- ============================================
-- 현재 유저 역할 확인
-- ============================================
SELECT
    au.email,
    p.name,
    p.display_name,
    ur.role,
    p.created_at
FROM profiles p
JOIN auth.users au ON p.id = au.id
LEFT JOIN user_roles ur ON p.id = ur.user_id
ORDER BY
    CASE ur.role
        WHEN 'admin' THEN 1
        WHEN 'super' THEN 2
        WHEN 'cleaner' THEN 3
        ELSE 4
    END,
    p.created_at;
