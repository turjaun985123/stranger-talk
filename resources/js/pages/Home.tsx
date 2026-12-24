import { Head } from '@inertiajs/react';
import { useCallback, useEffect, useState } from 'react';

import { ChatRoom } from '../chat/ChatRoom';
import {
    ADULT_KEY,
    DEFAULT_SETTINGS,
    EMPTY_PREFS,
    MAX_AGE,
    MIN_AGE,
    MODES,
    RELAX_AFTER_SECONDS,
    SETTINGS_KEY,
    applySettingsToDocument,
    buildJoinBody,
    clearClientId,
    formatElapsed,
    loadPrefs,
    loadStoredSettings,
    savePrefs,
    systemTheme,
} from '../chat/model';
import type { Mode, Prefs, Settings } from '../chat/model';
import { Preferences } from '../chat/Preferences';
import { Choices, Icon, Sheet, Toggle } from '../chat/ui';
import { useStrangerChat } from '../chat/useStrangerChat';
import { translate } from '../i18n';
import type { TranslateVars } from '../i18n';
import { useInstall } from '../install';

const NOTICE_MS = 5000;

interface Props {
    appName: string;
}

export default function Home({ appName }: Props) {
    const name = appName?.trim() || 'StrangerTalk';
    const [adult, setAdult] = useState(false);
    const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
    const [prefs, setPrefs] = useState<Prefs>(EMPTY_PREFS);
    const [sheet, setSheet] = useState<'prefs' | 'settings' | null>(null);
    const [confirmingClear, setConfirmingClear] = useState(false);

    const chat = useStrangerChat(settings.language, settings.alerts, settings.mode);
    const { phase, counts, error, notice, busyAction, searchElapsed, setNotice } = chat;

    const install = useInstall();

    const t = useCallback(
        (key: string, vars?: TranslateVars) => translate(settings.language, key, vars),
        [settings.language],
    );

    useEffect(() => {
        try {
            setAdult(window.sessionStorage.getItem(ADULT_KEY) === '1');
        } catch {
            /* storage unavailable: the button simply asks again */
        }
        setPrefs(loadPrefs());
        const stored = loadStoredSettings();
        setSettings(stored);
        applySettingsToDocument(stored);
    }, []);

    // Keeps the composer above the on-screen keyboard, which `dvh` alone does not do on iOS.
    useEffect(() => {
        const viewport = window.visualViewport;
        if (!viewport) return;
        const sync = () => {
            if (viewport.scale > 1) return;
            document.documentElement.style.setProperty('--app-height', `${viewport.height}px`);
            window.scrollTo(0, 0);
        };
        viewport.addEventListener('resize', sync);
        return () => {
            viewport.removeEventListener('resize', sync);
            document.documentElement.style.removeProperty('--app-height');
        };
    }, []);

    useEffect(() => {
        if (!notice) return;
        const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
        return () => window.clearTimeout(timer);
    }, [notice, setNotice]);

    const updateSettings = (patch: Partial<Settings>) => {
        const next = { ...settings, ...patch, languageSet: settings.languageSet || patch.languageSet === true };
        setSettings(next);
        applySettingsToDocument(next);
        try {
            window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
        } catch {
            /* settings are simply not remembered */
        }
    };

    const chooseMode = (mode: Mode) => {
        // Bangladesh defaults to Bangla only until the user picks a language.
        updateSettings(mode === 'bangladesh' && !settings.languageSet ? { mode, language: 'bn' } : { mode });
    };

    const start = () => {
        setAdult(true);
        try {
            window.sessionStorage.setItem(ADULT_KEY, '1');
        } catch {
            /* the confirmation still applies to this page view */
        }
        chat.start(buildJoinBody(settings.mode, prefs));
    };

    const save = (next: Prefs) => {
        setSheet(null);
        if (!savePrefs(next)) {
            chat.setError({ key: 'error.storageSave' });
            return;
        }
        setPrefs(next);
        setNotice({ key: 'prefs.saved' });
    };

    const relax = (kind: 'age' | 'gender') => {
        const filters =
            kind === 'age'
                ? { ...prefs.filters, ageMin: MIN_AGE, ageMax: MAX_AGE }
                : { ...prefs.filters, gender: null };
        const next = { ...prefs, filters };
        setPrefs(next);
        savePrefs(next);
        void chat.restart(buildJoinBody(settings.mode, next));
    };

    const clearAll = () => {
        savePrefs(EMPTY_PREFS);
        clearClientId();
        try {
            window.localStorage.removeItem(SETTINGS_KEY);
            window.sessionStorage.removeItem(ADULT_KEY);
        } catch {
            /* still reset the page below */
        }
        const next = { ...DEFAULT_SETTINGS, theme: systemTheme() };
        setPrefs(EMPTY_PREFS);
        setSettings(next);
        applySettingsToDocument(next);
        setAdult(false);
        setConfirmingClear(false);
        setSheet(null);
        setNotice({ key: 'notice.allCleared' });
    };

    const { filters, interests, profile } = prefs;
    const narrowedAge = filters.ageMin !== MIN_AGE || filters.ageMax !== MAX_AGE;
    const summary =
        [
            filters.gender !== null && t(`gender.${filters.gender}`),
            narrowedAge && t('prefs.ages', { range: `${filters.ageMin}–${filters.ageMax}` }),
            interests.share && interests.tags.length > 0 && t('prefs.interestCount', { count: interests.tags.length }),
        ]
            .filter(Boolean)
            .join(', ') || t(profile?.visibility === 'public' ? 'filters.anyone' : 'prefs.anyone');
    const modeCounts = counts?.modes?.[settings.mode] ?? counts;
    const banner = error ?? notice;
    const otherMode = MODES.find((mode) => mode !== settings.mode)!;
    // `waiting` includes this searcher.
    const othersWaiting = Math.max(0, (counts?.modes?.[settings.mode].waiting ?? 1) - 1);
    const waitingElsewhere = counts?.modes?.[otherMode].waiting ?? 0;

    const switchPool = () => {
        chooseMode(otherMode);
        void chat.restart(buildJoinBody(otherMode, prefs));
    };

    return (
        <>
            <Head title={chat.unread > 0 ? `(${chat.unread}) ${t('meta.title')}` : t('meta.title')} />

            {banner && (
                <div className="pointer-events-none fixed inset-x-0 top-16 z-20 flex justify-center px-4">
                    <div
                        role={error ? 'alert' : 'status'}
                        className={`pointer-events-auto flex max-w-md items-center gap-2 rounded-2xl py-2 ps-4 pe-2 shadow-lg ${
                            error ? 'bg-danger text-surface' : 'bg-ink text-surface'
                        }`}
                    >
                        <p>{'verbatim' in banner ? banner.verbatim : t(banner.key, banner.vars)}</p>
                        <button
                            type="button"
                            onClick={chat.dismissBanners}
                            aria-label={t('common.close')}
                            className="grid h-9 w-9 shrink-0 place-items-center rounded-full"
                        >
                            <Icon name="close" className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            )}

            {phase === 'matched' || phase === 'partner_left' ? (
                <main className="h-[var(--app-height,100dvh)]">
                    <ChatRoom chat={chat} t={t} onFindNew={start} />
                </main>
            ) : (
                <main className="flex min-h-dvh flex-col lg:grid lg:grid-cols-2">
                    <section className="flex flex-col bg-hero px-6 pt-safe pb-8 text-hero-ink lg:pb-12 lg:ps-[max(3rem,8vw)] lg:pe-12">
                        <header className="flex items-center justify-between gap-3 py-3 lg:py-6">
                            <p className="text-xl font-extrabold">{name}</p>
                            <div className="flex items-center gap-1 lg:hidden">
                                <HeaderButtons
                                    t={t}
                                    language={settings.language}
                                    onLanguage={(language) => updateSettings({ language, languageSet: true })}
                                    onSettings={() => setSheet('settings')}
                                />
                            </div>
                        </header>
                        <div className="lg:my-auto">
                            <h1 className="headline max-w-[11ch]">{t('lobby.headline')}</h1>
                            <p className="mt-3 max-w-md text-lg opacity-85">{t('lobby.body')}</p>
                            <div
                                aria-hidden="true"
                                className="mt-10 hidden max-w-sm flex-col gap-3 text-3xl font-bold lg:flex"
                            >
                                <span className="self-start rounded-[2rem] rounded-es-md bg-white px-7 py-4 text-[#0f1f1a]">
                                    হ্যালো 👋
                                </span>
                                <span className="self-end rounded-[2rem] rounded-ee-md bg-signal px-7 py-4 text-white">
                                    Hi there
                                </span>
                            </div>
                        </div>
                    </section>

                    <section className="flex flex-1 flex-col px-5 pb-safe lg:px-12">
                        <header className="hidden items-center justify-end gap-1 py-5 lg:flex">
                            <HeaderButtons
                                t={t}
                                language={settings.language}
                                onLanguage={(language) => updateSettings({ language, languageSet: true })}
                                onSettings={() => setSheet('settings')}
                            />
                        </header>

                        <div className="m-auto w-full max-w-md py-6">
                            {phase === 'searching' ? (
                                <div className="text-center">
                                    <div aria-hidden="true" className="flex justify-center gap-2 py-6">
                                        {[0, 1, 2].map((dot) => (
                                            <span
                                                key={dot}
                                                className="typing-dot !h-4 !w-4 !bg-brand"
                                                style={{ animationDelay: `${dot * 0.18}s` }}
                                            />
                                        ))}
                                    </div>
                                    <h2 className="text-2xl font-bold" role="status">
                                        {t('searching.short', { mode: t(`mode.${settings.mode}`) })}
                                    </h2>
                                    <p className="mt-1 text-muted tabular-nums">{formatElapsed(searchElapsed)}</p>
                                    <div className="mt-4 rounded-2xl border border-line bg-surface px-4 py-3 text-start">
                                        <p>
                                            {othersWaiting > 0
                                                ? t('searching.others', { count: othersWaiting })
                                                : t('searching.alone')}
                                        </p>
                                        <p className="mt-1 text-sm text-muted">{summary}</p>
                                    </div>
                                    {othersWaiting === 0 && waitingElsewhere > 0 && (
                                        <button
                                            type="button"
                                            onClick={switchPool}
                                            disabled={busyAction !== null}
                                            className="btn-primary mt-3 w-full py-3"
                                        >
                                            {t('searching.switch', {
                                                mode: t(`mode.${otherMode}`),
                                                count: waitingElsewhere,
                                            })}
                                        </button>
                                    )}
                                    {searchElapsed >= RELAX_AFTER_SECONDS &&
                                        (narrowedAge || filters.gender !== null) && (
                                            <div className="mt-6 space-y-2">
                                                <p>{t('searching.relaxTitle')}</p>
                                                {narrowedAge && (
                                                    <button
                                                        type="button"
                                                        onClick={() => relax('age')}
                                                        disabled={busyAction !== null}
                                                        className="btn-quiet w-full"
                                                    >
                                                        {t('searching.relaxAge')}
                                                    </button>
                                                )}
                                                {filters.gender !== null && (
                                                    <button
                                                        type="button"
                                                        onClick={() => relax('gender')}
                                                        disabled={busyAction !== null}
                                                        className="btn-quiet w-full"
                                                    >
                                                        {t('searching.relaxGender')}
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    <button
                                        type="button"
                                        onClick={chat.cancelSearch}
                                        disabled={busyAction !== null}
                                        className="btn-quiet mt-8 w-full py-3"
                                    >
                                        {t(busyAction === 'cancel' ? 'searching.cancelling' : 'searching.cancel')}
                                    </button>
                                </div>
                            ) : (
                                <>
                                    <h2 className="mb-2 font-bold">{t('mode.label')}</h2>
                                    <Choices
                                        label={t('mode.label')}
                                        value={settings.mode}
                                        onChange={chooseMode}
                                        className="grid grid-cols-2 gap-3"
                                        options={MODES.map((mode) => ({
                                            value: mode,
                                            label: (
                                                <span className="block py-1">
                                                    <span className="block text-base">{t(`mode.${mode}`)}</span>
                                                    <span className="block text-sm font-normal opacity-75">
                                                        {counts?.modes
                                                            ? t('counts.online', { count: counts.modes[mode].online })
                                                            : '\u00a0'}
                                                    </span>
                                                </span>
                                            ),
                                        }))}
                                    />

                                    <button
                                        type="button"
                                        onClick={() => setSheet('prefs')}
                                        className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-start"
                                    >
                                        <Icon name="sliders" />
                                        <span className="min-w-0 flex-1">
                                            <span className="block font-medium">{t('prefs.open')}</span>
                                            <span className="block truncate text-sm text-muted">{summary}</span>
                                        </span>
                                        <Icon name="chevron" className="h-4 w-4 text-muted" />
                                    </button>

                                    <button
                                        type="button"
                                        onClick={start}
                                        disabled={busyAction !== null}
                                        className="btn-primary mt-5 w-full py-4 text-xl"
                                    >
                                        {t(
                                            busyAction === 'start'
                                                ? 'start.finding'
                                                : adult
                                                  ? 'start.button'
                                                  : 'start.adultButton',
                                        )}
                                    </button>
                                    <div className="mt-4 space-y-1 text-center text-sm text-muted">
                                        {!adult && <p>{t('start.adultNote')}</p>}
                                        <p>{t('start.safety')}</p>
                                        {modeCounts && !counts?.modes && (
                                            <p>{t('counts.online', { count: modeCounts.online })}</p>
                                        )}
                                    </div>
                                </>
                            )}
                        </div>
                    </section>
                </main>
            )}

            {sheet === 'prefs' && <Preferences initial={prefs} t={t} onSave={save} onClose={() => setSheet(null)} />}

            <Sheet
                open={sheet === 'settings'}
                title={t('settings.heading')}
                closeLabel={t('common.close')}
                onClose={() => {
                    setSheet(null);
                    setConfirmingClear(false);
                }}
            >
                <div className="space-y-5 pt-2">
                    <Choices
                        label={t('settings.theme')}
                        value={settings.theme}
                        onChange={(theme) => updateSettings({ theme })}
                        className="grid grid-cols-2 gap-3"
                        options={[
                            { value: 'light', label: t('settings.light') },
                            { value: 'dark', label: t('settings.dark') },
                        ]}
                    />
                    <Toggle
                        label={t('settings.alerts')}
                        hint={t('settings.alertsHint')}
                        checked={settings.alerts}
                        onChange={(alerts) => updateSettings({ alerts })}
                    />
                    {install.prompt && (
                        <button type="button" onClick={install.prompt} className="btn-quiet w-full">
                            {t('settings.install')}
                        </button>
                    )}
                    {install.ios && <p className="text-sm text-muted">{t('settings.installIos')}</p>}
                    <div className="border-t border-line pt-4">
                        <p className="mb-3 text-sm text-muted">{t('settings.clearAllHint')}</p>
                        <button
                            type="button"
                            onClick={confirmingClear ? clearAll : () => setConfirmingClear(true)}
                            className="btn-quiet w-full text-danger"
                        >
                            {t(confirmingClear ? 'settings.clearYes' : 'settings.clearAll')}
                        </button>
                    </div>
                </div>
            </Sheet>
        </>
    );
}

interface HeaderButtonsProps {
    t: (key: string) => string;
    language: Settings['language'];
    onLanguage: (language: Settings['language']) => void;
    onSettings: () => void;
}

function HeaderButtons({ t, language, onLanguage, onSettings }: HeaderButtonsProps) {
    return (
        <>
            <button
                type="button"
                onClick={() => onLanguage(language === 'bn' ? 'en' : 'bn')}
                lang={language === 'bn' ? 'en' : 'bn'}
                className="h-11 rounded-full px-3 font-medium"
            >
                {language === 'bn' ? 'English' : 'বাংলা'}
            </button>
            <button type="button" onClick={onSettings} aria-label={t('settings.open')} className="icon-btn">
                <Icon name="gear" />
            </button>
        </>
    );
}
