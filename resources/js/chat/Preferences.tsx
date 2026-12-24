import { useEffect, useRef, useState } from 'react';

import type { TranslateVars } from '../i18n';
import {
    DEFAULT_FILTERS,
    EMPTY_PREFS,
    GENDER_VALUES,
    INTEREST_PRESETS,
    MAX_AGE,
    MAX_INTERESTS,
    MIN_AGE,
    normalizeInterest,
    parseAgeText,
} from './model';
import type { GenderValue, Prefs } from './model';
import { Choices, Sheet, Toggle } from './ui';

interface Props {
    initial: Prefs;
    t: (key: string, vars?: TranslateVars) => string;
    onSave: (prefs: Prefs) => void;
    onClose: () => void;
}

/** Two columns, with "Anyone" / "Not set" across the top, so five options never leave a ragged row. */
const GENDER_GRID = 'grid grid-cols-2 gap-2 [&>*:first-child]:col-span-2';

/** Edits a private copy; nothing is stored or sent until Save. Mount it only while open. */
export function Preferences({ initial, t, onSave, onClose }: Props) {
    const [filterGender, setFilterGender] = useState(initial.filters.gender);
    const [minText, setMinText] = useState(String(initial.filters.ageMin));
    const [maxText, setMaxText] = useState(String(initial.filters.ageMax));
    const [interests, setInterests] = useState(initial.interests);
    const [tagDraft, setTagDraft] = useState('');
    const [tagError, setTagError] = useState<string | null>(null);
    const [gender, setGender] = useState<GenderValue | null>(initial.profile?.gender ?? null);
    const [ageText, setAgeText] = useState(initial.profile?.age?.toString() ?? '');
    const [show, setShow] = useState(initial.profile?.visibility === 'public');
    const [ageDisplay, setAgeDisplay] = useState(initial.profile?.ageDisplay ?? 'exact');
    const ageModeRef = useRef<HTMLDivElement>(null);

    const min = parseAgeText(minText);
    const max = parseAgeText(maxText);
    const age = parseAgeText(ageText);
    const filterError =
        min.age === null || max.age === null
            ? t('error.filterAges', { min: MIN_AGE, max: MAX_AGE })
            : min.age > max.age
              ? t('error.filterOrder')
              : null;
    const ageError = age.valid ? null : t('error.ageInvalid', { min: MIN_AGE, max: MAX_AGE });

    // Turning "Show this to strangers" on adds the exact/range row below
    // the toggle, past the visible end of the sheet; bring it into view
    // so the sheet does not look blocked with the new row hidden.
    const showAgeMode = show && age.age !== null;
    const wasShowingAgeMode = useRef<boolean | null>(null);
    useEffect(() => {
        // Skip the first render: opening Preferences must stay at the top
        // even for a returning public profile.
        if (showAgeMode && wasShowingAgeMode.current === false) {
            ageModeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
        wasShowingAgeMode.current = showAgeMode;
    }, [showAgeMode]);

    const addTag = (raw: string) => {
        const tag = normalizeInterest(raw);
        if (tag === null) return setTagError(t('interests.errorLength'));
        if (interests.tags.includes(tag)) return setTagError(t('interests.errorDuplicate'));
        if (interests.tags.length >= MAX_INTERESTS) {
            return setTagError(t('interests.errorMax', { max: MAX_INTERESTS }));
        }
        setTagError(null);
        setTagDraft('');
        setInterests({ ...interests, tags: [...interests.tags, tag] });
    };
    const removeTag = (tag: string) => {
        setTagError(null);
        setInterests({ ...interests, tags: interests.tags.filter((entry) => entry !== tag) });
    };

    const save = () => {
        if (filterError !== null || ageError !== null) return;
        onSave({
            profile:
                gender === null && age.age === null
                    ? null
                    : { gender, age: age.age, visibility: show ? 'public' : 'private', ageDisplay },
            filters: { gender: filterGender, ageMin: min.age as number, ageMax: max.age as number },
            interests,
        });
    };

    const reset = () => {
        setFilterGender(DEFAULT_FILTERS.gender);
        setMinText(String(DEFAULT_FILTERS.ageMin));
        setMaxText(String(DEFAULT_FILTERS.ageMax));
        setInterests(EMPTY_PREFS.interests);
        setTagError(null);
        setTagDraft('');
        setGender(null);
        setAgeText('');
        setShow(false);
        setAgeDisplay('exact');
    };

    const genderOptions = GENDER_VALUES.map((value) => ({ value, label: t(`gender.${value}`) }));
    const customTags = interests.tags.filter((tag) => !INTEREST_PRESETS.some((preset) => preset.tag === tag));

    return (
        <Sheet
            open
            tall
            title={t('prefs.open')}
            closeLabel={t('common.close')}
            onClose={onClose}
            footer={
                <div className="flex gap-3">
                    <button type="button" onClick={reset} className="btn-quiet">
                        {t('prefs.reset')}
                    </button>
                    <button
                        type="button"
                        onClick={save}
                        disabled={filterError !== null || ageError !== null}
                        className="btn-primary flex-1"
                    >
                        {t('prefs.save')}
                    </button>
                </div>
            }
        >
            <section className="space-y-3 pt-2">
                <h3 className="font-bold">{t('prefs.meet')}</h3>
                <Choices<GenderValue | null>
                    label={t('filters.gender')}
                    value={filterGender}
                    onChange={setFilterGender}
                    className={GENDER_GRID}
                    options={[{ value: null, label: t('filters.anyone') }, ...genderOptions]}
                />
                <div className="grid grid-cols-2 gap-3">
                    {(
                        [
                            ['filters.minAge', minText, setMinText],
                            ['filters.maxAge', maxText, setMaxText],
                        ] as const
                    ).map(([key, value, set]) => (
                        <label key={key} className="text-sm text-muted">
                            {t(key)}
                            <input
                                className="field mt-1"
                                inputMode="numeric"
                                value={value}
                                aria-invalid={filterError !== null}
                                onChange={(event) => set(event.target.value)}
                            />
                        </label>
                    ))}
                </div>
                {filterError && (
                    <p role="alert" className="text-sm text-danger">
                        {filterError}
                    </p>
                )}
                <p className="text-sm text-muted">{t('filters.note')}</p>
            </section>

            <section className="mt-6 space-y-3 border-t border-line pt-5">
                <h3 className="font-bold">{t('interests.heading')}</h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {INTEREST_PRESETS.map(({ tag, labelKey }) => (
                        <button
                            key={tag}
                            type="button"
                            aria-pressed={interests.tags.includes(tag)}
                            onClick={() => (interests.tags.includes(tag) ? removeTag(tag) : addTag(tag))}
                            className="choice"
                        >
                            {t(labelKey)}
                        </button>
                    ))}
                    {customTags.map((tag) => (
                        <button
                            key={tag}
                            type="button"
                            aria-pressed="true"
                            aria-label={t('interests.remove', { tag })}
                            onClick={() => removeTag(tag)}
                            className="choice"
                        >
                            {tag} ×
                        </button>
                    ))}
                </div>
                <form
                    className="flex gap-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        addTag(tagDraft);
                    }}
                >
                    <input
                        className="field"
                        value={tagDraft}
                        maxLength={24}
                        aria-label={t('interests.inputLabel')}
                        placeholder={t('interests.placeholder')}
                        onChange={(event) => setTagDraft(event.target.value)}
                    />
                    <button type="submit" className="btn-quiet">
                        {t('interests.add')}
                    </button>
                </form>
                {tagError && (
                    <p role="alert" className="text-sm text-danger">
                        {tagError}
                    </p>
                )}
                <Toggle
                    label={t('interests.share')}
                    hint={t(interests.share ? 'interests.shareOn' : 'interests.shareOff')}
                    checked={interests.share}
                    onChange={(share) => setInterests({ ...interests, share })}
                />
            </section>

            <section className="mt-6 space-y-3 border-t border-line pt-5">
                <div>
                    <h3 className="font-bold">{t('prefs.about')}</h3>
                    <p className="text-sm text-muted">{t('prefs.aboutBody')}</p>
                </div>
                <Choices<GenderValue | null>
                    label={t('profile.gender')}
                    value={gender}
                    onChange={setGender}
                    className={GENDER_GRID}
                    options={[{ value: null, label: t('profile.notSet') }, ...genderOptions]}
                />
                <label className="block text-sm text-muted">
                    {t('profile.age')}
                    <input
                        className="field mt-1"
                        inputMode="numeric"
                        placeholder="18–99"
                        value={ageText}
                        aria-invalid={ageError !== null}
                        onChange={(event) => setAgeText(event.target.value)}
                    />
                </label>
                {ageError && (
                    <p role="alert" className="text-sm text-danger">
                        {ageError}
                    </p>
                )}
                <Toggle
                    label={t('prefs.show')}
                    hint={t(show ? 'prefs.showOn' : 'prefs.showOff')}
                    checked={show}
                    onChange={setShow}
                />
                {showAgeMode && (
                    <div ref={ageModeRef}>
                        <Choices
                            className="grid grid-cols-2 gap-2"
                            label={t('profile.ageMode')}
                            value={ageDisplay}
                            onChange={setAgeDisplay}
                            options={[
                                { value: 'exact', label: t('ageMode.exact') },
                                { value: 'range', label: t('ageMode.range') },
                            ]}
                        />
                    </div>
                )}
            </section>
        </Sheet>
    );
}
