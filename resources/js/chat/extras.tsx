import { useEffect, useState } from 'react';

import { formatClock, formatElapsed } from './model';
import type { ChatMessage } from './model';

export const isBigEmoji = (text: string) =>
    text.length <= 16 && /^(\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D|\s)+$/u.test(text);

/** *bold* and _italic_, built as elements so message text is never parsed as HTML. */
export function RichText({ text }: { text: string }) {
    return text.split(/((?<!\w)\*[^*\n]+\*(?!\w)|(?<!\w)_[^_\n]+_(?!\w))/).map((part, index) => {
        if (index % 2 === 0) return part;
        const Tag = part.startsWith('*') ? 'strong' : 'em';
        return <Tag key={index}>{part.slice(1, -1)}</Tag>;
    });
}

export function ChatTimer({ since, running }: { since: number; running: boolean }) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!running) return;
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [running]);
    return <span className="tabular-nums">{formatElapsed(Math.max(0, Math.floor((now - since) / 1000)))}</span>;
}

/** Built and saved on this device; nothing is uploaded. */
export function saveTranscript(messages: ChatMessage[], me: string, them: string) {
    const lines = messages
        .filter((message) => (message.from === 'me' && message.status !== 'failed') || message.from === 'stranger')
        .map((message) => `[${formatClock(message.at)}] ${message.from === 'me' ? me : them}: ${message.body}`);
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'strangertalk-chat.txt';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function useLeaveWarning(active: boolean) {
    useEffect(() => {
        if (!active) return;
        const warn = (event: BeforeUnloadEvent) => event.preventDefault();
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [active]);
}
