//! Guest chat API. There are no accounts: a session is an ephemeral,
//! unguessable id plus a secret token returned once at join. Only profile
//! fields the user chose to show are ever sent here; hidden fields stay in
//! the browser.

use std::sync::Arc;

use laravel::http::sse::EventStream;
use laravel::prelude::*;
use serde_json::Value;

use crate::chat::matching::{
    Filters, Gender, JoinRequest, Mode, ShownProfile, StartStyle, ValidationError, validate_join, validate_message,
};
use crate::chat::store::{ChatError, ChatStore, RECONNECT_GRACE, ReportReason};

#[laravel::input]
#[validate(anyone)]
pub struct JoinInput {
    #[validate(required, min_length(16), max_length(64))]
    pub client_id: String,
    pub adult_confirmed: bool,
    #[validate(one_of(["world", "bangladesh"]))]
    pub mode: String,
    #[validate(one_of(["random", "filter"]))]
    pub start_style: String,
    #[validate(one_of(["female", "male", "nonbinary", "other"]))]
    pub shown_gender: Option<String>,
    #[validate(min_value(18), max_value(99))]
    pub shown_age: Option<u8>,
    #[validate(min_value(18), max_value(99))]
    pub shown_age_min: Option<u8>,
    #[validate(min_value(18), max_value(99))]
    pub shown_age_max: Option<u8>,
    #[validate(max_items(5), each(max_length(64)))]
    pub shown_interests: Vec<String>,
    #[validate(one_of(["female", "male", "nonbinary", "other"]))]
    pub filter_gender: Option<String>,
    #[validate(min_value(18), max_value(99))]
    pub age_min: u8,
    #[validate(min_value(18), max_value(99), gte(age_min))]
    pub age_max: u8,
}

#[laravel::input]
#[validate(anyone)]
pub struct PresenceInput {
    #[validate(required, min_length(16), max_length(64))]
    pub client_id: String,
    #[validate(one_of(["world", "bangladesh"]))]
    pub mode: String,
}

#[laravel::input]
#[validate(anyone)]
pub struct SearchInput {
    pub token: String,
    pub adult_confirmed: bool,
    #[validate(one_of(["world", "bangladesh"]))]
    pub mode: String,
    #[validate(one_of(["random", "filter"]))]
    pub start_style: String,
    #[validate(one_of(["female", "male", "nonbinary", "other"]))]
    pub shown_gender: Option<String>,
    #[validate(min_value(18), max_value(99))]
    pub shown_age: Option<u8>,
    #[validate(min_value(18), max_value(99))]
    pub shown_age_min: Option<u8>,
    #[validate(min_value(18), max_value(99))]
    pub shown_age_max: Option<u8>,
    #[validate(max_items(5), each(max_length(64)))]
    pub shown_interests: Vec<String>,
    #[validate(one_of(["female", "male", "nonbinary", "other"]))]
    pub filter_gender: Option<String>,
    #[validate(min_value(18), max_value(99))]
    pub age_min: u8,
    #[validate(min_value(18), max_value(99), gte(age_min))]
    pub age_max: u8,
}

#[laravel::input]
#[validate(anyone)]
pub struct TokenInput {
    pub token: String,
}

#[laravel::input]
#[validate(anyone)]
pub struct MessageInput {
    pub token: String,
    #[validate(required, min_length(1), max_length(1000))]
    pub body: String,
    pub id: Option<u64>,
}

#[laravel::input]
#[validate(anyone)]
pub struct SeenInput {
    pub token: String,
    pub id: u64,
}

#[laravel::input]
#[validate(anyone)]
pub struct ReportInput {
    pub token: String,
    #[validate(one_of(["spam", "harassment", "sexual_content", "underage_concern", "other"]))]
    pub reason: Option<String>,
}

#[laravel::query]
pub struct EventsQuery {
    pub token: String,
}

fn parse_gender(value: &Option<String>) -> Option<Gender> {
    match value.as_deref() {
        Some("female") => Some(Gender::Female),
        Some("male") => Some(Gender::Male),
        Some("nonbinary") => Some(Gender::NonBinary),
        Some("other") => Some(Gender::Other),
        _ => None,
    }
}

/// The shown age arrives as an exact age, an age bucket (both bounds), or
/// neither. A lone bucket bound is a validation error; the exact-vs-bucket
/// conflict and bucket bounds are checked in `validate_join`.
fn shown_profile(
    shown_gender: &Option<String>,
    shown_age: Option<u8>,
    shown_age_min: Option<u8>,
    shown_age_max: Option<u8>,
) -> Result<ShownProfile, ChatError> {
    let age_range = match (shown_age_min, shown_age_max) {
        (Some(bucket_min), Some(bucket_max)) => Some((bucket_min, bucket_max)),
        (None, None) => None,
        _ => return Err(ChatError::Validation(ValidationError::AgeRangeIncomplete)),
    };
    Ok(ShownProfile {
        gender: parse_gender(shown_gender),
        age: shown_age,
        age_range,
    })
}

fn join_request(
    adult_confirmed: bool,
    mode: &str,
    start_style: &str,
    shown: ShownProfile,
    shown_interests: &[String],
    filters: Filters,
) -> Result<JoinRequest, ChatError> {
    // The one_of input validation already rejects unknown values; these
    // parses are the typed boundary and fall back to the safest defaults
    // (World pool, own filters honored) if they ever disagree.
    Ok(validate_join(
        adult_confirmed,
        Mode::parse(mode).unwrap_or(Mode::World),
        StartStyle::parse(start_style).unwrap_or(StartStyle::Filter),
        shown,
        filters,
        shown_interests,
    )?)
}

fn respond(result: Result<Value, ChatError>) -> laravel::Result<Json<Value>> {
    match result {
        Ok(value) => Ok(Json(value)),
        Err(error) => Err(laravel::abort_with(error.status(), error.message())),
    }
}

pub async fn join(store: Inject<ChatStore>, Valid(input): Valid<JoinInput>) -> laravel::Result<Json<Value>> {
    let client = store.client_key(&input.client_id);
    let request = shown_profile(
        &input.shown_gender,
        input.shown_age,
        input.shown_age_min,
        input.shown_age_max,
    )
    .and_then(|shown| {
        join_request(
            input.adult_confirmed,
            &input.mode,
            &input.start_style,
            shown,
            &input.shown_interests,
            Filters {
                gender: parse_gender(&input.filter_gender),
                age_min: input.age_min,
                age_max: input.age_max,
            },
        )
    });
    match request {
        Ok(request) => respond(store.join(request, Some(client))),
        Err(error) => respond(Err(error)),
    }
}

pub async fn search(
    store: Inject<ChatStore>,
    Params(id): Params<String>,
    Valid(input): Valid<SearchInput>,
) -> laravel::Result<Json<Value>> {
    let request = shown_profile(
        &input.shown_gender,
        input.shown_age,
        input.shown_age_min,
        input.shown_age_max,
    )
    .and_then(|shown| {
        join_request(
            input.adult_confirmed,
            &input.mode,
            &input.start_style,
            shown,
            &input.shown_interests,
            Filters {
                gender: parse_gender(&input.filter_gender),
                age_min: input.age_min,
                age_max: input.age_max,
            },
        )
    });
    match request {
        Ok(request) => respond(store.search(&id, &input.token, request)),
        Err(error) => respond(Err(error)),
    }
}

pub async fn poll(
    store: Inject<ChatStore>,
    Params(id): Params<String>,
    Valid(input): Valid<TokenInput>,
) -> laravel::Result<Json<Value>> {
    respond(store.poll(&id, &input.token))
}

pub async fn counts(store: Inject<ChatStore>) -> laravel::Result<Json<Value>> {
    Ok(Json(store.counts()))
}

pub async fn stats(store: Inject<ChatStore>) -> laravel::Result<Json<Value>> {
    let mut stats = store.stats();
    // Moderation figures would tell an abuser whether reports are landing.
    if let Some(public) = stats.as_object_mut() {
        public.remove("reports");
        public.remove("blocked_browsers");
    }
    Ok(Json(stats))
}

pub async fn presence(store: Inject<ChatStore>, Valid(input): Valid<PresenceInput>) -> laravel::Result<Json<Value>> {
    let mode = if input.mode == "bangladesh" {
        Mode::Bangladesh
    } else {
        Mode::World
    };
    Ok(Json(store.presence(store.client_key(&input.client_id), mode)))
}

pub async fn cancel(
    store: Inject<ChatStore>,
    Params(id): Params<String>,
    Valid(input): Valid<TokenInput>,
) -> laravel::Result<Json<Value>> {
    respond(store.cancel_search(&id, &input.token))
}

pub async fn message(
    store: Inject<ChatStore>,
    Params(id): Params<String>,
    Valid(input): Valid<MessageInput>,
) -> laravel::Result<Json<Value>> {
    let body = match validate_message(&input.body) {
        Ok(body) => body,
        Err(error) => return respond(Err(ChatError::from(error))),
    };
    respond(store.message(&id, &input.token, body, input.id))
}

pub async fn seen(
    store: Inject<ChatStore>,
    Params(id): Params<String>,
    Valid(input): Valid<SeenInput>,
) -> laravel::Result<Json<Value>> {
    respond(store.seen(&id, &input.token, input.id))
}

pub async fn typing(
    store: Inject<ChatStore>,
    Params(id): Params<String>,
    Valid(input): Valid<TokenInput>,
) -> laravel::Result<Json<Value>> {
    respond(store.typing(&id, &input.token))
}

pub async fn icebreaker(
    store: Inject<ChatStore>,
    Params(id): Params<String>,
    Valid(input): Valid<TokenInput>,
) -> laravel::Result<Json<Value>> {
    respond(store.icebreaker(&id, &input.token))
}

pub async fn next(
    store: Inject<ChatStore>,
    Params(id): Params<String>,
    Valid(input): Valid<TokenInput>,
) -> laravel::Result<Json<Value>> {
    respond(store.next(&id, &input.token))
}

pub async fn report(
    store: Inject<ChatStore>,
    Params(id): Params<String>,
    Valid(input): Valid<ReportInput>,
) -> laravel::Result<Json<Value>> {
    let reason = match &input.reason {
        None => None,
        Some(value) => match ReportReason::parse(value) {
            Some(reason) => Some(reason),
            None => return respond(Err(ChatError::Validation(ValidationError::InvalidReportReason))),
        },
    };
    respond(store.report(&id, &input.token, reason))
}

pub async fn end(
    store: Inject<ChatStore>,
    Params(id): Params<String>,
    Valid(input): Valid<TokenInput>,
) -> laravel::Result<Json<Value>> {
    respond(store.end(&id, &input.token))
}

pub async fn leave(
    store: Inject<ChatStore>,
    Params(id): Params<String>,
    Valid(input): Valid<TokenInput>,
) -> laravel::Result<Json<Value>> {
    respond(store.leave(&id, &input.token))
}

/// Runs disconnect cleanup when the SSE closure is dropped (client gone).
struct DisconnectGuard {
    store: Arc<ChatStore>,
    session_id: String,
    generation: u64,
}

impl Drop for DisconnectGuard {
    fn drop(&mut self) {
        if !self.store.disconnect(&self.session_id, self.generation) {
            return;
        }
        // Without a runtime (shutdown), the store's sweep ends the chat instead.
        if let Ok(runtime) = tokio::runtime::Handle::try_current() {
            let store = Arc::clone(&self.store);
            let session_id = std::mem::take(&mut self.session_id);
            let generation = self.generation;
            runtime.spawn(async move {
                tokio::time::sleep(RECONNECT_GRACE).await;
                store.expire(&session_id, generation);
            });
        }
    }
}

pub async fn events(Params(id): Params<String>, Query(query): Query<EventsQuery>) -> laravel::Result<EventStream> {
    let store = laravel::resolve::<ChatStore>().await?;
    let (mut receiver, generation, state_event) = match store.subscribe(&id, &query.token) {
        Ok(subscription) => subscription,
        Err(error) => return Err(laravel::abort_with(error.status(), error.message())),
    };
    let guard = DisconnectGuard {
        store: store.into(),
        session_id: id,
        generation,
    };
    Ok(EventStream::channel(async move |sender| {
        let _guard = guard;
        sender.send(Json(state_event)).await?;
        while let Some(event) = receiver.recv().await {
            sender.send(Json(event)).await?;
        }
        Ok(())
    }))
}
