-- 마이그레이션: 기존 프로필 유저들에게 기본 역할 부여
-- 실행일: 2026-01-16

-- 1. super 역할 추가 (없는 경우)
DO $$
BEGIN
    -- user_role enum에 'super' 값이 없으면 추가
    IF NOT EXISTS (
        SELECT 1 FROM pg_enum
        WHERE enumlabel = 'super'
        AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'user_role')
    ) THEN
        ALTER TYPE user_role ADD VALUE 'super';
    END IF;
END $$;

-- 2. 기존 profiles 테이블의 모든 유저에게 기본 역할(user) 부여
-- user_roles 테이블에 없는 유저만 추가
INSERT INTO user_roles (user_id, role)
SELECT p.id, 'user'::user_role
FROM profiles p
WHERE NOT EXISTS (
    SELECT 1 FROM user_roles ur WHERE ur.user_id = p.id
);

-- 3. 관리자 계정 설정
UPDATE user_roles
SET role = 'admin'
WHERE user_id = (
    SELECT id FROM auth.users WHERE email = 'tlvh1098@gmail.com'
);

-- 4. 결과 확인용 쿼리 (실행 후 확인)
-- SELECT
--     p.id,
--     p.name,
--     p.display_name,
--     au.email,
--     ur.role
-- FROM profiles p
-- LEFT JOIN auth.users au ON p.id = au.id
-- LEFT JOIN user_roles ur ON p.id = ur.user_id
-- ORDER BY ur.role, p.created_at;
