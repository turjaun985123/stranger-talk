//! Pure matching and validation logic, separated from HTTP so it can be
//! unit-tested directly.

use std::collections::HashSet;
use std::fmt;

use serde::{Deserialize, Serialize};

pub const MIN_AGE: u8 = 18;
pub const MAX_AGE: u8 = 99;
pub const MAX_MESSAGE_CHARS: usize = 1000;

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
/// sent to the server, so they are simply absent here.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ShownProfile {
    pub gender: Option<Gender>,
    pub age: Option<u8>,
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

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct JoinRequest {
    pub shown: ShownProfile,
    pub filters: Filters,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ValidationError {
    AdultConfirmationRequired,
    AgeOutOfRange,
    AgeRangeInverted,
    MessageEmpty,
    MessageTooLong,
}

impl fmt::Display for ValidationError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let message = match self {
            ValidationError::AdultConfirmationRequired => "You must confirm you are 18 or older to chat.",
            ValidationError::AgeOutOfRange => "Age must be between 18 and 99.",
            ValidationError::AgeRangeInverted => "The minimum age cannot be greater than the maximum age.",
            ValidationError::MessageEmpty => "Message cannot be empty.",
            ValidationError::MessageTooLong => "Message cannot exceed 1000 characters.",
        };
        f.write_str(message)
    }
}

impl std::error::Error for ValidationError {}

pub fn validate_join(
    adult_confirmed: bool,
    shown: ShownProfile,
    filters: Filters,
) -> Result<JoinRequest, ValidationError> {
    if !adult_confirmed {
        return Err(ValidationError::AdultConfirmationRequired);
    }
    if let Some(age) = shown.age
        && !(MIN_AGE..=MAX_AGE).contains(&age)
    {
        return Err(ValidationError::AgeOutOfRange);
    }
    if !(MIN_AGE..=MAX_AGE).contains(&filters.age_min) || !(MIN_AGE..=MAX_AGE).contains(&filters.age_max) {
        return Err(ValidationError::AgeOutOfRange);
    }
    if filters.age_min > filters.age_max {
        return Err(ValidationError::AgeRangeInverted);
    }
    Ok(JoinRequest { shown, filters })
}

/// Returns the trimmed message, or why it was rejected.
pub fn validate_message(raw: &str) -> Result<String, ValidationError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(ValidationError::MessageEmpty);
    }
    if trimmed.chars().count() > MAX_MESSAGE_CHARS {
        return Err(ValidationError::MessageTooLong);
    }
    Ok(trimmed.to_owned())
}

/// Does `shown` satisfy `filters`? A specific filter never matches a hidden
/// attribute: asking for a gender or a narrower-than-full age range only
/// matches partners who chose to show that attribute.
fn satisfies(shown: &ShownProfile, filters: &Filters) -> bool {
    if let Some(wanted) = filters.gender
        && shown.gender != Some(wanted)
    {
        return false;
    }
    let full_range = filters.age_min <= MIN_AGE && filters.age_max >= MAX_AGE;
    if !full_range {
        match shown.age {
            Some(age) if (filters.age_min..=filters.age_max).contains(&age) => {}
            _ => return false,
        }
    }
    true
}

/// Two people match only when each one's shown attributes satisfy the
/// other's filters.
pub fn compatible(a: &JoinRequest, b: &JoinRequest) -> bool {
    satisfies(&a.shown, &b.filters) && satisfies(&b.shown, &a.filters)
}

/// One person waiting for a partner.
#[derive(Debug, Clone)]
pub struct Waiting {
    pub id: String,
    pub request: JoinRequest,
    /// Monotonic join order; smaller waited longer.
    pub joined_seq: u64,
    /// Session ids this person must not be paired with again (previous
    /// partners after Next / Report, for this browser session).
    pub excluded: HashSet<String>,
}

/// Index of the longest-waiting compatible partner for `newcomer`, if any.
/// Never matches the newcomer with themselves, and honors exclusions in
/// both directions.
pub fn find_match(waiting: &[Waiting], newcomer: &Waiting) -> Option<usize> {
    waiting
        .iter()
        .enumerate()
        .filter(|(_, candidate)| {
            candidate.id != newcomer.id
                && !newcomer.excluded.contains(&candidate.id)
                && !candidate.excluded.contains(&newcomer.id)
                && compatible(&candidate.request, &newcomer.request)
        })
        .min_by_key(|(_, candidate)| candidate.joined_seq)
        .map(|(index, _)| index)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn join(shown: ShownProfile, filters: Filters) -> JoinRequest {
        validate_join(true, shown, filters).expect("valid join")
    }

    fn shown(gender: Option<Gender>, age: Option<u8>) -> ShownProfile {
        ShownProfile { gender, age }
    }

    fn filters(gender: Option<Gender>, age_min: u8, age_max: u8) -> Filters {
        Filters {
            gender,
            age_min,
            age_max,
        }
    }

    fn waiting(id: &str, request: JoinRequest, joined_seq: u64) -> Waiting {
        Waiting {
            id: id.to_owned(),
            request,
            joined_seq,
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
        assert!(validate_join(true, shown(None, Some(18)), Filters::default()).is_ok());
        assert!(validate_join(true, shown(None, Some(99)), Filters::default()).is_ok());
        assert!(validate_join(true, shown(None, None), filters(None, 18, 99)).is_ok());
    }

    #[test]
    fn ages_outside_18_to_99_are_rejected() {
        assert_eq!(
            validate_join(true, shown(None, Some(17)), Filters::default()),
            Err(ValidationError::AgeOutOfRange)
        );
        assert_eq!(
            validate_join(true, shown(None, Some(100)), Filters::default()),
            Err(ValidationError::AgeOutOfRange)
        );
        assert_eq!(
            validate_join(true, shown(None, None), filters(None, 17, 99)),
            Err(ValidationError::AgeOutOfRange)
        );
        assert_eq!(
            validate_join(true, shown(None, None), filters(None, 18, 100)),
            Err(ValidationError::AgeOutOfRange)
        );
    }

    #[test]
    fn inverted_age_range_is_rejected() {
        assert_eq!(
            validate_join(true, shown(None, None), filters(None, 40, 30)),
            Err(ValidationError::AgeRangeInverted)
        );
    }

    #[test]
    fn adult_confirmation_is_required() {
        assert_eq!(
            validate_join(false, shown(None, None), Filters::default()),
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
}
