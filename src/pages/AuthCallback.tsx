import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Loader2 } from 'lucide-react';

export function AuthCallback() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleCallback = async () => {
      try {
        // URL에서 인증 정보 확인
        const hashParams = new URLSearchParams(window.location.hash.substring(1));
        const queryParams = new URLSearchParams(window.location.search);

        // 해시 또는 쿼리 파라미터에서 토큰 추출
        const accessToken = hashParams.get('access_token') || queryParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token') || queryParams.get('refresh_token');
        const errorParam = hashParams.get('error') || queryParams.get('error');
        const errorDescription = hashParams.get('error_description') || queryParams.get('error_description');

        // 에러 처리
        if (errorParam) {
          console.error('OAuth 에러:', errorParam, errorDescription);
          setError(errorDescription || errorParam);
          setTimeout(() => navigate('/login'), 3000);
          return;
        }

        // 토큰이 있는 경우 세션 설정
        if (accessToken && refreshToken) {
          const { error: sessionError } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

          if (sessionError) {
            console.error('세션 설정 오류:', sessionError);
            setError('세션 설정에 실패했습니다.');
            setTimeout(() => navigate('/login'), 3000);
            return;
          }
        }

        // 세션 확인
        const { data: { session }, error: getSessionError } = await supabase.auth.getSession();

        if (getSessionError) {
          console.error('세션 확인 오류:', getSessionError);
          setError('세션 확인에 실패했습니다.');
          setTimeout(() => navigate('/login'), 3000);
          return;
        }

        if (session) {
          console.log('OAuth 로그인 성공:', session.user.email);
          navigate('/', { replace: true });
        } else {
          console.error('세션이 없습니다.');
          setError('로그인에 실패했습니다. 다시 시도해주세요.');
          setTimeout(() => navigate('/login'), 3000);
        }
      } catch (err) {
        console.error('OAuth 콜백 처리 오류:', err);
        setError('인증 처리 중 오류가 발생했습니다.');
        setTimeout(() => navigate('/login'), 3000);
      }
    };

    handleCallback();
  }, [navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/30">
      <div className="text-center space-y-4">
        {error ? (
          <>
            <p className="text-destructive font-medium">{error}</p>
            <p className="text-muted-foreground text-sm">로그인 페이지로 이동합니다...</p>
          </>
        ) : (
          <>
            <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
            <p className="text-muted-foreground">로그인 처리 중...</p>
          </>
        )}
      </div>
    </div>
  );
}
