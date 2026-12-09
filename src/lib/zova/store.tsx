import { useRouter } from '@tanstack/react-router'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { toast } from 'sonner'

import {
  answerCall,
  clearCallHistory,
  clearChat,
  hangUpCall,
  listCalls,
  openChat,
  removeMyAvatar,
  setChatPinned,
  setMyAvatar,
  startCall as startCallFn,
  sync,
  updateMyProfile,
} from './api.functions'
import type {
  CallInfo,
  CallKind,
  ChatSummary,
  MyProfileData,
  PublicProfile,
} from './api.functions'
import { primeCallAudio } from './call-audio'
import {
  enableNotifications,
  getRegistration,
  notifyPermission,
  showLocalNotification,
  subscribePush,
  unsubscribePush,
} from './push-client'
import { CallSession } from './rtc'
import {
  playCallEnd,
  playConnected,
  playMessageIn,
  resumeSounds,
  startRinging,
  suspendSounds,
  unlockAudio,
  vibrate,
} from './sounds'

export type { CallInfo, CallKind, ChatSummary, MyProfileData, PublicProfile }

export type ActiveCall = {
  id: string
  partner: PublicProfile
  kind: CallKind
  role: 'caller' | 'callee'
  phase: 'ringing' | 'incoming' | 'connecting' | 'connected' | 'ended'
  endLabel?: string
  startedAt: number | null
  muted: boolean
  cameraOff: boolean
  speaker: boolean
  facing: 'user' | 'environment'
  localStream: MediaStream | null
  remoteStream: MediaStream | null
  mediaNote?: string
}

export type Preferences = {
  dark: boolean
  push: boolean
  sounds: boolean
  callAlerts: boolean
}

type ZovaState = {
  me: MyProfileData
  chats: Array<ChatSummary>
  chatsReady: boolean
  calls: Array<CallInfo>
  callsReady: boolean
  prefs: Preferences
  activeCall: ActiveCall | null
  openChatId: string | null
  setOpenChatId: (id: string | null) => void
  refreshChats: () => Promise<void>
  refreshCalls: () => Promise<void>
  openChatWith: (userId: string) => Promise<string>
  togglePin: (chatId: string, pinned: boolean) => Promise<void>
  deleteChat: (chatId: string) => Promise<void>
  startCall: (partner: PublicProfile, kind: CallKind) => Promise<void>
  acceptCall: () => Promise<void>
  endCall: () => void
  updateCall: (
    patch: Partial<
      Pick<ActiveCall, 'muted' | 'cameraOff' | 'speaker' | 'facing'>
    >,
  ) => void
  clearCalls: () => Promise<void>
  setPref: (key: keyof Preferences, value: boolean) => void
  updateProfile: (
    patch: Partial<
      Pick<
        MyProfileData,
        'name' | 'username' | 'bio' | 'showPresence' | 'readReceipts'
      >
    >,
  ) => Promise<void>
  /** Upload a new profile photo (data URL) or pass null to remove it. */
  updateAvatar: (dataUrl: string | null) => Promise<void>
}

const ZovaContext = createContext<ZovaState | null>(null)

const defaultPrefs: Preferences = {
  dark: false,
  push: true,
  sounds: true,
  callAlerts: true,
}

export function ZovaProvider({
  initialMe,
  children,
}: {
  initialMe: MyProfileData
  children: React.ReactNode
}) {
  const router = useRouter()
  const [me, setMe] = useState<MyProfileData>(initialMe)
  const [chats, setChats] = useState<Array<ChatSummary>>([])
  const [chatsReady, setChatsReady] = useState(false)
  const [calls, setCalls] = useState<Array<CallInfo>>([])
  const [callsReady, setCallsReady] = useState(false)
  const [prefs, setPrefs] = useState<Preferences>(defaultPrefs)
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null)
  const [openChatId, setOpenChatId] = useState<string | null>(null)

  const prefsRef = useRef(prefs)
  const openChatRef = useRef(openChatId)
  const callRef = useRef<ActiveCall | null>(null)
  const sessionRef = useRef<CallSession | null>(null)
  const ringStop = useRef<(() => void) | null>(null)
  const lastMsgIds = useRef<Map<string, number> | null>(null)
  const dismissedCalls = useRef(new Set<string>())

  useEffect(() => {
    prefsRef.current = prefs
  }, [prefs])
  useEffect(() => {
    openChatRef.current = openChatId
  }, [openChatId])
  useEffect(() => {
    callRef.current = activeCall
  }, [activeCall])

  // Preferences live in the browser (read after hydration).
  useEffect(() => {
    try {
      const raw = localStorage.getItem('zova-prefs')
      // Browser-only storage must be read after hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw) setPrefs({ ...defaultPrefs, ...JSON.parse(raw) })
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', prefs.dark)
    // Match the phone's status bar to the app's top bar.
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', prefs.dark ? '#1a2132' : '#ffffff')
  }, [prefs.dark])

  // Browsers only play audio after a gesture.
  useEffect(() => {
    const unlock = () => unlockAudio()
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [])

  const stopRinging = useCallback(() => {
    ringStop.current?.()
    ringStop.current = null
  }, [])

  const notify = useCallback(
    (title: string, body: string, tag: string, url: string, call = false) => {
      if (!prefsRef.current.push) return
      // Notify whenever the user isn't looking at ZOVA right now.
      if (document.visibilityState === 'visible' && document.hasFocus()) return
      void showLocalNotification({ title, body, tag, url, call })
    },
    [],
  )

  // Service worker: push notifications, and opening chats from a tap.
  useEffect(() => {
    void getRegistration().then(() => {
      if (prefsRef.current.push && notifyPermission() === 'granted') {
        void subscribePush()
      }
    })
    if (!('serviceWorker' in navigator)) return
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { type?: string; url?: string } | null
      if (d?.type === 'zova-open' && d.url?.startsWith('/')) {
        void router.navigate({ to: d.url })
      }
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () =>
      navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [router])

  /* ---------------- live sync loop ---------------- */

  const handleIncoming = useCallback(
    (incoming: CallInfo | null) => {
      const current = callRef.current
      if (incoming) {
        if (current || dismissedCalls.current.has(incoming.id)) return
        const next: ActiveCall = {
          id: incoming.id,
          partner: incoming.partner,
          kind: incoming.kind,
          role: 'callee',
          phase: 'incoming',
          startedAt: null,
          muted: false,
          cameraOff: false,
          speaker: incoming.kind === 'video',
          facing: 'user',
          localStream: null,
          remoteStream: null,
        }
        callRef.current = next
        setActiveCall(next)
        if (prefsRef.current.callAlerts) {
          stopRinging()
          ringStop.current = startRinging(true)
          vibrate([400, 200, 400])
        }
        notify(
          `Incoming ${incoming.kind === 'video' ? 'video' : 'voice'} call`,
          `${incoming.partner.name} is calling you on ZOVA`,
          `call-${incoming.id}`,
          '/app',
          true,
        )
      } else if (current?.phase === 'incoming') {
        // Caller hung up before we answered.
        stopRinging()
        dismissedCalls.current.add(current.id)
        const ended = {
          ...current,
          phase: 'ended' as const,
          endLabel: 'Missed call',
        }
        callRef.current = ended
        setActiveCall(ended)
      }
    },
    [notify, stopRinging],
  )

  const refreshChats = useCallback(async () => {
    const res = await sync()
    setMe(res.me)
    setChats(res.chats)
    setChatsReady(true)

    // New-message sound + notification.
    const prev = lastMsgIds.current
    const next = new Map<string, number>()
    for (const c of res.chats) {
      if (!c.last) continue
      next.set(c.id, c.last.id)
      const before = prev?.get(c.id) ?? 0
      if (prev && c.last.id > before && !c.last.fromMe) {
        const viewing =
          openChatRef.current === c.id && document.visibilityState === 'visible'
        if (!viewing) {
          if (prefsRef.current.sounds) playMessageIn()
          if (document.visibilityState === 'visible') {
            toast(c.partner.name, {
              description: c.last.body.slice(0, 80),
              action: {
                label: 'Open',
                onClick: () =>
                  void router.navigate({
                    to: '/app/chat/$chatId',
                    params: { chatId: c.id },
                  }),
              },
            })
          }
          notify(
            c.partner.name,
            c.last.body.slice(0, 120),
            `msg-${c.id}`,
            `/app/chat/${c.id}`,
          )
        }
      }
    }
    lastMsgIds.current = next
    handleIncoming(res.incomingCall)
  }, [handleIncoming, notify, router])

  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    let failures = 0
    const loop = async () => {
      try {
        await refreshChats()
        failures = 0
      } catch {
        failures++
      }
      if (stopped) return
      const hidden = document.visibilityState === 'hidden'
      const ringing = callRef.current?.phase === 'incoming'
      const delay = ringing ? 1500 : hidden ? 6000 : 2500
      timer = setTimeout(loop, Math.min(delay * (1 + failures), 20000))
    }
    void loop()
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        clearTimeout(timer)
        void loop()
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [refreshChats])

  const refreshCalls = useCallback(async () => {
    try {
      setCalls(await listCalls())
    } finally {
      setCallsReady(true)
    }
  }, [])

  /* ---------------- chats ---------------- */

  const openChatWith = useCallback(async (userId: string) => {
    const { id } = await openChat({ data: { userId } })
    return id
  }, [])

  const togglePin = useCallback(async (chatId: string, pinned: boolean) => {
    setChats((cs) => cs.map((c) => (c.id === chatId ? { ...c, pinned } : c)))
    await setChatPinned({ data: { conversationId: chatId, pinned } })
  }, [])

  const deleteChat = useCallback(async (chatId: string) => {
    setChats((cs) => cs.filter((c) => c.id !== chatId))
    await clearChat({ data: { conversationId: chatId } })
  }, [])

  /* ---------------- calls ---------------- */

  const patchCall = useCallback((patch: Partial<ActiveCall>) => {
    const c = callRef.current
    if (!c) return
    const next = { ...c, ...patch }
    callRef.current = next
    setActiveCall(next)
  }, [])

  const finishCall = useCallback(
    (label: string) => {
      stopRinging()
      sessionRef.current?.stop()
      sessionRef.current = null
      const c = callRef.current
      if (!c || c.phase === 'ended') return
      resumeSounds(prefsRef.current.sounds ? playCallEnd : undefined)
      patchCall({
        phase: 'ended',
        endLabel: label,
        localStream: null,
        remoteStream: null,
      })
      void refreshCalls().catch(() => {})
    },
    [patchCall, refreshCalls, stopRinging],
  )

  const createSession = useCallback(
    (call: ActiveCall) => {
      const session = new CallSession(call.id, call.role, call.kind, {
        onLocal: (stream, error) => {
          patchCall({ localStream: stream, mediaNote: error })
          if (error) toast(error)
        },
        onRemote: (stream) => patchCall({ remoteStream: stream }),
        onStatus: (status, answeredAt) => {
          const c = callRef.current
          if (!c || c.id !== call.id) return
          if (status === 'active' && c.phase === 'ringing') {
            stopRinging()
            patchCall({
              phase: 'connecting',
              startedAt: answeredAt ?? Date.now(),
            })
          } else if (status === 'declined') {
            finishCall('Call declined')
          } else if (status === 'missed') {
            finishCall(c.role === 'caller' ? 'No answer' : 'Missed call')
          } else if (status === 'ended') {
            finishCall('Call ended')
          }
        },
        onConnection: (state) => {
          const c = callRef.current
          if (!c || c.id !== call.id) return
          if (state === 'connected' && c.phase !== 'connected') {
            if (prefsRef.current.sounds) playConnected()
            // Free the audio session for the call once the chime is done.
            setTimeout(suspendSounds, 700)
            patchCall({
              phase: 'connected',
              startedAt: c.startedAt ?? Date.now(),
            })
          } else if (state === 'failed') {
            toast('Connection lost — the network blocked the call.')
            void hangUpCall({ data: { callId: c.id } }).catch(() => {})
            finishCall('Connection failed')
          }
        },
      })
      sessionRef.current = session
      session.start().catch(() => {
        toast('Could not start the call.')
        finishCall('Call failed')
      })
    },
    [finishCall, patchCall, stopRinging],
  )

  const startCall = useCallback(
    async (partner: PublicProfile, kind: CallKind) => {
      if (callRef.current && callRef.current.phase !== 'ended') {
        toast('You are already in a call')
        return
      }
      unlockAudio()
      primeCallAudio()
      const pending: ActiveCall = {
        id: '',
        partner,
        kind,
        role: 'caller',
        phase: 'ringing',
        startedAt: null,
        muted: false,
        cameraOff: false,
        speaker: kind === 'video',
        facing: 'user',
        localStream: null,
        remoteStream: null,
      }
      callRef.current = pending
      setActiveCall(pending)
      try {
        const { call, busy } = await startCallFn({
          data: { calleeId: partner.id, kind },
        })
        if (callRef.current !== pending) {
          // User hung up while we were dialing.
          void hangUpCall({ data: { callId: call.id } }).catch(() => {})
          return
        }
        if (busy) {
          patchCall({ id: call.id })
          finishCall(`${partner.name.split(' ')[0]} is on another call`)
          return
        }
        const withId = { ...pending, id: call.id }
        callRef.current = withId
        setActiveCall(withId)
        if (prefsRef.current.sounds) ringStop.current = startRinging(false)
        createSession(withId)
      } catch (err) {
        callRef.current = null
        setActiveCall(null)
        toast(err instanceof Error ? err.message : 'Could not start the call')
      }
    },
    [createSession, finishCall, patchCall],
  )

  const acceptCall = useCallback(async () => {
    const c = callRef.current
    if (!c || c.phase !== 'incoming') return
    stopRinging()
    unlockAudio()
    patchCall({ phase: 'connecting' })
    try {
      const info = await answerCall({ data: { callId: c.id } })
      const next = callRef.current
      if (!next || next.id !== c.id) return
      patchCall({ startedAt: info.answeredAt ?? Date.now() })
      createSession({ ...next, startedAt: info.answeredAt })
    } catch (err) {
      dismissedCalls.current.add(c.id)
      finishCall(err instanceof Error ? err.message : 'Call ended')
    }
  }, [createSession, finishCall, patchCall, stopRinging])

  const endCall = useCallback(() => {
    const c = callRef.current
    if (!c) return
    if (c.phase === 'ended') {
      callRef.current = null
      setActiveCall(null)
      return
    }
    if (c.id) {
      dismissedCalls.current.add(c.id)
      void hangUpCall({ data: { callId: c.id } }).catch(() => {})
    }
    finishCall(c.phase === 'incoming' ? 'Call declined' : 'Call ended')
  }, [finishCall])

  // Auto-dismiss the "ended" card.
  useEffect(() => {
    if (activeCall?.phase !== 'ended') return
    const t = setTimeout(() => {
      callRef.current = null
      setActiveCall(null)
    }, 2000)
    return () => clearTimeout(t)
  }, [activeCall?.phase])

  // Hang up cleanly if the tab is closed mid-call.
  useEffect(() => {
    const onUnload = () => {
      const c = callRef.current
      if (c?.id && c.phase !== 'ended') {
        void hangUpCall({ data: { callId: c.id } })
      }
    }
    window.addEventListener('pagehide', onUnload)
    return () => {
      window.removeEventListener('pagehide', onUnload)
      stopRinging()
      sessionRef.current?.stop()
    }
  }, [stopRinging])

  const updateCall = useCallback(
    (
      patch: Partial<
        Pick<ActiveCall, 'muted' | 'cameraOff' | 'speaker' | 'facing'>
      >,
    ) => {
      const s = sessionRef.current
      if (patch.muted !== undefined) s?.setMuted(patch.muted)
      if (patch.cameraOff !== undefined) s?.setCameraOff(patch.cameraOff)
      if (patch.facing) void s?.flipCamera(patch.facing)
      patchCall(patch)
    },
    [patchCall],
  )

  const clearCalls = useCallback(async () => {
    setCalls([])
    await clearCallHistory()
  }, [])

  /* ---------------- settings & profile ---------------- */

  const setPref = useCallback((key: keyof Preferences, value: boolean) => {
    setPrefs((p) => {
      const next = { ...p, [key]: value }
      try {
        localStorage.setItem('zova-prefs', JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
    if (key === 'push') {
      if (!value) {
        void unsubscribePush()
      } else {
        void enableNotifications().then((perm) => {
          if (perm === 'denied') {
            toast('Notifications are blocked', {
              description:
                'Allow notifications for this site in your browser settings (tap the lock icon next to the address).',
            })
          } else if (perm === 'unsupported') {
            toast("This browser doesn't support notifications", {
              description:
                'On iPhone, add ZOVA to your Home Screen first (Share → Add to Home Screen).',
            })
          } else if (perm === 'granted') {
            toast('Notifications are on')
          }
        })
      }
    }
  }, [])

  const updateProfile = useCallback<ZovaState['updateProfile']>(
    async (patch) => {
      const updated = await updateMyProfile({ data: patch })
      setMe(updated)
    },
    [],
  )

  const updateAvatar = useCallback<ZovaState['updateAvatar']>(
    async (dataUrl) => {
      const updated = dataUrl
        ? await setMyAvatar({ data: { dataUrl } })
        : await removeMyAvatar()
      setMe(updated)
    },
    [],
  )

  const value = useMemo<ZovaState>(
    () => ({
      me,
      chats,
      chatsReady,
      calls,
      callsReady,
      prefs,
      activeCall,
      openChatId,
      setOpenChatId,
      refreshChats,
      refreshCalls,
      openChatWith,
      togglePin,
      deleteChat,
      startCall,
      acceptCall,
      endCall,
      updateCall,
      clearCalls,
      setPref,
      updateProfile,
      updateAvatar,
    }),
    [
      me,
      chats,
      chatsReady,
      calls,
      callsReady,
      prefs,
      activeCall,
      openChatId,
      refreshChats,
      refreshCalls,
      openChatWith,
      togglePin,
      deleteChat,
      startCall,
      acceptCall,
      endCall,
      updateCall,
      clearCalls,
      setPref,
      updateProfile,
      updateAvatar,
    ],
  )

  return <ZovaContext.Provider value={value}>{children}</ZovaContext.Provider>
}

export function useZova() {
  const ctx = useContext(ZovaContext)
  if (!ctx) throw new Error('useZova must be used inside <ZovaProvider>')
  return ctx
}
