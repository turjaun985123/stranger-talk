//! Ephemeral in-memory chat state. Nothing here is persisted: sessions,
//! rooms, and messages live only for the life of the process, and a restart
//! forgets every conversation. Reports are counted, never stored with
//! content or profile data.

use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use tokio::sync::mpsc;

use super::matching::{JoinRequest, ShownProfile, ValidationError, Waiting, find_match};

const SESSION_IDLE_TTL: Duration = Duration::from_secs(10 * 60);
const SEARCH_TTL: Duration = Duration::from_secs(10 * 60);
const MESSAGE_LIMIT: usize = 30;
const MESSAGE_WINDOW: Duration = Duration::from_secs(60);
const TYPING_INTERVAL: Duration = Duration::from_millis(1500);

#[derive(Debug)]
pub enum ChatError {
    Unauthorized,
    Conflict(&'static str),
    TooManyRequests,
    Validation(ValidationError),
}

impl ChatError {
    pub fn status(&self) -> u16 {
        match self {
            ChatError::Unauthorized => 401,
            ChatError::Conflict(_) => 409,
            ChatError::TooManyRequests => 429,
            ChatError::Validation(_) => 422,
        }
    }

    pub fn message(&self) -> String {
        match self {
            ChatError::Unauthorized => "Unknown or expired chat session.".to_owned(),
            ChatError::Conflict(message) => (*message).to_owned(),
            ChatError::TooManyRequests => "Too many messages. Slow down a little.".to_owned(),
            ChatError::Validation(error) => error.to_string(),
        }
    }
}

impl From<ValidationError> for ChatError {
    fn from(error: ValidationError) -> Self {
        ChatError::Validation(error)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum State {
    Idle,
    Searching,
    Matched { partner_id: String },
}

struct Session {
    token: String,
    state: State,
    request: Option<JoinRequest>,
    excluded: HashSet<String>,
    joined_seq: u64,
    searching_since: Option<Instant>,
    last_seen: Instant,
    connected: bool,
    connection_generation: u64,
    events: Option<mpsc::UnboundedSender<Value>>,
    message_times: VecDeque<Instant>,
    last_typing: Option<Instant>,
}

impl Session {
    fn shown(&self) -> ShownProfile {
        self.request.map(|request| request.shown).unwrap_or_default()
    }

    fn send(&self, event: Value) {
        if let Some(events) = &self.events {
            let _ = events.send(event);
        }
    }
}

#[derive(Default)]
struct Inner {
    sessions: HashMap<String, Session>,
    next_seq: u64,
    report_count: u64,
}

pub struct ChatStore {
    inner: Mutex<Inner>,
}

impl Default for ChatStore {
    fn default() -> Self {
        Self::new()
    }
}

impl ChatStore {
    pub fn new() -> Self {
        Self {
            inner: Mutex::new(Inner::default()),
        }
    }

    /// Create a session and immediately search for a partner.
    pub fn join(&self, request: JoinRequest) -> Value {
        let mut inner = self.lock();
        sweep(&mut inner);
        inner.next_seq += 1;
        let joined_seq = inner.next_seq;
        let id = uuid::Uuid::new_v4().simple().to_string();
        let token = uuid::Uuid::new_v4().simple().to_string();
        inner.sessions.insert(
            id.clone(),
            Session {
                token: token.clone(),
                state: State::Idle,
                request: Some(request),
                excluded: HashSet::new(),
                joined_seq,
                searching_since: None,
                last_seen: Instant::now(),
                connected: false,
                connection_generation: 0,
                events: None,
                message_times: VecDeque::new(),
                last_typing: None,
            },
        );
        let outcome = start_search(&mut inner, &id);
        json!({
            "session_id": id,
            "token": token,
            "state": outcome.state,
            "partner": outcome.partner,
        })
    }

    /// Search again from idle (after End / Report / partner left), with the
    /// profile and filters the user currently has chosen. Exclusions from
    /// earlier partners in this session are kept.
    pub fn search(&self, id: &str, token: &str, request: JoinRequest) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        sweep(&mut inner);
        let session = authorize(&mut inner, id, token)?;
        if session.state != State::Idle {
            return Err(ChatError::Conflict("Already searching or chatting."));
        }
        session.request = Some(request);
        let outcome = start_search(&mut inner, id);
        Ok(json!({ "state": outcome.state, "partner": outcome.partner }))
    }

    pub fn cancel_search(&self, id: &str, token: &str) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        let session = authorize(&mut inner, id, token)?;
        if session.state == State::Searching {
            session.state = State::Idle;
            session.searching_since = None;
        }
        Ok(json!({ "state": "idle" }))
    }

    pub fn message(&self, id: &str, token: &str, body: String) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        let partner_id = {
            let session = authorize(&mut inner, id, token)?;
            let State::Matched { partner_id } = &session.state else {
                return Err(ChatError::Conflict("You are not in a chat."));
            };
            let partner_id = partner_id.clone();
            let now = Instant::now();
            while session
                .message_times
                .front()
                .is_some_and(|sent| now.duration_since(*sent) > MESSAGE_WINDOW)
            {
                session.message_times.pop_front();
            }
            if session.message_times.len() >= MESSAGE_LIMIT {
                return Err(ChatError::TooManyRequests);
            }
            session.message_times.push_back(now);
            partner_id
        };
        if let Some(partner) = inner.sessions.get(&partner_id) {
            partner.send(json!({ "type": "message", "body": body }));
        }
        Ok(json!({ "state": "matched" }))
    }

    pub fn typing(&self, id: &str, token: &str) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        let partner_id = {
            let session = authorize(&mut inner, id, token)?;
            let State::Matched { partner_id } = &session.state else {
                return Ok(json!({ "state": "idle" }));
            };
            let now = Instant::now();
            if session
                .last_typing
                .is_some_and(|last| now.duration_since(last) < TYPING_INTERVAL)
            {
                return Ok(json!({ "state": "matched" }));
            }
            session.last_typing = Some(now);
            partner_id.clone()
        };
        if let Some(partner) = inner.sessions.get(&partner_id) {
            partner.send(json!({ "type": "typing" }));
        }
        Ok(json!({ "state": "matched" }))
    }

    /// Leave the current partner and immediately search for the next one.
    pub fn next(&self, id: &str, token: &str) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        sweep(&mut inner);
        authorize(&mut inner, id, token)?;
        end_room(&mut inner, id, "left");
        let outcome = start_search(&mut inner, id);
        Ok(json!({ "state": outcome.state, "partner": outcome.partner }))
    }

    /// End the chat, block re-pairing with this partner for the session, and
    /// count the report. No chat content or profile is stored.
    pub fn report(&self, id: &str, token: &str) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        authorize(&mut inner, id, token)?;
        inner.report_count += 1;
        end_room(&mut inner, id, "left");
        Ok(json!({ "state": "idle", "reported": true }))
    }

    pub fn end(&self, id: &str, token: &str) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        authorize(&mut inner, id, token)?;
        end_room(&mut inner, id, "left");
        if let Some(session) = inner.sessions.get_mut(id)
            && session.state == State::Searching
        {
            session.state = State::Idle;
            session.searching_since = None;
        }
        Ok(json!({ "state": "idle" }))
    }

    /// Forget the session entirely (tab closing / user leaving).
    pub fn leave(&self, id: &str, token: &str) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        authorize(&mut inner, id, token)?;
        end_room(&mut inner, id, "left");
        inner.sessions.remove(id);
        Ok(json!({ "state": "gone" }))
    }

    /// Attach an SSE event channel. Returns the receiver, a generation
    /// number for disconnect handling, and the current state event.
    pub fn subscribe(&self, id: &str, token: &str) -> Result<(mpsc::UnboundedReceiver<Value>, u64, Value), ChatError> {
        let mut inner = self.lock();
        sweep(&mut inner);
        let (sender, receiver) = mpsc::unbounded_channel();
        let (generation, state, partner_id) = {
            let session = authorize(&mut inner, id, token)?;
            session.connection_generation += 1;
            session.connected = true;
            session.last_seen = Instant::now();
            session.events = Some(sender);
            let partner_id = match &session.state {
                State::Matched { partner_id } => Some(partner_id.clone()),
                _ => None,
            };
            (session.connection_generation, session.state.clone(), partner_id)
        };
        let partner = partner_id
            .as_deref()
            .and_then(|partner_id| inner.sessions.get(partner_id))
            .map(|partner| shown_json(partner.shown()));
        let state_event = json!({
            "type": "state",
            "state": state_name(&state),
            "partner": partner,
        });
        Ok((receiver, generation, state_event))
    }

    /// The SSE stream for this session closed. A matched partner is told the
    /// stranger left; the session itself is kept briefly so a reconnecting
    /// tab keeps its exclusions.
    pub fn disconnect(&self, id: &str, generation: u64) {
        let mut inner = self.lock();
        let current = inner
            .sessions
            .get(id)
            .is_some_and(|session| session.connection_generation == generation);
        if !current {
            return;
        }
        end_room(&mut inner, id, "left");
        if let Some(session) = inner.sessions.get_mut(id) {
            session.connected = false;
            session.events = None;
            session.last_seen = Instant::now();
            if session.state == State::Searching {
                session.state = State::Idle;
                session.searching_since = None;
            }
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

struct SearchOutcome {
    state: &'static str,
    partner: Option<Value>,
}

fn authorize<'a>(inner: &'a mut Inner, id: &str, token: &str) -> Result<&'a mut Session, ChatError> {
    let session = inner
        .sessions
        .get_mut(id)
        .filter(|session| session.token == token)
        .ok_or(ChatError::Unauthorized)?;
    session.last_seen = Instant::now();
    Ok(session)
}

fn state_name(state: &State) -> &'static str {
    match state {
        State::Idle => "idle",
        State::Searching => "searching",
        State::Matched { .. } => "matched",
    }
}

fn shown_json(shown: ShownProfile) -> Value {
    json!({
        "gender": shown.gender.map(|gender| gender.label()),
        "age": shown.age,
    })
}

/// Put `id` into the waiting pool and pair it with the longest-waiting
/// compatible stranger, if one is already there.
fn start_search(inner: &mut Inner, id: &str) -> SearchOutcome {
    let Some(me) = inner.sessions.get(id) else {
        return SearchOutcome {
            state: "idle",
            partner: None,
        };
    };
    let Some(request) = me.request else {
        return SearchOutcome {
            state: "idle",
            partner: None,
        };
    };
    inner.next_seq += 1;
    let seq = inner.next_seq;
    let newcomer = Waiting {
        id: id.to_owned(),
        request,
        joined_seq: seq,
        excluded: me.excluded.clone(),
    };
    let waiting: Vec<Waiting> = inner
        .sessions
        .iter()
        .filter(|(other_id, session)| other_id.as_str() != id && session.state == State::Searching)
        .filter_map(|(other_id, session)| {
            session.request.map(|request| Waiting {
                id: other_id.clone(),
                request,
                joined_seq: session.joined_seq,
                excluded: session.excluded.clone(),
            })
        })
        .collect();

    match find_match(&waiting, &newcomer).map(|index| waiting[index].id.clone()) {
        Some(partner_id) => {
            let partner_shown = inner
                .sessions
                .get(&partner_id)
                .map(|partner| partner.shown())
                .unwrap_or_default();
            let my_shown = request.shown;
            if let Some(partner) = inner.sessions.get_mut(&partner_id) {
                partner.state = State::Matched {
                    partner_id: id.to_owned(),
                };
                partner.searching_since = None;
                partner.send(json!({
                    "type": "matched",
                    "partner": shown_json(my_shown),
                }));
            }
            if let Some(me) = inner.sessions.get_mut(id) {
                me.state = State::Matched {
                    partner_id: partner_id.clone(),
                };
                me.joined_seq = seq;
                me.searching_since = None;
            }
            SearchOutcome {
                state: "matched",
                partner: Some(shown_json(partner_shown)),
            }
        }
        None => {
            if let Some(me) = inner.sessions.get_mut(id) {
                me.state = State::Searching;
                me.joined_seq = seq;
                me.searching_since = Some(Instant::now());
            }
            SearchOutcome {
                state: "searching",
                partner: None,
            }
        }
    }
}

/// End any room `id` is in: both sides go idle, record each other as
/// excluded for the session, and the partner is notified.
fn end_room(inner: &mut Inner, id: &str, reason: &str) {
    let partner_id = match inner.sessions.get(id).map(|session| &session.state) {
        Some(State::Matched { partner_id }) => partner_id.clone(),
        _ => return,
    };
    if let Some(me) = inner.sessions.get_mut(id) {
        me.state = State::Idle;
        me.excluded.insert(partner_id.clone());
    }
    if let Some(partner) = inner.sessions.get_mut(&partner_id) {
        if partner.state
            == (State::Matched {
                partner_id: id.to_owned(),
            })
        {
            partner.state = State::Idle;
        }
        partner.excluded.insert(id.to_owned());
        partner.send(json!({ "type": "partner_left", "reason": reason }));
    }
}

/// Drop stale sessions and searches. Runs on join/search/subscribe so no
/// background task is needed.
fn sweep(inner: &mut Inner) {
    let now = Instant::now();
    let mut timed_out_searches = Vec::new();
    for (id, session) in &inner.sessions {
        if session.state == State::Searching
            && session
                .searching_since
                .is_some_and(|since| now.duration_since(since) > SEARCH_TTL)
        {
            timed_out_searches.push(id.clone());
        }
    }
    for id in timed_out_searches {
        if let Some(session) = inner.sessions.get_mut(&id) {
            session.state = State::Idle;
            session.searching_since = None;
            session.send(json!({ "type": "search_timeout" }));
        }
    }
    inner.sessions.retain(|_, session| {
        session.connected || session.state != State::Idle || now.duration_since(session.last_seen) <= SESSION_IDLE_TTL
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chat::matching::{Filters, Gender, ShownProfile, validate_join};

    fn request() -> JoinRequest {
        validate_join(true, ShownProfile::default(), Filters::default()).unwrap()
    }

    fn join(store: &ChatStore) -> (String, String, Value) {
        let outcome = store.join(request());
        (
            outcome["session_id"].as_str().unwrap().to_owned(),
            outcome["token"].as_str().unwrap().to_owned(),
            outcome,
        )
    }

    #[test]
    fn second_joiner_matches_the_first() {
        let store = ChatStore::new();
        let (_, _, first) = join(&store);
        assert_eq!(first["state"], "searching");
        let (_, _, second) = join(&store);
        assert_eq!(second["state"], "matched");
    }

    #[test]
    fn hidden_profile_is_reported_as_not_shared() {
        let store = ChatStore::new();
        let shown = validate_join(
            true,
            ShownProfile {
                gender: Some(Gender::Female),
                age: None,
            },
            Filters::default(),
        )
        .unwrap();
        store.join(shown);
        let (_, _, second) = join(&store);
        assert_eq!(second["partner"]["gender"], "Female");
        assert!(second["partner"]["age"].is_null());
    }

    #[test]
    fn wrong_token_is_rejected() {
        let store = ChatStore::new();
        let (id, _, _) = join(&store);
        assert!(matches!(
            store.cancel_search(&id, "wrong-token"),
            Err(ChatError::Unauthorized)
        ));
    }

    #[test]
    fn next_excludes_the_previous_partner() {
        let store = ChatStore::new();
        let (a_id, a_token, _) = join(&store);
        let (b_id, b_token, _) = join(&store);
        // A asks for the next stranger; B is idle, so A searches alone.
        let outcome = store.next(&a_id, &a_token).unwrap();
        assert_eq!(outcome["state"], "searching");
        // B searches again and must not be re-paired with A.
        let outcome = store.search(&b_id, &b_token, request()).unwrap();
        assert_eq!(outcome["state"], "searching");
    }

    #[test]
    fn report_ends_chat_and_blocks_repairing() {
        let store = ChatStore::new();
        let (a_id, a_token, _) = join(&store);
        let (b_id, b_token, _) = join(&store);
        let outcome = store.report(&a_id, &a_token).unwrap();
        assert_eq!(outcome["state"], "idle");
        store.search(&a_id, &a_token, request()).unwrap();
        let outcome = store.search(&b_id, &b_token, request()).unwrap();
        assert_eq!(outcome["state"], "searching");
    }

    #[test]
    fn messages_reach_the_partner_only() {
        let store = ChatStore::new();
        let (a_id, a_token, _) = join(&store);
        let (b_id, b_token, _) = join(&store);
        let (mut a_events, _, _) = store.subscribe(&a_id, &a_token).unwrap();
        let (mut b_events, _, _) = store.subscribe(&b_id, &b_token).unwrap();
        store.message(&a_id, &a_token, "hello stranger".to_owned()).unwrap();
        let event = b_events.try_recv().unwrap();
        assert_eq!(event["type"], "message");
        assert_eq!(event["body"], "hello stranger");
        assert!(a_events.try_recv().is_err());
    }

    #[test]
    fn disconnect_notifies_the_partner() {
        let store = ChatStore::new();
        let (a_id, a_token, _) = join(&store);
        let (b_id, b_token, _) = join(&store);
        let (_, a_generation, _) = store.subscribe(&a_id, &a_token).unwrap();
        let (mut b_events, _, _) = store.subscribe(&b_id, &b_token).unwrap();
        store.disconnect(&a_id, a_generation);
        let event = b_events.try_recv().unwrap();
        assert_eq!(event["type"], "partner_left");
    }
}
