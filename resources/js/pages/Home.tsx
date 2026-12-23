import { Head } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { icebreakerText, translate } from '../i18n';
import type { Language, TranslateVars } from '../i18n';

/* ------------------------------------------------------------------ types */

type GenderValue = 'female' | 'male' | 'nonbinary' | 'other';
type AgeMode = 'exact' | 'range' | 'hidden';
type AgeDisplay = 'exact' | 'range';
type Mode = 'world' | 'bangladesh';
type StartStyle = 'random' | 'filter';
type Visibility = 'public' | 'private';
type ProfileDecision = 'undecided' | 'skipped' | 'saved';
type Theme = 'dark' | 'light';
type ReportReason = 'spam' | 'harassment' | 'sexual_content' | 'underage_concern' | 'other';

interface Profile {
    gender: GenderValue | null;
    /** Public: shown to the partner and filterable. Private: browser-only, never sent. */
    visibility: Visibility;
    /** Sub-choice under Public: exact age, or only an age bucket. */
    ageDisplay: AgeDisplay;
}

interface Interests {
    tags: string[];
    share: boolean;
}

interface Settings {
    theme: Theme;
    language: Language;
    /** True once the user picked a language themselves; mode defaults never override it. */
    languageSet: boolean;
    alerts: boolean;
    mode: Mode;
    startStyle: StartStyle;
}

interface Partner {
    gender: string | null;
    age: number | null;
    age_range: [number, number] | null;
    common_interests: string[];
}

interface ModeCounts {
    online: number;
    waiting: number;
}

interface Counts {
    online: number;
    waiting: number;
    modes?: Record<Mode, ModeCounts>;
}

type Phase = 'lobby' | 'searching' | 'matched' | 'partner_left';

interface ChatMessage {
    id: number;
    from: 'me' | 'stranger' | 'system' | 'prompt';
    body: string;
    at: number;
}

interface Session {
    id: string;
    token: string;
}

interface JoinBody {
    adult_confirmed: boolean;
    mode: Mode;
    start_style: StartStyle;
    shown_gender: GenderValue | null;
    shown_age: number | null;
    shown_age_min: number | null;
    shown_age_max: number | null;
    shown_interests: string[];
    filter_gender: GenderValue | null;
    age_min: number;
    age_max: number;
}

interface StateResponse {
    state: string;
    partner?: Partner | null;
    reported?: boolean;
    counts?: Counts | null;
}

interface JoinResponse extends StateResponse {
    session_id: string;
    token: string;
}

interface IcebreakerResponse {
    prompt_id: string;
    prompt: string;
}

type StreamEvent =
    | { type: 'state'; state: string; partner?: Partner | null; counts?: Counts | null }
    | { type: 'matched'; partner: Partner | null; counts?: Counts | null }
    | { type: 'message'; body: string }
    | { type: 'typing' }
    | { type: 'icebreaker'; prompt_id: string; prompt: string }
    | { type: 'partner_left'; reason?: string }
    | { type: 'search_timeout' };

interface Props {
    appName: string;
}

/* -------------------------------------------------------------- constants */

const PROFILE_KEY = 'strangertalk:profile:v1';
const FILTERS_KEY = 'strangertalk:filters:v1';
const INTERESTS_KEY = 'strangertalk:interests:v1';
const SETTINGS_KEY = 'strangertalk:settings:v1';
const ADULT_KEY = 'strangertalk:adult:v1';
const MAX_MESSAGE_LENGTH = 1000;
const MIN_AGE = 18;
const MAX_AGE = 99;
const MAX_INTERESTS = 5;
const RELAX_AFTER_SECONDS = 25;
const ICEBREAKER_COOLDOWN_SECONDS = 20;

const DEFAULT_SETTINGS: Settings = {
    theme: 'dark',
    language: 'en',
    languageSet: false,
    alerts: true,
    mode: 'world',
    startStyle: 'random',
};
const DEFAULT_PROFILE: Profile = { gender: null, visibility: 'private', ageDisplay: 'exact' };

const GENDER_VALUES: GenderValue[] = ['female', 'male', 'nonbinary', 'other'];
const AGE_DISPLAYS: AgeDisplay[] = ['exact', 'range'];
const MODES: Mode[] = ['world', 'bangladesh'];
const REPORT_REASONS: ReportReason[] = ['spam', 'harassment', 'sexual_content', 'underage_concern', 'other'];

/** Preset tags are stored as plain English words so matching works across UI languages. */
const INTEREST_PRESETS: { tag: string; labelKey: string }[] = [
    { tag: 'music', labelKey: 'preset.music' },
    { tag: 'movies', labelKey: 'preset.movies' },
    { tag: 'books', labelKey: 'preset.books' },
    { tag: 'travel', labelKey: 'preset.travel' },
    { tag: 'gaming', labelKey: 'preset.gaming' },
    { tag: 'football', labelKey: 'preset.football' },
    { tag: 'cooking', labelKey: 'preset.cooking' },
    { tag: 'tech', labelKey: 'preset.tech' },
];

const EMOJI_CHOICES: { emoji: string; labelKey: string }[] = [
    { emoji: '😀', labelKey: 'emoji.grin' },
    { emoji: '😂', labelKey: 'emoji.joy' },
    { emoji: '❤️', labelKey: 'emoji.heart' },
    { emoji: '👍', labelKey: 'emoji.thumbsUp' },
    { emoji: '🙏', labelKey: 'emoji.pray' },
    { emoji: '😮', labelKey: 'emoji.surprised' },
    { emoji: '😢', labelKey: 'emoji.sad' },
    { emoji: '🔥', labelKey: 'emoji.fire' },
    { emoji: '🎉', labelKey: 'emoji.party' },
    { emoji: '👋', labelKey: 'emoji.wave' },
];

/* ---------------------------------------------------------------- helpers */

function isGenderValue(value: unknown): value is GenderValue {
    return value === 'female' || value === 'male' || value === 'nonbinary' || value === 'other';
}

function isAgeMode(value: unknown): value is AgeMode {
    return value === 'exact' || value === 'range' || value === 'hidden';
}

function isMode(value: unknown): value is Mode {
    return value === 'world' || value === 'bangladesh';
}

function isStartStyle(value: unknown): value is StartStyle {
    return value === 'random' || value === 'filter';
}

function isVisibility(value: unknown): value is Visibility {
    return value === 'public' || value === 'private';
}

function isValidAge(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= MIN_AGE && value <= MAX_AGE;
}

/** Age bucket shown in 'range' mode: 18–24, then five-year bands up to 95–99. */
function ageBucket(age: number): [number, number] {
    if (age <= 24) {
        return [18, 24];
    }
    const start = Math.floor(age / 5) * 5;
    return [start, start + 4];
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

/** Normalize an interest tag, or null when it is not 2–24 usable characters. */
function normalizeInterest(raw: string): string | null {
    const tag = raw.trim().replace(/^#+/, '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (tag.length < 2 || tag.length > 24) {
        return null;
    }
    return tag;
}

function formatElapsed(totalSeconds: number): string {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function formatClock(timestamp: number): string {
    const date = new Date(timestamp);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * Client-side safety check: does this draft look like it contains an email,
 * a phone-like number (7+ digits, separators allowed), or a social handle /
 * known social domain? Only used to warn before sending — nothing leaves
 * the browser because of this check.
 */
function containsPersonalInfo(body: string): boolean {
    if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(body)) {
        return true;
    }
    const phoneCandidates = body.match(/\+?\d[\d\s().-]{5,}\d/g) ?? [];
    if (phoneCandidates.some((candidate) => candidate.replace(/\D/g, '').length >= 7)) {
        return true;
    }
    if (/(^|\s)@[A-Za-z0-9._]{2,}/.test(body)) {
        return true;
    }
    return /\b(instagram\.com|facebook\.com|fb\.com|twitter\.com|x\.com|t\.me|telegram\.me|wa\.me|whatsapp\.com|snapchat\.com|discord\.gg|discord\.com|tiktok\.com)\b/i.test(
        body,
    );
}

interface StoredProfile {
    gender: GenderValue | null;
    age: number | null;
    visibility: Visibility;
    ageDisplay: AgeDisplay;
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
        // Wave 3 saves { visibility, ageDisplay }. Wave 1 saved
        // { showGender, showAge }, Wave 2 { showGender, ageMode }.
        if (isVisibility(record.visibility)) {
            return {
                gender,
                age,
                visibility: record.visibility,
                ageDisplay: record.ageDisplay === 'range' ? 'range' : 'exact',
            };
        }
        if (typeof record.showGender !== 'boolean') return null;
        let ageMode: AgeMode;
        if (isAgeMode(record.ageMode)) {
            ageMode = record.ageMode;
        } else if (typeof record.showAge === 'boolean') {
            ageMode = record.showAge ? 'exact' : 'hidden';
        } else {
            return null;
        }
        // Migration never surprises: public only when every saved field
        // was already shown. A mixed profile (one field shown, one
        // hidden) becomes private — the safer side — until the user
        // chooses again in the form.
        const genderShown = gender !== null && record.showGender;
        const genderHidden = gender !== null && !record.showGender;
        const ageShown = age !== null && ageMode !== 'hidden';
        const ageHidden = age !== null && ageMode === 'hidden';
        const visibility: Visibility = (genderShown || ageShown) && !genderHidden && !ageHidden ? 'public' : 'private';
        return { gender, age, visibility, ageDisplay: ageMode === 'range' ? 'range' : 'exact' };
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

function loadStoredInterests(): Interests | null {
    try {
        const raw = window.localStorage.getItem(INTERESTS_KEY);
        if (!raw) return null;
        const data: unknown = JSON.parse(raw);
        if (typeof data !== 'object' || data === null) return null;
        const record = data as Record<string, unknown>;
        if (!Array.isArray(record.tags) || typeof record.share !== 'boolean') return null;
        const tags: string[] = [];
        for (const entry of record.tags) {
            if (typeof entry !== 'string') continue;
            const tag = normalizeInterest(entry);
            if (tag !== null && !tags.includes(tag) && tags.length < MAX_INTERESTS) {
                tags.push(tag);
            }
        }
        return { tags, share: record.share };
    } catch {
        return null;
    }
}

function loadStoredSettings(): Settings {
    try {
        const raw = window.localStorage.getItem(SETTINGS_KEY);
        if (!raw) return DEFAULT_SETTINGS;
        const data: unknown = JSON.parse(raw);
        if (typeof data !== 'object' || data === null) return DEFAULT_SETTINGS;
        const record = data as Record<string, unknown>;
        const hasLanguage = record.language === 'bn' || record.language === 'en';
        return {
            theme: record.theme === 'light' || record.theme === 'dark' ? record.theme : DEFAULT_SETTINGS.theme,
            language: hasLanguage ? (record.language as Language) : DEFAULT_SETTINGS.language,
            // A stored language from before Wave 3 was a deliberate pick.
            languageSet: typeof record.languageSet === 'boolean' ? record.languageSet : hasLanguage,
            alerts: typeof record.alerts === 'boolean' ? record.alerts : DEFAULT_SETTINGS.alerts,
            mode: isMode(record.mode) ? record.mode : DEFAULT_SETTINGS.mode,
            startStyle: isStartStyle(record.startStyle) ? record.startStyle : DEFAULT_SETTINGS.startStyle,
        };
    } catch {
        return DEFAULT_SETTINGS;
    }
}

function applySettingsToDocument(settings: Settings): void {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.lang = settings.language;
}

/** A status banner: an i18n key rendered in the *current* UI language (so
 * toggling EN/BN re-translates a visible toast), or verbatim text for
 * server messages, which are shown exactly as returned, never translated. */
type BannerMessage = { key: string; vars?: TranslateVars } | { verbatim: string };

class ApiError extends Error {
    readonly banner: BannerMessage;

    constructor(banner: BannerMessage) {
        super('verbatim' in banner ? banner.verbatim : banner.key);
        this.banner = banner;
    }
}

/** Banner for a caught error: API banners pass through, anything else is verbatim. */
function errorBanner(caught: unknown, fallbackKey: string): BannerMessage {
    if (caught instanceof ApiError) return caught.banner;
    if (caught instanceof Error) return { verbatim: caught.message };
    return { key: fallbackKey };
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
        throw new ApiError({ key: 'error.network' });
    }
    const text = await response.text();
    let data: unknown = null;
    try {
        data = text ? (JSON.parse(text) as unknown) : null;
    } catch {
        data = null;
    }
    if (!response.ok) {
        // Server messages are shown exactly as returned, never translated.
        const serverMessage =
            typeof data === 'object' && data !== null && typeof (data as Record<string, unknown>).message === 'string'
                ? ((data as Record<string, unknown>).message as string)
                : null;
        throw new ApiError(
            serverMessage !== null
                ? { verbatim: serverMessage }
                : { key: 'error.http', vars: { status: response.status } },
        );
    }
    return data as T;
}

function sessionPath(session: Session, action: string): string {
    return `/api/chat/sessions/${encodeURIComponent(session.id)}/${action}`;
}

function partnerLeftKey(reason: string | undefined): string {
    switch (reason) {
        case 'reported':
            return 'left.reported';
        case 'timeout':
            return 'left.timeout';
        case 'disconnected':
        case 'disconnect':
            return 'left.disconnected';
        default:
            return 'left.default';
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

/* --------------------------------------------------------- small controls */

interface SwitchRowProps {
    id: string;
    label: string;
    hint: string;
    checked: boolean;
    disabled: boolean;
    onChange: (checked: boolean) => void;
}

function SwitchRow({ id, label, hint, checked, disabled, onChange }: SwitchRowProps) {
    return (
        <label
            htmlFor={id}
            className={`flex items-center justify-between gap-3 text-sm text-mist ${disabled ? 'opacity-45' : ''}`}
        >
            <span>
                {label}
                <span className="block text-xs text-fog">{hint}</span>
            </span>
            <input
                id={id}
                type="checkbox"
                role="switch"
                className="peer sr-only"
                disabled={disabled}
                checked={checked}
                onChange={(event) => onChange(event.target.checked)}
            />
            <span
                aria-hidden="true"
                className="relative h-6 w-11 shrink-0 rounded-full bg-panel-3 ring-1 ring-line transition peer-checked:bg-accent peer-focus-visible:ring-2 peer-focus-visible:ring-accent after:absolute after:top-0.5 after:left-0.5 after:h-5 after:w-5 after:rounded-full after:bg-mist after:transition peer-checked:after:translate-x-5 peer-checked:after:bg-accent-ink"
            />
        </label>
    );
}

interface SegmentedControlProps<T extends string> {
    label: string;
    value: T;
    options: { value: T; label: string }[];
    onChange: (value: T) => void;
}

function SegmentedControl<T extends string>({ label, value, options, onChange }: SegmentedControlProps<T>) {
    return (
        <div>
            <p className="mb-1.5 text-sm font-medium text-mist">{label}</p>
            <div role="group" aria-label={label} className="flex rounded-xl border border-line bg-panel-2 p-1">
                {options.map((option) => (
                    <button
                        key={option.value}
                        type="button"
                        aria-pressed={value === option.value}
                        onClick={() => onChange(option.value)}
                        className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition focus-visible:ring-2 focus-visible:ring-accent/70 focus-visible:outline-none ${
                            value === option.value ? 'bg-accent text-accent-ink' : 'text-fog hover:text-mist'
                        }`}
                    >
                        {option.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

interface RadioCardsProps<T extends string> {
    /** Radio group name; must be unique on the page. */
    name: string;
    legend: string;
    value: T;
    options: { value: T; title: string; hint: string }[];
    disabled?: boolean;
    onChange: (value: T) => void;
}

/** Big tappable radio cards with real radio-group semantics. */
function RadioCards<T extends string>({ name, legend, value, options, disabled, onChange }: RadioCardsProps<T>) {
    return (
        <fieldset disabled={disabled}>
            <legend className="sr-only">{legend}</legend>
            <div className={`grid gap-2 ${options.length > 1 ? 'sm:grid-cols-2' : ''} ${disabled ? 'opacity-45' : ''}`}>
                {options.map((option) => {
                    const selected = value === option.value;
                    return (
                        <label
                            key={option.value}
                            htmlFor={`${name}-${option.value}`}
                            className={`cursor-pointer rounded-2xl border p-3.5 transition ${
                                selected
                                    ? 'border-accent/70 bg-accent/10'
                                    : 'border-line bg-panel-2 hover:border-fog/50'
                            }`}
                        >
                            <span className="flex items-center gap-2.5">
                                <input
                                    id={`${name}-${option.value}`}
                                    type="radio"
                                    name={name}
                                    value={option.value}
                                    checked={selected}
                                    onChange={() => onChange(option.value)}
                                    className="peer h-4 w-4 shrink-0 accent-[#f2b04e] focus-visible:ring-2 focus-visible:ring-accent/70"
                                />
                                <span className="text-sm font-semibold text-heading">{option.title}</span>
                            </span>
                            <span className="mt-1.5 block ps-[26px] text-xs leading-relaxed text-fog">
                                {option.hint}
                            </span>
                        </label>
                    );
                })}
            </div>
        </fieldset>
    );
}

/* ------------------------------------------------------------------- page */

export default function Home({ appName }: Props) {
    const name = appName && appName.trim() !== '' ? appName : 'StrangerTalk';

    const [adultConfirmed, setAdultConfirmed] = useState(false);
    const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
    const [profileAgeText, setProfileAgeText] = useState('');
    const [filterGender, setFilterGender] = useState<GenderValue | null>(null);
    const [filterMinText, setFilterMinText] = useState(String(MIN_AGE));
    const [filterMaxText, setFilterMaxText] = useState(String(MAX_AGE));
    const [interests, setInterests] = useState<Interests>({ tags: [], share: false });
    const [interestDraft, setInterestDraft] = useState('');
    const [interestError, setInterestError] = useState<BannerMessage | null>(null);
    const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
    const [counts, setCounts] = useState<Counts | null>(null);
    const [searchElapsed, setSearchElapsed] = useState(0);
    const [icebreakerCooldown, setIcebreakerCooldown] = useState(0);
    const [reportReason, setReportReason] = useState<ReportReason>('other');
    const [confirmingClear, setConfirmingClear] = useState(false);
    const [personalInfoWarning, setPersonalInfoWarning] = useState(false);

    const [phase, setPhaseState] = useState<Phase>('lobby');
    const [partner, setPartner] = useState<Partner | null>(null);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [draft, setDraft] = useState('');
    const [partnerTyping, setPartnerTyping] = useState(false);
    const [notice, setNotice] = useState<BannerMessage | null>(null);
    const [error, setError] = useState<BannerMessage | null>(null);
    const [busyAction, setBusyAction] = useState<string | null>(null);
    const [confirmingReport, setConfirmingReport] = useState(false);
    const [profileSaved, setProfileSaved] = useState(false);
    // One-page start flow: form (gender/age + Skip/Save) -> visibility
    // question after Save -> done (summary, ready to start).
    const [profileDecision, setProfileDecision] = useState<ProfileDecision>('undecided');
    const [profileStep, setProfileStep] = useState<'form' | 'visibility' | 'done'>('form');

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
    const settingsRef = useRef<Settings>(DEFAULT_SETTINGS);
    const audioContextRef = useRef<AudioContext | null>(null);
    const searchStartedAtRef = useRef(0);
    const pollInFlightRef = useRef(false);
    const warnedDraftsRef = useRef<Set<string>>(new Set());
    const lastPromptRef = useRef<{ id: string; at: number } | null>(null);

    useEffect(() => {
        settingsRef.current = settings;
    }, [settings]);

    /** Translate using the current UI language. */
    const t = useCallback(
        (key: string, vars?: TranslateVars) => translate(settings.language, key, vars),
        [settings.language],
    );

    /** Render a banner in the current language; verbatim server text passes through. */
    const bannerText = useCallback(
        (banner: BannerMessage) => ('verbatim' in banner ? banner.verbatim : t(banner.key, banner.vars)),
        [t],
    );

    const setPhase = useCallback((next: Phase) => {
        if (next === 'searching' && phaseRef.current !== 'searching') {
            searchStartedAtRef.current = Date.now();
            setSearchElapsed(0);
        }
        phaseRef.current = next;
        setPhaseState(next);
    }, []);

    /* ------------------------------------------------------------ derived */

    const profileAge = parseAgeText(profileAgeText);
    const filterMin = parseAgeText(filterMinText);
    const filterMax = parseAgeText(filterMaxText);

    const profileAgeError = profileAge.valid ? null : t('error.ageInvalid', { min: MIN_AGE, max: MAX_AGE });
    let filterError: string | null = null;
    if (!filterMin.valid || filterMin.age === null || !filterMax.valid || filterMax.age === null) {
        filterError = t('error.filterAges', { min: MIN_AGE, max: MAX_AGE });
    } else if (filterMin.age > filterMax.age) {
        filterError = t('error.filterOrder');
    }
    const inputsValid = profileAge.valid && (settings.startStyle === 'random' || filterError === null);
    const flowReady = profileDecision !== 'undecided' && profileStep === 'done';
    const modeCounts: ModeCounts | null = counts?.modes?.[settings.mode] ?? counts;

    /**
     * Privacy rule: private or skipped profile data is never sent to the
     * server. Public sends gender plus exact age or only the age bucket.
     * Random sends no filters or interests of your own (the server empties
     * them too); the partner's filters still apply either way.
     */
    const buildJoinBody = useCallback((): JoinBody | null => {
        const age = parseAgeText(profileAgeText);
        const min = parseAgeText(filterMinText);
        const max = parseAgeText(filterMaxText);
        if (!age.valid) {
            return null;
        }
        const random = settings.startStyle === 'random';
        if (!random && (min.age === null || max.age === null || min.age > max.age)) {
            return null;
        }
        const isPublic = profileDecision === 'saved' && profile.visibility === 'public';
        let shownAge: number | null = null;
        let shownAgeMin: number | null = null;
        let shownAgeMax: number | null = null;
        if (isPublic && age.age !== null && profile.ageDisplay === 'exact') {
            shownAge = age.age;
        } else if (isPublic && age.age !== null && profile.ageDisplay === 'range') {
            [shownAgeMin, shownAgeMax] = ageBucket(age.age);
        }
        return {
            adult_confirmed: true,
            mode: settings.mode,
            start_style: settings.startStyle,
            shown_gender: isPublic ? profile.gender : null,
            shown_age: shownAge,
            shown_age_min: shownAgeMin,
            shown_age_max: shownAgeMax,
            shown_interests: !random && interests.share ? interests.tags : [],
            filter_gender: random ? null : filterGender,
            age_min: random ? MIN_AGE : (min.age as number),
            age_max: random ? MAX_AGE : (max.age as number),
        };
    }, [
        profile,
        profileAgeText,
        profileDecision,
        settings.mode,
        settings.startStyle,
        filterGender,
        filterMinText,
        filterMaxText,
        interests,
    ]);

    const joinBodyRef = useRef<JoinBody | null>(null);
    useEffect(() => {
        joinBodyRef.current = buildJoinBody();
    }, [buildJoinBody]);

    const shownSummary =
        profileDecision === 'skipped'
            ? t('summary.skipped')
            : profile.visibility === 'private'
              ? t('summary.private')
              : [
                    profile.gender !== null ? t(`gender.${profile.gender}`) : t('summary.genderHidden'),
                    profileAge.age !== null && profile.ageDisplay === 'exact'
                        ? t('summary.age', { age: profileAge.age })
                        : profileAge.age !== null
                          ? t('summary.ageRange', { range: ageBucket(profileAge.age).join('–') })
                          : t('summary.ageHidden'),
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
                visibility: storedProfile.visibility,
                ageDisplay: storedProfile.ageDisplay,
            });
            setProfileAgeText(storedProfile.age === null ? '' : String(storedProfile.age));
            // Returning user: profile already decided, ready to start.
            setProfileDecision('saved');
            setProfileStep('done');
        }
        const storedFilters = loadStoredFilters();
        if (storedFilters) {
            setFilterGender(storedFilters.gender);
            setFilterMinText(String(storedFilters.ageMin));
            setFilterMaxText(String(storedFilters.ageMax));
        }
        const storedInterests = loadStoredInterests();
        if (storedInterests) {
            setInterests(storedInterests);
        }
        const storedSettings = loadStoredSettings();
        setSettings(storedSettings);
        applySettingsToDocument(storedSettings);
    }, []);

    /* ------------------------------------------------------- chat helpers */

    const appendMessage = useCallback((from: ChatMessage['from'], body: string) => {
        messageIdRef.current += 1;
        const id = messageIdRef.current;
        setMessages((previous) => [...previous, { id, from, body, at: Date.now() }]);
        return id;
    }, []);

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
        if (!settingsRef.current.alerts) {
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
            reconcileSearchRef.current = false;
            if (phaseRef.current === 'matched') {
                return; // duplicate state event — keep the conversation, no double alert
            }
            setMessages([]);
            setDraft('');
            setConfirmingReport(false);
            setPersonalInfoWarning(false);
            setReportReason('other');
            setIcebreakerCooldown(0);
            lastPromptRef.current = null;
            clearTyping();
            setPhase('matched');
            appendMessage('system', t('system.connected'));
            playMatchAlert();
        },
        [appendMessage, clearTyping, playMatchAlert, setPhase, t],
    );

    const enterPartnerLeft = useCallback(
        (reason: string | undefined) => {
            if (phaseRef.current === 'partner_left' || phaseRef.current === 'lobby') {
                return;
            }
            clearTyping();
            setConfirmingReport(false);
            setPersonalInfoWarning(false);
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
            appendMessage('prompt', icebreakerText(settings.language, promptId, prompt));
            setIcebreakerCooldown(ICEBREAKER_COOLDOWN_SECONDS);
        },
        [appendMessage, settings.language],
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
        [appendIcebreaker, appendMessage, applyCounts, clearTyping, enterMatched, enterPartnerLeft, setPhase],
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

    const performSearch = useCallback(
        async (bodyOverride?: JoinBody) => {
            const body = bodyOverride ?? joinBodyRef.current;
            if (!body) {
                setError({ key: 'error.fixFields' });
                return;
            }
            setError(null);
            setNotice(null);
            setMessages([]);
            setDraft('');
            setConfirmingReport(false);
            setPersonalInfoWarning(false);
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

    const startSearch = useCallback(() => {
        primeAudio();
        if (!adultConfirmed) {
            setError({ key: 'error.confirmAdult' });
            return;
        }
        if (!flowReady) {
            setError({ key: 'error.finishProfileStep' });
            return;
        }
        if (!inputsValid) {
            setError({ key: 'error.fixFields' });
            return;
        }
        reconcileSearchRef.current = false;
        void performSearch();
    }, [adultConfirmed, flowReady, inputsValid, performSearch, primeAudio]);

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
        void runSessionAction('cancel', () => {
            setPartner(null);
            setPhase('lobby');
            setNotice({ key: 'notice.searchCancelled' });
        });
    }, [runSessionAction, setPhase]);

    const nextStranger = useCallback(() => {
        primeAudio();
        void runSessionAction('next', (data) => {
            setMessages([]);
            setDraft('');
            setConfirmingReport(false);
            setPersonalInfoWarning(false);
            clearTyping();
            setNotice(null);
            reconcileSearchRef.current = false;
            const wasMatched = phaseRef.current === 'matched';
            applyStateResponse(data);
            if (data.state === 'matched' && wasMatched) {
                // Phase was already 'matched', so enterMatched kept the (just
                // cleared) conversation; add the greeting and alert here.
                setIcebreakerCooldown(0);
                setReportReason('other');
                lastPromptRef.current = null;
                appendMessage('system', t('system.connectedNew'));
                playMatchAlert();
            }
        });
    }, [appendMessage, applyStateResponse, clearTyping, playMatchAlert, primeAudio, runSessionAction, t]);

    const endChat = useCallback(() => {
        void runSessionAction('end', () => {
            setPartner(null);
            setMessages([]);
            setDraft('');
            setConfirmingReport(false);
            setPersonalInfoWarning(false);
            clearTyping();
            setPhase('lobby');
            setNotice({ key: 'notice.chatEnded' });
        });
    }, [clearTyping, runSessionAction, setPhase]);

    const reportStranger = useCallback(() => {
        void runSessionAction(
            'report',
            () => {
                setPartner(null);
                setMessages([]);
                setDraft('');
                setConfirmingReport(false);
                setPersonalInfoWarning(false);
                clearTyping();
                setPhase('lobby');
                setNotice({ key: 'notice.reported' });
            },
            { reason: reportReason },
        );
    }, [clearTyping, reportReason, runSessionAction, setPhase]);

    const backToLobby = useCallback(() => {
        setPartner(null);
        setMessages([]);
        setDraft('');
        setConfirmingReport(false);
        setPersonalInfoWarning(false);
        clearTyping();
        setPhase('lobby');
    }, [clearTyping, setPhase]);

    const doSend = useCallback(
        async (body: string) => {
            const session = sessionRef.current;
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
                setError(errorBanner(caught, 'error.sendFailed'));
            }
        },
        [appendMessage],
    );

    const sendMessage = useCallback(() => {
        const body = draft.trim();
        if (body === '' || phaseRef.current !== 'matched') {
            return;
        }
        if (containsPersonalInfo(body) && !warnedDraftsRef.current.has(body)) {
            setPersonalInfoWarning(true);
            return;
        }
        void doSend(body);
    }, [doSend, draft]);

    const sendAnyway = useCallback(() => {
        const body = draft.trim();
        warnedDraftsRef.current.add(body);
        setPersonalInfoWarning(false);
        void doSend(body);
    }, [doSend, draft]);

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
                const response = await fetch('/api/chat/counts', { headers: { Accept: 'application/json' } });
                if (!response.ok) return;
                const data = (await response.json()) as Counts;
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
    }, [applyCounts, phase]);

    useEffect(() => {
        if (icebreakerCooldown <= 0) {
            return;
        }
        const timer = window.setInterval(() => {
            setIcebreakerCooldown((previous) => Math.max(0, previous - 1));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [icebreakerCooldown]);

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

    /** Persist the profile in this browser only, with Wave 1/2 compat fields. */
    const persistProfile = useCallback(
        (visibility: Visibility, ageDisplay: AgeDisplay): boolean => {
            const age = parseAgeText(profileAgeText);
            try {
                const stored = {
                    gender: profile.gender,
                    age: age.age,
                    visibility,
                    ageDisplay,
                    // Kept for Wave 1/2 readers.
                    showGender: visibility === 'public',
                    ageMode: visibility === 'public' ? ageDisplay : 'hidden',
                    showAge: visibility === 'public' && ageDisplay === 'exact',
                };
                window.localStorage.setItem(PROFILE_KEY, JSON.stringify(stored));
                return true;
            } catch {
                return false;
            }
        },
        [profile.gender, profileAgeText],
    );

    const focusById = useCallback((id: string) => {
        window.requestAnimationFrame(() => document.getElementById(id)?.focus());
    }, []);

    /** Save gender/age in this browser, then ask Public or Private (same page). */
    const saveProfile = useCallback(() => {
        const age = parseAgeText(profileAgeText);
        if (!age.valid) {
            setError({ key: 'error.ageInvalid', vars: { min: MIN_AGE, max: MAX_AGE } });
            return;
        }
        if (profile.gender === null && age.age === null) {
            setError({ key: 'error.profileEmpty' });
            return;
        }
        if (!persistProfile(profile.visibility, profile.ageDisplay)) {
            setError({ key: 'error.storageSave' });
            return;
        }
        setError(null);
        setProfileSaved(true);
        window.setTimeout(() => setProfileSaved(false), 3000);
        setProfileStep('visibility');
        focusById('visibility-heading');
    }, [focusById, persistProfile, profile.ageDisplay, profile.gender, profile.visibility, profileAgeText]);

    /** Picking Public/Private stores the choice; Continue confirms it. */
    const chooseVisibility = useCallback(
        (visibility: Visibility) => {
            setProfile((previous) => ({ ...previous, visibility }));
            if (!persistProfile(visibility, profile.ageDisplay)) {
                setError({ key: 'error.storageSave' });
            }
        },
        [persistProfile, profile.ageDisplay],
    );

    const confirmVisibility = useCallback(() => {
        if (!persistProfile(profile.visibility, profile.ageDisplay)) {
            setError({ key: 'error.storageSave' });
            return;
        }
        setProfileDecision('saved');
        setProfileStep('done');
        setError(null);
        setNotice({ key: profile.visibility === 'public' ? 'notice.profilePublic' : 'notice.profilePrivate' });
        focusById('start-heading');
    }, [focusById, persistProfile, profile.ageDisplay, profile.visibility]);

    const chooseAgeDisplay = useCallback(
        (ageDisplay: AgeDisplay) => {
            setProfile((previous) => ({ ...previous, ageDisplay }));
            // Persist immediately when already public so the bucket choice
            // is what a later start would send.
            if (profile.visibility === 'public') {
                persistProfile('public', ageDisplay);
            }
        },
        [persistProfile, profile.visibility, profileDecision],
    );

    /** Skip: nothing saved, nothing sent, straight to the start options. */
    const skipProfile = useCallback(() => {
        setProfile(DEFAULT_PROFILE);
        setProfileAgeText('');
        setProfileDecision('skipped');
        setProfileStep('done');
        setError(null);
        setNotice({ key: 'notice.profileSkipped' });
        focusById('start-heading');
    }, [focusById]);

    const editProfile = useCallback(() => {
        setProfileStep('form');
        focusById('profile-heading');
    }, [focusById]);

    const cancelEditProfile = useCallback(() => {
        // Restore the saved/skipped state so unsaved edits are never sent.
        const stored = loadStoredProfile();
        if (stored && profileDecision === 'saved') {
            setProfile({ gender: stored.gender, visibility: stored.visibility, ageDisplay: stored.ageDisplay });
            setProfileAgeText(stored.age === null ? '' : String(stored.age));
        } else {
            setProfile(DEFAULT_PROFILE);
            setProfileAgeText('');
        }
        setProfileStep('done');
        setError(null);
    }, [profileDecision]);

    const clearProfile = useCallback(() => {
        try {
            window.localStorage.removeItem(PROFILE_KEY);
        } catch {
            /* still reset the form below */
        }
        setProfile(DEFAULT_PROFILE);
        setProfileAgeText('');
        setProfileSaved(false);
        setProfileDecision('undecided');
        setProfileStep('form');
        setNotice({ key: 'notice.profileCleared' });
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
        setNotice({ key: 'notice.filtersCleared' });
    }, []);

    /**
     * One-tap relax while searching: cancel the current search, widen the
     * chosen filter visibly (and persist it), then re-queue. Filters are
     * never changed without this explicit tap.
     */
    const applyRelax = useCallback(
        async (kind: 'age' | 'gender') => {
            const session = sessionRef.current;
            const currentBody = joinBodyRef.current;
            if (!session || !currentBody || phaseRef.current !== 'searching') {
                return;
            }
            primeAudio();
            const nextBody: JoinBody =
                kind === 'age'
                    ? { ...currentBody, age_min: MIN_AGE, age_max: MAX_AGE }
                    : { ...currentBody, filter_gender: null };
            setError(null);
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
            if (kind === 'age') {
                setFilterMinText(String(MIN_AGE));
                setFilterMaxText(String(MAX_AGE));
                persistFilters(filterGender, String(MIN_AGE), String(MAX_AGE));
            } else {
                setFilterGender(null);
                persistFilters(null, filterMinText, filterMaxText);
            }
            searchStartedAtRef.current = Date.now();
            setSearchElapsed(0);
            reconcileSearchRef.current = false;
            await performSearch(nextBody);
            if (phaseRef.current === 'searching') {
                setNotice({ key: kind === 'age' ? 'notice.relaxedAge' : 'notice.relaxedGender' });
            }
        },
        [
            applyCounts,
            enterMatched,
            filterGender,
            filterMaxText,
            filterMinText,
            performSearch,
            persistFilters,
            primeAudio,
        ],
    );

    /* ------------------------------------------ interests & settings */

    const persistInterests = useCallback((next: Interests) => {
        setInterests(next);
        try {
            window.localStorage.setItem(INTERESTS_KEY, JSON.stringify(next));
        } catch {
            /* interests simply will not be remembered */
        }
    }, []);

    const addInterest = useCallback(
        (raw: string) => {
            const tag = normalizeInterest(raw);
            if (tag === null) {
                setInterestError({ key: 'interests.errorLength' });
                return;
            }
            if (interests.tags.includes(tag)) {
                setInterestError({ key: 'interests.errorDuplicate' });
                return;
            }
            if (interests.tags.length >= MAX_INTERESTS) {
                setInterestError({ key: 'interests.errorMax', vars: { max: MAX_INTERESTS } });
                return;
            }
            setInterestError(null);
            setInterestDraft('');
            persistInterests({ ...interests, tags: [...interests.tags, tag] });
        },
        [interests, persistInterests],
    );

    const removeInterest = useCallback(
        (tag: string) => {
            setInterestError(null);
            persistInterests({ ...interests, tags: interests.tags.filter((entry) => entry !== tag) });
        },
        [interests, persistInterests],
    );

    const updateSettings = useCallback((patch: Partial<Settings>) => {
        const next: Settings = {
            ...settingsRef.current,
            ...patch,
            languageSet: patch.languageSet ?? (patch.language ? true : settingsRef.current.languageSet),
        };
        setSettings(next);
        applySettingsToDocument(next);
        try {
            window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
        } catch {
            /* settings simply will not be remembered */
        }
    }, []);

    const chooseMode = useCallback(
        (mode: Mode) => {
            // Bangladesh defaults the UI to Bangla only when the user has
            // never picked a language themselves; never override a choice.
            if (mode === 'bangladesh' && !settingsRef.current.languageSet) {
                updateSettings({ mode, language: 'bn', languageSet: false });
            } else {
                updateSettings({ mode });
            }
        },
        [updateSettings],
    );

    const chooseStartStyle = useCallback(
        (startStyle: StartStyle) => {
            updateSettings({ startStyle });
            if (startStyle === 'filter') {
                focusById('filters-heading');
            }
        },
        [focusById, updateSettings],
    );

    const clearAllBrowserData = useCallback(() => {
        try {
            window.localStorage.removeItem(PROFILE_KEY);
            window.localStorage.removeItem(FILTERS_KEY);
            window.localStorage.removeItem(INTERESTS_KEY);
            window.localStorage.removeItem(SETTINGS_KEY);
        } catch {
            /* still reset the UI below */
        }
        try {
            window.sessionStorage.removeItem(ADULT_KEY);
        } catch {
            /* session storage unavailable */
        }
        setAdultConfirmed(false);
        setProfile(DEFAULT_PROFILE);
        setProfileAgeText('');
        setProfileSaved(false);
        setProfileDecision('undecided');
        setProfileStep('form');
        setFilterGender(null);
        setFilterMinText(String(MIN_AGE));
        setFilterMaxText(String(MAX_AGE));
        setInterests({ tags: [], share: false });
        setInterestDraft('');
        setInterestError(null);
        setSettings(DEFAULT_SETTINGS);
        applySettingsToDocument(DEFAULT_SETTINGS);
        setConfirmingClear(false);
        setError(null);
        // Language resets to English with the rest of the settings.
        setNotice({ key: 'notice.allCleared' });
    }, []);

    const insertEmoji = useCallback((emoji: string) => {
        const composer = composerRef.current;
        setDraft((previous) => {
            const start = composer?.selectionStart ?? previous.length;
            const end = composer?.selectionEnd ?? previous.length;
            const next = previous.slice(0, start) + emoji + previous.slice(end);
            return next.slice(0, MAX_MESSAGE_LENGTH);
        });
        window.requestAnimationFrame(() => composerRef.current?.focus());
    }, []);

    const onComposerKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            sendMessage();
        }
    };

    const onInterestKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            addInterest(interestDraft);
        }
    };

    const busy = busyAction !== null;
    const inChatFlow = phase !== 'lobby';
    const controlsDisabled = !adultConfirmed || inChatFlow;
    const canRelaxAge = settings.startStyle === 'filter' && (filterMin.age !== MIN_AGE || filterMax.age !== MAX_AGE);
    const canRelaxGender = settings.startStyle === 'filter' && filterGender !== null;
    const showRelax = phase === 'searching' && searchElapsed >= RELAX_AFTER_SECONDS && (canRelaxAge || canRelaxGender);
    const partnerGenderText =
        partner !== null && partner.gender !== null
            ? isGenderValue(partner.gender)
                ? t(`gender.${partner.gender}`)
                : partner.gender
            : t('partner.notShared');
    const partnerAgeText =
        partner !== null && partner.age !== null
            ? String(partner.age)
            : partner !== null && partner.age_range !== null
              ? partner.age_range.join('–')
              : t('partner.notShared');

    /* ----------------------------------------------------------------- UI */

    return (
        <>
            <Head title={t('meta.title')} />
            <div className="bg-scene relative min-h-dvh overflow-x-clip text-mist">
                <div className="bg-grain pointer-events-none absolute inset-x-0 top-0 h-[34rem]" aria-hidden="true" />

                <div className="relative mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 pt-5 pb-8 sm:px-6 lg:px-8">
                    {/* ------------------------------------------------ header */}
                    <header className="animate-rise flex flex-wrap items-center gap-x-4 gap-y-3">
                        <div className="flex items-center gap-3">
                            <LogoMark />
                            <div>
                                <p className="font-display text-[26px] leading-none font-semibold tracking-tight text-heading">
                                    {name}
                                </p>
                                <p className="mt-1 text-[13px] text-fog">{t('tagline')}</p>
                            </div>
                        </div>
                        <div className="ms-auto flex flex-wrap items-center gap-2">
                            {modeCounts !== null && (
                                <span className="chip" aria-live="polite">
                                    <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
                                    {t(`mode.${settings.mode}`)} · {t('counts.online', { count: modeCounts.online })} ·{' '}
                                    {t('counts.waiting', { count: modeCounts.waiting })}
                                </span>
                            )}
                            <span className="chip border-accent/50 text-accent-text">{t('chip.adults')}</span>
                            <span className="chip hidden sm:inline-flex">{t('chip.noAccount')}</span>
                            <span className="chip hidden sm:inline-flex">{t('chip.noHistory')}</span>
                        </div>
                    </header>

                    {/* ------------------------------------------- status banners */}
                    <div aria-live="polite">
                        {error && (
                            <p
                                role="alert"
                                className="animate-pop mt-5 rounded-xl border border-danger/50 bg-danger/10 px-4 py-3 text-sm text-danger-strong"
                            >
                                {bannerText(error)}
                            </p>
                        )}
                        {notice && !error && (
                            <p className="animate-pop mt-5 rounded-xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-notice">
                                {bannerText(notice)}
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
                                <h2 id="adult-gate-heading" className="font-display text-lg font-semibold text-heading">
                                    {t('adult.heading')}
                                </h2>
                                {adultConfirmed ? (
                                    <p className="mt-2 flex items-start gap-2 text-sm leading-relaxed text-fog">
                                        <span
                                            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-400"
                                            aria-hidden="true"
                                        />
                                        <span>{t('adult.confirmed')}</span>
                                    </p>
                                ) : (
                                    <>
                                        <p className="mt-2 text-sm leading-relaxed text-fog">
                                            {t('adult.body', { name })}
                                        </p>
                                        <button type="button" onClick={confirmAdult} className="btn-accent mt-4 w-full">
                                            {t('adult.enter')}
                                        </button>
                                        <p className="mt-3 text-xs leading-relaxed text-fog/80">{t('adult.under')}</p>
                                    </>
                                )}
                            </section>

                            {/* step 1: mode pool */}
                            <section
                                aria-labelledby="mode-heading"
                                className="animate-rise rounded-3xl border border-line bg-panel/90 p-5 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.8)]"
                                style={{ animationDelay: '90ms' }}
                            >
                                <h2 id="mode-heading" className="font-display text-lg font-semibold text-heading">
                                    <span className="text-accent-text">1.</span> {t('mode.heading')}
                                </h2>
                                <p className="mt-2 text-sm leading-relaxed text-fog">{t('mode.body')}</p>
                                <div className="mt-4">
                                    <RadioCards
                                        name="mode"
                                        legend={t('mode.heading')}
                                        value={settings.mode}
                                        disabled={controlsDisabled}
                                        options={MODES.map((mode) => ({
                                            value: mode,
                                            title: t(`mode.${mode}`),
                                            hint:
                                                t(`mode.${mode}Hint`) +
                                                (counts?.modes
                                                    ? ` ${t('counts.online', { count: counts.modes[mode].online })} · ${t('counts.waiting', { count: counts.modes[mode].waiting })}.`
                                                    : ''),
                                        }))}
                                        onChange={chooseMode}
                                    />
                                </div>
                                <p className="mt-3 text-xs leading-relaxed text-fog">{t('mode.noTracking')}</p>
                            </section>

                            {/* step 2: about you (optional) */}
                            <section
                                aria-labelledby="profile-heading"
                                className="animate-rise rounded-3xl border border-line bg-panel/90 p-5 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.8)]"
                                style={{ animationDelay: '120ms' }}
                            >
                                <div className="flex items-baseline justify-between gap-3">
                                    <h2
                                        id="profile-heading"
                                        tabIndex={-1}
                                        className="font-display text-lg font-semibold text-heading outline-none"
                                    >
                                        <span className="text-accent-text">2.</span> {t('profile.heading')}{' '}
                                        <span className="text-sm font-normal text-fog">{t('profile.optional')}</span>
                                    </h2>
                                    {profileStep === 'done' && <span className="text-xs text-fog">{shownSummary}</span>}
                                </div>

                                {profileStep === 'form' && (
                                    <>
                                        <p className="mt-2 text-sm leading-relaxed text-fog">{t('profile.body')}</p>
                                        <div className="mt-4 grid grid-cols-2 gap-3">
                                            <div>
                                                <label
                                                    htmlFor="profile-gender"
                                                    className="mb-1.5 block text-sm font-medium text-mist"
                                                >
                                                    {t('profile.gender')}
                                                </label>
                                                <select
                                                    id="profile-gender"
                                                    className="field"
                                                    disabled={controlsDisabled}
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
                                                    <option value="">{t('profile.notSet')}</option>
                                                    {GENDER_VALUES.map((value) => (
                                                        <option key={value} value={value}>
                                                            {t(`gender.${value}`)}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div>
                                                <label
                                                    htmlFor="profile-age"
                                                    className="mb-1.5 block text-sm font-medium text-mist"
                                                >
                                                    {t('profile.age')}
                                                </label>
                                                <input
                                                    id="profile-age"
                                                    className="field"
                                                    type="number"
                                                    inputMode="numeric"
                                                    min={MIN_AGE}
                                                    max={MAX_AGE}
                                                    placeholder="18–99"
                                                    disabled={controlsDisabled}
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
                                        <div className="mt-5 flex flex-wrap gap-2">
                                            {profileDecision === 'saved' ? (
                                                <button
                                                    type="button"
                                                    onClick={cancelEditProfile}
                                                    disabled={controlsDisabled}
                                                    className="btn-ghost flex-1"
                                                >
                                                    {t('profile.cancelEdit')}
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={skipProfile}
                                                    disabled={controlsDisabled}
                                                    className="btn-ghost flex-1"
                                                >
                                                    {t('profile.skip')}
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={saveProfile}
                                                disabled={controlsDisabled}
                                                className="btn-accent flex-1"
                                            >
                                                {profileSaved ? t('profile.saved') : t('profile.save')}
                                            </button>
                                        </div>
                                        <p className="mt-3 text-xs leading-relaxed text-fog">{t('profile.skipHint')}</p>
                                    </>
                                )}

                                {profileStep === 'visibility' && (
                                    <>
                                        <h3
                                            id="visibility-heading"
                                            tabIndex={-1}
                                            className="mt-3 text-sm font-semibold text-heading outline-none"
                                        >
                                            {t('visibility.heading')}
                                        </h3>
                                        <p className="mt-1.5 text-sm leading-relaxed text-fog">
                                            {t('visibility.body')}
                                        </p>
                                        <div className="mt-4">
                                            <RadioCards
                                                name="visibility"
                                                legend={t('visibility.heading')}
                                                value={profile.visibility}
                                                disabled={controlsDisabled}
                                                options={[
                                                    {
                                                        value: 'public',
                                                        title: t('visibility.public'),
                                                        hint: t('visibility.publicHint'),
                                                    },
                                                    {
                                                        value: 'private',
                                                        title: t('visibility.private'),
                                                        hint: t('visibility.privateHint'),
                                                    },
                                                ]}
                                                onChange={chooseVisibility}
                                            />
                                        </div>
                                        {profile.visibility === 'public' && (
                                            <fieldset className="mt-4" disabled={controlsDisabled}>
                                                <legend className="text-sm font-medium text-mist">
                                                    {t('profile.ageMode')}
                                                </legend>
                                                <div
                                                    className={`mt-2 flex rounded-xl border border-line bg-panel-2 p-1 ${controlsDisabled ? 'opacity-45' : ''}`}
                                                >
                                                    {AGE_DISPLAYS.map((display) => (
                                                        <label
                                                            key={display}
                                                            htmlFor={`age-display-${display}`}
                                                            className={`flex-1 cursor-pointer rounded-lg px-2 py-1.5 text-center text-sm font-medium transition ${
                                                                profile.ageDisplay === display
                                                                    ? 'bg-accent text-accent-ink'
                                                                    : 'text-fog hover:text-mist'
                                                            }`}
                                                        >
                                                            <input
                                                                id={`age-display-${display}`}
                                                                type="radio"
                                                                name="age-display"
                                                                value={display}
                                                                className="peer sr-only"
                                                                checked={profile.ageDisplay === display}
                                                                onChange={() => chooseAgeDisplay(display)}
                                                            />
                                                            <span className="peer-focus-visible:ring-2 peer-focus-visible:ring-accent">
                                                                {t(`ageMode.${display}`)}
                                                            </span>
                                                        </label>
                                                    ))}
                                                </div>
                                                <p className="mt-2 text-xs text-fog">
                                                    {t(`ageMode.${profile.ageDisplay}Hint`)}
                                                </p>
                                            </fieldset>
                                        )}
                                        <button
                                            type="button"
                                            onClick={confirmVisibility}
                                            disabled={controlsDisabled}
                                            className="btn-accent mt-5 w-full"
                                        >
                                            {t('visibility.continue')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={editProfile}
                                            disabled={controlsDisabled}
                                            className="btn-ghost mt-2 w-full"
                                        >
                                            {t('profile.backToForm')}
                                        </button>
                                    </>
                                )}

                                {profileStep === 'done' && (
                                    <>
                                        <p className="mt-2 text-sm leading-relaxed text-fog">
                                            {profileDecision === 'skipped'
                                                ? t('profile.skippedSummary')
                                                : profile.visibility === 'public'
                                                  ? t('profile.publicSummary', { summary: shownSummary })
                                                  : t('profile.privateSummary')}
                                        </p>
                                        <div className="mt-4 flex flex-wrap gap-2">
                                            <button
                                                type="button"
                                                onClick={editProfile}
                                                disabled={controlsDisabled}
                                                className="btn-ghost flex-1"
                                            >
                                                {profileDecision === 'skipped'
                                                    ? t('profile.addProfile')
                                                    : t('profile.edit')}
                                            </button>
                                            {profileDecision === 'saved' && (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setProfileStep('visibility');
                                                            focusById('visibility-heading');
                                                        }}
                                                        disabled={controlsDisabled}
                                                        className="btn-ghost flex-1"
                                                    >
                                                        {t('visibility.change')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={clearProfile}
                                                        disabled={controlsDisabled}
                                                        className="btn-ghost flex-1"
                                                    >
                                                        {t('profile.clear')}
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </>
                                )}
                            </section>

                            {/* filter panels: only in Filter start style */}
                            {settings.startStyle === 'filter' && (
                                <>
                                    {/* interests */}
                                    <section
                                        aria-labelledby="interests-heading"
                                        className="animate-rise rounded-3xl border border-line bg-panel/90 p-5 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.8)]"
                                        style={{ animationDelay: '150ms' }}
                                    >
                                        <div className="flex items-baseline justify-between gap-3">
                                            <h2
                                                id="interests-heading"
                                                className="font-display text-lg font-semibold text-heading"
                                            >
                                                {t('interests.heading')}{' '}
                                                <span className="text-sm font-normal text-fog">
                                                    {t('profile.optional')}
                                                </span>
                                            </h2>
                                            <span className="text-xs text-fog tabular-nums">
                                                {interests.tags.length}/{MAX_INTERESTS}
                                            </span>
                                        </div>
                                        <p className="mt-2 text-sm leading-relaxed text-fog">{t('interests.body')}</p>

                                        {interests.tags.length > 0 && (
                                            <ul
                                                className="mt-3 flex flex-wrap gap-2"
                                                aria-label={t('interests.heading')}
                                            >
                                                {interests.tags.map((tag) => (
                                                    <li key={tag} className="chip border-accent/50 text-accent-text">
                                                        {tag}
                                                        <button
                                                            type="button"
                                                            disabled={controlsDisabled}
                                                            onClick={() => removeInterest(tag)}
                                                            aria-label={t('interests.remove', { tag })}
                                                            className="-me-1 rounded-full px-1 leading-none transition hover:text-heading focus-visible:ring-2 focus-visible:ring-accent/70 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45"
                                                        >
                                                            ×
                                                        </button>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}

                                        <div className="mt-3 flex gap-2">
                                            <div className="min-w-0 flex-1">
                                                <label htmlFor="interest-input" className="sr-only">
                                                    {t('interests.inputLabel')}
                                                </label>
                                                <input
                                                    id="interest-input"
                                                    className="field"
                                                    type="text"
                                                    maxLength={40}
                                                    placeholder={t('interests.placeholder')}
                                                    disabled={
                                                        controlsDisabled || interests.tags.length >= MAX_INTERESTS
                                                    }
                                                    value={interestDraft}
                                                    aria-invalid={interestError !== null}
                                                    aria-describedby={interestError ? 'interest-error' : undefined}
                                                    onChange={(event) => setInterestDraft(event.target.value)}
                                                    onKeyDown={onInterestKeyDown}
                                                />
                                            </div>
                                            <button
                                                type="button"
                                                disabled={
                                                    controlsDisabled ||
                                                    interests.tags.length >= MAX_INTERESTS ||
                                                    interestDraft.trim() === ''
                                                }
                                                onClick={() => addInterest(interestDraft)}
                                                className="btn-ghost shrink-0"
                                            >
                                                {t('interests.add')}
                                            </button>
                                        </div>
                                        {interestError && (
                                            <p id="interest-error" role="alert" className="mt-2 text-sm text-danger">
                                                {bannerText(interestError)}
                                            </p>
                                        )}

                                        <p className="mt-3 text-xs text-fog">{t('interests.presets')}</p>
                                        <div className="mt-1.5 flex flex-wrap gap-2">
                                            {INTEREST_PRESETS.map((preset) => {
                                                const added = interests.tags.includes(preset.tag);
                                                return (
                                                    <button
                                                        key={preset.tag}
                                                        type="button"
                                                        disabled={
                                                            controlsDisabled ||
                                                            added ||
                                                            interests.tags.length >= MAX_INTERESTS
                                                        }
                                                        aria-pressed={added}
                                                        onClick={() => addInterest(preset.tag)}
                                                        className={`chip transition focus-visible:ring-2 focus-visible:ring-accent/70 focus-visible:outline-none disabled:cursor-not-allowed ${
                                                            added
                                                                ? 'border-accent/50 text-accent-text opacity-70'
                                                                : 'hover:border-fog/50 hover:bg-panel-3 disabled:opacity-45'
                                                        }`}
                                                    >
                                                        {t(preset.labelKey)}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        <div className="mt-4">
                                            <SwitchRow
                                                id="share-interests"
                                                label={t('interests.share')}
                                                hint={
                                                    interests.share ? t('interests.shareOn') : t('interests.shareOff')
                                                }
                                                checked={interests.share}
                                                disabled={controlsDisabled}
                                                onChange={(checked) =>
                                                    persistInterests({ ...interests, share: checked })
                                                }
                                            />
                                        </div>
                                    </section>

                                    {/* filters */}
                                    <section
                                        aria-labelledby="filters-heading"
                                        className="animate-rise rounded-3xl border border-line bg-panel/90 p-5 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.8)]"
                                        style={{ animationDelay: '180ms' }}
                                    >
                                        <h2
                                            id="filters-heading"
                                            tabIndex={-1}
                                            className="font-display text-lg font-semibold text-heading outline-none"
                                        >
                                            {t('filters.heading')}
                                        </h2>
                                        <div className="mt-4">
                                            <label
                                                htmlFor="filter-gender"
                                                className="mb-1.5 block text-sm font-medium text-mist"
                                            >
                                                {t('filters.gender')}
                                            </label>
                                            <select
                                                id="filter-gender"
                                                className="field"
                                                disabled={controlsDisabled}
                                                value={filterGender ?? ''}
                                                onChange={(event) => {
                                                    const gender = isGenderValue(event.target.value)
                                                        ? event.target.value
                                                        : null;
                                                    setFilterGender(gender);
                                                    persistFilters(gender, filterMinText, filterMaxText);
                                                }}
                                            >
                                                <option value="">{t('filters.anyone')}</option>
                                                {GENDER_VALUES.map((value) => (
                                                    <option key={value} value={value}>
                                                        {t(`gender.${value}`)}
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
                                                    {t('filters.minAge')}
                                                </label>
                                                <input
                                                    id="filter-age-min"
                                                    className="field"
                                                    type="number"
                                                    inputMode="numeric"
                                                    min={MIN_AGE}
                                                    max={MAX_AGE}
                                                    disabled={controlsDisabled}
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
                                                    {t('filters.maxAge')}
                                                </label>
                                                <input
                                                    id="filter-age-max"
                                                    className="field"
                                                    type="number"
                                                    inputMode="numeric"
                                                    min={MIN_AGE}
                                                    max={MAX_AGE}
                                                    disabled={controlsDisabled}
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
                                        <p className="mt-3 text-xs leading-relaxed text-fog">{t('filters.note')}</p>
                                        <button
                                            type="button"
                                            onClick={clearFilters}
                                            disabled={controlsDisabled}
                                            className="btn-ghost mt-4 w-full"
                                        >
                                            {t('filters.clear')}
                                        </button>
                                    </section>
                                </>
                            )}

                            {/* step 3: start + safety */}
                            <section
                                aria-labelledby="start-heading"
                                className="animate-rise rounded-3xl border border-accent/30 bg-gradient-to-b from-panel-2/95 to-panel/95 p-5 shadow-[0_24px_60px_-28px_rgb(242_176_78/0.35)]"
                                style={{ animationDelay: '240ms' }}
                            >
                                <h2
                                    id="start-heading"
                                    tabIndex={-1}
                                    className="font-display text-lg font-semibold text-heading outline-none"
                                >
                                    <span className="text-accent-text">3.</span> {t('start.heading')}
                                </h2>
                                <div className="mt-4">
                                    <RadioCards
                                        name="start-style"
                                        legend={t('start.heading')}
                                        value={settings.startStyle}
                                        disabled={controlsDisabled}
                                        options={[
                                            {
                                                value: 'random',
                                                title: t('start.random'),
                                                hint: t('start.randomHint', { mode: t(`mode.${settings.mode}`) }),
                                            },
                                            {
                                                value: 'filter',
                                                title: t('start.filter'),
                                                hint: t('start.filterHint'),
                                            },
                                        ]}
                                        onChange={chooseStartStyle}
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={startSearch}
                                    disabled={!adultConfirmed || !flowReady || inChatFlow || busy || !inputsValid}
                                    className="btn-accent mt-4 w-full py-3.5 text-base"
                                >
                                    {busyAction === 'start'
                                        ? t('start.finding')
                                        : settings.startStyle === 'random'
                                          ? t('start.randomButton', { mode: t(`mode.${settings.mode}`) })
                                          : t('start.find')}
                                </button>
                                <p className="mt-3 text-center text-xs text-fog">
                                    {!adultConfirmed
                                        ? t('start.confirmFirst')
                                        : !flowReady
                                          ? t('start.finishProfile')
                                          : settings.startStyle === 'random'
                                            ? t('start.randomNote')
                                            : t('start.mutual')}
                                </p>
                                <div className="mt-4 flex gap-2.5 rounded-2xl border border-line-soft bg-ink/40 p-3.5 text-[13px] leading-relaxed text-fog">
                                    <span className="text-accent-text">
                                        <ShieldIcon />
                                    </span>
                                    <p>
                                        <strong className="font-semibold text-mist">{t('safety.title')}</strong>{' '}
                                        {t('safety.body')}
                                    </p>
                                </div>
                            </section>

                            {/* settings */}
                            <section
                                aria-labelledby="settings-heading"
                                className="animate-rise rounded-3xl border border-line bg-panel/90 p-5 shadow-[0_24px_60px_-30px_rgb(0_0_0/0.8)]"
                                style={{ animationDelay: '300ms' }}
                            >
                                <h2 id="settings-heading" className="font-display text-lg font-semibold text-heading">
                                    {t('settings.heading')}
                                </h2>
                                <div className="mt-4 flex flex-col gap-4">
                                    <SegmentedControl
                                        label={t('settings.theme')}
                                        value={settings.theme}
                                        options={[
                                            { value: 'dark', label: t('settings.dark') },
                                            { value: 'light', label: t('settings.light') },
                                        ]}
                                        onChange={(theme) => updateSettings({ theme })}
                                    />
                                    <SegmentedControl
                                        label={t('settings.language')}
                                        value={settings.language}
                                        options={[
                                            { value: 'en', label: 'English' },
                                            { value: 'bn', label: 'বাংলা' },
                                        ]}
                                        onChange={(language) => updateSettings({ language })}
                                    />
                                    <SwitchRow
                                        id="match-alerts"
                                        label={t('settings.alerts')}
                                        hint={t('settings.alertsHint')}
                                        checked={settings.alerts}
                                        disabled={false}
                                        onChange={(checked) => updateSettings({ alerts: checked })}
                                    />
                                </div>
                                <div className="mt-5 border-t border-line-soft pt-4">
                                    {confirmingClear ? (
                                        <div
                                            role="alertdialog"
                                            aria-labelledby="clear-confirm-heading"
                                            className="animate-pop rounded-2xl border border-danger/50 bg-danger/10 p-4"
                                        >
                                            <h3
                                                id="clear-confirm-heading"
                                                className="text-sm font-semibold text-danger-strong"
                                            >
                                                {t('settings.clearConfirm')}
                                            </h3>
                                            <p className="mt-1 text-sm leading-relaxed text-fog">
                                                {t('settings.clearAllHint')}
                                            </p>
                                            <div className="mt-3 flex flex-wrap gap-2">
                                                <button
                                                    type="button"
                                                    onClick={clearAllBrowserData}
                                                    className="btn-danger-ghost border-danger/60 bg-danger/15"
                                                >
                                                    {t('settings.clearYes')}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setConfirmingClear(false)}
                                                    className="btn-ghost"
                                                >
                                                    {t('settings.cancel')}
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => setConfirmingClear(true)}
                                                disabled={inChatFlow}
                                                className="btn-danger-ghost w-full"
                                            >
                                                {t('settings.clearAll')}
                                            </button>
                                            <p className="mt-2 text-xs leading-relaxed text-fog">
                                                {t('settings.clearAllHint')}
                                            </p>
                                        </>
                                    )}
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
                                <h2 id="chat-heading" className="font-display text-lg font-semibold text-heading">
                                    {phase === 'matched'
                                        ? t('chat.matched')
                                        : phase === 'searching'
                                          ? t('chat.searching')
                                          : phase === 'partner_left'
                                            ? t('chat.ended')
                                            : t('chat.lobby')}
                                </h2>
                                {phase === 'matched' && (
                                    <div className="ms-auto flex flex-wrap gap-2" aria-label={t('partner.about')}>
                                        <span className="chip">
                                            {t('partner.gender', { value: partnerGenderText })}
                                        </span>
                                        <span className="chip">{t('partner.age', { value: partnerAgeText })}</span>
                                    </div>
                                )}
                                {phase === 'matched' &&
                                    partner !== null &&
                                    (partner.common_interests ?? []).length > 0 && (
                                        <div className="flex w-full flex-wrap items-center gap-2">
                                            <span className="text-xs text-fog">{t('partner.commonInterests')}:</span>
                                            {(partner.common_interests ?? []).map((tag) => (
                                                <span key={tag} className="chip border-accent/50 text-accent-text">
                                                    {tag}
                                                </span>
                                            ))}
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
                                    <p className="font-display mt-6 max-w-sm text-2xl leading-snug font-medium text-heading">
                                        {t('lobby.headline')}
                                    </p>
                                    <p className="mt-3 max-w-md text-sm leading-relaxed text-fog">{t('lobby.body')}</p>
                                    {modeCounts !== null && (
                                        <p aria-live="polite" className="mt-4 text-sm text-fog">
                                            <span
                                                className="me-2 inline-block h-2 w-2 rounded-full bg-emerald-400 align-middle"
                                                aria-hidden="true"
                                            />
                                            {t(`mode.${settings.mode}`)} ·{' '}
                                            {t('counts.online', { count: modeCounts.online })} ·{' '}
                                            {t('counts.waiting', { count: modeCounts.waiting })}
                                        </p>
                                    )}
                                    <ol className="mt-8 grid w-full max-w-lg gap-3 text-left sm:grid-cols-3">
                                        {[
                                            ['1', t('lobby.step1.title'), t('lobby.step1.text')],
                                            ['2', t('lobby.step2.title'), t('lobby.step2.text')],
                                            ['3', t('lobby.step3.title'), t('lobby.step3.text')],
                                        ].map(([step, title, text]) => (
                                            <li
                                                key={step}
                                                className="rounded-2xl border border-line-soft bg-panel-2/70 p-3.5"
                                            >
                                                <span className="font-display text-lg font-semibold text-accent-text">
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
                                        className="font-display mt-7 text-2xl font-medium text-heading outline-none"
                                    >
                                        {t('searching.heading')}
                                    </h3>
                                    <p
                                        aria-hidden="true"
                                        className="mt-2 font-display text-xl text-accent-text tabular-nums"
                                    >
                                        {formatElapsed(searchElapsed)}
                                    </p>
                                    <p aria-live="polite" className="mt-2 max-w-sm text-sm leading-relaxed text-fog">
                                        {t('searching.body')}
                                    </p>
                                    {modeCounts !== null && (
                                        <p aria-live="polite" className="mt-3 text-sm text-fog">
                                            {t(`mode.${settings.mode}`)} ·{' '}
                                            {t('counts.online', { count: modeCounts.online })} ·{' '}
                                            {t('counts.waiting', { count: modeCounts.waiting })}
                                        </p>
                                    )}
                                    {showRelax && (
                                        <div className="animate-pop mt-6 w-full max-w-sm rounded-2xl border border-accent/40 bg-accent/10 p-4">
                                            <p className="text-sm font-medium text-notice">
                                                {t('searching.relaxTitle')}
                                            </p>
                                            <div className="mt-3 flex flex-wrap justify-center gap-2">
                                                {canRelaxAge && (
                                                    <button
                                                        type="button"
                                                        disabled={busy}
                                                        onClick={() => void applyRelax('age')}
                                                        className="btn-ghost"
                                                    >
                                                        {t('searching.relaxAge')}
                                                    </button>
                                                )}
                                                {canRelaxGender && (
                                                    <button
                                                        type="button"
                                                        disabled={busy}
                                                        onClick={() => void applyRelax('gender')}
                                                        className="btn-ghost"
                                                    >
                                                        {t('searching.relaxGender')}
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                    <button
                                        type="button"
                                        onClick={cancelSearch}
                                        disabled={busy}
                                        className="btn-ghost mt-7"
                                    >
                                        {busyAction === 'cancel' ? t('searching.cancelling') : t('searching.cancel')}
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
                                        className="font-display mt-6 text-2xl font-medium text-heading outline-none"
                                    >
                                        {t('ended.heading')}
                                    </h3>
                                    <p aria-live="polite" className="mt-2 max-w-sm text-sm leading-relaxed text-fog">
                                        {t('ended.body')}
                                    </p>
                                    <div className="mt-7 flex flex-wrap justify-center gap-3">
                                        <button
                                            type="button"
                                            onClick={startSearch}
                                            disabled={busy || !inputsValid}
                                            className="btn-accent"
                                        >
                                            {busyAction === 'start' ? t('start.finding') : t('ended.findNew')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={backToLobby}
                                            disabled={busy}
                                            className="btn-ghost px-5 py-3"
                                        >
                                            {t('ended.back')}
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
                                            aria-label={t('composer.label')}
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
                                                ) : message.from === 'prompt' ? (
                                                    <div
                                                        key={message.id}
                                                        className="animate-pop mx-auto w-full max-w-md rounded-2xl border border-accent/50 bg-accent/10 px-4 py-3 text-center"
                                                    >
                                                        <p className="text-[11px] font-semibold tracking-wide text-accent-text uppercase">
                                                            {t('icebreaker.label')}
                                                        </p>
                                                        <p className="font-display mt-1 text-[17px] leading-snug text-heading">
                                                            {message.body}
                                                        </p>
                                                    </div>
                                                ) : (
                                                    <div
                                                        key={message.id}
                                                        className={`animate-pop flex flex-col ${
                                                            message.from === 'me' ? 'items-end' : 'items-start'
                                                        }`}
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
                                                                    ? t('chat.youSaid')
                                                                    : t('chat.strangerSaid')}
                                                            </span>
                                                            {message.body}
                                                        </div>
                                                        <span
                                                            aria-hidden="true"
                                                            className="mt-0.5 px-1 text-[11px] text-fog/80 tabular-nums"
                                                        >
                                                            {formatClock(message.at)}
                                                        </span>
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
                                                    {t('chat.typing')}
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
                                                    className="text-sm font-semibold text-danger-strong"
                                                >
                                                    {t('report.heading')}
                                                </h3>
                                                <p
                                                    id="report-confirm-text"
                                                    className="mt-1 text-sm leading-relaxed text-fog"
                                                >
                                                    {t('report.body')}
                                                </p>
                                                <fieldset className="mt-3">
                                                    <legend className="sr-only">{t('report.reasonLabel')}</legend>
                                                    <div className="flex flex-col gap-2">
                                                        {REPORT_REASONS.map((reason) => (
                                                            <label
                                                                key={reason}
                                                                htmlFor={`report-reason-${reason}`}
                                                                className="flex cursor-pointer items-center gap-2.5 text-sm text-mist"
                                                            >
                                                                <input
                                                                    id={`report-reason-${reason}`}
                                                                    type="radio"
                                                                    name="report-reason"
                                                                    value={reason}
                                                                    checked={reportReason === reason}
                                                                    onChange={() => setReportReason(reason)}
                                                                    className="h-4 w-4 shrink-0 accent-[#f2b04e] focus-visible:ring-2 focus-visible:ring-accent/70"
                                                                />
                                                                {t(`report.reason.${reason}`)}
                                                            </label>
                                                        ))}
                                                    </div>
                                                </fieldset>
                                                <div className="mt-4 flex flex-wrap gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={reportStranger}
                                                        disabled={busy}
                                                        className="btn-danger-ghost border-danger/60 bg-danger/15"
                                                    >
                                                        {busyAction === 'report'
                                                            ? t('report.reporting')
                                                            : t('report.confirm')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmingReport(false)}
                                                        disabled={busy}
                                                        className="btn-ghost"
                                                    >
                                                        {t('report.keep')}
                                                    </button>
                                                </div>
                                            </div>
                                        ) : personalInfoWarning ? (
                                            <div
                                                role="alertdialog"
                                                aria-labelledby="personal-info-heading"
                                                aria-describedby="personal-info-text"
                                                className="animate-pop rounded-2xl border border-accent/50 bg-accent/10 p-4"
                                            >
                                                <h3
                                                    id="personal-info-heading"
                                                    className="text-sm font-semibold text-notice"
                                                >
                                                    {t('warning.heading')}
                                                </h3>
                                                <p
                                                    id="personal-info-text"
                                                    className="mt-1 text-sm leading-relaxed text-fog"
                                                >
                                                    {t('warning.body')}
                                                </p>
                                                <div className="mt-3 flex flex-wrap gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setPersonalInfoWarning(false);
                                                            window.requestAnimationFrame(() =>
                                                                composerRef.current?.focus(),
                                                            );
                                                        }}
                                                        className="btn-ghost"
                                                    >
                                                        {t('warning.edit')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={sendAnyway}
                                                        className="btn-danger-ghost border-danger/60 bg-danger/15"
                                                    >
                                                        {t('warning.sendAnyway')}
                                                    </button>
                                                </div>
                                            </div>
                                        ) : (
                                            <>
                                                <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                                                    {EMOJI_CHOICES.map((choice) => (
                                                        <button
                                                            key={choice.labelKey}
                                                            type="button"
                                                            aria-label={t(choice.labelKey)}
                                                            onClick={() => insertEmoji(choice.emoji)}
                                                            className="rounded-lg px-1.5 py-1 text-lg leading-none transition hover:bg-panel-3 focus-visible:ring-2 focus-visible:ring-accent/70 focus-visible:outline-none"
                                                        >
                                                            {choice.emoji}
                                                        </button>
                                                    ))}
                                                    <button
                                                        type="button"
                                                        onClick={() => void requestIcebreaker()}
                                                        disabled={busy || icebreakerCooldown > 0}
                                                        title={t('icebreaker.hint')}
                                                        className="btn-ghost ms-auto px-3 py-1.5 text-xs tabular-nums"
                                                    >
                                                        {icebreakerCooldown > 0
                                                            ? t('icebreaker.cooldown', {
                                                                  seconds: icebreakerCooldown,
                                                              })
                                                            : t('icebreaker.button')}
                                                    </button>
                                                </div>
                                                <div className="flex items-end gap-2.5">
                                                    <div className="min-w-0 flex-1">
                                                        <label htmlFor="composer" className="sr-only">
                                                            {t('composer.label')}
                                                        </label>
                                                        <textarea
                                                            id="composer"
                                                            ref={composerRef}
                                                            rows={2}
                                                            maxLength={MAX_MESSAGE_LENGTH}
                                                            value={draft}
                                                            placeholder={t('composer.placeholder')}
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
                                                        onClick={sendMessage}
                                                        disabled={draft.trim() === ''}
                                                        className="btn-accent shrink-0 px-5 py-3"
                                                    >
                                                        {t('composer.send')}
                                                    </button>
                                                </div>
                                                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fog">
                                                    <span>{t('composer.hint')}</span>
                                                    <span
                                                        className="ms-auto tabular-nums"
                                                        aria-label={t('composer.chars', {
                                                            count: draft.length,
                                                            max: MAX_MESSAGE_LENGTH,
                                                        })}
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
                                                        {busyAction === 'next' ? t('chat.nexting') : t('chat.next')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={endChat}
                                                        disabled={busy}
                                                        className="btn-ghost"
                                                    >
                                                        {busyAction === 'end' ? t('chat.ending') : t('chat.end')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setConfirmingReport(true)}
                                                        disabled={busy}
                                                        className="btn-danger-ghost ms-auto"
                                                    >
                                                        {t('chat.report')}
                                                    </button>
                                                </div>
                                            </>
                                        )}
                                        <p className="mt-3.5 flex gap-2 text-xs leading-relaxed text-fog">
                                            <span className="text-accent-text">
                                                <ShieldIcon />
                                            </span>
                                            <span>{t('chat.safety')}</span>
                                        </p>
                                    </div>
                                </>
                            )}
                        </section>
                    </main>

                    <footer className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fog/80">
                        <p>{t('footer.line', { name })}</p>
                        <p className="ms-auto">{t('footer.browser')}</p>
                    </footer>
                </div>
            </div>
        </>
    );
}
