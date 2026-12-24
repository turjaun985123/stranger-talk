import { useEffect, useRef, useState } from 'react';

import type { TranslateVars } from '../i18n';
import {
    EMOJI_CHOICES,
    MAX_MESSAGE_LENGTH,
    REPORT_REASONS,
    containsPersonalInfo,
    formatClock,
    isGenderValue,
    quoteLine,
    splitQuote,
    withQuote,
} from './model';
import type { ChatMessage, ReportReason } from './model';
import { ChatTimer, RichText, isBigEmoji, saveTranscript, useLeaveWarning } from './extras';
import { Icon, Sheet } from './ui';
import type { StrangerChat } from './useStrangerChat';

const ESC_WINDOW_MS = 2500;
// Lasts until the page is closed; deliberately not stored.
let largeTextChoice = false;

interface Props {
    chat: StrangerChat;
    t: (key: string, vars?: TranslateVars) => string;
    onFindNew: () => void;
}

export function ChatRoom({ chat, t, onFindNew }: Props) {
    const { phase, partner, messages, partnerTyping, busyAction, icebreakerCooldown } = chat;
    const { reconnecting, partnerAway } = chat;
    const [draft, setDraft] = useState('');
    const [emojiOpen, setEmojiOpen] = useState(false);
    const [warning, setWarning] = useState(false);
    const [reporting, setReporting] = useState(false);
    const [reason, setReason] = useState<ReportReason>('other');
    const [escArmed, setEscArmed] = useState(false);
    const [replyTo, setReplyTo] = useState<string | null>(null);

    const [largeText, setLargeText] = useState(largeTextChoice);
    const [atBottom, setAtBottom] = useState(true);
    const scrollRef = useRef<HTMLDivElement>(null);
    const composerRef = useRef<HTMLTextAreaElement>(null);
    const findRef = useRef<HTMLButtonElement>(null);
    const pinnedRef = useRef(true);
    const warnedRef = useRef<Set<string>>(new Set());

    const matched = phase === 'matched';
    const busy = busyAction !== null;
    const maxDraft = MAX_MESSAGE_LENGTH - withQuote(replyTo, '').length;
    const said = messages.filter((message) => message.from === 'me' || message.from === 'stranger');
    const talked = messages.some((message) => message.from !== 'system');
    const lastMessage = messages.at(-1);
    const lastSeenId = messages.findLast((message) => message.status === 'seen')?.id;
    const connection = reconnecting ? 'chat.reconnecting' : partnerAway ? 'chat.partnerAway' : null;

    useLeaveWarning(phase === 'matched' && messages.some((message) => message.from === 'me'));

    // The system line marks a new partner: drop anything typed for the previous one.
    const conversationId = messages[0]?.id;
    const [seenConversation, setSeenConversation] = useState(conversationId);
    if (conversationId !== seenConversation) {
        setSeenConversation(conversationId);
        setDraft('');
        setReplyTo(null);
        setWarning(false);
        setReporting(false);
        setReason('other');
    }

    useEffect(() => {
        const scroller = scrollRef.current;
        if (scroller && (pinnedRef.current || lastMessage?.from === 'me')) {
            scroller.scrollTop = scroller.scrollHeight;
        }
    }, [lastMessage, partnerTyping, phase]);

    useEffect(() => {
        // Focusing on a touch screen would throw the keyboard over the new chat.
        if (matched && window.matchMedia('(pointer: fine)').matches) {
            composerRef.current?.focus();
        } else if (phase === 'partner_left') {
            findRef.current?.focus();
        }
    }, [matched, phase]);

    useEffect(() => {
        const composer = composerRef.current;
        if (!composer) return;
        composer.style.height = 'auto';
        composer.style.height = `${Math.min(composer.scrollHeight + 2, 128)}px`;
    }, [draft]);

    useEffect(() => {
        if (!escArmed) return;
        const timer = window.setTimeout(() => setEscArmed(false), ESC_WINDOW_MS);
        return () => window.clearTimeout(timer);
    }, [escArmed]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented || event.repeat || reporting || !matched || busy)
                return;
            event.preventDefault();
            if (escArmed) {
                setEscArmed(false);
                chat.nextStranger();
            } else {
                setEscArmed(true);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [busy, chat, escArmed, matched, reporting]);

    const submit = (text: string, force = false) => {
        const body = text.trim();
        if (body === '' || body.length > maxDraft) return;
        if (!force && containsPersonalInfo(body) && !warnedRef.current.has(body)) {
            setWarning(true);
            return;
        }
        warnedRef.current.add(body);
        setWarning(false);
        setEmojiOpen(false);
        if (chat.send(withQuote(replyTo, body))) {
            setDraft('');
            setReplyTo(null);
        }
    };

    // The server sends display labels ("Non-binary"); map them back to translatable values.
    const partnerGender = partner?.gender?.toLowerCase().replace('-', '');

    const details = [
        partnerGender != null && (isGenderValue(partnerGender) ? t(`gender.${partnerGender}`) : partner?.gender),
        partner?.age != null && t('summary.age', { age: partner.age }),
        partner?.age == null && partner?.age_range != null && t('prefs.ages', { range: partner.age_range.join('–') }),
    ].filter((part): part is string => typeof part === 'string');

    return (
        <div className="mx-auto flex h-full w-full max-w-3xl flex-col bg-surface sm:border-x sm:border-line">
            <header className="flex items-center gap-2 border-b border-line px-2 py-2 pt-safe sm:px-4">
                <button
                    type="button"
                    onClick={matched ? chat.endChat : chat.backToLobby}
                    disabled={busy}
                    aria-label={matched ? t('chat.end') : t('ended.back')}
                    title={matched ? t('chat.end') : t('ended.back')}
                    className="icon-btn"
                >
                    <Icon name="close" />
                </button>
                <div className="min-w-0 flex-1">
                    <h1 className="truncate font-bold">{t('chat.stranger')}</h1>
                    <p className="truncate text-sm text-muted" aria-live="polite">
                        {!matched
                            ? t('chat.ended')
                            : partnerTyping
                              ? t('chat.typing')
                              : details.length > 0
                                ? details.join(', ')
                                : t('chat.hidden')}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => setReporting(true)}
                    disabled={busy}
                    aria-label={t('chat.report')}
                    title={t('chat.report')}
                    className="icon-btn"
                >
                    <Icon name="flag" />
                </button>
                {matched && (
                    <button type="button" onClick={chat.nextStranger} disabled={busy} className="btn-primary px-4 py-2">
                        {escArmed ? (
                            t('chat.escArmed')
                        ) : (
                            <>
                                <span className="sm:hidden">{t('chat.nextShort')}</span>
                                <span className="hidden sm:inline">{t('chat.next')}</span>
                            </>
                        )}
                        <Icon name="next" className="h-4 w-4" />
                    </button>
                )}
            </header>

            {matched && connection && (
                <p role="status" className="bg-ink px-4 py-2 text-center text-sm font-medium text-surface">
                    {t(connection)}
                </p>
            )}

            {matched && partner !== null && (partner.common_interests ?? []).length > 0 && (
                <p className="border-b border-line px-4 py-2 text-sm text-muted">
                    {t('partner.commonInterests')}:{' '}
                    <strong className="text-ink">{partner.common_interests.join(', ')}</strong>
                </p>
            )}

            {messages.length > 0 && (
                <div className="flex items-center gap-3 border-b border-line px-4 py-1 text-xs text-muted">
                    <ChatTimer key={conversationId} since={messages[0].at} running={matched} />
                    <button
                        type="button"
                        aria-pressed={largeText}
                        onClick={() => {
                            largeTextChoice = !largeText;
                            setLargeText(largeTextChoice);
                        }}
                        className="ms-auto px-2 py-1 font-bold aria-pressed:text-ink"
                    >
                        {t('tools.largeText')}
                    </button>
                    <button
                        type="button"
                        disabled={said.length === 0}
                        onClick={() => saveTranscript(messages, t('tools.me'), t('chat.stranger'))}
                        className="py-1 underline disabled:opacity-40"
                    >
                        {t('tools.save')}
                    </button>
                </div>
            )}

            <div
                ref={scrollRef}
                onScroll={(event) => {
                    const el = event.currentTarget;
                    pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                    setAtBottom(pinnedRef.current);
                }}
                className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5 ${largeText ? '[&_.bubble]:text-xl' : ''}`}
            >
                <div role="log" aria-label={t('chat.matched')} className="flex min-h-full flex-col justify-end gap-2">
                    {messages.map((message) => (
                        <Message
                            key={message.id}
                            {...splitQuote(
                                message.body,
                                said.filter((other) => other.id < message.id).map((other) => other.body),
                            )}
                            onReply={
                                matched && said.includes(message) && message.status !== 'failed'
                                    ? (text) => {
                                          setReplyTo(quoteLine(text));
                                          composerRef.current?.focus();
                                      }
                                    : undefined
                            }
                            message={message}
                            seen={message.id === lastSeenId}
                            onReact={
                                matched && message.from === 'stranger'
                                    ? (text) => void chat.send(withQuote(quoteLine(text), '❤️'))
                                    : undefined
                            }
                            onRetry={matched ? () => chat.retry(message) : undefined}
                            t={t}
                        />
                    ))}
                    {matched && !talked && (
                        <div className="flex flex-wrap justify-center gap-2 py-3">
                            <button type="button" onClick={() => submit(t('chat.sayHiText'))} className="btn-quiet">
                                {t('chat.sayHi')}
                            </button>
                            <button
                                type="button"
                                onClick={() => void chat.requestIcebreaker()}
                                disabled={busy || icebreakerCooldown > 0}
                                className="btn-quiet"
                            >
                                <Icon name="spark" className="h-4 w-4" />
                                {t('icebreaker.button')}
                            </button>
                        </div>
                    )}
                    {matched && partnerTyping && (
                        <span aria-hidden="true" className="bubble bubble-them flex w-fit gap-1 py-3.5">
                            {[0, 1, 2].map((dot) => (
                                <span key={dot} className="typing-dot" style={{ animationDelay: `${dot * 0.18}s` }} />
                            ))}
                        </span>
                    )}
                </div>
            </div>

            {!atBottom && (
                <button
                    type="button"
                    onClick={() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })}
                    className="btn-quiet mx-auto mb-2"
                >
                    ↓ {t('tools.latest')}
                </button>
            )}

            {matched ? (
                <footer className="border-t border-line px-2 pt-2 pb-safe sm:px-4">
                    {warning && (
                        <div role="alert" className="mb-2 rounded-2xl border border-danger p-3">
                            <p className="font-bold">{t('warning.heading')}</p>
                            <p className="text-sm text-muted">{t('warning.body')}</p>
                            <div className="mt-2 flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setWarning(false);
                                        composerRef.current?.focus();
                                    }}
                                    className="btn-quiet"
                                >
                                    {t('warning.edit')}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => submit(draft, true)}
                                    className="btn-quiet text-danger"
                                >
                                    {t('warning.sendAnyway')}
                                </button>
                            </div>
                        </div>
                    )}
                    {emojiOpen && (
                        <div className="mb-2 flex items-center gap-1 overflow-x-auto">
                            {talked && (
                                <button
                                    type="button"
                                    onClick={() => void chat.requestIcebreaker()}
                                    disabled={busy || icebreakerCooldown > 0}
                                    className="btn-quiet me-1 shrink-0 tabular-nums"
                                >
                                    <Icon name="spark" className="h-4 w-4" />
                                    {icebreakerCooldown > 0
                                        ? t('icebreaker.cooldown', { seconds: icebreakerCooldown })
                                        : t('icebreaker.button')}
                                </button>
                            )}
                            {EMOJI_CHOICES.map((choice) => (
                                <button
                                    key={choice.labelKey}
                                    type="button"
                                    aria-label={t(choice.labelKey)}
                                    onClick={() => setDraft((value) => (value + choice.emoji).slice(0, maxDraft))}
                                    className="icon-btn text-xl"
                                >
                                    {choice.emoji}
                                </button>
                            ))}
                        </div>
                    )}
                    {replyTo !== null && (
                        <div className="mb-2 flex items-center gap-2 border-s-4 border-brand ps-3">
                            <p className="min-w-0 flex-1 truncate text-sm text-muted">
                                <span className="sr-only">{t('reply.to')}: </span>
                                {replyTo}
                            </p>
                            <button
                                type="button"
                                onClick={() => setReplyTo(null)}
                                aria-label={t('reply.cancel')}
                                className="icon-btn"
                            >
                                <Icon name="close" className="h-4 w-4" />
                            </button>
                        </div>
                    )}
                    <div className="flex items-end gap-2">
                        <button
                            type="button"
                            onClick={() => setEmojiOpen((value) => !value)}
                            aria-expanded={emojiOpen}
                            aria-label={t('chat.emoji')}
                            className="icon-btn mb-0.5"
                        >
                            <Icon name="smile" />
                        </button>
                        <textarea
                            ref={composerRef}
                            rows={1}
                            enterKeyHint="send"
                            maxLength={maxDraft}
                            value={draft}
                            aria-label={t('composer.label')}
                            placeholder={t('composer.placeholder')}
                            className="field min-w-0 flex-1 resize-none rounded-3xl"
                            onChange={(event) => {
                                setDraft(event.target.value);
                                setWarning(false);
                                if (event.target.value.trim() !== '') chat.notifyTyping();
                            }}
                            onKeyDown={(event) => {
                                if (event.key === 'Escape' && replyTo !== null) {
                                    event.preventDefault();
                                    setReplyTo(null);
                                }
                                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                                    event.preventDefault();
                                    submit(draft);
                                }
                            }}
                        />
                        <button
                            type="button"
                            // Keeps the phone keyboard open between messages.
                            onPointerDown={(event) => event.preventDefault()}
                            onClick={() => submit(draft)}
                            disabled={draft.trim() === '' || draft.trim().length > maxDraft}
                            aria-label={t('composer.send')}
                            className="btn-primary mb-0.5 h-11 w-11 rounded-full p-0"
                        >
                            <Icon name="send" />
                        </button>
                    </div>
                    <p className="mt-1.5 hidden justify-between text-xs text-muted sm:flex">
                        <span>{t('chat.escHint')}</span>
                        {draft.length > maxDraft - 200 && (
                            <span className="tabular-nums">
                                {draft.length}/{maxDraft}
                            </span>
                        )}
                    </p>
                </footer>
            ) : (
                <footer className="border-t border-line px-4 pt-3 pb-safe">
                    <button
                        ref={findRef}
                        type="button"
                        onClick={onFindNew}
                        disabled={busy}
                        className="btn-primary w-full py-3.5 text-lg"
                    >
                        {busyAction === 'start' ? t('start.finding') : t('ended.short')}
                    </button>
                </footer>
            )}

            <Sheet
                open={reporting}
                title={t('report.heading')}
                closeLabel={t('common.close')}
                onClose={() => setReporting(false)}
                footer={
                    <div className="flex gap-3">
                        <button type="button" onClick={() => setReporting(false)} className="btn-quiet">
                            {t(matched ? 'report.keep' : 'report.cancel')}
                        </button>
                        <button
                            type="button"
                            onClick={() => chat.reportStranger(reason)}
                            disabled={busy}
                            className="btn-primary flex-1 bg-danger text-surface"
                        >
                            {busyAction === 'report'
                                ? t('report.reporting')
                                : t(matched ? 'report.confirm' : 'report.submit')}
                        </button>
                    </div>
                }
            >
                <p className="mb-3 text-muted">{t(matched ? 'report.body' : 'report.leftBody')}</p>
                <fieldset>
                    <legend className="sr-only">{t('report.reasonLabel')}</legend>
                    {REPORT_REASONS.map((value) => (
                        <label key={value} className="flex cursor-pointer items-center gap-3 py-2.5">
                            <input
                                type="radio"
                                name="report-reason"
                                checked={reason === value}
                                onChange={() => setReason(value)}
                                className="h-5 w-5 accent-brand"
                            />
                            {t(`report.reason.${value}`)}
                        </label>
                    ))}
                </fieldset>
            </Sheet>
        </div>
    );
}

interface MessageProps {
    message: ChatMessage;
    seen: boolean;
    onRetry?: () => void;
    quote: string | null;
    text: string;
    onReply?: (text: string) => void;
    onReact?: (text: string) => void;
    t: Props['t'];
}

function Message({ message, seen, onRetry, quote, text, onReply, onReact, t }: MessageProps) {
    if (message.from === 'system') {
        // Stored as an i18n key so a language switch re-translates it.
        return <p className="px-6 py-1 text-center text-sm text-muted">{t(message.body)}</p>;
    }
    if (message.from === 'prompt') {
        return (
            <p className="mx-auto max-w-md rounded-2xl border-2 border-brand px-4 py-3 text-center text-lg font-medium">
                <span className="sr-only">{t('icebreaker.label')}: </span>
                {message.body}
            </p>
        );
    }
    const mine = message.from === 'me';
    const big = quote === null && isBigEmoji(text);
    return (
        <div className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
            <p
                className={`bubble ${mine ? 'bubble-me' : 'bubble-them'}`}
                style={big ? { fontSize: '2.5rem', lineHeight: 1.2 } : undefined}
            >
                <span className="sr-only">{t(mine ? 'chat.youSaid' : 'chat.strangerSaid')}</span>
                {quote !== null && (
                    <span className="mb-1 block border-s-2 border-current ps-2 text-sm opacity-75">{quote}</span>
                )}
                <RichText text={text} />
            </p>
            {!mine && containsPersonalInfo(text) && (
                <p className="max-w-xs px-1 text-xs text-danger">{t('tools.careful')}</p>
            )}
            {onReply && (
                <div className="flex gap-3 px-1 py-1 text-xs text-muted">
                    <button type="button" onClick={() => onReply(text)} className="underline">
                        {t('reply.button')}
                    </button>
                    {onReact && (
                        <button type="button" onClick={() => onReact(text)} aria-label={t('emoji.heart')}>
                            ❤️
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => void navigator.clipboard?.writeText(text).catch(() => undefined)}
                        className="underline"
                    >
                        {t('tools.copy')}
                    </button>
                </div>
            )}
            {message.status === 'failed' ? (
                <button type="button" onClick={onRetry} disabled={!onRetry} className="px-1 py-1 text-sm text-danger">
                    {t(onRetry ? 'message.retry' : 'message.failed')}
                </button>
            ) : (
                <span className="px-1 text-xs text-muted tabular-nums">
                    <span aria-hidden="true">{formatClock(message.at)}</span>
                    {message.status === 'sending' && <span>, {t('message.sending')}</span>}
                    {seen && <span>, {t('message.seen')}</span>}
                </span>
            )}
        </div>
    );
}
