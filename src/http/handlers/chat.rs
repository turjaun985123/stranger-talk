//! Guest chat API. There are no accounts: a session is an ephemeral,
//! unguessable id plus a secret token returned once at join. Only profile
//! fields the user chose to show are ever sent here; hidden fields stay in
//! the browser.

use std::sync::Arc;

use laravel::http::sse::EventStream;
use laravel::prelude::*;
use serde_json::Value;

use crate::chat::matching::{Filters, Gender, JoinRequest, ShownProfile, validate_join, validate_message};
use crate::chat::store::{ChatError, ChatStore};

#[laravel::input]
#[validate(anyone)]
pub struct JoinInput {
    pub adult_confirmed: bool,
    #[validate(one_of(["female", "male", "nonbinary", "other"]))]
    pub shown_gender: Option<String>,
    #[validate(min_value(18), max_value(99))]
    pub shown_age: Option<u8>,
    #[validate(one_of(["female", "male", "nonbinary", "other"]))]
    pub filter_gender: Option<String>,
    #[validate(min_value(18), max_value(99))]
    pub age_min: u8,
    #[validate(min_value(18), max_value(99), gte(age_min))]
    pub age_max: u8,
}

#[laravel::input]
#[validate(anyone)]
pub struct SearchInput {
    pub token: String,
    pub adult_confirmed: bool,
    #[validate(one_of(["female", "male", "nonbinary", "other"]))]
    pub shown_gender: Option<String>,
    #[validate(min_value(18), max_value(99))]
    pub shown_age: Option<u8>,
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

fn join_request(
    adult_confirmed: bool,
    shown_gender: &Option<String>,
    shown_age: Option<u8>,
    filter_gender: &Option<String>,
    age_min: u8,
    age_max: u8,
) -> Result<JoinRequest, ChatError> {
    Ok(validate_join(
        adult_confirmed,
        ShownProfile {
            gender: parse_gender(shown_gender),
            age: shown_age,
        },
        Filters {
            gender: parse_gender(filter_gender),
            age_min,
            age_max,
        },
    )?)
}

fn respond(result: Result<Value, ChatError>) -> laravel::Result<Json<Value>> {
    match result {
        Ok(value) => Ok(Json(value)),
        Err(error) => Err(laravel::abort_with(error.status(), error.message())),
    }
}

pub async fn join(store: Inject<ChatStore>, Valid(input): Valid<JoinInput>) -> laravel::Result<Json<Value>> {
    let request = match join_request(
        input.adult_confirmed,
        &input.shown_gender,
        input.shown_age,
        &input.filter_gender,
        input.age_min,
        input.age_max,
    ) {
        Ok(request) => request,
        Err(error) => return respond(Err(error)),
    };
    Ok(Json(store.join(request)))
}

pub async fn search(
    store: Inject<ChatStore>,
    Params(id): Params<String>,
    Valid(input): Valid<SearchInput>,
) -> laravel::Result<Json<Value>> {
    let request = match join_request(
        input.adult_confirmed,
        &input.shown_gender,
        input.shown_age,
        &input.filter_gender,
        input.age_min,
        input.age_max,
    ) {
        Ok(request) => request,
        Err(error) => return respond(Err(error)),
    };
    respond(store.search(&id, &input.token, request))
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
    respond(store.message(&id, &input.token, body))
}

pub async fn typing(
    store: Inject<ChatStore>,
    Params(id): Params<String>,
    Valid(input): Valid<TokenInput>,
) -> laravel::Result<Json<Value>> {
    respond(store.typing(&id, &input.token))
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
    Valid(input): Valid<TokenInput>,
) -> laravel::Result<Json<Value>> {
    respond(store.report(&id, &input.token))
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
        self.store.disconnect(&self.session_id, self.generation);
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
