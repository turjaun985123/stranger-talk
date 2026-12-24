import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

const PATHS = {
    sliders: 'M4 7h9m4 0h3M4 17h3m4 0h9M15 4v6M9 14v6',
    gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM12 3v2.5m0 13V21M3 12h2.5m13 0H21M5.6 5.6l1.8 1.8m9.2 9.2 1.8 1.8m0-12.8-1.8 1.8M7.4 16.6l-1.8 1.8',
    close: 'M6 6l12 12M18 6 6 18',
    next: 'M5 5.5 13 12l-8 6.5v-13ZM18 5v14',
    flag: 'M5 21V4m0 1h12l-2 4 2 4H5',
    send: 'M12 19V5m-6 6 6-6 6 6',
    smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8.5 14.5c2 2 5 2 7 0M9 9.5h.01M15 9.5h.01',
    spark: 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Z',
    chevron: 'm9 6 6 6-6 6',
};

export function Icon({ name, className = 'h-5 w-5' }: { name: keyof typeof PATHS; className?: string }) {
    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className={`shrink-0 ${className}`}
        >
            <path d={PATHS[name]} />
        </svg>
    );
}

interface SheetProps {
    open: boolean;
    title: string;
    closeLabel: string;
    onClose: () => void;
    footer?: ReactNode;
    /** Definite full height for sheets whose sections expand/collapse
     *  (Preferences); short sheets size to their content instead. */
    tall?: boolean;
    children: ReactNode;
}

/** A bottom sheet on phones and a centred dialog on larger screens. */
export function Sheet({ open, title, closeLabel, onClose, footer, tall, children }: SheetProps) {
    const ref = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const dialog = ref.current;
        if (open && dialog && !dialog.open) {
            dialog.showModal();
        }
    }, [open]);

    // Lock page scroll while the sheet is open: a modal dialog alone
    // leaves the page scrollbar visible beside the sheet's own, which
    // reads as two sliders. Padding compensates for the removed
    // scrollbar so the page behind does not shift.
    useEffect(() => {
        if (!open) {
            return;
        }
        const root = document.documentElement;
        const body = document.body;
        const previous = {
            rootOverflow: root.style.overflow,
            bodyOverflow: body.style.overflow,
            bodyPaddingRight: body.style.paddingRight,
        };
        const scrollbarWidth = window.innerWidth - root.clientWidth;
        root.style.overflow = 'hidden';
        body.style.overflow = 'hidden';
        if (scrollbarWidth > 0) {
            body.style.paddingRight = `${scrollbarWidth}px`;
        }
        return () => {
            root.style.overflow = previous.rootOverflow;
            body.style.overflow = previous.bodyOverflow;
            body.style.paddingRight = previous.bodyPaddingRight;
        };
    }, [open]);

    if (!open) {
        return null;
    }

    return (
        <dialog
            ref={ref}
            aria-label={title}
            className={tall ? 'sheet sheet-tall' : 'sheet'}
            onClose={onClose}
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4 pb-2">
                <h2 className="text-xl font-bold">{title}</h2>
                <button type="button" onClick={onClose} aria-label={closeLabel} className="icon-btn">
                    <Icon name="close" />
                </button>
            </div>
            <div
                className={`sheet-scroll min-h-0 overflow-y-auto overscroll-contain px-5 pb-8 scroll-pb-8 ${tall ? 'flex-1' : ''}`}
            >
                {children}
            </div>
            {footer && <div className="shrink-0 border-t border-line px-5 pt-3 pb-safe">{footer}</div>}
        </dialog>
    );
}

interface ChoicesProps<T> {
    label: string;
    value: T;
    options: { value: T; label: ReactNode }[];
    onChange: (value: T) => void;
    className?: string;
}

/** A row of tappable options; one is always selected. */
export function Choices<T extends string | null>({ label, value, options, onChange, className }: ChoicesProps<T>) {
    return (
        <div role="group" aria-label={label} className={className ?? 'flex flex-wrap gap-2'}>
            {options.map((option) => (
                <button
                    key={option.value ?? 'none'}
                    type="button"
                    aria-pressed={value === option.value}
                    onClick={() => onChange(option.value)}
                    className="choice"
                >
                    {option.label}
                </button>
            ))}
        </div>
    );
}

export function Toggle(props: { label: string; hint: string; checked: boolean; onChange: (checked: boolean) => void }) {
    return (
        <label className="relative flex cursor-pointer items-center justify-between gap-4">
            <span>
                <span className="block font-medium">{props.label}</span>
                <span className="block text-sm text-muted">{props.hint}</span>
            </span>
            <input
                type="checkbox"
                role="switch"
                className="peer sr-only"
                checked={props.checked}
                onChange={(event) => props.onChange(event.target.checked)}
            />
            <span
                aria-hidden="true"
                className="relative h-7 w-12 shrink-0 rounded-full bg-line peer-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand after:absolute after:top-1 after:left-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-5"
            />
        </label>
    );
}
