import type { Language, TranslateVars } from '../i18n';

export type GenderValue = 'female' | 'male' | 'nonbinary' | 'other';
export type AgeMode = 'exact' | 'range' | 'hidden';
export type AgeDisplay = 'exact' | 'range';
export type Mode = 'world' | 'bangladesh';
export type StartStyle = 'random' | 'filter';
export type Visibility = 'public' | 'private';
export type Theme = 'dark' | 'light';
export type ReportReason = 'spam' | 'harassment' | 'sexual_content' | 'underage_concern' | 'other';

export interface Profile {
    gender: GenderValue | null;
    /** Public: shown to the partner and filterable. Private: browser-only, never sent. */
    visibility: Visibility;
    /** Sub-choice under Public: exact age, or only an age bucket. */
    ageDisplay: AgeDisplay;
}

export interface Interests {
    tags: string[];
    share: boolean;
}

export interface Settings {
    theme: Theme;
    language: Language;
    /** True once the user picked a language themselves; mode defaults never override it. */
    languageSet: boolean;
    alerts: boolean;
    mode: Mode;
}

export interface Partner {
    gender: string | null;
    age: number | null;
    age_range: [number, number] | null;
    common_interests: string[];
}

export interface ModeCounts {
    online: number;
    waiting: number;
}

export interface Counts {
    online: number;
    waiting: number;
    modes?: Record<Mode, ModeCounts>;
}

export type Phase = 'lobby' | 'searching' | 'matched' | 'partner_left';

export interface ChatMessage {
    id: number;
    from: 'me' | 'stranger' | 'system' | 'prompt';
    body: string;
    at: number;
    /** Own messages only. */
    status?: 'sending' | 'sent' | 'seen' | 'failed';
    /** The partner's id for their message, echoed back as a seen receipt. */
    remoteId?: number;
}

export interface Session {
    id: string;
    token: string;
}

export interface JoinBody {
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

export interface StateResponse {
    state: string;
    partner?: Partner | null;
    reported?: boolean;
    counts?: Counts | null;
}

export interface JoinResponse extends StateResponse {
    session_id: string;
    token: string;
}

export interface IcebreakerResponse {
    prompt_id: string;
    prompt: string;
}

export type StreamEvent =
    | { type: 'state'; state: string; partner?: Partner | null; counts?: Counts | null }
    | { type: 'matched'; partner: Partner | null; counts?: Counts | null }
    | { type: 'message'; body: string; id?: number | null }
    | { type: 'seen'; id: number }
    | { type: 'partner_away' }
    | { type: 'partner_back' }
    | { type: 'blocked' }
    | { type: 'typing' }
    | { type: 'icebreaker'; prompt_id: string; prompt: string }
    | { type: 'partner_left'; reason?: string }
    | { type: 'search_timeout' };

export const PROFILE_KEY = 'strangertalk:profile:v1';
export const FILTERS_KEY = 'strangertalk:filters:v1';
export const INTERESTS_KEY = 'strangertalk:interests:v1';
export const SETTINGS_KEY = 'strangertalk:settings:v1';
export const ADULT_KEY = 'strangertalk:adult:v1';
export const MAX_MESSAGE_LENGTH = 1000;
export const MIN_AGE = 18;
export const MAX_AGE = 99;
export const MAX_INTERESTS = 5;
export const RELAX_AFTER_SECONDS = 25;
export const ICEBREAKER_COOLDOWN_SECONDS = 20;

export const DEFAULT_SETTINGS: Settings = {
    theme: 'dark',
    language: 'en',
    languageSet: false,
    alerts: true,
    mode: 'world',
};
export const DEFAULT_PROFILE: Profile = { gender: null, visibility: 'private', ageDisplay: 'exact' };

export const GENDER_VALUES: GenderValue[] = ['female', 'male', 'nonbinary', 'other'];
export const AGE_DISPLAYS: AgeDisplay[] = ['exact', 'range'];
export const MODES: Mode[] = ['world', 'bangladesh'];
export const REPORT_REASONS: ReportReason[] = ['spam', 'harassment', 'sexual_content', 'underage_concern', 'other'];

/** Preset tags are stored as plain English words so matching works across UI languages. */
export const INTEREST_PRESETS: { tag: string; labelKey: string }[] = [
    { tag: 'music', labelKey: 'preset.music' },
    { tag: 'movies', labelKey: 'preset.movies' },
    { tag: 'books', labelKey: 'preset.books' },
    { tag: 'travel', labelKey: 'preset.travel' },
    { tag: 'gaming', labelKey: 'preset.gaming' },
    { tag: 'football', labelKey: 'preset.football' },
    { tag: 'cooking', labelKey: 'preset.cooking' },
    { tag: 'tech', labelKey: 'preset.tech' },
];

export const EMOJI_CHOICES: { emoji: string; labelKey: string }[] = [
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

export function isGenderValue(value: unknown): value is GenderValue {
    return value === 'female' || value === 'male' || value === 'nonbinary' || value === 'other';
}

export function isAgeMode(value: unknown): value is AgeMode {
    return value === 'exact' || value === 'range' || value === 'hidden';
}

export function isMode(value: unknown): value is Mode {
    return value === 'world' || value === 'bangladesh';
}

export function isVisibility(value: unknown): value is Visibility {
    return value === 'public' || value === 'private';
}

export function isValidAge(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= MIN_AGE && value <= MAX_AGE;
}

/** Age bucket shown in 'range' mode: 18–24, then five-year bands up to 95–99. */
export function ageBucket(age: number): [number, number] {
    if (age <= 24) {
        return [18, 24];
    }
    const start = Math.floor(age / 5) * 5;
    return [start, start + 4];
}

/** Parse an age text field: '' means unset, otherwise an integer in range. */
export function parseAgeText(text: string): { age: number | null; valid: boolean } {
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
export function normalizeInterest(raw: string): string | null {
    const tag = raw.trim().replace(/^#+/, '').trim().toLowerCase().replace(/\s+/g, ' ');
    const allowed = /^(?:[\p{L}\p{M}\p{N} -]|\u200c|\u200d)+$/u.test(tag);
    if (tag.length < 2 || tag.length > 24 || !allowed) {
        return null;
    }
    return tag;
}

export function formatElapsed(totalSeconds: number): string {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatClock(timestamp: number): string {
    const date = new Date(timestamp);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * Client-side safety check: does this draft look like it contains an email,
 * a phone-like number (7+ digits, separators allowed), or a social handle /
 * known social domain? Only used to warn before sending — nothing leaves
 * the browser because of this check.
 */
export function containsPersonalInfo(body: string): boolean {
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

export interface StoredProfile {
    gender: GenderValue | null;
    age: number | null;
    visibility: Visibility;
    ageDisplay: AgeDisplay;
}

export function loadStoredProfile(): StoredProfile | null {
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

export interface StoredFilters {
    gender: GenderValue | null;
    ageMin: number;
    ageMax: number;
}

export function loadStoredFilters(): StoredFilters | null {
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

export function loadStoredInterests(): Interests | null {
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

export function systemTheme(): Theme {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function loadStoredSettings(): Settings {
    try {
        const raw = window.localStorage.getItem(SETTINGS_KEY);
        if (!raw) return { ...DEFAULT_SETTINGS, theme: systemTheme() };
        const data: unknown = JSON.parse(raw);
        if (typeof data !== 'object' || data === null) return DEFAULT_SETTINGS;
        const record = data as Record<string, unknown>;
        const hasLanguage = record.language === 'bn' || record.language === 'en';
        return {
            theme: record.theme === 'light' || record.theme === 'dark' ? record.theme : systemTheme(),
            language: hasLanguage ? (record.language as Language) : DEFAULT_SETTINGS.language,
            // A stored language from before Wave 3 was a deliberate pick.
            languageSet: typeof record.languageSet === 'boolean' ? record.languageSet : hasLanguage,
            alerts: typeof record.alerts === 'boolean' ? record.alerts : DEFAULT_SETTINGS.alerts,
            mode: isMode(record.mode) ? record.mode : DEFAULT_SETTINGS.mode,
        };
    } catch {
        return DEFAULT_SETTINGS;
    }
}

export function applySettingsToDocument(settings: Settings): void {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.lang = settings.language;
}

/** A status banner: an i18n key rendered in the *current* UI language (so
 * toggling EN/BN re-translates a visible toast), or verbatim text for
 * server messages, which are shown exactly as returned, never translated. */
export type BannerMessage = { key: string; vars?: TranslateVars } | { verbatim: string };

export class ApiError extends Error {
    readonly banner: BannerMessage;

    readonly status: number;

    constructor(banner: BannerMessage, status = 0) {
        super('verbatim' in banner ? banner.verbatim : banner.key);
        this.banner = banner;
        this.status = status;
    }
}

/** Banner for a caught error: API banners pass through, anything else is verbatim. */
export function errorBanner(caught: unknown, fallbackKey: string): BannerMessage {
    if (caught instanceof ApiError) return caught.banner;
    if (caught instanceof Error) return { verbatim: caught.message };
    return { key: fallbackKey };
}

export async function api<T>(path: string, body: Record<string, unknown>): Promise<T> {
    let response: Response;
    try {
        response = await fetch(path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(body),
            // A stalled network should fail visibly rather than hang.
            signal: AbortSignal.timeout?.(15000),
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
    if (response.status === 403) {
        throw new ApiError({ key: 'error.blocked' }, 403);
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
            response.status,
        );
    }
    return data as T;
}

export function sessionPath(session: Session, action: string): string {
    return `/api/chat/sessions/${encodeURIComponent(session.id)}/${action}`;
}

export function partnerLeftKey(reason: string | undefined): string {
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

export interface Filters {
    gender: GenderValue | null;
    ageMin: number;
    ageMax: number;
}

export interface Prefs {
    profile: StoredProfile | null;
    filters: Filters;
    interests: Interests;
}

export const DEFAULT_FILTERS: Filters = { gender: null, ageMin: MIN_AGE, ageMax: MAX_AGE };
export const EMPTY_PREFS: Prefs = { profile: null, filters: DEFAULT_FILTERS, interests: { tags: [], share: false } };

export function loadPrefs(): Prefs {
    return {
        profile: loadStoredProfile(),
        filters: loadStoredFilters() ?? DEFAULT_FILTERS,
        interests: loadStoredInterests() ?? EMPTY_PREFS.interests,
    };
}

/** Writes only what differs from the defaults, so an untouched sheet leaves nothing behind. */
export function savePrefs({ profile, filters, interests }: Prefs): boolean {
    const store = (key: string, value: object | null) => {
        if (value === null) {
            window.localStorage.removeItem(key);
        } else {
            window.localStorage.setItem(key, JSON.stringify(value));
        }
    };
    const anyFilter = filters.gender !== null || filters.ageMin !== MIN_AGE || filters.ageMax !== MAX_AGE;
    try {
        store(PROFILE_KEY, profile);
        store(FILTERS_KEY, anyFilter ? filters : null);
        store(INTERESTS_KEY, interests.tags.length > 0 ? interests : null);
        return true;
    } catch {
        return false;
    }
}

/**
 * Privacy rule: private or missing profile data is never sent to the server.
 * Public sends gender plus the exact age or only its bucket. Unshared
 * interests stay in the browser.
 */
export function buildJoinBody(mode: Mode, { profile, filters, interests }: Prefs): JoinBody {
    const shown = profile?.visibility === 'public' ? profile : null;
    const age = shown?.age ?? null;
    const [rangeMin, rangeMax] = age !== null && shown?.ageDisplay === 'range' ? ageBucket(age) : [null, null];
    const tags = interests.share ? interests.tags : [];
    const filtering =
        filters.gender !== null || filters.ageMin !== MIN_AGE || filters.ageMax !== MAX_AGE || tags.length > 0;
    return {
        adult_confirmed: true,
        mode,
        start_style: filtering ? 'filter' : 'random',
        shown_gender: shown?.gender ?? null,
        shown_age: shown?.ageDisplay === 'exact' ? age : null,
        shown_age_min: rangeMin,
        shown_age_max: rangeMax,
        shown_interests: tags,
        filter_gender: filters.gender,
        age_min: filters.ageMin,
        age_max: filters.ageMax,
    };
}

const CLIENT_ID_KEY = 'strangertalk.client';
let memoryClientId: string | null = null;

/**
 * A random id for this browser. Resetting preferences keeps it, or a block
 * would reset too; "Clear all my browser data" removes it (clearClientId).
 */
export function clientId(): string {
    try {
        const stored = window.localStorage.getItem(CLIENT_ID_KEY);
        if (stored !== null && stored.length >= 16 && stored.length <= 64) return stored;
    } catch {
        /* storage blocked: fall back to an id for this tab */
    }
    // getRandomValues, unlike randomUUID, also works over plain HTTP.
    memoryClientId ??= Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, '0'),
    ).join('');
    try {
        window.localStorage.setItem(CLIENT_ID_KEY, memoryClientId);
    } catch {
        /* kept in memory only */
    }
    return memoryClientId;
}

/** Forget this browser's id; the next clientId() call mints a fresh one. */
export function clearClientId(): void {
    memoryClientId = null;
    try {
        window.localStorage.removeItem(CLIENT_ID_KEY);
    } catch {
        /* storage blocked: the in-memory id is already forgotten */
    }
}

const QUOTE_LENGTH = 80;

/** Replies travel as plain text ("> quote", newline, reply), so the server and older clients need no change. */
export function quoteLine(body: string): string {
    const flat = Array.from(body.replace(/\s+/g, ' ').trim());
    return flat.length > QUOTE_LENGTH ? `${flat.slice(0, QUOTE_LENGTH).join('')}…` : flat.join('');
}

export function withQuote(quote: string | null, body: string): string {
    return quote === null ? body : `> ${quote}\n${body}`;
}

/** Only a quote of something really said earlier is shown as one, so nobody can put words in your mouth. */
export function splitQuote(body: string, earlier: string[]): { quote: string | null; text: string } {
    const found = /^> ([^\n]+)\n([\s\S]+)$/.exec(body);
    const [, quote, text] = found ?? [];
    const real = quote !== undefined && earlier.some((said) => quoteLine(said.replace(/^> [^\n]+\n/, '')) === quote);
    return real ? { quote, text } : { quote: null, text: body };
}
