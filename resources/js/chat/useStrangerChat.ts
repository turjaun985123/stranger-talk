import { useCallback, useEffect, useRef, useState } from 'react';

import { icebreakerText } from '../i18n';
import type { Language } from '../i18n';
import {
    ApiError,
    ICEBREAKER_COOLDOWN_SECONDS,
    api,
    clientId,
    errorBanner,
    partnerLeftKey,
    sessionPath,
} from './model';
import type {
    BannerMessage,
    ChatMessage,
    Counts,
    Mode,
    IcebreakerResponse,
    JoinBody,
    JoinResponse,
    Partner,
    Phase,
    ReportReason,
    Session,
    StateResponse,
    StreamEvent,
} from './model';

/** Everything that talks to the chat API. Views only read state and call actions. */
export function useStrangerChat(language: Language, alerts: boolean, mode: Mode) {
    const [counts, setCounts] = useState<Counts | null>(null);
    const [searchElapsed, setSearchElapsed] = useState(0);
    const [icebreakerCooldown, setIcebreakerCooldown] = useState(0);
    const [phase, setPhaseState] = useState<Phase>('lobby');
    const [partner, setPartner] = useState<Partner | null>(null);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [partnerTyping, setPartnerTyping] = useState(false);
    const [notice, setNotice] = useState<BannerMessage | null>(null);
    const [error, setError] = useState<BannerMessage | null>(null);
    const [busyAction, setBusyAction] = useState<string | null>(null);
    const [reconnecting, setReconnecting] = useState(false);
    const [partnerAway, setPartnerAway] = useState(false);
    const [unread, setUnread] = useState(0);

    const phaseRef = useRef<Phase>('lobby');
    const sessionRef = useRef<Session | null>(null);
    const eventSourceRef = useRef<EventSource | null>(null);
    const typingTimerRef = useRef<number | null>(null);
    const lastTypingSentRef = useRef(0);
    const messageIdRef = useRef(0);
    const seenReportedRef = useRef(0);
    const reconcileSearchRef = useRef(false);
    const lastBodyRef = useRef<JoinBody | null>(null);
    const leftRef = useRef(false);
    const alertsRef = useRef(alerts);
    const audioContextRef = useRef<AudioContext | null>(null);
    const searchStartedAtRef = useRef(0);
    const pollInFlightRef = useRef(false);
    const lastPromptRef = useRef<{ id: string; at: number } | null>(null);

    useEffect(() => {
        alertsRef.current = alerts;
    }, [alerts]);

    const setPhase = useCallback((next: Phase) => {
        if (next === 'searching' && phaseRef.current !== 'searching') {
            searchStartedAtRef.current = Date.now();
            setSearchElapsed(0);
        }
        phaseRef.current = next;
        setPhaseState(next);
    }, []);

    const appendMessage = useCallback(
        (from: ChatMessage['from'], body: string, extra?: Pick<ChatMessage, 'status' | 'remoteId'>) => {
            messageIdRef.current += 1;
            const id = messageIdRef.current;
            setMessages((previous) => {
                // A retried send can arrive twice when only the response was lost.
                const duplicate =
                    extra?.remoteId !== undefined && previous.some((message) => message.remoteId === extra.remoteId);
                return duplicate ? previous : [...previous, { ...extra, id, from, body, at: Date.now() }];
            });
            return id;
        },
        [],
    );

    const clearTyping = useCallback(() => {
        if (typingTimerRef.current !== null) {
            window.clearTimeout(typingTimerRef.current);
            typingTimerRef.current = null;
        }
        setPartnerTyping(false);
    }, []);

    /** Create/resume the AudioContext from a user gesture (autoplay rules). */
    const primeAudio = useCallback(() => {
        try {
            if (audioContextRef.current === null) {
                const AudioContextClass =
                    window.AudioContext ??
                    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
                if (AudioContextClass) {
                    audioContextRef.current = new AudioContextClass();
                }
            }
            void audioContextRef.current?.resume().catch(() => undefined);
        } catch {
            /* no audio available — vibration may still work */
        }
    }, []);

    const playMatchAlert = useCallback(() => {
        if (!alertsRef.current) {
            return;
        }
        try {
            navigator.vibrate?.([80, 40, 80]);
        } catch {
            /* vibration unsupported */
        }
        const context = audioContextRef.current;
        if (!context) {
            return;
        }
        try {
            void context.resume().catch(() => undefined);
            const start = context.currentTime;
            [660, 880].forEach((frequency, index) => {
                const oscillator = context.createOscillator();
                const gain = context.createGain();
                oscillator.type = 'sine';
                oscillator.frequency.value = frequency;
                const toneStart = start + index * 0.16;
                gain.gain.setValueAtTime(0.0001, toneStart);
                gain.gain.exponentialRampToValueAtTime(0.12, toneStart + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, toneStart + 0.15);
                oscillator.connect(gain);
                gain.connect(context.destination);
                oscillator.start(toneStart);
                oscillator.stop(toneStart + 0.16);
            });
        } catch {
            /* audio blocked — the match still shows on screen */
        }
    }, []);

    const enterMatched = useCallback(
        (nextPartner: Partner | null) => {
            setPartner(nextPartner);
            setPartnerAway(false);
            reconcileSearchRef.current = false;
            if (phaseRef.current === 'matched') {
                return; // duplicate state event — keep the conversation, no double alert
            }
            setMessages([]);
            setIcebreakerCooldown(0);
            lastPromptRef.current = null;
            clearTyping();
            setPhase('matched');
            appendMessage('system', 'system.connected');
            playMatchAlert();
        },
        [appendMessage, clearTyping, playMatchAlert, setPhase],
    );

    const enterPartnerLeft = useCallback(
        (reason: string | undefined) => {
            if (phaseRef.current === 'partner_left' || phaseRef.current === 'lobby') {
                return;
            }
            clearTyping();
            setPartnerAway(false);
            setNotice({ key: partnerLeftKey(reason) });
            setPhase('partner_left');
        },
        [clearTyping, setPhase],
    );

    const applyCounts = useCallback((next: Counts | null | undefined) => {
        if (next && typeof next.online === 'number' && typeof next.waiting === 'number') {
            setCounts(next);
        }
    }, []);

    const applyStateResponse = useCallback(
        (data: StateResponse) => {
            applyCounts(data.counts);
            if (data.state === 'matched') {
                enterMatched(data.partner ?? null);
            } else if (data.state === 'searching') {
                setPartner(null);
                setPhase('searching');
            } else {
                setPartner(null);
                setPhase('lobby');
            }
        },
        [applyCounts, enterMatched, setPhase],
    );

    const appendIcebreaker = useCallback(
        (promptId: string, prompt: string) => {
            const now = Date.now();
            const last = lastPromptRef.current;
            if (last !== null && last.id === promptId && now - last.at < 5000) {
                return; // same prompt delivered twice (response + stream echo)
            }
            lastPromptRef.current = { id: promptId, at: now };
            appendMessage('prompt', icebreakerText(language, promptId, prompt));
            setIcebreakerCooldown(ICEBREAKER_COOLDOWN_SECONDS);
        },
        [appendMessage, language],
    );

    /* ------------------------------------------------------- event stream */

    const performSearchRef = useRef<((body: JoinBody) => Promise<void>) | null>(null);

    const handleStreamEvent = useCallback(
        (raw: string) => {
            if (raw === '</stream>') {
                eventSourceRef.current?.close();
                eventSourceRef.current = null;
                if (leftRef.current) return;
                sessionRef.current = null;
                if (phaseRef.current === 'matched') {
                    enterPartnerLeft('disconnected');
                } else if (phaseRef.current === 'searching') {
                    setPhase('lobby');
                    setNotice({ key: 'notice.connectionClosed' });
                }
                return;
            }
            let event: StreamEvent;
            try {
                event = JSON.parse(raw) as StreamEvent;
            } catch {
                return;
            }
            switch (event.type) {
                case 'matched':
                    applyCounts(event.counts);
                    enterMatched(event.partner ?? null);
                    break;
                case 'message':
                    clearTyping();
                    setPartnerAway(false);
                    if (typeof event.body === 'string') {
                        appendMessage('stranger', event.body, { remoteId: event.id ?? undefined });
                        if (document.hidden) setUnread((count) => count + 1);
                    }
                    break;
                case 'seen':
                    setMessages((previous) => {
                        // Everything up to the seen message, in the order shown.
                        const last = previous.findIndex((message) => message.id === event.id);
                        return previous.map((message, index) =>
                            index <= last && message.from === 'me' && message.status !== 'failed'
                                ? { ...message, status: 'seen' }
                                : message,
                        );
                    });
                    break;
                case 'partner_away':
                    clearTyping();
                    setPartnerAway(true);
                    break;
                case 'partner_back':
                    setPartnerAway(false);
                    break;
                case 'blocked':
                    setPartner(null);
                    setPhase('lobby');
                    setError({ key: 'error.blocked' });
                    break;
                case 'typing':
                    setPartnerTyping(true);
                    if (typingTimerRef.current !== null) {
                        window.clearTimeout(typingTimerRef.current);
                    }
                    typingTimerRef.current = window.setTimeout(() => setPartnerTyping(false), 3000);
                    break;
                case 'icebreaker':
                    if (typeof event.prompt === 'string') {
                        appendIcebreaker(event.prompt_id, event.prompt);
                    }
                    break;
                case 'partner_left':
                    enterPartnerLeft(event.reason);
                    break;
                case 'search_timeout':
                    setPartner(null);
                    setPhase('lobby');
                    setNotice({ key: 'notice.noMatch' });
                    break;
                case 'state':
                    applyCounts(event.counts);
                    setPartnerAway(false);
                    if (event.state === 'matched') {
                        enterMatched(event.partner ?? null);
                    } else if (event.state === 'searching') {
                        reconcileSearchRef.current = false;
                        if (phaseRef.current !== 'matched') {
                            setPartner(null);
                            setPhase('searching');
                        }
                    } else if (event.state === 'idle') {
                        if (phaseRef.current === 'searching' && !reconcileSearchRef.current) {
                            // Server thinks we are idle while the UI is searching:
                            // re-issue the search once.
                            reconcileSearchRef.current = true;
                            if (lastBodyRef.current) void performSearchRef.current?.(lastBodyRef.current);
                        } else if (phaseRef.current === 'matched') {
                            enterPartnerLeft(undefined);
                        }
                    }
                    break;
                default:
                    break;
            }
        },
        [appendIcebreaker, appendMessage, applyCounts, clearTyping, enterMatched, enterPartnerLeft, setPhase],
    );

    const openEventSource = useCallback(
        (session: Session) => {
            eventSourceRef.current?.close();
            const url = `${sessionPath(session, 'events')}?token=${encodeURIComponent(session.token)}`;
            const source = new EventSource(url);
            // A refused reconnect (unknown session) closes the stream for good.
            source.onopen = () => {
                if (eventSourceRef.current === source) setReconnecting(false);
            };
            source.onerror = () => {
                if (eventSourceRef.current !== source) return;
                const closed = source.readyState === EventSource.CLOSED;
                setReconnecting(!closed);
                if (closed) handleStreamEvent('</stream>');
            };
            source.addEventListener('update', (event: Event) => {
                if (event instanceof MessageEvent && typeof event.data === 'string') {
                    handleStreamEvent(event.data);
                }
            });
            eventSourceRef.current = source;
        },
        [handleStreamEvent],
    );

    /* ------------------------------------------------------------ actions */

    const performSearch = useCallback(
        async (body: JoinBody) => {
            lastBodyRef.current = body;
            setError(null);
            setNotice(null);
            setMessages([]);
            clearTyping();
            setBusyAction('start');
            try {
                const existing = sessionRef.current;
                let resumed = false;
                if (existing) {
                    try {
                        const data = await api<StateResponse>(sessionPath(existing, 'search'), {
                            ...body,
                            token: existing.token,
                        });
                        applyStateResponse(data);
                        resumed = true;
                    } catch (caught) {
                        // Expired, or the server restarted: fall through and join afresh.
                        if (!(caught instanceof ApiError) || caught.status !== 401) throw caught;
                        sessionRef.current = null;
                    }
                }
                if (!resumed) {
                    const data = await api<JoinResponse>('/api/chat/sessions', { ...body, client_id: clientId() });
                    const session: Session = { id: data.session_id, token: data.token };
                    sessionRef.current = session;
                    leftRef.current = false;
                    openEventSource(session);
                    applyStateResponse(data);
                }
            } catch (caught) {
                setPhase('lobby');
                setError(errorBanner(caught, 'error.startFailed'));
            } finally {
                setBusyAction(null);
            }
        },
        [applyStateResponse, clearTyping, openEventSource, setPhase],
    );

    useEffect(() => {
        performSearchRef.current = performSearch;
    }, [performSearch]);

    const runSessionAction = useCallback(
        async (action: string, onSuccess: (data: StateResponse) => void, extraBody?: Record<string, unknown>) => {
            const session = sessionRef.current;
            if (!session) {
                setPhase('lobby');
                return;
            }
            setError(null);
            setBusyAction(action);
            try {
                const data = await api<StateResponse>(sessionPath(session, action), {
                    token: session.token,
                    ...extraBody,
                });
                applyCounts(data.counts);
                onSuccess(data);
            } catch (caught) {
                setError(errorBanner(caught, 'error.actionFailed'));
            } finally {
                setBusyAction(null);
            }
        },
        [applyCounts, setPhase],
    );

    const cancelSearch = useCallback(() => {
        void runSessionAction('cancel', (data) => {
            if (data.state === 'matched') {
                enterMatched(data.partner ?? null);
                return;
            }
            setPartner(null);
            setPhase('lobby');
            setNotice({ key: 'notice.searchCancelled' });
        });
    }, [enterMatched, runSessionAction, setPhase]);

    const nextStranger = useCallback(() => {
        primeAudio();
        void runSessionAction('next', (data) => {
            setMessages([]);
            clearTyping();
            setNotice(null);
            reconcileSearchRef.current = false;
            const wasMatched = phaseRef.current === 'matched';
            applyStateResponse(data);
            if (data.state === 'matched' && wasMatched) {
                // Phase was already 'matched', so enterMatched kept the (just
                // cleared) conversation; add the greeting and alert here.
                setIcebreakerCooldown(0);
                lastPromptRef.current = null;
                appendMessage('system', 'system.connectedNew');
                playMatchAlert();
            }
        });
    }, [appendMessage, applyStateResponse, clearTyping, playMatchAlert, primeAudio, runSessionAction]);

    const endChat = useCallback(() => {
        void runSessionAction('end', () => {
            setPartner(null);
            setMessages([]);
            clearTyping();
            setPhase('lobby');
            setNotice({ key: 'notice.chatEnded' });
        });
    }, [clearTyping, runSessionAction, setPhase]);

    const reportStranger = useCallback(
        (reason: ReportReason) => {
            void runSessionAction(
                'report',
                () => {
                    setPartner(null);
                    setMessages([]);
                    clearTyping();
                    setPhase('lobby');
                    setNotice({ key: 'notice.reported' });
                },
                { reason },
            );
        },
        [clearTyping, runSessionAction, setPhase],
    );

    const backToLobby = useCallback(() => {
        setPartner(null);
        setMessages([]);
        clearTyping();
        setPhase('lobby');
    }, [clearTyping, setPhase]);

    const setStatus = useCallback((id: number, status: 'sent' | 'failed') => {
        setMessages((previous) =>
            previous.map((message) =>
                message.id === id && message.status !== 'seen' ? { ...message, status } : message,
            ),
        );
    }, []);

    const deliver = useCallback(
        async (session: Session, id: number, body: string) => {
            try {
                await api<StateResponse>(sessionPath(session, 'messages'), { token: session.token, body, id });
                setStatus(id, 'sent');
            } catch (caught) {
                setStatus(id, 'failed');
                // A network failure is already explained by the message's retry line.
                if (!(caught instanceof ApiError && caught.status === 0)) {
                    setError(errorBanner(caught, 'error.sendFailed'));
                }
            }
        },
        [setStatus],
    );

    /** Returns false when there is no chat to send to, so the composer can keep the draft. */
    const send = useCallback(
        (body: string): boolean => {
            const session = sessionRef.current;
            if (!session || body === '' || phaseRef.current !== 'matched') {
                return false;
            }
            setError(null);
            void deliver(session, appendMessage('me', body, { status: 'sending' }), body);
            return true;
        },
        [appendMessage, deliver],
    );

    /** Keeps the id, so the partner can drop it if the first attempt did arrive. */
    const retry = useCallback(
        (failed: ChatMessage) => {
            const session = sessionRef.current;
            if (!session || phaseRef.current !== 'matched') return;
            setError(null);
            setMessages((previous) => [
                ...previous.filter((message) => message.id !== failed.id),
                { ...failed, status: 'sending', at: Date.now() },
            ]);
            void deliver(session, failed.id, failed.body);
        },
        [deliver],
    );

    const requestIcebreaker = useCallback(async () => {
        const session = sessionRef.current;
        if (!session || phaseRef.current !== 'matched' || icebreakerCooldown > 0) {
            return;
        }
        setError(null);
        setBusyAction('icebreaker');
        try {
            const data = await api<IcebreakerResponse>(sessionPath(session, 'icebreaker'), { token: session.token });
            if (typeof data.prompt === 'string') {
                appendIcebreaker(data.prompt_id, data.prompt);
            }
        } catch (caught) {
            setError(errorBanner(caught, 'error.actionFailed'));
        } finally {
            setBusyAction(null);
        }
    }, [appendIcebreaker, icebreakerCooldown]);

    const notifyTyping = useCallback(() => {
        const session = sessionRef.current;
        if (!session || phaseRef.current !== 'matched') return;
        const now = Date.now();
        if (now - lastTypingSentRef.current < 2500) return;
        lastTypingSentRef.current = now;
        void fetch(sessionPath(session, 'typing'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ token: session.token }),
        }).catch(() => undefined);
    }, []);

    /* ---------------------------------------------- leave / unmount logic */

    useEffect(() => {
        const leave = () => {
            const session = sessionRef.current;
            eventSourceRef.current?.close();
            eventSourceRef.current = null;
            if (!session || leftRef.current) return;
            leftRef.current = true;
            const url = sessionPath(session, 'leave');
            const payload = JSON.stringify({ token: session.token });
            let beaconSent = false;
            try {
                beaconSent = navigator.sendBeacon(url, new Blob([payload], { type: 'application/json' }));
            } catch {
                beaconSent = false;
            }
            if (!beaconSent) {
                void fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: payload,
                    keepalive: true,
                }).catch(() => undefined);
            }
        };
        // A page restored by the Back button has already left its session.
        const restore = (event: PageTransitionEvent) => {
            if (!event.persisted || !leftRef.current) return;
            sessionRef.current = null;
            leftRef.current = false;
            setPartner(null);
            setMessages([]);
            setPhase('lobby');
        };
        window.addEventListener('pagehide', leave);
        window.addEventListener('pageshow', restore);
        return () => {
            window.removeEventListener('pagehide', leave);
            window.removeEventListener('pageshow', restore);
            leave();
            if (typingTimerRef.current !== null) {
                window.clearTimeout(typingTimerRef.current);
            }
        };
    }, [setPhase]);

    /* ----------------------------------- network, visibility, seen receipts */

    useEffect(() => {
        const offline = () => {
            if (sessionRef.current) setReconnecting(true);
        };
        // A stream can look open long after the network changed under it.
        const online = () => {
            if (sessionRef.current && !leftRef.current) openEventSource(sessionRef.current);
        };
        window.addEventListener('offline', offline);
        window.addEventListener('online', online);
        return () => {
            window.removeEventListener('offline', offline);
            window.removeEventListener('online', online);
        };
    }, [openEventSource]);

    useEffect(() => {
        const report = () => {
            if (document.hidden) return;
            setUnread(0);
            const session = sessionRef.current;
            const latest = messages.findLast((message) => message.from === 'stranger');
            if (!session || phaseRef.current !== 'matched' || latest?.remoteId === undefined) return;
            if (latest.id === seenReportedRef.current) return;
            seenReportedRef.current = latest.id;
            void api(sessionPath(session, 'seen'), { token: session.token, id: latest.remoteId }).catch(() => {
                seenReportedRef.current = 0;
            });
        };
        report();
        document.addEventListener('visibilitychange', report);
        return () => document.removeEventListener('visibilitychange', report);
    }, [messages]);

    /* ------------------------------------- searching timer, polls, counts */

    useEffect(() => {
        if (phase !== 'searching') {
            return;
        }
        const timer = window.setInterval(() => {
            setSearchElapsed(Math.floor((Date.now() - searchStartedAtRef.current) / 1000));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [phase]);

    // While searching, poll for live counts and as a fallback match signal
    // in case the event stream missed the match.
    useEffect(() => {
        if (phase !== 'searching') {
            return;
        }
        const poll = async () => {
            const session = sessionRef.current;
            if (!session || pollInFlightRef.current || phaseRef.current !== 'searching') {
                return;
            }
            pollInFlightRef.current = true;
            try {
                const data = await api<StateResponse>(sessionPath(session, 'poll'), { token: session.token });
                if (sessionRef.current !== session || phaseRef.current !== 'searching') {
                    return; // cancelled or matched while the poll was in flight
                }
                applyCounts(data.counts);
                if (data.state === 'matched') {
                    enterMatched(data.partner ?? null);
                } else if (data.state === 'idle' && lastBodyRef.current) {
                    // A dropped stream ended the search on the server: queue again.
                    void performSearchRef.current?.(lastBodyRef.current);
                } else {
                    reconcileSearchRef.current = false;
                }
            } catch {
                /* transient poll failure — the stream is still the primary path */
            } finally {
                pollInFlightRef.current = false;
            }
        };
        const timer = window.setInterval(() => void poll(), 3000);
        return () => window.clearInterval(timer);
    }, [applyCounts, enterMatched, phase]);

    // Live online/waiting counts in the lobby.
    useEffect(() => {
        if (phase !== 'lobby') {
            return;
        }
        let cancelled = false;
        const fetchCounts = async () => {
            try {
                const data = await api<Counts>('/api/chat/presence', { client_id: clientId(), mode });
                if (!cancelled) {
                    applyCounts(data);
                }
            } catch {
                /* counts are decoration — never surface an error for them */
            }
        };
        void fetchCounts();
        const timer = window.setInterval(() => void fetchCounts(), 10000);
        return () => {
            cancelled = true;
            window.clearInterval(timer);
        };
    }, [applyCounts, mode, phase]);

    useEffect(() => {
        if (icebreakerCooldown <= 0) {
            return;
        }
        const timer = window.setInterval(() => {
            setIcebreakerCooldown((previous) => Math.max(0, previous - 1));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [icebreakerCooldown]);

    /** Cancel, then queue again with wider criteria. Only ever called from an explicit tap. */
    const restart = useCallback(
        async (body: JoinBody) => {
            const session = sessionRef.current;
            if (!session || phaseRef.current !== 'searching') {
                return;
            }
            setBusyAction('relax');
            try {
                const data = await api<StateResponse>(sessionPath(session, 'cancel'), { token: session.token });
                applyCounts(data.counts);
                if (data.state === 'matched') {
                    enterMatched(data.partner ?? null);
                    return;
                }
            } catch (caught) {
                setError(errorBanner(caught, 'error.actionFailed'));
                return;
            } finally {
                setBusyAction(null);
            }
            searchStartedAtRef.current = Date.now();
            setSearchElapsed(0);
            reconcileSearchRef.current = false;
            await performSearch(body);
        },
        [applyCounts, enterMatched, performSearch],
    );

    const start = useCallback(
        (body: JoinBody) => {
            primeAudio();
            reconcileSearchRef.current = false;
            void performSearch(body);
        },
        [performSearch, primeAudio],
    );

    const dismissBanners = useCallback(() => {
        setError(null);
        setNotice(null);
    }, []);

    return {
        phase,
        partner,
        messages,
        partnerTyping,
        notice,
        error,
        busyAction,
        counts,
        searchElapsed,
        icebreakerCooldown,
        start,
        restart,
        cancelSearch,
        nextStranger,
        endChat,
        reportStranger,
        backToLobby,
        send,
        retry,
        reconnecting,
        partnerAway,
        unread,
        requestIcebreaker,
        notifyTyping,
        dismissBanners,
        setError,
        setNotice,
    };
}

export type StrangerChat = ReturnType<typeof useStrangerChat>;
