//! Pure matching and validation logic, separated from HTTP so it can be
//! unit-tested directly.

use std::collections::HashSet;
use std::fmt;
use std::time::Duration;

use serde::{Deserialize, Serialize};

pub const MIN_AGE: u8 = 18;
pub const MAX_AGE: u8 = 99;
pub const MAX_MESSAGE_CHARS: usize = 1000;
/// Widest age-display bucket, measured as `max - min`, so a decade bucket
/// like 20-29 fits but 20-30 does not.
pub const MAX_AGE_BUCKET_WIDTH: u8 = 9;
pub const MAX_INTERESTS: usize = 5;
pub const MIN_INTEREST_CHARS: usize = 2;
pub const MAX_INTEREST_CHARS: usize = 24;
/// How long interest preference may hold back an otherwise compatible
/// match. While either side has shared interests and both have waited less
/// than this, a candidate with no common interest is skipped so a
/// common-interest partner can still turn up; once either side has waited
/// this long, the longest-waiting compatible stranger wins regardless.
pub const INTEREST_FALLBACK: Duration = Duration::from_secs(15);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Gender {
    Female,
    Male,
    #[serde(rename = "nonbinary")]
    NonBinary,
    Other,
}

impl Gender {
    pub fn label(self) -> &'static str {
        match self {
            Gender::Female => "Female",
            Gender::Male => "Male",
            Gender::NonBinary => "Non-binary",
            Gender::Other => "Other",
        }
    }
}

/// The part of a profile its owner chose to show. Hidden fields are never
/// sent to the server, so they are simply absent here. Age is shown either
/// exactly (`age`) or as a bucket (`age_range`), never both.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ShownProfile {
    pub gender: Option<Gender>,
    pub age: Option<u8>,
    pub age_range: Option<(u8, u8)>,
}

/// Who someone wants to talk to. `gender: None` means anyone; the age range
/// is always present and defaults to the full adult range.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Filters {
    pub gender: Option<Gender>,
    pub age_min: u8,
    pub age_max: u8,
}

impl Default for Filters {
    fn default() -> Self {
        Self {
            gender: None,
            age_min: MIN_AGE,
            age_max: MAX_AGE,
        }
    }
}

/// Which matching pool someone chose. Self-selected only: the server
/// never infers location, and pools are hard-partitioned — Bangladesh
/// only ever matches Bangladesh, World only ever matches World.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    World,
    Bangladesh,
}

impl Mode {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "world" => Some(Mode::World),
            "bangladesh" => Some(Mode::Bangladesh),
            _ => None,
        }
    }

    pub fn key(self) -> &'static str {
        match self {
            Mode::World => "world",
            Mode::Bangladesh => "bangladesh",
        }
    }
}

/// How someone wants to start. `Random` means no filters of their own;
/// the server empties them even if the client sends some. It never
/// bypasses the partner's filters.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum StartStyle {
    Random,
    Filter,
}

impl StartStyle {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "random" => Some(StartStyle::Random),
            "filter" => Some(StartStyle::Filter),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct JoinRequest {
    pub mode: Mode,
    pub start_style: StartStyle,
    pub shown: ShownProfile,
    pub filters: Filters,
    /// Normalized interest tags the user chose to share. Empty means
    /// sharing is off and interests play no part in matching. Only the
    /// intersection with a partner's tags is ever shown to that partner.
    pub interests: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ValidationError {
    AdultConfirmationRequired,
    AgeOutOfRange,
    AgeRangeInverted,
    AgeDisplayConflict,
    AgeRangeIncomplete,
    AgeBucketTooWide,
    InterestInvalid,
    TooManyInterests,
    InvalidReportReason,
    MessageEmpty,
    MessageTooLong,
}

impl fmt::Display for ValidationError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let message = match self {
            ValidationError::AdultConfirmationRequired => "You must confirm you are 18 or older to chat.",
            ValidationError::AgeOutOfRange => "Age must be between 18 and 99.",
            ValidationError::AgeRangeInverted => "The minimum age cannot be greater than the maximum age.",
            ValidationError::AgeDisplayConflict => "Show either your exact age or an age range, not both.",
            ValidationError::AgeRangeIncomplete => "An age range needs both a minimum and a maximum.",
            ValidationError::AgeBucketTooWide => "Age range is too wide; keep it within a decade, like 20-29.",
            ValidationError::InterestInvalid => {
                "Interests must be 2-24 characters using letters, numbers, spaces, or hyphens."
            }
            ValidationError::TooManyInterests => "You can share at most 5 interests.",
            ValidationError::InvalidReportReason => "Choose a valid report reason.",
            ValidationError::MessageEmpty => "Message cannot be empty.",
            ValidationError::MessageTooLong => "Message cannot exceed 1000 characters.",
        };
        f.write_str(message)
    }
}

impl std::error::Error for ValidationError {}

pub fn validate_join(
    adult_confirmed: bool,
    mode: Mode,
    start_style: StartStyle,
    shown: ShownProfile,
    filters: Filters,
    interests: &[String],
) -> Result<JoinRequest, ValidationError> {
    if !adult_confirmed {
        return Err(ValidationError::AdultConfirmationRequired);
    }
    if shown.age.is_some() && shown.age_range.is_some() {
        return Err(ValidationError::AgeDisplayConflict);
    }
    if let Some(age) = shown.age
        && !(MIN_AGE..=MAX_AGE).contains(&age)
    {
        return Err(ValidationError::AgeOutOfRange);
    }
    if let Some((bucket_min, bucket_max)) = shown.age_range {
        if !(MIN_AGE..=MAX_AGE).contains(&bucket_min) || !(MIN_AGE..=MAX_AGE).contains(&bucket_max) {
            return Err(ValidationError::AgeOutOfRange);
        }
        if bucket_min > bucket_max {
            return Err(ValidationError::AgeRangeInverted);
        }
        if bucket_max - bucket_min > MAX_AGE_BUCKET_WIDTH {
            return Err(ValidationError::AgeBucketTooWide);
        }
    }
    if start_style == StartStyle::Random {
        // Random means no filters of your own. Enforced here, server-side:
        // whatever filters or interests the client sent are emptied, not
        // validated or honored. The partner's filters still apply through
        // `compatible`.
        return Ok(JoinRequest {
            mode,
            start_style,
            shown,
            filters: Filters::default(),
            interests: Vec::new(),
        });
    }
    if !(MIN_AGE..=MAX_AGE).contains(&filters.age_min) || !(MIN_AGE..=MAX_AGE).contains(&filters.age_max) {
        return Err(ValidationError::AgeOutOfRange);
    }
    if filters.age_min > filters.age_max {
        return Err(ValidationError::AgeRangeInverted);
    }
    Ok(JoinRequest {
        mode,
        start_style,
        shown,
        filters,
        interests: normalize_interests(interests)?,
    })
}

/// Normalize shared interest tags: trim, strip one leading `#`, collapse
/// internal whitespace, lowercase, and dedupe (first occurrence wins).
/// Each tag must be 2-24 characters of letters, numbers, spaces, or
/// hyphens after normalization, and at most [`MAX_INTERESTS`] may remain.
pub fn normalize_interests(raw: &[String]) -> Result<Vec<String>, ValidationError> {
    let mut normalized: Vec<String> = Vec::new();
    for item in raw {
        let tag = normalize_interest(item)?;
        if !normalized.contains(&tag) {
            normalized.push(tag);
        }
    }
    if normalized.len() > MAX_INTERESTS {
        return Err(ValidationError::TooManyInterests);
    }
    Ok(normalized)
}

fn normalize_interest(raw: &str) -> Result<String, ValidationError> {
    let trimmed = raw.trim();
    let without_hash = trimmed.strip_prefix('#').unwrap_or(trimmed);
    let tag = without_hash
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase();
    let length = tag.chars().count();
    let allowed = tag.chars().all(|character| {
        // The virama and other Bangla marks are not "alphanumeric", nor are the joiners.
        character.is_alphanumeric()
            || matches!(character, ' ' | '-' | '\u{0980}'..='\u{09FF}' | '\u{200C}' | '\u{200D}')
    });
    if !(MIN_INTEREST_CHARS..=MAX_INTEREST_CHARS).contains(&length) || !allowed {
        return Err(ValidationError::InterestInvalid);
    }
    Ok(tag)
}

/// Tags both sides shared, in `a`'s order. This intersection is the only
/// interest data a partner ever sees.
pub fn common_interests(a: &[String], b: &[String]) -> Vec<String> {
    a.iter().filter(|tag| b.contains(tag)).cloned().collect()
}

/// Returns the trimmed message, or why it was rejected.
pub fn validate_message(raw: &str) -> Result<String, ValidationError> {
    let cleaned = clean_message(raw);
    let trimmed = cleaned.trim();
    let invisible = |c: char| c.is_whitespace() || matches!(c, '\u{200B}'..='\u{200F}' | '\u{2060}' | '\u{FEFF}');
    if trimmed.chars().all(invisible) {
        return Err(ValidationError::MessageEmpty);
    }
    if trimmed.chars().count() > MAX_MESSAGE_CHARS {
        return Err(ValidationError::MessageTooLong);
    }
    Ok(trimmed.to_owned())
}

/// Drops control and text-direction override characters, collapses blank
/// lines, and folds anything past 20 lines into the last one.
fn clean_message(raw: &str) -> String {
    let safe: String = raw
        .chars()
        .map(|c| if c == '\t' { ' ' } else { c })
        .filter(|&c| c == '\n' || !(c.is_control() || matches!(c, '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}')))
        .collect();
    let mut marks = 0;
    let safe: String = safe
        .chars()
        .filter(|c| {
            marks = if matches!(c, '\u{0300}'..='\u{036F}') {
                marks + 1
            } else {
                0
            };
            marks <= 3
        })
        .collect();
    let mut lines: Vec<&str> = Vec::new();
    for line in safe.lines() {
        if !(line.trim().is_empty() && lines.last().is_some_and(|last| last.trim().is_empty())) {
            lines.push(line);
        }
    }
    let rest = lines.split_off(lines.len().min(19));
    if !rest.is_empty() {
        return format!("{}\n{}", lines.join("\n"), rest.join(" "));
    }
    lines.join("\n")
}

/// Does `shown` satisfy `filters`? A specific filter never matches a hidden
/// attribute: asking for a gender or a narrower-than-full age range only
/// matches partners who chose to show that attribute. An age bucket only
/// satisfies a narrower filter when the whole bucket lies inside it,
/// because the exact age was never sent.
fn satisfies(shown: &ShownProfile, filters: &Filters) -> bool {
    if let Some(wanted) = filters.gender
        && shown.gender != Some(wanted)
    {
        return false;
    }
    let full_range = filters.age_min <= MIN_AGE && filters.age_max >= MAX_AGE;
    if !full_range {
        let age_ok = match (shown.age, shown.age_range) {
            (Some(age), _) => (filters.age_min..=filters.age_max).contains(&age),
            (None, Some((bucket_min, bucket_max))) => filters.age_min <= bucket_min && bucket_max <= filters.age_max,
            (None, None) => false,
        };
        if !age_ok {
            return false;
        }
    }
    true
}

/// Two people match only inside the same mode pool, and only when each
/// one's shown attributes satisfy the other's filters.
pub fn compatible(a: &JoinRequest, b: &JoinRequest) -> bool {
    a.mode == b.mode && satisfies(&a.shown, &b.filters) && satisfies(&b.shown, &a.filters)
}

/// One person waiting for a partner.
#[derive(Debug, Clone)]
pub struct Waiting {
    pub id: String,
    pub request: JoinRequest,
    /// Monotonic join order; smaller waited longer.
    pub joined_seq: u64,
    /// How long this person has been searching in the current search.
    pub waited: Duration,
    /// Session ids this person must not be paired with again (previous
    /// partners after Next / Report, for this browser session).
    pub excluded: HashSet<String>,
}

fn shares_interest(a: &JoinRequest, b: &JoinRequest) -> bool {
    a.interests.iter().any(|tag| b.interests.contains(tag))
}

/// A no-common-interest pairing is held back while either side shared
/// interests and both sides are still inside the fallback window.
fn held_for_interests(candidate: &Waiting, newcomer: &Waiting) -> bool {
    let either_shared = !candidate.request.interests.is_empty() || !newcomer.request.interests.is_empty();
    either_shared && candidate.waited < INTEREST_FALLBACK && newcomer.waited < INTEREST_FALLBACK
}

/// Index of the partner for `newcomer`, if any. Never matches the newcomer
/// with themselves, and honors exclusions in both directions. Among
/// mutually compatible candidates, the longest-waiting one sharing an
/// interest wins; failing that, the longest-waiting compatible candidate
/// wins unless the pairing is held back for interests (see
/// [`INTEREST_FALLBACK`]).
pub fn find_match(waiting: &[Waiting], newcomer: &Waiting) -> Option<usize> {
    let candidates: Vec<(usize, &Waiting)> = waiting
        .iter()
        .enumerate()
        .filter(|(_, candidate)| {
            candidate.id != newcomer.id
                && !newcomer.excluded.contains(&candidate.id)
                && !candidate.excluded.contains(&newcomer.id)
                && compatible(&candidate.request, &newcomer.request)
        })
        .collect();
    if let Some((index, _)) = candidates
        .iter()
        .filter(|(_, candidate)| shares_interest(&candidate.request, &newcomer.request))
        .min_by_key(|(_, candidate)| candidate.joined_seq)
    {
        return Some(*index);
    }
    candidates
        .iter()
        .filter(|(_, candidate)| !held_for_interests(candidate, newcomer))
        .min_by_key(|(_, candidate)| candidate.joined_seq)
        .map(|(index, _)| *index)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn join(shown: ShownProfile, filters: Filters) -> JoinRequest {
        validate_join(true, Mode::World, StartStyle::Filter, shown, filters, &[]).expect("valid join")
    }

    #[test]
    fn bangla_interests_with_conjuncts_are_accepted() {
        let raw = vec!["ক্রিকেট".to_owned(), "বই পড়া".to_owned()];
        assert_eq!(normalize_interests(&raw), Ok(raw.clone()));
    }

    fn join_with_interests(interests: &[&str]) -> JoinRequest {
        let raw: Vec<String> = interests.iter().map(|tag| (*tag).to_owned()).collect();
        validate_join(
            true,
            Mode::World,
            StartStyle::Filter,
            ShownProfile::default(),
            Filters::default(),
            &raw,
        )
        .expect("valid join")
    }

    fn shown(gender: Option<Gender>, age: Option<u8>) -> ShownProfile {
        ShownProfile {
            gender,
            age,
            age_range: None,
        }
    }

    fn shown_bucket(bucket_min: u8, bucket_max: u8) -> ShownProfile {
        ShownProfile {
            gender: None,
            age: None,
            age_range: Some((bucket_min, bucket_max)),
        }
    }

    fn filters(gender: Option<Gender>, age_min: u8, age_max: u8) -> Filters {
        Filters {
            gender,
            age_min,
            age_max,
        }
    }

    fn waiting(id: &str, request: JoinRequest, joined_seq: u64) -> Waiting {
        waiting_waited(id, request, joined_seq, Duration::ZERO)
    }

    fn waiting_waited(id: &str, request: JoinRequest, joined_seq: u64, waited: Duration) -> Waiting {
        Waiting {
            id: id.to_owned(),
            request,
            joined_seq,
            waited,
            excluded: HashSet::new(),
        }
    }

    #[test]
    fn mutual_filters_pass_when_both_sides_match() {
        let a = join(
            shown(Some(Gender::Female), Some(25)),
            filters(Some(Gender::Male), 20, 30),
        );
        let b = join(
            shown(Some(Gender::Male), Some(28)),
            filters(Some(Gender::Female), 18, 40),
        );
        assert!(compatible(&a, &b));
    }

    #[test]
    fn mutual_filters_fail_when_one_side_rejects() {
        // A wants a man aged 20-30; B is 45, so B fails A's filter even
        // though A satisfies B's.
        let a = join(
            shown(Some(Gender::Female), Some(25)),
            filters(Some(Gender::Male), 20, 30),
        );
        let b = join(
            shown(Some(Gender::Male), Some(45)),
            filters(Some(Gender::Female), 18, 99),
        );
        assert!(!compatible(&a, &b));
    }

    #[test]
    fn anyone_and_full_range_match_a_fully_hidden_profile() {
        let a = join(shown(None, None), Filters::default());
        let b = join(shown(None, None), Filters::default());
        assert!(compatible(&a, &b));
    }

    #[test]
    fn specific_gender_filter_never_matches_hidden_gender() {
        let a = join(shown(None, Some(30)), filters(Some(Gender::Female), 18, 99));
        let b = join(shown(None, Some(30)), Filters::default());
        assert!(!compatible(&a, &b));
    }

    #[test]
    fn narrower_age_range_never_matches_hidden_age() {
        let a = join(shown(None, None), filters(None, 18, 30));
        let b = join(shown(None, None), Filters::default());
        assert!(!compatible(&a, &b));
    }

    #[test]
    fn age_boundaries_18_and_99_are_accepted() {
        assert!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                shown(None, Some(18)),
                Filters::default(),
                &[]
            )
            .is_ok()
        );
        assert!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                shown(None, Some(99)),
                Filters::default(),
                &[]
            )
            .is_ok()
        );
        assert!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                shown(None, None),
                filters(None, 18, 99),
                &[]
            )
            .is_ok()
        );
    }

    #[test]
    fn ages_outside_18_to_99_are_rejected() {
        assert_eq!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                shown(None, Some(17)),
                Filters::default(),
                &[]
            ),
            Err(ValidationError::AgeOutOfRange)
        );
        assert_eq!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                shown(None, Some(100)),
                Filters::default(),
                &[]
            ),
            Err(ValidationError::AgeOutOfRange)
        );
        assert_eq!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                shown(None, None),
                filters(None, 17, 99),
                &[]
            ),
            Err(ValidationError::AgeOutOfRange)
        );
        assert_eq!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                shown(None, None),
                filters(None, 18, 100),
                &[]
            ),
            Err(ValidationError::AgeOutOfRange)
        );
    }

    #[test]
    fn inverted_age_range_is_rejected() {
        assert_eq!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                shown(None, None),
                filters(None, 40, 30),
                &[]
            ),
            Err(ValidationError::AgeRangeInverted)
        );
    }

    #[test]
    fn adult_confirmation_is_required() {
        assert_eq!(
            validate_join(
                false,
                Mode::World,
                StartStyle::Filter,
                shown(None, None),
                Filters::default(),
                &[]
            ),
            Err(ValidationError::AdultConfirmationRequired)
        );
    }

    #[test]
    fn longest_waiting_compatible_partner_wins() {
        let queue = vec![
            waiting("newer", join(shown(None, None), Filters::default()), 7),
            waiting("older", join(shown(None, None), Filters::default()), 3),
            waiting("newest", join(shown(None, None), Filters::default()), 9),
        ];
        let newcomer = waiting("me", join(shown(None, None), Filters::default()), 10);
        assert_eq!(find_match(&queue, &newcomer), Some(1));
    }

    #[test]
    fn incompatible_longest_waiter_is_skipped() {
        let queue = vec![
            waiting(
                "older",
                join(shown(Some(Gender::Male), Some(50)), filters(Some(Gender::Male), 18, 99)),
                1,
            ),
            waiting("younger", join(shown(None, None), Filters::default()), 2),
        ];
        let newcomer = waiting("me", join(shown(Some(Gender::Female), Some(25)), Filters::default()), 3);
        assert_eq!(find_match(&queue, &newcomer), Some(1));
    }

    #[test]
    fn previous_partner_is_excluded_in_both_directions() {
        let mut queue = vec![waiting("previous", join(shown(None, None), Filters::default()), 1)];
        let mut newcomer = waiting("me", join(shown(None, None), Filters::default()), 2);
        newcomer.excluded.insert("previous".to_owned());
        assert_eq!(find_match(&queue, &newcomer), None);

        // And when the waiter excluded the newcomer instead.
        newcomer.excluded.clear();
        queue[0].excluded.insert("me".to_owned());
        assert_eq!(find_match(&queue, &newcomer), None);
    }

    #[test]
    fn never_matches_self() {
        let queue = vec![waiting("me", join(shown(None, None), Filters::default()), 1)];
        let newcomer = waiting("me", join(shown(None, None), Filters::default()), 2);
        assert_eq!(find_match(&queue, &newcomer), None);
    }

    #[test]
    fn message_validation_trims_and_bounds_length() {
        assert_eq!(validate_message("  hello  ").unwrap(), "hello");
        assert_eq!(validate_message("   "), Err(ValidationError::MessageEmpty));
        assert!(validate_message(&"a".repeat(1000)).is_ok());
        assert_eq!(
            validate_message(&"a".repeat(1001)),
            Err(ValidationError::MessageTooLong)
        );
    }

    #[test]
    fn age_bucket_must_lie_wholly_inside_a_narrower_filter() {
        let bucket = join(shown_bucket(25, 34), Filters::default());
        // Filter fully covering the bucket, and one exactly equal to it.
        assert!(compatible(&bucket, &join(shown(None, None), filters(None, 20, 40))));
        assert!(compatible(&bucket, &join(shown(None, None), filters(None, 25, 34))));
        // Bucket pokes out on either side: no match, the exact age inside
        // the bucket is unknown.
        assert!(!compatible(&bucket, &join(shown(None, None), filters(None, 30, 40))));
        assert!(!compatible(&bucket, &join(shown(None, None), filters(None, 20, 30))));
        // The full range matches any bucket.
        assert!(compatible(&bucket, &join(shown(None, None), Filters::default())));
    }

    #[test]
    fn exact_age_and_age_bucket_together_are_rejected() {
        let both = ShownProfile {
            gender: None,
            age: Some(30),
            age_range: Some((25, 34)),
        };
        assert_eq!(
            validate_join(true, Mode::World, StartStyle::Filter, both, Filters::default(), &[]),
            Err(ValidationError::AgeDisplayConflict)
        );
    }

    #[test]
    fn age_bucket_bounds_and_width_are_validated() {
        assert!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                shown_bucket(20, 29),
                Filters::default(),
                &[]
            )
            .is_ok()
        );
        assert_eq!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                shown_bucket(17, 25),
                Filters::default(),
                &[]
            ),
            Err(ValidationError::AgeOutOfRange)
        );
        assert_eq!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                shown_bucket(90, 100),
                Filters::default(),
                &[]
            ),
            Err(ValidationError::AgeOutOfRange)
        );
        assert_eq!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                shown_bucket(34, 25),
                Filters::default(),
                &[]
            ),
            Err(ValidationError::AgeRangeInverted)
        );
        assert_eq!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                shown_bucket(20, 30),
                Filters::default(),
                &[]
            ),
            Err(ValidationError::AgeBucketTooWide)
        );
    }

    #[test]
    fn interests_are_normalized_and_deduped() {
        let request = join_with_interests(&["  #Music ", "music", "MUSIC", "#lo-fi   beats", "lo-fi beats"]);
        assert_eq!(request.interests, vec!["music".to_owned(), "lo-fi beats".to_owned()]);
    }

    #[test]
    fn interest_caps_and_invalid_characters_are_rejected() {
        let six: Vec<String> = ["aa", "bb", "cc", "dd", "ee", "ff"]
            .iter()
            .map(|tag| (*tag).to_owned())
            .collect();
        assert_eq!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                ShownProfile::default(),
                Filters::default(),
                &six
            ),
            Err(ValidationError::TooManyInterests)
        );
        let invalid_tags: Vec<String> = ["a", "#a", "", "hello!", "a@b", "music🎵"]
            .iter()
            .map(|tag| (*tag).to_owned())
            .chain(std::iter::once("a".repeat(25)))
            .collect();
        for invalid in &invalid_tags {
            assert_eq!(
                validate_join(
                    true,
                    Mode::World,
                    StartStyle::Filter,
                    ShownProfile::default(),
                    Filters::default(),
                    std::slice::from_ref(invalid)
                ),
                Err(ValidationError::InterestInvalid),
                "tag {invalid:?} should be rejected"
            );
        }
        // Boundary lengths and the full allowance are accepted.
        let five: Vec<String> = ["ab", "cd", "ef", "gh"]
            .iter()
            .map(|tag| (*tag).to_owned())
            .chain(std::iter::once("a".repeat(24)))
            .collect();
        assert!(
            validate_join(
                true,
                Mode::World,
                StartStyle::Filter,
                ShownProfile::default(),
                Filters::default(),
                &five
            )
            .is_ok()
        );
    }

    #[test]
    fn common_interest_beats_a_longer_wait_without_one() {
        let queue = vec![
            waiting_waited("older", join_with_interests(&["chess"]), 1, Duration::from_secs(60)),
            waiting("common", join_with_interests(&["music", "art"]), 2),
        ];
        let newcomer = waiting("me", join_with_interests(&["music"]), 3);
        assert_eq!(find_match(&queue, &newcomer), Some(1));
    }

    #[test]
    fn no_common_interest_is_held_back_inside_the_fallback_window() {
        let queue = vec![waiting_waited(
            "waiting",
            join_with_interests(&["chess"]),
            1,
            Duration::from_secs(14),
        )];
        let newcomer = waiting_waited("me", join_with_interests(&["music"]), 2, Duration::from_secs(14));
        assert_eq!(find_match(&queue, &newcomer), None);

        // Sharing on only one side still holds the pairing back.
        let newcomer = waiting("me", join_with_interests(&[]), 2);
        assert_eq!(find_match(&queue, &newcomer), None);
    }

    #[test]
    fn fallback_matches_once_either_side_has_waited_long_enough() {
        // The waiting candidate reached the fallback window.
        let queue = vec![waiting_waited(
            "waiting",
            join_with_interests(&["chess"]),
            1,
            INTEREST_FALLBACK,
        )];
        let newcomer = waiting("me", join_with_interests(&["music"]), 2);
        assert_eq!(find_match(&queue, &newcomer), Some(0));

        // The newcomer (re-attempting via poll) reached it instead.
        let queue = vec![waiting("waiting", join_with_interests(&["chess"]), 1)];
        let newcomer = waiting_waited("me", join_with_interests(&["music"]), 2, Duration::from_secs(20));
        assert_eq!(find_match(&queue, &newcomer), Some(0));
    }

    #[test]
    fn sharing_off_on_both_sides_matches_immediately() {
        let queue = vec![waiting("waiting", join_with_interests(&[]), 1)];
        let newcomer = waiting("me", join_with_interests(&[]), 2);
        assert_eq!(find_match(&queue, &newcomer), Some(0));
    }

    #[test]
    fn mode_and_start_style_parse_only_known_values() {
        assert_eq!(Mode::parse("world"), Some(Mode::World));
        assert_eq!(Mode::parse("bangladesh"), Some(Mode::Bangladesh));
        assert_eq!(Mode::parse("mars"), None);
        assert_eq!(Mode::parse(""), None);
        assert_eq!(StartStyle::parse("random"), Some(StartStyle::Random));
        assert_eq!(StartStyle::parse("filter"), Some(StartStyle::Filter));
        assert_eq!(StartStyle::parse("anything"), None);
    }

    #[test]
    fn bangladesh_never_matches_world_even_when_filters_fit() {
        let bd = validate_join(
            true,
            Mode::Bangladesh,
            StartStyle::Filter,
            shown(Some(Gender::Female), Some(25)),
            Filters::default(),
            &[],
        )
        .unwrap();
        let world = join(shown(Some(Gender::Male), Some(28)), Filters::default());
        assert!(!compatible(&bd, &world));
        assert!(!compatible(&world, &bd));

        // The queue search respects the partition too, and the same-mode
        // candidate behind the cross-mode one is the one who matches.
        let bd_partner = validate_join(
            true,
            Mode::Bangladesh,
            StartStyle::Filter,
            shown(Some(Gender::Male), Some(28)),
            Filters::default(),
            &[],
        )
        .unwrap();
        let queue = vec![waiting("world", world, 1), waiting("bd", bd_partner, 2)];
        let newcomer = waiting("me", bd, 3);
        assert_eq!(find_match(&queue, &newcomer), Some(1));
    }

    #[test]
    fn random_empties_own_filters_and_interests_server_side() {
        // Even an inverted age range and invalid interests are ignored in
        // random mode: the server empties them instead of honoring them.
        let request = validate_join(
            true,
            Mode::World,
            StartStyle::Random,
            shown(Some(Gender::Female), Some(25)),
            filters(Some(Gender::Female), 40, 30),
            &["not a valid tag!".to_owned()],
        )
        .unwrap();
        assert_eq!(request.filters, Filters::default());
        assert!(request.interests.is_empty());

        // So a man matches her even though the client sent a female filter.
        let partner = join(shown(Some(Gender::Male), Some(28)), Filters::default());
        assert!(compatible(&request, &partner));
    }

    #[test]
    fn random_still_respects_the_partners_filters() {
        // She chose Random and shows nothing (private/skipped profile);
        // he filters for a shown female profile, so they must not match.
        let random_hidden = validate_join(
            true,
            Mode::World,
            StartStyle::Random,
            shown(None, None),
            Filters::default(),
            &[],
        )
        .unwrap();
        let filtering = join(
            shown(Some(Gender::Male), Some(28)),
            filters(Some(Gender::Female), 18, 99),
        );
        assert!(!compatible(&random_hidden, &filtering));

        // A public profile that fits his filter does match.
        let random_public = validate_join(
            true,
            Mode::World,
            StartStyle::Random,
            shown(Some(Gender::Female), Some(25)),
            Filters::default(),
            &[],
        )
        .unwrap();
        assert!(compatible(&random_public, &filtering));
    }

    #[test]
    fn messages_are_cleaned() {
        assert!(validate_message("\u{200B}\u{FEFF}").is_err());
        assert_eq!(
            validate_message(&format!("a{}", "\u{0301}".repeat(9)))
                .unwrap()
                .chars()
                .count(),
            4
        );
        assert_eq!(validate_message("a\u{202E}b\u{7}\n\n\n\nc").unwrap(), "ab\n\nc");
        assert_eq!(validate_message(&"x\n".repeat(40)).unwrap().lines().count(), 20);
    }
}
