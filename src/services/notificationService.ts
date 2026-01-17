import { supabase } from '@/lib/supabase'
import { v4 as uuidv4 } from 'uuid'

/**
 * Send a push notification to one or more users via Supabase Edge Function
 */
export async function sendPushNotification(
  userIds: string[],
  title: string,
  body: string,
  data: Record<string, any> = {}
): Promise<boolean> {
  try {
    if (!userIds || userIds.length === 0) {
      console.error('푸시 알림 전송 실패: 사용자 ID가 제공되지 않았습니다.')
      return false
    }

    console.log(`다음 사용자에게 푸시 알림 전송 시도: ${userIds.join(', ')}`)
    console.log('알림 데이터:', { title, body, data })

    const notificationType = data.type || 'job_notification'

    // Call edge function to send push notification
    const { error } = await supabase.functions.invoke('send-push-notification', {
      body: {
        userIds,
        title,
        body,
        data: {
          ...data,
          type: notificationType,
        },
      },
      headers: {
        'Cache-Control': 'no-cache',
      },
    })

    if (error) {
      console.error('푸시 알림 전송 중 오류:', error)
      return false
    }

    console.log('푸시 알림이 성공적으로 전송되었습니다.')
    return true
  } catch (error) {
    console.error('푸시 알림 전송 중 예기치 않은 오류:', error)
    return false
  }
}

/**
 * Send bid accepted notification to the applicant
 */
/**
 * Send chat message notification to a user
 */
export async function sendChatMessageNotification(
  userId: string,
  senderName: string,
  message: string,
  roomId: string
): Promise<boolean> {
  try {
    console.log(`채팅 알림 전송 - 수신자: ${userId}, 발신자: ${senderName}`)

    // 메시지 미리보기 (50자 제한)
    const previewMessage = message.length > 50 ? message.substring(0, 50) + '...' : message

    return await sendPushNotification(
      [userId],
      `${senderName}님의 메시지`,
      previewMessage,
      {
        type: 'chat_message',
        roomId,
        senderId: 'admin',
      }
    )
  } catch (error) {
    console.error('채팅 알림 전송 실패:', error)
    return false
  }
}

/**
 * Send bid accepted notification to the applicant
 */
export async function sendBidAcceptedNotification(
  userId: string,
  jobTitle: string,
  jobId: string
): Promise<boolean> {
  try {
    console.log(`낙찰 알림 전송 - 사용자: ${userId}, 작업: ${jobTitle}`)

    // 1. notifications 테이블에 알림 기록 저장
    const { error: dbError } = await supabase.from('notifications').insert({
      id: uuidv4(),
      user_id: userId,
      title: '낙찰 확정',
      content: `축하합니다! '${jobTitle}' 작업에 낙찰되었습니다.`,
      type: 'bid_accepted',
      job_id: jobId,
      is_read: false,
    })

    if (dbError) {
      console.error('알림 기록 저장 실패:', dbError)
      // DB 저장 실패해도 푸시는 시도
    }

    // 2. 푸시 알림 전송
    return await sendPushNotification(
      [userId],
      '낙찰 확정',
      `축하합니다! '${jobTitle}' 작업에 낙찰되었습니다.`,
      {
        type: 'bid_accepted',
        jobId,
      }
    )
  } catch (error) {
    console.error('낙찰 알림 전송 실패:', error)
    return false
  }
}
