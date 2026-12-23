//! Anonymous stranger-chat domain.
//!
//! Everything here is ephemeral and in-memory: no profile, chat, or user
//! data is ever persisted server-side. A profile field the user chose to
//! hide is never sent to the server at all, so the server only ever sees
//! [`ShownProfile`] values.

pub mod matching;
pub mod store;

pub use matching::{
    Filters, Gender, JoinRequest, ShownProfile, ValidationError, compatible, validate_join, validate_message,
};
