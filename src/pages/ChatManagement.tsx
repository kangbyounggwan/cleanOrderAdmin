import { useState, useEffect, useRef, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { ko } from 'date-fns/locale'
import { supabase } from '@/lib/supabase'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  MessageSquare,
  Search,
  Send,
  Star,
  MoreVertical,
  Loader2,
  User,
  Clock,
  Phone,
  FileText,
  Save,
  MapPin,
  Calendar,
  Banknote,
  ClipboardList,
} from 'lucide-react'
import { toast } from 'sonner'
import { sendChatMessageNotification } from '@/services/notificationService'

interface ChatRoom {
  id: string
  participant1_id: string
  participant2_id: string
  created_at: string | null
  other_user: {
    id: string
    name: string
    display_name: string | null
    avatar_url: string | null
    phone: string | null
    user_type: string | null
  }
  last_message: string | null
  last_message_time: string | null
  unread_count: number
}

interface ChatMessage {
  id: string
  content: string
  sender_id: string
  room_id: string
  created_at: string
  is_read: boolean
}

// JSON 메시지 타입들
interface JobInquiryMessage {
  type: 'job_inquiry'
  jobId: string
  title: string
  price: number
  date: string
  location: string
  thumbnail?: string
  text: string
}

interface ProgressRequestMessage {
  type: 'progress_request'
  jobId: string
  jobTitle: string
  text: string
}

type ParsedMessage = JobInquiryMessage | ProgressRequestMessage | { type: 'text'; text: string }

// 메시지 파싱 함수
const parseMessage = (content: string): ParsedMessage => {
  try {
    const parsed = JSON.parse(content)
    if (parsed.type === 'job_inquiry' || parsed.type === 'progress_request') {
      return parsed
    }
    return { type: 'text', text: content }
  } catch {
    return { type: 'text', text: content }
  }
}

// 메시지 미리보기 파싱
const parseMessageForPreview = (content: string | null): string => {
  if (!content || typeof content !== 'string') {
    return ''
  }

  try {
    const parsedMsg = JSON.parse(content)
    if (parsedMsg.type === 'job_inquiry') {
      return `📋 "${parsedMsg.title}" 오더 문의`
    }
    if (parsedMsg.type === 'progress_request') {
      return `⏰ 진행 상황 요청: "${parsedMsg.jobTitle}"`
    }
  } catch {
    // Not a JSON message
  }

  return content.length > 50 ? content.substring(0, 50) + '...' : content
}

// 가격 포맷팅
const formatPrice = (price: number): string => {
  return new Intl.NumberFormat('ko-KR').format(price) + '원'
}

// 관리자 ID (실제 서비스와 동일하게 설정)
const ADMIN_USER_ID = '00000000-0000-0000-0000-000000000000'

// 거래 정보 타입
interface UserTransaction {
  id: string
  job_id: string
  job_title: string
  status: string
  bid_amount: number | null
  created_at: string
  job_status: string | null
  job_date: string
}

export function ChatManagement() {
  const queryClient = useQueryClient()
  const [selectedRoom, setSelectedRoom] = useState<ChatRoom | null>(null)
  const [messageInput, setMessageInput] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [filter, setFilter] = useState<'all' | 'unread' | 'starred'>('all')
  const [memo, setMemo] = useState('')
  const [infoTab, setInfoTab] = useState<'user-info' | 'orders'>('user-info')
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // 현재 로그인한 관리자 정보
  const { data: adminUser } = useQuery({
    queryKey: ['admin-user'],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser()
      return user
    },
  })

  // 채팅방 목록 조회
  const { data: chatRooms = [], isLoading: roomsLoading } = useQuery({
    queryKey: ['chat-rooms', searchTerm],
    queryFn: async () => {
      // 모든 채팅방 조회
      const { data: rooms, error } = await supabase
        .from('chat_rooms')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) throw error
      if (!rooms || rooms.length === 0) return []

      // 각 채팅방의 상대방 정보와 마지막 메시지 조회
      const roomsWithDetails = await Promise.all(
        rooms.map(async (room) => {
          // 관리자가 아닌 참가자 ID 찾기
          const otherUserId = room.participant1_id === adminUser?.id
            ? room.participant2_id
            : room.participant1_id

          // 상대방 정보 조회
          const { data: userData } = await supabase
            .from('profiles')
            .select('id, name, display_name, avatar_url, phone, user_type')
            .eq('id', otherUserId)
            .single()

          // 마지막 메시지 조회
          const { data: lastMsg } = await supabase
            .from('chat_messages')
            .select('content, created_at')
            .eq('room_id', room.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .single()

          // 읽지 않은 메시지 수 조회
          const { count } = await supabase
            .from('chat_messages')
            .select('id', { count: 'exact', head: true })
            .eq('room_id', room.id)
            .eq('is_read', false)
            .neq('sender_id', adminUser?.id || '')

          return {
            ...room,
            other_user: userData || {
              id: otherUserId,
              name: '알 수 없음',
              display_name: null,
              avatar_url: null,
              phone: null,
              user_type: null,
            },
            last_message: lastMsg?.content || null,
            last_message_time: lastMsg?.created_at || null,
            unread_count: count || 0,
          } as ChatRoom
        })
      )

      // 검색어 필터링
      if (searchTerm) {
        return roomsWithDetails.filter(room =>
          room.other_user.name.includes(searchTerm) ||
          room.other_user.display_name?.includes(searchTerm) ||
          room.other_user.phone?.includes(searchTerm)
        )
      }

      return roomsWithDetails
    },
    enabled: !!adminUser,
  })

  // 선택된 채팅방의 메시지 조회
  const { data: messages = [], isLoading: messagesLoading } = useQuery({
    queryKey: ['chat-messages', selectedRoom?.id],
    queryFn: async () => {
      if (!selectedRoom) return []

      const { data, error } = await supabase
        .from('chat_messages')
        .select('*')
        .eq('room_id', selectedRoom.id)
        .order('created_at', { ascending: true })

      if (error) throw error

      // 메시지 읽음 처리
      if (data && data.length > 0) {
        await supabase
          .from('chat_messages')
          .update({ is_read: true })
          .eq('room_id', selectedRoom.id)
          .neq('sender_id', adminUser?.id || '')
      }

      return data as ChatMessage[]
    },
    enabled: !!selectedRoom,
    refetchInterval: 3000, // 3초마다 새 메시지 확인
  })

  // 선택된 사용자의 거래 정보 조회 (지원/낙찰)
  const { data: userTransactions = [], isLoading: transactionsLoading } = useQuery({
    queryKey: ['user-transactions', selectedRoom?.other_user?.id],
    queryFn: async () => {
      if (!selectedRoom?.other_user?.id) return []

      const { data, error } = await supabase
        .from('job_applications')
        .select(`
          id,
          job_id,
          status,
          bid_amount,
          created_at,
          jobs:job_id (
            title,
            status,
            date
          )
        `)
        .eq('applicant_id', selectedRoom.other_user.id)
        .order('created_at', { ascending: false })
        .limit(10)

      if (error) throw error

      return (data || []).map((item: any) => ({
        id: item.id,
        job_id: item.job_id,
        job_title: item.jobs?.title || '삭제된 오더',
        status: item.status,
        bid_amount: item.bid_amount,
        created_at: item.created_at,
        job_status: item.jobs?.status || null,
        job_date: item.jobs?.date || '-',
      })) as UserTransaction[]
    },
    enabled: !!selectedRoom?.other_user?.id,
  })

  // 선택된 사용자의 메모 조회
  const { data: savedMemo } = useQuery({
    queryKey: ['user-memo', selectedRoom?.other_user?.id],
    queryFn: async () => {
      if (!selectedRoom?.other_user?.id || !adminUser?.id) return null

      const { data, error } = await supabase
        .from('admin_user_memos')
        .select('*')
        .eq('target_user_id', selectedRoom.other_user.id)
        .eq('admin_id', adminUser.id)
        .single()

      if (error && error.code !== 'PGRST116') throw error // PGRST116: no rows found
      return data
    },
    enabled: !!selectedRoom?.other_user?.id && !!adminUser?.id,
  })

  // 메모가 로드되면 state에 반영
  useEffect(() => {
    if (savedMemo?.memo) {
      setMemo(savedMemo.memo)
    } else {
      setMemo('')
    }
  }, [savedMemo, selectedRoom?.id])

  // 메모 저장 mutation
  const saveMemoMutation = useMutation({
    mutationFn: async (memoText: string) => {
      if (!selectedRoom?.other_user?.id || !adminUser?.id) {
        throw new Error('사용자 정보가 없습니다')
      }

      // upsert: 있으면 update, 없으면 insert
      const { error } = await supabase
        .from('admin_user_memos')
        .upsert({
          admin_id: adminUser.id,
          target_user_id: selectedRoom.other_user.id,
          memo: memoText,
          updated_at: new Date().toISOString(),
        }, {
          onConflict: 'admin_id,target_user_id',
        })

      if (error) throw error
    },
    onSuccess: () => {
      toast.success('메모가 저장되었습니다')
      queryClient.invalidateQueries({ queryKey: ['user-memo', selectedRoom?.other_user?.id] })
    },
    onError: (error) => {
      toast.error(`메모 저장 실패: ${error.message}`)
    },
  })

  // 메시지 전송
  const sendMessageMutation = useMutation({
    mutationFn: async (content: string) => {
      if (!selectedRoom || !adminUser) throw new Error('채팅방을 선택해주세요')

      const { error } = await supabase.from('chat_messages').insert({
        content,
        sender_id: adminUser.id,
        room_id: selectedRoom.id,
        is_read: false,
      })

      if (error) throw error

      // 푸시 알림 전송 (상대방에게)
      try {
        await sendChatMessageNotification(
          selectedRoom.other_user.id,
          '클린오더 관리자',
          content,
          selectedRoom.id
        )
      } catch (pushError) {
        console.error('푸시 알림 전송 실패:', pushError)
        // 푸시 알림 실패해도 메시지 전송은 성공으로 처리
      }
    },
    onSuccess: () => {
      setMessageInput('')
      queryClient.invalidateQueries({ queryKey: ['chat-messages', selectedRoom?.id] })
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] })
    },
    onError: (error) => {
      toast.error(`메시지 전송 실패: ${error.message}`)
    },
  })

  // 메시지 전송 핸들러
  const handleSendMessage = () => {
    if (!messageInput.trim()) return
    sendMessageMutation.mutate(messageInput)
  }

  // 키보드 이벤트 핸들러
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSendMessage()
    }
  }

  // 메시지 목록 스크롤
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // 실시간 메시지 구독
  useEffect(() => {
    const channel = supabase
      .channel('chat-messages-changes')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_messages',
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ['chat-messages'] })
          queryClient.invalidateQueries({ queryKey: ['chat-rooms'] })
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [queryClient])

  // 시간 포맷팅
  const formatTime = (dateStr: string | null) => {
    if (!dateStr) return ''
    const date = new Date(dateStr)
    const now = new Date()
    const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24))

    if (diffDays === 0) {
      return format(date, 'HH:mm')
    } else if (diffDays < 7) {
      return format(date, 'E HH:mm', { locale: ko })
    } else {
      return format(date, 'yy.MM.dd', { locale: ko })
    }
  }

  // 필터링 및 시간순 정렬된 채팅방 목록 (메모이제이션)
  const filteredRooms = useMemo(() => {
    return chatRooms
      .filter(room => {
        if (filter === 'unread') return room.unread_count > 0
        return true
      })
      .sort((a, b) => {
        // 최신 메시지 시간순으로 정렬 (내림차순)
        const timeA = a.last_message_time ? new Date(a.last_message_time).getTime() : 0
        const timeB = b.last_message_time ? new Date(b.last_message_time).getTime() : 0
        return timeB - timeA
      })
  }, [chatRooms, filter])

  return (
    <div className="flex flex-col h-full">
      <div className="mb-4">
        <h1 className="text-2xl font-bold">채팅 관리</h1>
        <p className="text-muted-foreground">사용자들과의 채팅을 관리합니다</p>
      </div>

      <div className="flex-1 flex gap-4 min-h-0">
        {/* 왼쪽: 채팅방 목록 */}
        <Card className="w-[380px] flex flex-col">
          <CardHeader className="pb-2">
            {/* 필터 탭 */}
            <Tabs value={filter} onValueChange={(v) => setFilter(v as any)} className="w-full">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="all" className="text-xs">전체</TabsTrigger>
                <TabsTrigger value="unread" className="text-xs">안 읽음</TabsTrigger>
                <TabsTrigger value="starred" className="text-xs">즐겨찾기</TabsTrigger>
              </TabsList>
            </Tabs>

            {/* 검색 */}
            <div className="relative mt-2">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="검색해 보세요."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
          </CardHeader>

          <CardContent className="flex-1 p-0 overflow-hidden">
            <ScrollArea className="h-full">
              {roomsLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : filteredRooms.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
                  <MessageSquare className="h-12 w-12 mb-2" />
                  <p>채팅 내역이 없습니다</p>
                </div>
              ) : (
                <div className="divide-y">
                  {filteredRooms.map((room) => (
                    <div
                      key={room.id}
                      onClick={() => setSelectedRoom(room)}
                      className={`flex items-start gap-3 p-3 cursor-pointer hover:bg-muted/50 transition-colors ${
                        selectedRoom?.id === room.id ? 'bg-muted' : ''
                      }`}
                    >
                      <Avatar className="h-10 w-10">
                        <AvatarImage src={room.other_user.avatar_url || undefined} />
                        <AvatarFallback>
                          {room.other_user.name?.charAt(0) || 'U'}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-sm truncate">
                            {room.other_user.display_name || room.other_user.name}
                          </span>
                          <span className="text-xs text-muted-foreground shrink-0">
                            {formatTime(room.last_message_time)}
                          </span>
                        </div>
                        <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">
                          {parseMessageForPreview(room.last_message) || '메시지가 없습니다'}
                        </p>
                      </div>
                      {room.unread_count > 0 && (
                        <Badge variant="destructive" className="rounded-full h-5 min-w-[20px] flex items-center justify-center">
                          {room.unread_count}
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </CardContent>
        </Card>

        {/* 중앙: 채팅 내용 */}
        <Card className="flex-1 flex flex-col min-w-0">
          {selectedRoom ? (
            <>
              {/* 채팅방 헤더 */}
              <CardHeader className="border-b py-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={selectedRoom.other_user.avatar_url || undefined} />
                      <AvatarFallback>
                        {selectedRoom.other_user.name?.charAt(0) || 'U'}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">
                          {selectedRoom.other_user.display_name || selectedRoom.other_user.name}
                        </span>
                        {selectedRoom.other_user.user_type && (
                          <Badge variant="outline" className="text-xs">
                            {selectedRoom.other_user.user_type === 'cleaner' ? '청소부' : '의뢰인'}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                  <Button variant="ghost" size="icon">
                    <MoreVertical className="h-5 w-5" />
                  </Button>
                </div>
              </CardHeader>

              {/* 메시지 영역 */}
              <CardContent className="flex-1 p-4 overflow-hidden">
                <ScrollArea className="h-full pr-4">
                  {messagesLoading ? (
                    <div className="flex items-center justify-center h-full">
                      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
                      <MessageSquare className="h-12 w-12 mb-2" />
                      <p>메시지가 없습니다</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {messages.map((msg, index) => {
                        const isAdmin = msg.sender_id === adminUser?.id
                        const showDate = index === 0 ||
                          format(new Date(messages[index - 1].created_at), 'yyyy-MM-dd') !==
                          format(new Date(msg.created_at), 'yyyy-MM-dd')
                        const parsedMsg = parseMessage(msg.content)

                        return (
                          <div key={msg.id}>
                            {showDate && (
                              <div className="flex justify-center my-4">
                                <span className="text-xs text-muted-foreground bg-muted px-3 py-1 rounded-full">
                                  {format(new Date(msg.created_at), 'yyyy년 M월 d일', { locale: ko })}
                                </span>
                              </div>
                            )}
                            <div className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}>
                              <div className={`flex items-end gap-2 max-w-[70%] ${isAdmin ? 'flex-row-reverse' : ''}`}>
                                {!isAdmin && (
                                  <Avatar className="h-8 w-8">
                                    <AvatarImage src={selectedRoom.other_user.avatar_url || undefined} />
                                    <AvatarFallback>
                                      {selectedRoom.other_user.name?.charAt(0) || 'U'}
                                    </AvatarFallback>
                                  </Avatar>
                                )}
                                <div>
                                  {/* job_inquiry 타입 메시지 - 카드 형식 */}
                                  {parsedMsg.type === 'job_inquiry' && (
                                    <div className="bg-white border rounded-xl overflow-hidden shadow-sm max-w-[280px]">
                                      {parsedMsg.thumbnail && (
                                        <div className="h-32 bg-muted">
                                          <img
                                            src={parsedMsg.thumbnail}
                                            alt={parsedMsg.title}
                                            className="w-full h-full object-cover"
                                          />
                                        </div>
                                      )}
                                      <div className="p-3 space-y-2">
                                        <div className="flex items-center gap-1.5 text-primary">
                                          <ClipboardList className="h-4 w-4" />
                                          <span className="text-xs font-medium">오더 문의</span>
                                        </div>
                                        <h4 className="font-semibold text-sm line-clamp-2">{parsedMsg.title}</h4>
                                        <div className="space-y-1 text-xs text-muted-foreground">
                                          <div className="flex items-center gap-1.5">
                                            <Banknote className="h-3.5 w-3.5" />
                                            <span className="font-medium text-foreground">{formatPrice(parsedMsg.price)}</span>
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            <Calendar className="h-3.5 w-3.5" />
                                            <span>{parsedMsg.date}</span>
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            <MapPin className="h-3.5 w-3.5" />
                                            <span>{parsedMsg.location}</span>
                                          </div>
                                        </div>
                                        <p className="text-xs text-muted-foreground pt-1 border-t">
                                          {parsedMsg.text}
                                        </p>
                                      </div>
                                    </div>
                                  )}

                                  {/* progress_request 타입 메시지 - 요청 형식 */}
                                  {parsedMsg.type === 'progress_request' && (
                                    <div className={`rounded-xl overflow-hidden max-w-[280px] ${
                                      isAdmin ? 'bg-primary text-primary-foreground' : 'bg-amber-50 border border-amber-200'
                                    }`}>
                                      <div className="p-3 space-y-2">
                                        <div className={`flex items-center gap-1.5 ${
                                          isAdmin ? 'text-primary-foreground/80' : 'text-amber-600'
                                        }`}>
                                          <Clock className="h-4 w-4" />
                                          <span className="text-xs font-medium">진행 상황 요청</span>
                                        </div>
                                        <h4 className={`font-semibold text-sm ${
                                          isAdmin ? '' : 'text-amber-900'
                                        }`}>
                                          {parsedMsg.jobTitle}
                                        </h4>
                                        <p className={`text-xs ${
                                          isAdmin ? 'text-primary-foreground/90' : 'text-amber-700'
                                        }`}>
                                          {parsedMsg.text}
                                        </p>
                                      </div>
                                    </div>
                                  )}

                                  {/* 일반 텍스트 메시지 */}
                                  {parsedMsg.type === 'text' && (
                                    <div
                                      className={`rounded-2xl px-4 py-2 ${
                                        isAdmin
                                          ? 'bg-primary text-primary-foreground'
                                          : 'bg-muted'
                                      }`}
                                    >
                                      <p className="text-sm whitespace-pre-wrap break-words">{parsedMsg.text}</p>
                                    </div>
                                  )}

                                  <p className={`text-xs text-muted-foreground mt-1 ${isAdmin ? 'text-right' : ''}`}>
                                    {format(new Date(msg.created_at), 'HH:mm')}
                                  </p>
                                </div>
                              </div>
                            </div>
                          </div>
                        )
                      })}
                      <div ref={messagesEndRef} />
                    </div>
                  )}
                </ScrollArea>
              </CardContent>

              {/* 메시지 입력 */}
              <div className="border-t p-4">
                <div className="flex gap-2">
                  <Textarea
                    placeholder="메시지를 입력하세요. (Enter: 줄바꿈 / Ctrl+Enter: 전송)"
                    value={messageInput}
                    onChange={(e) => setMessageInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && e.ctrlKey) {
                        e.preventDefault()
                        handleSendMessage()
                      }
                    }}
                    className="min-h-[80px] resize-none"
                  />
                </div>
                <div className="flex justify-between items-center mt-2">
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm">
                      <FileText className="h-4 w-4 mr-1" />
                      첨부파일
                    </Button>
                  </div>
                  <Button
                    onClick={handleSendMessage}
                    disabled={!messageInput.trim() || sendMessageMutation.isPending}
                  >
                    {sendMessageMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-1" />
                    ) : (
                      <Send className="h-4 w-4 mr-1" />
                    )}
                    전송
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground">
              <MessageSquare className="h-16 w-16 mb-4" />
              <p className="text-lg">채팅방을 선택해주세요</p>
            </div>
          )}
        </Card>

        {/* 오른쪽: 사용자 정보 */}
        {selectedRoom && (
          <Card className="w-[280px] h-full flex flex-col overflow-hidden">
            <CardHeader className="text-center border-b">
              <Avatar className="h-20 w-20 mx-auto">
                <AvatarImage src={selectedRoom.other_user.avatar_url || undefined} />
                <AvatarFallback className="text-2xl">
                  {selectedRoom.other_user.name?.charAt(0) || 'U'}
                </AvatarFallback>
              </Avatar>
              <CardTitle className="mt-3 text-lg">
                {selectedRoom.other_user.display_name || selectedRoom.other_user.name}
              </CardTitle>
              <Button variant="ghost" size="icon" className="absolute right-2 top-2">
                <MoreVertical className="h-5 w-5" />
              </Button>
            </CardHeader>

            {/* 상단 고정 영역 */}
            <div className="p-4 space-y-4 border-b shrink-0">
              {/* 연락 정보 */}
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="p-2 bg-muted rounded-lg">
                  <p className="text-xs text-muted-foreground">연락 가능 시간</p>
                  <p className="text-sm font-medium">10시 ~ 18시</p>
                </div>
                <div className="p-2 bg-muted rounded-lg">
                  <p className="text-xs text-muted-foreground">평균 응답 시간</p>
                  <p className="text-sm font-medium">10분 이내</p>
                </div>
              </div>

              {/* 메모 */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-medium">메모</span>
                </div>
                <Textarea
                  placeholder="메모를 입력해주세요."
                  value={memo}
                  onChange={(e) => setMemo(e.target.value.slice(0, 200))}
                  className="min-h-[80px] resize-none text-sm"
                />
                <div className="flex justify-end mt-2">
                  <span className="text-xs text-muted-foreground">{memo.length}/200</span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full mt-2"
                  onClick={() => saveMemoMutation.mutate(memo)}
                  disabled={saveMemoMutation.isPending}
                >
                  {saveMemoMutation.isPending ? (
                    <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4 mr-1" />
                  )}
                  저장
                </Button>
              </div>
            </div>

            {/* 하단 스크롤 영역 - 사용자 정보 / 거래 정보 탭 */}
            <div className="flex-1 overflow-auto p-4">
              <Tabs value={infoTab} onValueChange={(v) => setInfoTab(v as any)} className="w-full">
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="user-info" className="text-xs">사용자 정보</TabsTrigger>
                    <TabsTrigger value="orders" className="text-xs">거래 정보</TabsTrigger>
                  </TabsList>

                  {/* 사용자 정보 탭 */}
                  <TabsContent value="user-info" className="mt-4 space-y-3">
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">회원 구분</span>
                        <span>{selectedRoom.other_user.user_type === 'cleaner' ? '청소부' : '개인회원'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">연락처</span>
                        <span>{selectedRoom.other_user.phone || '-'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">가입일</span>
                        <span>
                          {selectedRoom.created_at
                            ? format(new Date(selectedRoom.created_at), 'yyyy.MM.dd')
                            : '-'
                          }
                        </span>
                      </div>
                    </div>
                  </TabsContent>

                  {/* 거래 정보 탭 */}
                  <TabsContent value="orders" className="mt-4 flex-1">
                    {transactionsLoading ? (
                      <div className="flex items-center justify-center py-4">
                        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                      </div>
                    ) : userTransactions.length === 0 ? (
                      <div className="text-center py-4 text-sm text-muted-foreground">
                        거래 내역이 없습니다
                      </div>
                    ) : (
                      <div className="space-y-3">
                          {userTransactions.map((tx) => (
                            <div key={tx.id} className="p-2 bg-muted/50 rounded-lg text-xs">
                              <div className="flex items-center justify-between mb-1">
                                <span className="font-medium truncate flex-1 mr-2">{tx.job_title}</span>
                                <Badge
                                  variant={tx.status === 'accepted' ? 'default' : 'secondary'}
                                  className="text-[10px] px-1.5"
                                >
                                  {tx.status === 'accepted' ? '낙찰' : tx.status === 'pending' ? '지원중' : '미선정'}
                                </Badge>
                              </div>
                              <div className="flex justify-between text-muted-foreground">
                                <span>입찰가: {tx.bid_amount ? formatPrice(tx.bid_amount) : '-'}</span>
                                <span>{tx.job_date}</span>
                              </div>
                              <div className="flex justify-between text-muted-foreground mt-1">
                                <span>지원일: {format(new Date(tx.created_at), 'yy.MM.dd')}</span>
                                {tx.job_status && (
                                  <Badge variant="outline" className="text-[10px] px-1">
                                    {tx.job_status === 'completed' || tx.job_status === 'cleaning_completed'
                                      ? '완료'
                                      : tx.job_status === 'in_progress' || tx.job_status === 'cleaning_started'
                                      ? '진행중'
                                      : '대기'}
                                  </Badge>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                    )}
                  </TabsContent>
                </Tabs>
            </div>
          </Card>
        )}
      </div>
    </div>
  )
}
