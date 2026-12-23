import { Head } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

/* ------------------------------------------------------------------ types */

type GenderValue = 'female' | 'male' | 'nonbinary' | 'other';

interface Profile {
    gender: GenderValue | null;
    showGender: boolean;
    showAge: boolean;
}

interface Partner {
    gender: string | null;
    age: number | null;
}

type Phase = 'lobby' | 'searching' | 'matched' | 'partner_left';

interface ChatMessage {
    id: number;
    from: 'me' | 'stranger' | 'system';
    body: string;
}

interface Session {
    id: string;
    token: string;
}

interface JoinBody {
    adult_confirmed: boolean;
    shown_gender: GenderValue | null;
    shown_age: number | null;
    filter_gender: GenderValue | null;
    age_min: number;
    age_max: number;
}

interface StateResponse {
    state: string;
    partner?: Partner | null;
    reported?: boolean;
}

interface JoinResponse extends StateResponse {
    session_id: string;
    token: string;
}

type StreamEvent =
    | { type: 'state'; state: string; partner?: Partner | null }
    | { type: 'matched'; partner: Partner | null }
    | { type: 'message'; body: string }
    | { type: 'typing' }
    | { type: 'partner_left'; reason?: string }
    | { type: 'search_timeout' };

interface Props {
    appName: string;
}

/* -------------------------------------------------------------- constants */

const PROFILE_KEY = 'strangertalk:profile:v1';
const FILTERS_KEY = 'strangertalk:filters:v1';
const ADULT_KEY = 'strangertalk:adult:v1';
const MAX_MESSAGE_LENGTH = 1000;
const MIN_AGE = 18;
const MAX_AGE = 99;

const GENDER_OPTIONS: { value: GenderValue; label: string }[] = [
    { value: 'female', label: 'Female' },
    { value: 'male', label: 'Male' },
    { value: 'nonbinary', label: 'Non-binary' },
    { value: 'other', label: 'Other' },
];

/* ---------------------------------------------------------------- helpers */

function isGenderValue(value: unknown): value is GenderValue {
    return value === 'female' || value === 'male' || value === 'nonbinary' || value === 'other';
}

function isValidAge(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= MIN_AGE && value <= MAX_AGE;
}

function genderLabel(value: GenderValue): string {
    return GENDER_OPTIONS.find((option) => option.value === value)?.label ?? value;
}

/** Parse an age text field: '' means unset, otherwise an integer in range. */
function parseAgeText(text: string): { age: number | null; valid: boolean } {
    const trimmed = text.trim();
    if (trimmed === '') {
        return { age: null, valid: true };
    }
    if (!/^\d+$/.test(trimmed)) {
        return { age: null, valid: false };
    }
    const age = Number(trimmed);
    return isValidAge(age) ? { age, valid: true } : { age: null, valid: false };
}

interface StoredProfile extends Profile {
    age: number | null;
}

function loadStoredProfile(): StoredProfile | null {
    try {
        const raw = window.localStorage.getItem(PROFILE_KEY);
        if (!raw) return null;
        const data: unknown = JSON.parse(raw);
        if (typeof data !== 'object' || data === null) return null;
        const record = data as Record<string, unknown>;
        const gender = record.gender === null || isGenderValue(record.gender) ? record.gender : undefined;
        const age = record.age === null || isValidAge(record.age) ? record.age : undefined;
        if (gender === undefined || age === undefined) return null;
        if (typeof record.showGender !== 'boolean' || typeof record.showAge !== 'boolean') return null;
        return { gender, age, showGender: record.showGender, showAge: record.showAge };
    } catch {
        return null;
    }
}

interface StoredFilters {
    gender: GenderValue | null;
    ageMin: number;
    ageMax: number;
}

function loadStoredFilters(): StoredFilters | null {
    try {
        const raw = window.localStorage.getItem(FILTERS_KEY);
        if (!raw) return null;
        const data: unknown = JSON.parse(raw);
        if (typeof data !== 'object' || data === null) return null;
        const record = data as Record<string, unknown>;
        const gender = record.gender === null || isGenderValue(record.gender) ? record.gender : undefined;
        if (gender === undefined) return null;
        if (!isValidAge(record.ageMin) || !isValidAge(record.ageMax)) return null;
        if (record.ageMin > record.ageMax) return null;
        return { gender, ageMin: record.ageMin, ageMax: record.ageMax };
    } catch {
        return null;
    }
}

async function api<T>(path: string, body: Record<string, unknown>): Promise<T> {
    let response: Response;
    try {
        response = await fetch(path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(body),
        });
    } catch {
        throw new Error('Could not reach the server. Check your connection and try again.');
    }
    const text = await response.text();
    let data: unknown = null;
    try {
        data = text ? (JSON.parse(text) as unknown) : null;
    } catch {
        data = null;
    }
    if (!response.ok) {
        const message =
            typeof data === 'object' && data !== null && typeof (data as Record<string, unknown>).message === 'string'
                ? ((data as Record<string, unknown>).message as string)
                : `Something went wrong (HTTP ${response.status}). Please try again.`;
        throw new Error(message);
    }
    return data as T;
}

function sessionPath(session: Session, action: string): string {
    return `/api/chat/sessions/${encodeURIComponent(session.id)}/${action}`;
}

function partnerLeftText(reason: string | undefined): string {
    switch (reason) {
        case 'reported':
            return 'This chat was ended after a report.';
        case 'timeout':
            return 'The stranger went quiet for too long, so the chat ended.';
        case 'disconnected':
        case 'disconnect':
            return 'The stranger disconnected.';
        default:
            return 'The stranger left the chat.';
    }
}

/* ------------------------------------------------------------ small icons */

function LogoMark() {
    return (
        <svg width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true" className="shrink-0">
            <rect x="1" y="1" width="38" height="38" rx="11" className="fill-panel-2 stroke-line" />
            <path
                d="M11 13.5c0-1.9 1.6-3.5 3.5-3.5h7c1.9 0 3.5 1.6 3.5 3.5v4c0 1.9-1.6 3.5-3.5 3.5h-4.2L13 24.4v-3.4h-.5c-1 0-1.5-.8-1.5-1.7v-5.8Z"
                className="fill-accent"
            />
            <path
                d="M29 21.5c0 1.9-1.6 3.5-3.5 3.5h-2.4v3.4L19 25h-1.5c-1.9 0-3.5-1.6-3.5-3.5v-.6c.8.4 1.7.6 2.6.6h4.9c3 0 5.5-2.3 5.8-5.2.9.6 1.7 1.6 1.7 2.8v2.4Z"
                className="fill-mist"
                opacity="0.85"
            />
        </svg>
    );
}

function ShieldIcon() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="mt-0.5 shrink-0">
            <path
                d="M12 3l7 2.6v5.2c0 4.6-3 8.4-7 10.2-4-1.8-7-5.6-7-10.2V5.6L12 3Z"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
            />
            <path
                d="M9 11.6l2.1 2.1L15.4 9.4"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

/* ------------------------------------------------------------------- page */

export default function Home({ appName }: Props) {
    const name = appName && appName.trim() !== '' ? appName : 'StrangerTalk';

    const [adultConfirmed, setAdultConfirmed] = useState(false);
    const [profile, setProfile] = useState<Profile>({ gender: null, showGender: false, showAge: false });
    const [profileAgeText, setProfileAgeText] = useState('');
    const [filterGender, setFilterGender] = useState<GenderValue | null>(null);
    const [filterMinText, setFilterMinText] = useState(String(MIN_AGE));
    const [filterMaxText, setFilterMaxText] = useState(String(MAX_AGE));

    const [phase, setPhaseState] = useState<Phase>('lobby');
    const [partner, setPartner] = useState<Partner | null>(null);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [draft, setDraft] = useState('');
    const [partnerTyping, setPartnerTyping] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busyAction, setBusyAction] = useState<string | null>(null);
    const [confirmingReport, setConfirmingReport] = useState(false);
    const [profileSaved, setProfileSaved] = useState(false);

    const phaseRef = useRef<Phase>('lobby');
    const sessionRef = useRef<Session | null>(null);
    const eventSourceRef = useRef<EventSource | null>(null);
    const typingTimerRef = useRef<number | null>(null);
    const lastTypingSentRef = useRef(0);
    const messageIdRef = useRef(0);
    const reconcileSearchRef = useRef(false);
    const leftRef = useRef(false);
    const messagesScrollRef = useRef<HTMLDivElement | null>(null);
    const composerRef = useRef<HTMLTextAreaElement | null>(null);
    const phaseHeadingRef = useRef<HTMLHeadingElement | null>(null);

    const setPhase = useCallback((next: Phase) => {
        phaseRef.current = next;
        setPhaseState(next);
    }, []);

    /* ------------------------------------------------------------ derived */

    const profileAge = parseAgeText(profileAgeText);
    const filterMin = parseAgeText(filterMinText);
    const filterMax = parseAgeText(filterMaxText);

    const profileAgeError = profileAge.valid
        ? null
        : `Age must be a whole number between ${MIN_AGE} and ${MAX_AGE}, or left blank.`;
    let filterError: string | null = null;
    if (!filterMin.valid || filterMin.age === null || !filterMax.valid || filterMax.age === null) {
        filterError = `Both ages must be whole numbers between ${MIN_AGE} and ${MAX_AGE}.`;
    } else if (filterMin.age > filterMax.age) {
        filterError = 'The youngest age cannot be higher than the oldest age.';
    }
    const inputsValid = profileAge.valid && filterError === null;

    /**
     * Privacy rule: a hidden profile field is never sent to the server.
     * shown_gender / shown_age are only included when the value is set
     * AND its "show" toggle is on; otherwise they are null.
     */
    const buildJoinBody = useCallback((): JoinBody | null => {
        const age = parseAgeText(profileAgeText);
        const min = parseAgeText(filterMinText);
        const max = parseAgeText(filterMaxText);
        if (!age.valid || min.age === null || max.age === null || min.age > max.age) {
            return null;
        }
        return {
            adult_confirmed: true,
            shown_gender: profile.gender !== null && profile.showGender ? profile.gender : null,
            shown_age: age.age !== null && profile.showAge ? age.age : null,
            filter_gender: filterGender,
            age_min: min.age,
            age_max: max.age,
        };
    }, [profile, profileAgeText, filterGender, filterMinText, filterMaxText]);

    const joinBodyRef = useRef<JoinBody | null>(null);
    useEffect(() => {
        joinBodyRef.current = buildJoinBody();
    }, [buildJoinBody]);

    const shownSummary = [
        profile.gender !== null && profile.showGender ? genderLabel(profile.gender) : 'gender hidden',
        profileAge.age !== null && profile.showAge ? `age ${profileAge.age}` : 'age hidden',
    ].join(' · ');

    /* ------------------------------------------------- load browser state */

    useEffect(() => {
        try {
            if (window.sessionStorage.getItem(ADULT_KEY) === '1') {
                setAdultConfirmed(true);
            }
        } catch {
            /* storage unavailable — gate simply shows again */
        }
        const storedProfile = loadStoredProfile();
        if (storedProfile) {
            setProfile({
                gender: storedProfile.gender,
                showGender: storedProfile.showGender,
                showAge: storedProfile.showAge,
            });
            setProfileAgeText(storedProfile.age === null ? '' : String(storedProfile.age));
        }
        const storedFilters = loadStoredFilters();
        if (storedFilters) {
            setFilterGender(storedFilters.gender);
            setFilterMinText(String(storedFilters.ageMin));
            setFilterMaxText(String(storedFilters.ageMax));
        }
    }, []);

    /* ------------------------------------------------------- chat helpers */

    const appendMessage = useCallback((from: ChatMessage['from'], body: string) => {
        messageIdRef.current += 1;
        const id = messageIdRef.current;
        setMessages((previous) => [...previous, { id, from, body }]);
        return id;
    }, []);

    const clearTyping = useCallback(() => {
        if (typingTimerRef.current !== null) {
            window.clearTimeout(typingTimerRef.current);
            typingTimerRef.current = null;
        }
        setPartnerTyping(false);
    }, []);

    const enterMatched = useCallback(
        (nextPartner: Partner | null) => {
            setPartner(nextPartner);
            reconcileSearchRef.current = false;
            if (phaseRef.current === 'matched') {
                return; // duplicate state event — keep the conversation
            }
            setMessages([]);
            setDraft('');
            setConfirmingReport(false);
            clearTyping();
            setPhase('matched');
            appendMessage('system', 'You are connected to a stranger. Say hello — and keep it kind.');
        },
        [appendMessage, clearTyping, setPhase],
    );

    const enterPartnerLeft = useCallback(
        (reason: string | undefined) => {
            if (phaseRef.current === 'partner_left' || phaseRef.current === 'lobby') {
                return;
            }
            clearTyping();
            setConfirmingReport(false);
            setNotice(partnerLeftText(reason));
            setPhase('partner_left');
        },
        [clearTyping, setPhase],
    );

    const applyStateResponse = useCallback(
        (data: StateResponse) => {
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
        [enterMatched, setPhase],
    );

    /* ------------------------------------------------------- event stream */

    const performSearchRef = useRef<(() => Promise<void>) | null>(null);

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
                    setNotice('The connection closed while searching. Please try again.');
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
                    enterMatched(event.partner ?? null);
                    break;
                case 'message':
                    clearTyping();
                    if (typeof event.body === 'string') {
                        appendMessage('stranger', event.body);
                    }
                    break;
                case 'typing':
                    setPartnerTyping(true);
                    if (typingTimerRef.current !== null) {
                        window.clearTimeout(typingTimerRef.current);
                    }
                    typingTimerRef.current = window.setTimeout(() => setPartnerTyping(false), 3000);
                    break;
                case 'partner_left':
                    enterPartnerLeft(event.reason);
                    break;
                case 'search_timeout':
                    setPartner(null);
                    setPhase('lobby');
                    setNotice('No stranger matched your filters this time. Widen them a little, or try again.');
                    break;
                case 'state':
                    if (event.state === 'matched') {
                        enterMatched(event.partner ?? null);
                    } else if (event.state === 'searching') {
                        if (phaseRef.current !== 'matched') {
                            setPartner(null);
                            setPhase('searching');
                        }
                    } else if (event.state === 'idle') {
                        if (phaseRef.current === 'searching' && !reconcileSearchRef.current) {
                            // Server thinks we are idle while the UI is searching:
                            // re-issue the search once.
                            reconcileSearchRef.current = true;
                            void performSearchRef.current?.();
                        } else if (phaseRef.current === 'matched') {
                            enterPartnerLeft(undefined);
                        }
                    }
                    break;
                default:
                    break;
            }
        },
        [appendMessage, clearTyping, enterMatched, enterPartnerLeft, setPhase],
    );

    const openEventSource = useCallback(
        (session: Session) => {
            eventSourceRef.current?.close();
            const url = `${sessionPath(session, 'events')}?token=${encodeURIComponent(session.token)}`;
            const source = new EventSource(url);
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

    const performSearch = useCallback(async () => {
        const body = joinBodyRef.current;
        if (!body) {
            setError('Please fix the highlighted fields before searching.');
            return;
        }
        setError(null);
        setNotice(null);
        setMessages([]);
        setDraft('');
        setConfirmingReport(false);
        clearTyping();
        setBusyAction('start');
        try {
            const existing = sessionRef.current;
            if (existing) {
                const data = await api<StateResponse>(sessionPath(existing, 'search'), {
                    ...body,
                    token: existing.token,
                });
                applyStateResponse(data);
            } else {
                const data = await api<JoinResponse>('/api/chat/sessions', { ...body });
                const session: Session = { id: data.session_id, token: data.token };
                sessionRef.current = session;
                leftRef.current = false;
                openEventSource(session);
                applyStateResponse(data);
            }
        } catch (caught) {
            setPhase('lobby');
            setError(caught instanceof Error ? caught.message : 'Could not start searching. Please try again.');
        } finally {
            setBusyAction(null);
        }
    }, [applyStateResponse, clearTyping, openEventSource, setPhase]);

    useEffect(() => {
        performSearchRef.current = performSearch;
    }, [performSearch]);

    const startSearch = useCallback(() => {
        if (!adultConfirmed) {
            setError('Please confirm you are 18 or older first.');
            return;
        }
        if (!inputsValid) {
            setError('Please fix the highlighted fields before searching.');
            return;
        }
        reconcileSearchRef.current = false;
        void performSearch();
    }, [adultConfirmed, inputsValid, performSearch]);

    const runSessionAction = useCallback(
        async (action: string, onSuccess: (data: StateResponse) => void) => {
            const session = sessionRef.current;
            if (!session) {
                setPhase('lobby');
                return;
            }
            setError(null);
            setBusyAction(action);
            try {
                const data = await api<StateResponse>(sessionPath(session, action), { token: session.token });
                onSuccess(data);
            } catch (caught) {
                setError(caught instanceof Error ? caught.message : 'That did not work. Please try again.');
            } finally {
                setBusyAction(null);
            }
        },
        [setPhase],
    );

    const cancelSearch = useCallback(() => {
        void runSessionAction('cancel', () => {
            setPartner(null);
            setPhase('lobby');
            setNotice('Search cancelled. You are back in the lobby.');
        });
    }, [runSessionAction, setPhase]);

    const nextStranger = useCallback(() => {
        void runSessionAction('next', (data) => {
            setMessages([]);
            setDraft('');
            setConfirmingReport(false);
            clearTyping();
            setNotice(null);
            reconcileSearchRef.current = false;
            applyStateResponse(data);
            if (data.state === 'matched') {
                appendMessage('system', 'You are connected to a new stranger. Say hello — and keep it kind.');
            }
        });
    }, [appendMessage, applyStateResponse, clearTyping, runSessionAction]);

    const endChat = useCallback(() => {
        void runSessionAction('end', () => {
            setPartner(null);
            setMessages([]);
            setDraft('');
            setConfirmingReport(false);
            clearTyping();
            setPhase('lobby');
            setNotice('Chat ended. Thanks for keeping it kind.');
        });
    }, [clearTyping, runSessionAction, setPhase]);

    const reportStranger = useCallback(() => {
        void runSessionAction('report', () => {
            setPartner(null);
            setMessages([]);
            setDraft('');
            setConfirmingReport(false);
            clearTyping();
            setPhase('lobby');
            setNotice('Reported. The chat has ended — thank you for helping keep this place safe.');
        });
    }, [clearTyping, runSessionAction, setPhase]);

    const backToLobby = useCallback(() => {
        setPartner(null);
        setMessages([]);
        setDraft('');
        setConfirmingReport(false);
        clearTyping();
        setPhase('lobby');
    }, [clearTyping, setPhase]);

    const sendMessage = useCallback(async () => {
        const session = sessionRef.current;
        const body = draft.trim();
        if (!session || body === '' || phaseRef.current !== 'matched') {
            return;
        }
        setError(null);
        const optimisticId = appendMessage('me', body);
        setDraft('');
        try {
            await api<StateResponse>(sessionPath(session, 'messages'), { token: session.token, body });
        } catch (caught) {
            setMessages((previous) => previous.filter((message) => message.id !== optimisticId));
            setDraft(body);
            setError(caught instanceof Error ? caught.message : 'Your message could not be sent. Please try again.');
        }
    }, [appendMessage, draft]);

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
        window.addEventListener('pagehide', leave);
        return () => {
            window.removeEventListener('pagehide', leave);
            leave();
            if (typingTimerRef.current !== null) {
                window.clearTimeout(typingTimerRef.current);
            }
        };
    }, []);

    /* ------------------------------------------------- scroll & focus aid */

    useEffect(() => {
        const scroller = messagesScrollRef.current;
        if (scroller) {
            scroller.scrollTop = scroller.scrollHeight;
        }
    }, [messages, partnerTyping, phase]);

    useEffect(() => {
        if (phase === 'matched') {
            composerRef.current?.focus();
        } else if (phase === 'searching' || phase === 'partner_left') {
            phaseHeadingRef.current?.focus();
        }
    }, [phase]);

    /* ------------------------------------------- profile & filter handlers */

    const confirmAdult = useCallback(() => {
        setAdultConfirmed(true);
        setError(null);
        try {
            window.sessionStorage.setItem(ADULT_KEY, '1');
        } catch {
            /* confirmation still applies for this page view */
        }
    }, []);

    const saveProfile = useCallback(() => {
        const age = parseAgeText(profileAgeText);
        if (!age.valid) {
            setError(`Age must be a whole number between ${MIN_AGE} and ${MAX_AGE}, or left blank.`);
            return;
        }
        try {
            const stored: StoredProfile = {
                gender: profile.gender,
                age: age.age,
                showGender: profile.showGender,
                showAge: profile.showAge,
            };
            window.localStorage.setItem(PROFILE_KEY, JSON.stringify(stored));
            setProfileSaved(true);
            setError(null);
            setNotice('Profile saved in this browser only. It is never stored on our server.');
            window.setTimeout(() => setProfileSaved(false), 3000);
        } catch {
            setError('This browser would not save the profile (storage may be blocked or full).');
        }
    }, [profile, profileAgeText]);

    const clearProfile = useCallback(() => {
        try {
            window.localStorage.removeItem(PROFILE_KEY);
        } catch {
            /* still reset the form below */
        }
        setProfile({ gender: null, showGender: false, showAge: false });
        setProfileAgeText('');
        setProfileSaved(false);
        setNotice('Saved profile cleared from this browser.');
    }, []);

    const persistFilters = useCallback((gender: GenderValue | null, minText: string, maxText: string) => {
        const min = parseAgeText(minText);
        const max = parseAgeText(maxText);
        if (min.age === null || max.age === null || min.age > max.age) return;
        try {
            const stored: StoredFilters = { gender, ageMin: min.age, ageMax: max.age };
            window.localStorage.setItem(FILTERS_KEY, JSON.stringify(stored));
        } catch {
            /* filters simply will not be remembered */
        }
    }, []);

    const clearFilters = useCallback(() => {
        setFilterGender(null);
        setFilterMinText(String(MIN_AGE));
        setFilterMaxText(String(MAX_AGE));
        try {
            window.localStorage.removeItem(FILTERS_KEY);
        } catch {
            /* form is already reset */
        }
        setNotice('Filters cleared — anyone aged 18 to 99 can match with you.');
    }, []);

    const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            void sendMessage();
        }
    };

    const busy = busyAction !== null;
    const inChatFlow = phase !== 'lobby';

    /* ----------------------------------------------------------------- UI */

    return (
        <>
            <Head title="StrangerTalk — anonymous stranger chat" />
            <div className="bg-scene relative min-h-dvh overflow-x-clip text-mist">
                <div className="bg-grain pointer-events-none absolute inset-x-0 top-0 h-[34rem]" aria-hidden="true" />

                <div className="relative mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 pt-5 pb-8 sm:px-6 lg:px-8">
                    {/* ------------------------------------------------ header */}
                    <header className="animate-rise flex flex-wrap items-center gap-x-4 gap-y-3">
                        <div className="flex items-center gap-3">
                            <LogoMark />
                            <div>
                                <p className="font-display text-[26px] leading-none font-semibold tracking-tight text-white">
                                    {name}
                                </p>
                                <p className="mt-1 text-[13px] text-fog">A stranger, a conversation, no strings.</p>
                            </div>
                        </div>
                        <div className="ms-auto flex flex-wrap items-center gap-2">
                            <span className="chip border-accent/50 text-accent-strong">18+ only</span>
                            <span className="chip hidden sm:inline-flex">No account</span>
                            <span className="chip hidden sm:inline-flex">No chat history</span>
                        </div>
                    </header>

                    {/* ------------------------------------------- status banners */}
                    <div aria-live="polite">
                        {error && (
                            <p
                                role="alert"
                                className="animate-pop mt-5 rounded-xl border border-danger/50 bg-danger/10 px-4 py-3 text-sm text-[#ffc9c2]"
                            >
                                {error}
                            </p>
                        )}
                        {notice && !error && (
                            <p className="animate-pop mt-5 rounded-xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-[#ffe3b3]">
                                {notice}
                            </p>
                        )}
                    </div>

                    <main className="mt-6 grid flex-1 items-start gap-5 lg:grid-cols-[370px_minmax(0,1fr)]">
                        {/* -------------------------------------- left: controls */}
                        <div className={`flex flex-col gap-5 ${inChatFlow ? 'order-2 lg:order-1' : 'order-1'}`}>
                            {/* 18+ gate */}
                            <section
                                aria-labelledby="adult-gate-heading"
                                className="animate-rise rounded-3xl border border-line bg-panel/90 p-5 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.8)]"
                                style={{ animationDelay: '60ms' }}
                            >
                                <h2 id="adult-gate-heading" className="font-display text-lg font-semibold text-white">
                                    Adults only
                                </h2>
                                {adultConfirmed ? (
                                    <p className="mt-2 flex items-start gap-2 text-sm leading-relaxed text-fog">
                                        <span
                                            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-400"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            You confirmed you are 18 or older. We remember that only for this browser
                                            session — never on the server.
                                        </span>
                                    </p>
                                ) : (
                                    <>
                                        <p className="mt-2 text-sm leading-relaxed text-fog">
                                            {name} pairs you with anonymous adults for text chat. You must be 18 or
                                            older to use it. No sign-up, no name, no profile on our server.
                                        </p>
                                        <button type="button" onClick={confirmAdult} className="btn-accent mt-4 w-full">
                                            I am 18 or older — enter
                                        </button>
                                        <p className="mt-3 text-xs leading-relaxed text-fog/80">
                                            If you are under 18, please close this page.
                                        </p>
                                    </>
                                )}
                            </section>

                            {/* optional profile */}
                            <section
                                aria-labelledby="profile-heading"
                                className="animate-rise rounded-3xl border border-line bg-panel/90 p-5 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.8)]"
                                style={{ animationDelay: '120ms' }}
                            >
                                <div className="flex items-baseline justify-between gap-3">
                                    <h2 id="profile-heading" className="font-display text-lg font-semibold text-white">
                                        Your profile <span className="text-sm font-normal text-fog">(optional)</span>
                                    </h2>
                                    <span className="text-xs text-fog">Shown: {shownSummary}</span>
                                </div>
                                <p className="mt-2 text-sm leading-relaxed text-fog">
                                    Saved only in this browser, never on our server. Anything you keep hidden is never
                                    sent to the server at all.
                                </p>

                                <div className="mt-4 grid grid-cols-2 gap-3">
                                    <div>
                                        <label
                                            htmlFor="profile-gender"
                                            className="mb-1.5 block text-sm font-medium text-mist"
                                        >
                                            Gender
                                        </label>
                                        <select
                                            id="profile-gender"
                                            className="field"
                                            disabled={!adultConfirmed || inChatFlow}
                                            value={profile.gender ?? ''}
                                            onChange={(event) =>
                                                setProfile((previous) => ({
                                                    ...previous,
                                                    gender: isGenderValue(event.target.value)
                                                        ? event.target.value
                                                        : null,
                                                }))
                                            }
                                        >
                                            <option value="">Not set</option>
                                            {GENDER_OPTIONS.map((option) => (
                                                <option key={option.value} value={option.value}>
                                                    {option.label}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label
                                            htmlFor="profile-age"
                                            className="mb-1.5 block text-sm font-medium text-mist"
                                        >
                                            Age
                                        </label>
                                        <input
                                            id="profile-age"
                                            className="field"
                                            type="number"
                                            inputMode="numeric"
                                            min={MIN_AGE}
                                            max={MAX_AGE}
                                            placeholder="18–99"
                                            disabled={!adultConfirmed || inChatFlow}
                                            value={profileAgeText}
                                            aria-invalid={profileAgeError !== null}
                                            aria-describedby={profileAgeError ? 'profile-age-error' : undefined}
                                            onChange={(event) => setProfileAgeText(event.target.value)}
                                        />
                                    </div>
                                </div>
                                {profileAgeError && (
                                    <p id="profile-age-error" role="alert" className="mt-2 text-sm text-danger">
                                        {profileAgeError}
                                    </p>
                                )}

                                <div className="mt-4 flex flex-col gap-3">
                                    <label
                                        htmlFor="show-gender"
                                        className={`flex items-center justify-between gap-3 text-sm text-mist ${!adultConfirmed || inChatFlow ? 'opacity-45' : ''}`}
                                    >
                                        <span>
                                            Show my gender
                                            <span className="block text-xs text-fog">
                                                Strangers see it only while this is on.
                                            </span>
                                        </span>
                                        <input
                                            id="show-gender"
                                            type="checkbox"
                                            role="switch"
                                            className="peer sr-only"
                                            disabled={!adultConfirmed || inChatFlow}
                                            checked={profile.showGender}
                                            onChange={(event) =>
                                                setProfile((previous) => ({
                                                    ...previous,
                                                    showGender: event.target.checked,
                                                }))
                                            }
                                        />
                                        <span
                                            aria-hidden="true"
                                            className="relative h-6 w-11 shrink-0 rounded-full bg-panel-3 ring-1 ring-line transition peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-mist after:transition peer-checked:after:translate-x-5 peer-checked:after:bg-accent-ink"
                                        />
                                    </label>
                                    <label
                                        htmlFor="show-age"
                                        className={`flex items-center justify-between gap-3 text-sm text-mist ${!adultConfirmed || inChatFlow ? 'opacity-45' : ''}`}
                                    >
                                        <span>
                                            Show my age
                                            <span className="block text-xs text-fog">
                                                Strangers see it only while this is on.
                                            </span>
                                        </span>
                                        <input
                                            id="show-age"
                                            type="checkbox"
                                            role="switch"
                                            className="peer sr-only"
                                            disabled={!adultConfirmed || inChatFlow}
                                            checked={profile.showAge}
                                            onChange={(event) =>
                                                setProfile((previous) => ({
                                                    ...previous,
                                                    showAge: event.target.checked,
                                                }))
                                            }
                                        />
                                        <span
                                            aria-hidden="true"
                                            className="relative h-6 w-11 shrink-0 rounded-full bg-panel-3 ring-1 ring-line transition peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-mist after:transition peer-checked:after:translate-x-5 peer-checked:after:bg-accent-ink"
                                        />
                                    </label>
                                </div>

                                <div className="mt-5 flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        onClick={saveProfile}
                                        disabled={!adultConfirmed || inChatFlow}
                                        className="btn-ghost flex-1"
                                    >
                                        {profileSaved ? 'Saved in this browser' : 'Save in this browser'}
                                    </button>
                                    <button type="button" onClick={clearProfile} className="btn-ghost flex-1">
                                        Clear saved profile
                                    </button>
                                </div>
                            </section>

                            {/* filters */}
                            <section
                                aria-labelledby="filters-heading"
                                className="animate-rise rounded-3xl border border-line bg-panel/90 p-5 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.8)]"
                                style={{ animationDelay: '180ms' }}
                            >
                                <h2 id="filters-heading" className="font-display text-lg font-semibold text-white">
                                    Who you meet
                                </h2>
                                <div className="mt-4">
                                    <label
                                        htmlFor="filter-gender"
                                        className="mb-1.5 block text-sm font-medium text-mist"
                                    >
                                        I want to talk to
                                    </label>
                                    <select
                                        id="filter-gender"
                                        className="field"
                                        disabled={!adultConfirmed || inChatFlow}
                                        value={filterGender ?? ''}
                                        onChange={(event) => {
                                            const gender = isGenderValue(event.target.value)
                                                ? event.target.value
                                                : null;
                                            setFilterGender(gender);
                                            persistFilters(gender, filterMinText, filterMaxText);
                                        }}
                                    >
                                        <option value="">Anyone</option>
                                        {GENDER_OPTIONS.map((option) => (
                                            <option key={option.value} value={option.value}>
                                                {option.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="mt-3 grid grid-cols-2 gap-3">
                                    <div>
                                        <label
                                            htmlFor="filter-age-min"
                                            className="mb-1.5 block text-sm font-medium text-mist"
                                        >
                                            Youngest age
                                        </label>
                                        <input
                                            id="filter-age-min"
                                            className="field"
                                            type="number"
                                            inputMode="numeric"
                                            min={MIN_AGE}
                                            max={MAX_AGE}
                                            disabled={!adultConfirmed || inChatFlow}
                                            value={filterMinText}
                                            aria-invalid={filterError !== null}
                                            aria-describedby={filterError ? 'filter-error' : undefined}
                                            onChange={(event) => {
                                                setFilterMinText(event.target.value);
                                                persistFilters(filterGender, event.target.value, filterMaxText);
                                            }}
                                        />
                                    </div>
                                    <div>
                                        <label
                                            htmlFor="filter-age-max"
                                            className="mb-1.5 block text-sm font-medium text-mist"
                                        >
                                            Oldest age
                                        </label>
                                        <input
                                            id="filter-age-max"
                                            className="field"
                                            type="number"
                                            inputMode="numeric"
                                            min={MIN_AGE}
                                            max={MAX_AGE}
                                            disabled={!adultConfirmed || inChatFlow}
                                            value={filterMaxText}
                                            aria-invalid={filterError !== null}
                                            aria-describedby={filterError ? 'filter-error' : undefined}
                                            onChange={(event) => {
                                                setFilterMaxText(event.target.value);
                                                persistFilters(filterGender, filterMinText, event.target.value);
                                            }}
                                        />
                                    </div>
                                </div>
                                {filterError && (
                                    <p id="filter-error" role="alert" className="mt-2 text-sm text-danger">
                                        {filterError}
                                    </p>
                                )}
                                <p className="mt-3 text-xs leading-relaxed text-fog">
                                    A specific filter only matches strangers who chose to show that detail — hidden
                                    details never match a specific filter. Filters are remembered in this browser.
                                </p>
                                <button
                                    type="button"
                                    onClick={clearFilters}
                                    disabled={!adultConfirmed || inChatFlow}
                                    className="btn-ghost mt-4 w-full"
                                >
                                    Clear filters
                                </button>
                            </section>

                            {/* start + safety */}
                            <section
                                aria-labelledby="start-heading"
                                className="animate-rise rounded-3xl border border-accent/30 bg-gradient-to-b from-panel-2/95 to-panel/95 p-5 shadow-[0_24px_60px_-28px_rgb(242_176_78/0.35)]"
                                style={{ animationDelay: '240ms' }}
                            >
                                <h2 id="start-heading" className="sr-only">
                                    Start chatting
                                </h2>
                                <button
                                    type="button"
                                    onClick={startSearch}
                                    disabled={!adultConfirmed || inChatFlow || busy || !inputsValid}
                                    className="btn-accent w-full py-3.5 text-base"
                                >
                                    {busyAction === 'start' ? 'Finding a stranger…' : 'Find a stranger'}
                                </button>
                                <p className="mt-3 text-center text-xs text-fog">
                                    {adultConfirmed
                                        ? 'Matching is mutual: your filters and theirs must both fit.'
                                        : 'Confirm you are 18 or older to unlock matching.'}
                                </p>
                                <div className="mt-4 flex gap-2.5 rounded-2xl border border-line-soft bg-ink/40 p-3.5 text-[13px] leading-relaxed text-fog">
                                    <span className="text-accent">
                                        <ShieldIcon />
                                    </span>
                                    <p>
                                        <strong className="font-semibold text-mist">Stay safe:</strong> never share your
                                        name, address, phone, socials, or anything personal. There are no photos or
                                        files here — just text. You can leave or report at any moment.
                                    </p>
                                </div>
                            </section>
                        </div>

                        {/* --------------------------------------- right: chat */}
                        <section
                            aria-labelledby="chat-heading"
                            className={`animate-rise flex min-h-[540px] flex-col overflow-hidden rounded-3xl border border-line bg-panel/90 shadow-[0_30px_70px_-35px_rgb(0_0_0/0.9)] lg:sticky lg:top-5 lg:max-h-[calc(100dvh-7rem)] ${
                                inChatFlow ? 'order-1 lg:order-2' : 'order-2'
                            }`}
                            style={{ animationDelay: '150ms' }}
                        >
                            {/* chat header */}
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-soft bg-panel-2/60 px-5 py-4">
                                <span
                                    aria-hidden="true"
                                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                        phase === 'matched'
                                            ? 'bg-emerald-400'
                                            : phase === 'searching'
                                              ? 'animate-breathe bg-accent'
                                              : 'bg-fog/50'
                                    }`}
                                />
                                <h2 id="chat-heading" className="font-display text-lg font-semibold text-white">
                                    {phase === 'matched'
                                        ? 'Chatting with a stranger'
                                        : phase === 'searching'
                                          ? 'Searching…'
                                          : phase === 'partner_left'
                                            ? 'Chat ended'
                                            : 'The lobby'}
                                </h2>
                                {phase === 'matched' && (
                                    <div className="ms-auto flex flex-wrap gap-2" aria-label="About this stranger">
                                        <span className="chip">Gender: {partner?.gender ?? 'Not shared'}</span>
                                        <span className="chip">
                                            Age: {partner !== null && partner.age !== null ? partner.age : 'Not shared'}
                                        </span>
                                    </div>
                                )}
                            </div>

                            {/* chat body per phase */}
                            {phase === 'lobby' && (
                                <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                                    <svg width="120" height="84" viewBox="0 0 120 84" fill="none" aria-hidden="true">
                                        <path
                                            d="M14 12c0-4.4 3.6-8 8-8h34c4.4 0 8 3.6 8 8v18c0 4.4-3.6 8-8 8H38l-14 12V38h-2c-4.4 0-8-3.6-8-8V12Z"
                                            className="fill-panel-3 stroke-line"
                                        />
                                        <circle cx="30" cy="21" r="3" className="fill-accent" />
                                        <circle cx="41" cy="21" r="3" className="fill-accent" opacity="0.65" />
                                        <circle cx="52" cy="21" r="3" className="fill-accent" opacity="0.35" />
                                        <path
                                            d="M106 44c0 4.4-3.6 8-8 8H88v12L74 52H64c-4.4 0-8-3.6-8-8v-2c1.8.7 3.8 1 5.8 1H98c4.4 0 8-3.6 8-8v9Z"
                                            className="fill-panel-2 stroke-line"
                                        />
                                        <path
                                            d="M68 42h24M68 49h15"
                                            className="stroke-fog"
                                            strokeWidth="3"
                                            strokeLinecap="round"
                                            opacity="0.6"
                                        />
                                    </svg>
                                    <p className="font-display mt-6 max-w-sm text-2xl leading-snug font-medium text-white">
                                        Someone out there is awake, too.
                                    </p>
                                    <p className="mt-3 max-w-md text-sm leading-relaxed text-fog">
                                        Set what strangers may see (or nothing at all), choose who you would like to
                                        meet, and we will pair you with one anonymous adult. When either of you leaves,
                                        it is gone — no names, no history.
                                    </p>
                                    <ol className="mt-8 grid w-full max-w-lg gap-3 text-left sm:grid-cols-3">
                                        {[
                                            ['1', 'Confirm 18+', 'One tap, remembered only for this session.'],
                                            [
                                                '2',
                                                'Choose your terms',
                                                'Show a detail, hide it, or filter who you meet.',
                                            ],
                                            ['3', 'Talk, then vanish', 'Next, end, or report whenever you like.'],
                                        ].map(([step, title, text]) => (
                                            <li
                                                key={step}
                                                className="rounded-2xl border border-line-soft bg-panel-2/70 p-3.5"
                                            >
                                                <span className="font-display text-lg font-semibold text-accent">
                                                    {step}
                                                </span>
                                                <p className="mt-1 text-sm font-semibold text-mist">{title}</p>
                                                <p className="mt-1 text-xs leading-relaxed text-fog">{text}</p>
                                            </li>
                                        ))}
                                    </ol>
                                </div>
                            )}

                            {phase === 'searching' && (
                                <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                                    <div
                                        className="relative flex h-28 w-28 items-center justify-center"
                                        aria-hidden="true"
                                    >
                                        <span className="animate-ring-pulse absolute inset-0 rounded-full border-2 border-accent/60" />
                                        <span
                                            className="animate-ring-pulse absolute inset-0 rounded-full border border-accent/40"
                                            style={{ animationDelay: '0.7s' }}
                                        />
                                        <span
                                            className="animate-ring-pulse absolute inset-0 rounded-full border border-accent/25"
                                            style={{ animationDelay: '1.4s' }}
                                        />
                                        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-ink shadow-[0_12px_35px_-10px_rgb(242_176_78/0.8)]">
                                            <svg
                                                width="26"
                                                height="26"
                                                viewBox="0 0 24 24"
                                                fill="none"
                                                aria-hidden="true"
                                            >
                                                <path
                                                    d="M4 6.5C4 5.1 5.1 4 6.5 4h11C18.9 4 20 5.1 20 6.5v7c0 1.4-1.1 2.5-2.5 2.5H12l-4.5 4v-4h-1C5.1 16 4 14.9 4 13.5v-7Z"
                                                    fill="currentColor"
                                                />
                                            </svg>
                                        </span>
                                    </div>
                                    <h3
                                        ref={phaseHeadingRef}
                                        tabIndex={-1}
                                        className="font-display mt-7 text-2xl font-medium text-white outline-none"
                                    >
                                        Looking for your stranger…
                                    </h3>
                                    <p aria-live="polite" className="mt-2 max-w-sm text-sm leading-relaxed text-fog">
                                        We only match when both sides fit each other&rsquo;s filters. This can take a
                                        moment — narrower filters take longer.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={cancelSearch}
                                        disabled={busy}
                                        className="btn-ghost mt-7"
                                    >
                                        {busyAction === 'cancel' ? 'Cancelling…' : 'Cancel search'}
                                    </button>
                                </div>
                            )}

                            {phase === 'partner_left' && (
                                <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                                    <span
                                        aria-hidden="true"
                                        className="flex h-14 w-14 items-center justify-center rounded-full border border-line bg-panel-2 text-fog"
                                    >
                                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                            <path
                                                d="M5 19c4-1 6-3 7-7M19 5c-4 1-6 3-7 7"
                                                stroke="currentColor"
                                                strokeWidth="1.8"
                                                strokeLinecap="round"
                                            />
                                            <circle cx="6" cy="6" r="2.4" stroke="currentColor" strokeWidth="1.8" />
                                            <circle cx="18" cy="18" r="2.4" stroke="currentColor" strokeWidth="1.8" />
                                        </svg>
                                    </span>
                                    <h3
                                        ref={phaseHeadingRef}
                                        tabIndex={-1}
                                        className="font-display mt-6 text-2xl font-medium text-white outline-none"
                                    >
                                        That conversation has ended.
                                    </h3>
                                    <p aria-live="polite" className="mt-2 max-w-sm text-sm leading-relaxed text-fog">
                                        Nothing was saved. Meet someone new, or head back to the lobby to adjust your
                                        profile and filters.
                                    </p>
                                    <div className="mt-7 flex flex-wrap justify-center gap-3">
                                        <button
                                            type="button"
                                            onClick={startSearch}
                                            disabled={busy || !inputsValid}
                                            className="btn-accent"
                                        >
                                            {busyAction === 'start' ? 'Finding a stranger…' : 'Find a new stranger'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={backToLobby}
                                            disabled={busy}
                                            className="btn-ghost px-5 py-3"
                                        >
                                            Back to lobby
                                        </button>
                                    </div>
                                </div>
                            )}

                            {phase === 'matched' && (
                                <>
                                    <div
                                        ref={messagesScrollRef}
                                        className="chat-scroll min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-5"
                                    >
                                        <div
                                            aria-live="polite"
                                            aria-label="Chat messages"
                                            className="flex flex-col gap-2.5"
                                        >
                                            {messages.map((message) =>
                                                message.from === 'system' ? (
                                                    <p
                                                        key={message.id}
                                                        className="mx-auto max-w-md rounded-full border border-line-soft bg-panel-2/80 px-4 py-1.5 text-center text-xs text-fog"
                                                    >
                                                        {message.body}
                                                    </p>
                                                ) : (
                                                    <div
                                                        key={message.id}
                                                        className={`animate-pop flex ${message.from === 'me' ? 'justify-end' : 'justify-start'}`}
                                                    >
                                                        <div
                                                            className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed break-words whitespace-pre-wrap sm:max-w-[72%] ${
                                                                message.from === 'me'
                                                                    ? 'rounded-br-md bg-accent font-medium text-accent-ink'
                                                                    : 'rounded-bl-md border border-line-soft bg-panel-3 text-mist'
                                                            }`}
                                                        >
                                                            <span className="sr-only">
                                                                {message.from === 'me'
                                                                    ? 'You said: '
                                                                    : 'Stranger said: '}
                                                            </span>
                                                            {message.body}
                                                        </div>
                                                    </div>
                                                ),
                                            )}
                                            {partnerTyping && (
                                                <p
                                                    className="flex items-center gap-2 ps-1 text-sm text-fog"
                                                    aria-live="polite"
                                                >
                                                    <span className="flex gap-1" aria-hidden="true">
                                                        {[0, 1, 2].map((dot) => (
                                                            <span
                                                                key={dot}
                                                                className="animate-typing-dot h-1.5 w-1.5 rounded-full bg-accent"
                                                                style={{ animationDelay: `${dot * 0.18}s` }}
                                                            />
                                                        ))}
                                                    </span>
                                                    Stranger is typing…
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <div className="border-t border-line-soft bg-panel-2/60 px-4 py-4 sm:px-5">
                                        {confirmingReport ? (
                                            <div
                                                role="alertdialog"
                                                aria-labelledby="report-confirm-heading"
                                                aria-describedby="report-confirm-text"
                                                className="animate-pop rounded-2xl border border-danger/50 bg-danger/10 p-4"
                                            >
                                                <h3
                                                    id="report-confirm-heading"
                                                    className="text-sm font-semibold text-[#ffc9c2]"
                                                >
                                                    Report this stranger?
                                                </h3>
                                                <p
                                                    id="report-confirm-text"
                                                    className="mt-1 text-sm leading-relaxed text-fog"
                                                >
                                                    Reporting ends this chat immediately. Use it for harassment,
                                                    threats, or anyone you believe is under 18.
                                                </p>
                                                <div className="mt-3 flex flex-wrap gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={reportStranger}
                                                        disabled={busy}
                                                        className="btn-danger-ghost border-danger/60 bg-danger/15"
                                                    >
                                                        {busyAction === 'report'
                                                            ? 'Reporting…'
                                                            : 'Yes, report and end chat'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmingReport(false)}
                                                        disabled={busy}
                                                        className="btn-ghost"
                                                    >
                                                        Keep chatting
                                                    </button>
                                                </div>
                                            </div>
                                        ) : (
                                            <>
                                                <div className="flex items-end gap-2.5">
                                                    <div className="min-w-0 flex-1">
                                                        <label htmlFor="composer" className="sr-only">
                                                            Message to the stranger
                                                        </label>
                                                        <textarea
                                                            id="composer"
                                                            ref={composerRef}
                                                            rows={2}
                                                            maxLength={MAX_MESSAGE_LENGTH}
                                                            value={draft}
                                                            placeholder="Say something kind…"
                                                            className="field max-h-36 min-h-[52px] resize-y"
                                                            onChange={(event) => {
                                                                setDraft(event.target.value);
                                                                if (event.target.value.trim() !== '') {
                                                                    notifyTyping();
                                                                }
                                                            }}
                                                            onKeyDown={onComposerKeyDown}
                                                        />
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => void sendMessage()}
                                                        disabled={draft.trim() === ''}
                                                        className="btn-accent shrink-0 px-5 py-3"
                                                    >
                                                        Send
                                                    </button>
                                                </div>
                                                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fog">
                                                    <span>
                                                        Enter sends · Shift+Enter for a new line · Links stay plain text
                                                        and are never clickable.
                                                    </span>
                                                    <span
                                                        className="ms-auto tabular-nums"
                                                        aria-label={`${draft.length} of ${MAX_MESSAGE_LENGTH} characters used`}
                                                    >
                                                        {draft.length}/{MAX_MESSAGE_LENGTH}
                                                    </span>
                                                </div>
                                                <div className="mt-3.5 flex flex-wrap gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={nextStranger}
                                                        disabled={busy}
                                                        className="btn-ghost"
                                                    >
                                                        {busyAction === 'next' ? 'Finding next…' : 'Next stranger'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={endChat}
                                                        disabled={busy}
                                                        className="btn-ghost"
                                                    >
                                                        {busyAction === 'end' ? 'Ending…' : 'End chat'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmingReport(true)}
                                                        disabled={busy}
                                                        className="btn-danger-ghost ms-auto"
                                                    >
                                                        Report
                                                    </button>
                                                </div>
                                            </>
                                        )}
                                        <p className="mt-3.5 flex gap-2 text-xs leading-relaxed text-fog">
                                            <span className="text-accent">
                                                <ShieldIcon />
                                            </span>
                                            <span>
                                                Don&rsquo;t share personal info. No photos or files — text only. Leave
                                                or report anytime; nothing here is saved to an account.
                                            </span>
                                        </p>
                                    </div>
                                </>
                            )}
                        </section>
                    </main>

                    <footer className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fog/80">
                        <p>{name} — anonymous text chat for adults. No accounts, no names, no chat history.</p>
                        <p className="ms-auto">Your profile and filters live only in this browser.</p>
                    </footer>
                </div>
            </div>
        </>
    );
}
