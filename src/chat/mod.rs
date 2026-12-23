//! Anonymous stranger-chat domain.
//!
//! Everything here is ephemeral and in-memory: no profile, chat, or user
//! data is ever persisted server-side. A profile field the user chose to
//! hide is never sent to the server at all, so the server only ever sees
//! [`ShownProfile`] values. Shared interests are the same: they arrive
//! only when the user opts in, and a partner only ever sees the tags the
//! two sides have in common.

pub mod matching;
pub mod store;

pub use matching::{
    Filters, Gender, INTEREST_FALLBACK, JoinRequest, MAX_INTERESTS, ShownProfile, ValidationError, common_interests,
    compatible, normalize_interests, validate_join, validate_message,
};
pub use store::ReportReason;
