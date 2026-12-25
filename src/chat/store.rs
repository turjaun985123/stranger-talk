//! Ephemeral in-memory chat state. Nothing here is persisted: sessions,
//! rooms, and messages live only for the life of the process, and a restart
//! forgets every conversation. Reports are counted by category, never
//! stored with content or profile data. Each browser sends a random id,
//! held only as a salted hash, to block repeat offenders and to count each
//! visitor once.

use std::collections::hash_map::RandomState;
use std::collections::{HashMap, HashSet, VecDeque};
use std::hash::BuildHasher;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use tokio::sync::mpsc;

use super::matching::{JoinRequest, Mode, ShownProfile, ValidationError, Waiting, common_interests, find_match};

const SESSION_IDLE_TTL: Duration = Duration::from_secs(10 * 60);
/// After End / Next, how long before the same two people may be paired again.
/// Reported partners are never paired again.
const REMATCH_COOLDOWN: Duration = Duration::from_secs(10);
const SEARCH_TTL: Duration = Duration::from_secs(10 * 60);
const MAX_SESSIONS: usize = 5000;
const SESSIONS_PER_BROWSER: usize = 3;
const BURST_LIMIT: usize = 8;
const BURST_WINDOW: Duration = Duration::from_secs(5);
const REPEAT_LIMIT: u32 = 3;
const SKIP_LIMIT: usize = 10;
const SKIP_WINDOW: Duration = Duration::from_secs(30);
const MAX_BLOCK: Duration = Duration::from_secs(24 * 60 * 60);
const STRIKE_MEMORY: Duration = Duration::from_secs(48 * 60 * 60);
const MAX_PRESENT: usize = 20_000;
const MESSAGE_LIMIT: usize = 30;
const MESSAGE_WINDOW: Duration = Duration::from_secs(60);
const TYPING_INTERVAL: Duration = Duration::from_millis(1500);
/// How long a session may go without an event stream before it is treated as
/// abandoned: no longer matchable, and dropped from any room.
const UNCONNECTED_GRACE: Duration = Duration::from_secs(30);
const ICEBREAKER_COOLDOWN: Duration = Duration::from_secs(20);
/// How long a chat waits for a dropped event stream to come back.
pub const RECONNECT_GRACE: Duration = Duration::from_secs(20);
/// This many reports from different browsers within the window blocks a browser.
const BLOCK_THRESHOLD: usize = 3;
const REPORT_WINDOW: Duration = Duration::from_secs(60 * 60);
const BLOCK_DURATION: Duration = Duration::from_secs(30 * 60);
/// How long a lobby visitor stays counted after their last check-in. Hidden
/// tabs may only run timers once a minute.
const PRESENCE_TTL: Duration = Duration::from_secs(70);

/// A salted hash of a browser's random id.
pub type ClientKey = u64;

/// Curated icebreaker prompts: respectful, and none asks for personal
/// information. Ids are `prompt-{position}` and must stay stable, so only
/// ever append to this list.
const ICEBREAKERS: &[&str] = &[
    "What's a small thing that made you smile recently?",
    "If you could instantly learn one skill, what would it be?",
    "What's the best meal you've had lately?",
    "Beach holiday or mountain trip — which would you pick?",
    "What's a song you never get tired of?",
    "If you had a free afternoon with no plans, how would you spend it?",
    "What's the most interesting thing you've learned this year?",
    "Coffee, tea, or something else to start the day?",
    "What's a movie or show you'd happily watch again?",
    "If you could visit any city tomorrow, where would you go?",
    "What's a hobby you'd love to try someday?",
    "Sunrise or sunset — which do you prefer, and why?",
    "What's the kindest thing a stranger has done for you?",
    "If animals could talk, which would be the funniest to chat with?",
    "What's a simple pleasure you think everyone should try?",
    "Would you rather explore space or the deep ocean?",
];

#[derive(Debug)]
pub enum ChatError {
    Unauthorized,
    Blocked,
    Conflict(&'static str),
    TooManyRequests(&'static str),
    Busy,
    Validation(ValidationError),
}

impl ChatError {
    pub fn status(&self) -> u16 {
        match self {
            ChatError::Unauthorized => 401,
            ChatError::Blocked => 403,
            ChatError::Conflict(_) => 409,
            ChatError::TooManyRequests(_) => 429,
            ChatError::Validation(_) => 422,
            ChatError::Busy => 503,
        }
    }

    pub fn message(&self) -> String {
        match self {
            ChatError::Unauthorized => "Unknown or expired chat session.".to_owned(),
            ChatError::Blocked => "You were reported several times. Try again later.".to_owned(),
            ChatError::Conflict(message) | ChatError::TooManyRequests(message) => (*message).to_owned(),
            ChatError::Validation(error) => error.to_string(),
            ChatError::Busy => "The server is full. Try again shortly.".to_owned(),
        }
    }
}

impl From<ValidationError> for ChatError {
    fn from(error: ValidationError) -> Self {
        ChatError::Validation(error)
    }
}

/// Why a partner was reported. Counted in memory only; the report itself
/// stores no content or profile.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ReportReason {
    Spam,
    Harassment,
    SexualContent,
    UnderageConcern,
    Other,
}

impl ReportReason {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "spam" => Some(ReportReason::Spam),
            "harassment" => Some(ReportReason::Harassment),
            "sexual_content" => Some(ReportReason::SexualContent),
            "underage_concern" => Some(ReportReason::UnderageConcern),
            "other" => Some(ReportReason::Other),
            _ => None,
        }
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
    /// Partners this session reported.
    reported: HashSet<String>,
    /// Partners recently left, and when.
    recent: HashMap<String, Instant>,
    last_partner: Option<String>,
    joined_seq: u64,
    searching_since: Option<Instant>,
    last_seen: Instant,
    connected: bool,
    connection_generation: u64,
    events: Option<mpsc::UnboundedSender<Value>>,
    /// Messages that arrived before the event stream opened.
    backlog: Vec<Value>,
    client: Option<ClientKey>,
    /// Set while a chat waits for this session's stream to return.
    away_since: Option<Instant>,
    /// The last partner's network, so they can still be reported after leaving.
    reportable: Option<Option<ClientKey>>,
    message_times: VecDeque<Instant>,
    skip_times: VecDeque<Instant>,
    seen_up_to: u64,
    /// Ids already delivered in this chat, so a retry is not shown twice.
    delivered: VecDeque<u64>,
    chat_started: Option<Instant>,
    last_prompt: Option<usize>,
    /// Hash and id of the last message, and how often it repeated in a row.
    last_message: Option<(u64, Option<u64>, u32)>,
    last_typing: Option<Instant>,
    last_icebreaker: Option<Instant>,
}

impl Session {
    fn shown(&self) -> ShownProfile {
        self.request.as_ref().map(|request| request.shown).unwrap_or_default()
    }

    fn excluded(&self, now: Instant) -> HashSet<String> {
        let recent = self
            .recent
            .iter()
            .filter(|(_, left)| now.duration_since(**left) < REMATCH_COOLDOWN)
            .map(|(id, _)| id.clone());
        self.reported.iter().cloned().chain(recent).collect()
    }

    fn interests(&self) -> &[String] {
        match &self.request {
            Some(request) => &request.interests,
            None => &[],
        }
    }

    fn send(&self, event: Value) {
        if let Some(events) = &self.events {
            let _ = events.send(event);
        }
    }

    /// Like `send`, but holds the event while there is no stream.
    fn deliver(&mut self, event: Value) {
        if self.events.is_some() {
            self.send(event);
        } else if self.backlog.len() < MESSAGE_LIMIT {
            self.backlog.push(event);
        }
    }
}

#[derive(Default)]
struct Inner {
    sessions: HashMap<String, Session>,
    next_seq: u64,
    report_count: u64,
    // Counted for moderation visibility; only read back in tests for now.
    #[allow(dead_code)]
    report_counts: HashMap<ReportReason, u64>,
    /// Visitors who checked in from the lobby: when, and which mode they picked.
    present: HashMap<ClientKey, (Instant, Mode)>,
    /// Recent reports against a browser: who reported it, and when.
    reports: HashMap<ClientKey, Vec<(ClientKey, Instant)>>,
    blocked: HashMap<ClientKey, Instant>,
    /// Earlier blocks per browser, so repeat offenders wait longer.
    strikes: HashMap<ClientKey, (u32, Instant)>,
    matches_total: u64,
    messages_total: u64,
    waited_total: Duration,
    chats_ended: u64,
    chat_time: Duration,
    quick_skips: u64,
    peak_sessions: usize,
}

impl Inner {
    fn is_blocked(&self, client: Option<ClientKey>) -> bool {
        client
            .and_then(|client| self.blocked.get(&client))
            .is_some_and(|until| Instant::now() < *until)
    }
}

pub struct ChatStore {
    inner: Mutex<Inner>,
    salt: RandomState,
    started: Instant,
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
            salt: RandomState::new(),
            started: Instant::now(),
        }
    }

    /// Create a session and immediately search for a partner.
    pub fn join(&self, request: JoinRequest, client: Option<ClientKey>) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        sweep(&mut inner);
        if inner.is_blocked(client) {
            return Err(ChatError::Blocked);
        }
        if inner.sessions.len() >= MAX_SESSIONS {
            return Err(ChatError::Busy);
        }
        let open = inner.sessions.values().filter(|session| {
            client.is_some() && session.client == client && (session.connected || session.state != State::Idle)
        });
        if open.count() >= SESSIONS_PER_BROWSER {
            return Err(ChatError::TooManyRequests("Too many open chats in this browser."));
        }
        inner.next_seq += 1;
        inner.peak_sessions = inner.peak_sessions.max(inner.sessions.len() + 1);
        let joined_seq = inner.next_seq;
        let id = uuid::Uuid::new_v4().simple().to_string();
        let token = uuid::Uuid::new_v4().simple().to_string();
        inner.sessions.insert(
            id.clone(),
            Session {
                token: token.clone(),
                state: State::Idle,
                request: Some(request),
                reported: HashSet::new(),
                recent: HashMap::new(),
                last_partner: None,
                joined_seq,
                searching_since: None,
                last_seen: Instant::now(),
                connected: false,
                connection_generation: 0,
                events: None,
                backlog: Vec::new(),
                client,
                away_since: None,
                reportable: None,
                message_times: VecDeque::new(),
                skip_times: VecDeque::new(),
                seen_up_to: 0,
                delivered: VecDeque::new(),
                chat_started: None,
                last_prompt: None,
                last_message: None,
                last_typing: None,
                last_icebreaker: None,
            },
        );
        let outcome = start_search(&mut inner, &id);
        Ok(json!({
            "session_id": id,
            "token": token,
            "state": outcome.state,
            "partner": outcome.partner,
            "counts": counts_json(&inner),
        }))
    }

    pub fn client_key(&self, browser_id: &str) -> ClientKey {
        self.salt.hash_one(browser_id)
    }

    /// Record that a browser has the site open, and return fresh counts.
    pub fn presence(&self, client: ClientKey, mode: Mode) -> Value {
        let mut inner = self.lock();
        if inner.present.len() < MAX_PRESENT || inner.present.contains_key(&client) {
            inner.present.insert(client, (Instant::now(), mode));
        }
        sweep(&mut inner);
        counts_json(&inner)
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
        let client = session.client;
        if inner.is_blocked(client) {
            return Err(ChatError::Blocked);
        }
        if let Some(session) = inner.sessions.get_mut(id) {
            session.request = Some(request);
        }
        let outcome = start_search(&mut inner, id);
        Ok(json!({
            "state": outcome.state,
            "partner": outcome.partner,
            "counts": counts_json(&inner),
        }))
    }

    /// Current state for a session, with fresh counts. While searching,
    /// this re-attempts matching with the real elapsed wait, which is what
    /// lets the interest-fallback window expire; the original queue
    /// position and search start are preserved when still unmatched.
    pub fn poll(&self, id: &str, token: &str) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        sweep(&mut inner);
        let (state, waited) = {
            let session = authorize(&mut inner, id, token)?;
            let waited = session
                .searching_since
                .map_or(Duration::ZERO, |since| Instant::now().duration_since(since));
            (session.state.clone(), waited)
        };
        let (state, partner) = match state {
            State::Searching => match attempt_match(&mut inner, id, waited) {
                Some(partner) => ("matched", Some(partner)),
                None => ("searching", None),
            },
            State::Matched { partner_id } => ("matched", partner_json_for(&inner, id, &partner_id)),
            State::Idle => ("idle", None),
        };
        Ok(json!({
            "state": state,
            "partner": partner,
            "counts": counts_json(&inner),
        }))
    }

    /// Aggregate presence only: how many people are here and how many are
    /// waiting for a partner. No session or profile data.
    /// Bare totals for monitoring: nothing about any person or chat.
    pub fn stats(&self) -> Value {
        let mut inner = self.lock();
        sweep(&mut inner);
        let count = |wanted: fn(&State) -> bool| inner.sessions.values().filter(|s| wanted(&s.state)).count();
        let reports: serde_json::Map<String, Value> = inner
            .report_counts
            .iter()
            .map(|(reason, total)| (format!("{reason:?}"), json!(total)))
            .collect();
        json!({
            "version": env!("CARGO_PKG_VERSION"),
            "peak_sessions": inner.peak_sessions,
            "average_chat_seconds": inner.chat_time.as_secs_f64() / inner.chats_ended.max(1) as f64,
            "chats_under_10_seconds": inner.quick_skips,
            "active_chats": count(|state| matches!(state, State::Matched { .. })) / 2,
            "waiting": count(|state| *state == State::Searching),
            "blocked_browsers": inner.blocked.len(),
            "average_wait_seconds": inner.waited_total.as_secs_f64() / (inner.matches_total * 2).max(1) as f64,
            "reports": reports,
            "uptime_seconds": self.started.elapsed().as_secs(),
            "sessions": inner.sessions.len(),
            "capacity": MAX_SESSIONS,
            "matches_total": inner.matches_total,
            "messages_total": inner.messages_total,
        })
    }

    pub fn counts(&self) -> Value {
        let mut inner = self.lock();
        sweep(&mut inner);
        counts_json(&inner)
    }

    pub fn cancel_search(&self, id: &str, token: &str) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        let session = authorize(&mut inner, id, token)?;
        if session.state == State::Searching {
            session.state = State::Idle;
            session.searching_since = None;
        }
        // A match can land just before the cancel: report it, so the client
        // joins the chat instead of leaving the partner alone in it.
        let state = session.state.clone();
        let partner = match &state {
            State::Matched { partner_id } => partner_json_for(&inner, id, partner_id),
            _ => None,
        };
        Ok(json!({ "state": state_name(&state), "partner": partner }))
    }

    pub fn message(&self, id: &str, token: &str, body: String, message_id: Option<u64>) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        let partner_id = {
            let session = authorize(&mut inner, id, token)?;
            let State::Matched { partner_id } = &session.state else {
                return Err(ChatError::Conflict("You are not in a chat."));
            };
            let partner_id = partner_id.clone();
            if message_id.is_some_and(|id| session.delivered.contains(&id)) {
                return Ok(json!({ "state": "matched" }));
            }
            let now = Instant::now();
            while session
                .message_times
                .front()
                .is_some_and(|sent| now.duration_since(*sent) > MESSAGE_WINDOW)
            {
                session.message_times.pop_front();
            }
            if session.message_times.len() >= MESSAGE_LIMIT {
                return Err(ChatError::TooManyRequests("Too many messages. Slow down a little."));
            }
            let recent = session
                .message_times
                .iter()
                .filter(|sent| now.duration_since(**sent) < BURST_WINDOW);
            if recent.count() >= BURST_LIMIT {
                return Err(ChatError::TooManyRequests("Too many messages. Slow down a little."));
            }
            let mut hasher = std::hash::DefaultHasher::new();
            let folded = body.to_lowercase().split_whitespace().collect::<Vec<_>>().join(" ");
            std::hash::Hash::hash(&folded, &mut hasher);
            let hash = std::hash::Hasher::finish(&hasher);
            let repeats = match session.last_message {
                // A retry of the same message is not a repeat.
                Some((last, id, count)) if last == hash && id.is_some() && id == message_id => count,
                Some((last, _, count)) if last == hash => count + 1,
                _ => 1,
            };
            if repeats > REPEAT_LIMIT {
                return Err(ChatError::TooManyRequests("Please don't repeat the same message."));
            }
            session.last_message = Some((hash, message_id, repeats));
            session.message_times.push_back(now);
            session.delivered.extend(message_id);
            if session.delivered.len() > 50 {
                session.delivered.pop_front();
            }
            partner_id
        };
        inner.messages_total += 1;
        if let Some(partner) = inner.sessions.get_mut(&partner_id) {
            partner.deliver(json!({ "type": "message", "body": body, "id": message_id }));
        }
        Ok(json!({ "state": "matched" }))
    }

    /// Tell the partner their messages up to `message_id` were seen.
    pub fn seen(&self, id: &str, token: &str, message_id: u64) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        let session = authorize(&mut inner, id, token)?;
        let State::Matched { partner_id } = &session.state else {
            return Ok(json!({ "state": "idle" }));
        };
        let partner_id = partner_id.clone();
        if message_id <= session.seen_up_to {
            return Ok(json!({ "state": "matched" }));
        }
        session.seen_up_to = message_id;
        if let Some(partner) = inner.sessions.get_mut(&partner_id) {
            partner.deliver(json!({ "type": "seen", "id": message_id }));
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

    /// Send a shared icebreaker prompt to the room. The requester renders
    /// it from this response; the partner receives it over SSE. Either
    /// side requesting starts the cooldown for both.
    pub fn icebreaker(&self, id: &str, token: &str) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        let partner_id = {
            let session = authorize(&mut inner, id, token)?;
            let State::Matched { partner_id } = &session.state else {
                return Err(ChatError::Conflict("You are not in a chat."));
            };
            if session
                .last_icebreaker
                .is_some_and(|last| Instant::now().duration_since(last) < ICEBREAKER_COOLDOWN)
            {
                return Err(ChatError::TooManyRequests(
                    "Icebreakers are cooling down. Wait a few seconds and try again.",
                ));
            }
            partner_id.clone()
        };
        let mut index = uuid::Uuid::new_v4().as_bytes()[0] as usize % ICEBREAKERS.len();
        if inner.sessions.get(id).is_some_and(|me| me.last_prompt == Some(index)) {
            index = (index + 1) % ICEBREAKERS.len();
        }
        let prompt_id = format!("prompt-{}", index + 1);
        let prompt = ICEBREAKERS[index];
        let now = Instant::now();
        if let Some(me) = inner.sessions.get_mut(id) {
            me.last_icebreaker = Some(now);
            me.last_prompt = Some(index);
        }
        if let Some(partner) = inner.sessions.get_mut(&partner_id) {
            partner.last_icebreaker = Some(now);
            partner.last_prompt = Some(index);
            partner.send(json!({
                "type": "icebreaker",
                "prompt_id": prompt_id,
                "prompt": prompt,
            }));
        }
        Ok(json!({ "prompt_id": prompt_id, "prompt": prompt }))
    }

    /// Leave the current partner and immediately search for the next one.
    pub fn next(&self, id: &str, token: &str) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        sweep(&mut inner);
        {
            let session = authorize(&mut inner, id, token)?;
            let now = Instant::now();
            session.skip_times.retain(|at| now.duration_since(*at) < SKIP_WINDOW);
            if session.skip_times.len() >= SKIP_LIMIT {
                return Err(ChatError::TooManyRequests("You are skipping too fast. Wait a moment."));
            }
            session.skip_times.push_back(now);
        }
        let client = authorize(&mut inner, id, token)?.client;
        if inner.is_blocked(client) {
            return Err(ChatError::Blocked);
        }
        end_room(&mut inner, id, "left");
        let outcome = start_search(&mut inner, id);
        Ok(json!({ "state": outcome.state, "partner": outcome.partner }))
    }

    /// End the chat, block re-pairing with this partner for the session, and
    /// count the report by category. No chat content or profile is stored.
    /// A partner who already left can be reported until the next search.
    pub fn report(&self, id: &str, token: &str, reason: Option<ReportReason>) -> Result<Value, ChatError> {
        let mut inner = self.lock();
        authorize(&mut inner, id, token)?;
        end_room(&mut inner, id, "left");
        // Each partner can be reported once, so the counts cannot be padded.
        let target = inner.sessions.get_mut(id).and_then(|session| {
            if session.reportable.is_some()
                && let Some(partner) = session.last_partner.clone()
            {
                session.reported.insert(partner);
            }
            let reporter = session.client;
            session.reportable.take().map(|reported| (reporter, reported))
        });
        if let Some((reporter, reported)) = target {
            inner.report_count += 1;
            if let Some(reason) = reason {
                *inner.report_counts.entry(reason).or_insert(0) += 1;
            }
            if let (Some(reporter), Some(reported)) = (reporter, reported) {
                record_report(&mut inner, reporter, reported);
            }
        }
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
        let (generation, state) = {
            let session = authorize(&mut inner, id, token)?;
            session.connection_generation += 1;
            session.connected = true;
            session.last_seen = Instant::now();
            for event in session.backlog.drain(..) {
                let _ = sender.send(event);
            }
            session.events = Some(sender);
            let returned = session.away_since.take().is_some();
            if let State::Matched { partner_id } = session.state.clone() {
                let partner_id = partner_id.as_str();
                let own = session.events.clone();
                if let Some(partner) = inner.sessions.get(partner_id) {
                    if returned {
                        partner.send(json!({ "type": "partner_back" }));
                    }
                    if partner.away_since.is_some()
                        && let Some(own) = own
                    {
                        let _ = own.send(json!({ "type": "partner_away" }));
                    }
                }
            }
            let session = authorize(&mut inner, id, token)?;
            (session.connection_generation, session.state.clone())
        };
        let partner = match &state {
            State::Matched { partner_id } => partner_json_for(&inner, id, partner_id),
            _ => None,
        };
        let state_event = json!({
            "type": "state",
            "state": state_name(&state),
            "partner": partner,
        });
        Ok((receiver, generation, state_event))
    }

    /// The SSE stream for this session closed. A search stops at once; a chat
    /// is held open for `RECONNECT_GRACE`. Returns true in that case, and the
    /// caller should then call `expire` once the grace has passed.
    pub fn disconnect(&self, id: &str, generation: u64) -> bool {
        let mut inner = self.lock();
        let Some(session) = inner
            .sessions
            .get_mut(id)
            .filter(|session| session.connection_generation == generation)
        else {
            return false;
        };
        session.connected = false;
        session.events = None;
        session.last_seen = Instant::now();
        if session.state == State::Searching {
            session.state = State::Idle;
            session.searching_since = None;
        }
        let State::Matched { partner_id } = session.state.clone() else {
            return false;
        };
        session.away_since = Some(Instant::now());
        if let Some(partner) = inner.sessions.get(&partner_id) {
            partner.send(json!({ "type": "partner_away" }));
        }
        true
    }

    /// End the chat of a session whose stream never came back.
    pub fn expire(&self, id: &str, generation: u64) {
        let mut inner = self.lock();
        let gone = inner
            .sessions
            .get(id)
            .is_some_and(|session| session.connection_generation == generation && !session.connected);
        if gone {
            end_room(&mut inner, id, "disconnected");
        }
    }

    #[cfg(test)]
    fn report_count_for(&self, reason: ReportReason) -> u64 {
        self.lock().report_counts.get(&reason).copied().unwrap_or(0)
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
        .filter(|session| same_secret(&session.token, token))
        .ok_or(ChatError::Unauthorized)?;
    session.last_seen = Instant::now();
    Ok(session)
}

/// Compares every byte, so response time does not reveal how much of a token matched.
fn same_secret(a: &str, b: &str) -> bool {
    a.len() == b.len() && std::hint::black_box(a.bytes().zip(b.bytes()).fold(0, |diff, (x, y)| diff | (x ^ y))) == 0
}

fn state_name(state: &State) -> &'static str {
    match state {
        State::Idle => "idle",
        State::Searching => "searching",
        State::Matched { .. } => "matched",
    }
}

/// `online` counts each browser once: in the lobby, searching, or matched.
/// `waiting` counts those still searching. Mode is the self-selected pool,
/// never an inferred location.
fn counts_json(inner: &Inner) -> Value {
    // Keyed by browser, or by session id when there is no browser id.
    let mut people: HashMap<(Option<ClientKey>, &str), (Mode, bool)> = inner
        .present
        .iter()
        .map(|(client, (_, mode))| ((Some(*client), ""), (*mode, false)))
        .collect();
    for (id, session) in &inner.sessions {
        if !session.connected && session.state == State::Idle {
            continue;
        }
        let Some(mode) = session.request.as_ref().map(|request| request.mode) else {
            continue;
        };
        let key = match session.client {
            Some(client) => (Some(client), ""),
            None => (None, id.as_str()),
        };
        let person = people.entry(key).or_insert((mode, false));
        // A search or chat says more about the mode than the lobby does.
        if session.state != State::Idle {
            person.0 = mode;
        }
        person.1 |= session.state == State::Searching;
    }
    let tally = |only: Option<Mode>| {
        let chosen = people
            .values()
            .filter(|(mode, _)| only.is_none_or(|wanted| *mode == wanted));
        let online = chosen.clone().count();
        let waiting = chosen.filter(|(_, waiting)| *waiting).count();
        (online, waiting)
    };
    let mode_counts = |mode: Mode| {
        let (online, waiting) = tally(Some(mode));
        json!({ "online": online, "waiting": waiting })
    };
    let (online, waiting) = tally(None);
    json!({
        "online": online,
        "waiting": waiting,
        "modes": {
            "world": mode_counts(Mode::World),
            "bangladesh": mode_counts(Mode::Bangladesh),
        },
    })
}

/// What one side may see of the other: shown profile fields plus the
/// interests they have in common, never the partner's full list.
fn partner_json(shown: ShownProfile, common: Vec<String>) -> Value {
    json!({
        "gender": shown.gender.map(|gender| gender.label()),
        "age": shown.age,
        "age_range": shown.age_range.map(|(bucket_min, bucket_max)| json!([bucket_min, bucket_max])),
        "common_interests": common,
    })
}

fn partner_json_for(inner: &Inner, id: &str, partner_id: &str) -> Option<Value> {
    let me = inner.sessions.get(id)?;
    let partner = inner.sessions.get(partner_id)?;
    Some(partner_json(
        partner.shown(),
        common_interests(me.interests(), partner.interests()),
    ))
}

/// Begin a fresh search for `id`: new queue position, wait clock reset,
/// then one matching attempt as a newcomer who has waited no time yet.
fn start_search(inner: &mut Inner, id: &str) -> SearchOutcome {
    inner.next_seq += 1;
    let seq = inner.next_seq;
    if let Some(me) = inner.sessions.get_mut(id) {
        me.joined_seq = seq;
        me.state = State::Searching;
        me.reportable = None;
        me.searching_since = Some(Instant::now());
    }
    match attempt_match(inner, id, Duration::ZERO) {
        Some(partner) => SearchOutcome {
            state: "matched",
            partner: Some(partner),
        },
        None => SearchOutcome {
            state: "searching",
            partner: None,
        },
    }
}

/// Try to pair `id` with a waiting stranger, given how long `id` has
/// already waited in this search. On a match both sides become matched and
/// the partner is notified over SSE; returns the partner JSON for `id`.
/// When nobody fits, `id`'s state, queue position, and search start are
/// left exactly as they were.
fn attempt_match(inner: &mut Inner, id: &str, waited: Duration) -> Option<Value> {
    let me = inner.sessions.get(id)?;
    let request = me.request.clone()?;
    let newcomer = Waiting {
        id: id.to_owned(),
        request,
        joined_seq: me.joined_seq,
        waited,
        excluded: me.excluded(Instant::now()),
    };
    let now = Instant::now();
    let waiting: Vec<Waiting> = inner
        .sessions
        .iter()
        .filter(|(other_id, session)| other_id.as_str() != id && session.state == State::Searching)
        .filter(|(_, session)| !is_abandoned(session, now) && !inner.is_blocked(session.client))
        .filter_map(|(other_id, session)| {
            session.request.clone().map(|request| Waiting {
                id: other_id.clone(),
                request,
                joined_seq: session.joined_seq,
                waited: session
                    .searching_since
                    .map_or(Duration::ZERO, |since| now.duration_since(since)),
                excluded: session.excluded(now),
            })
        })
        .collect();

    let found = find_match(&waiting, &newcomer)?;
    inner.waited_total += waited + waiting[found].waited;
    let partner_id = waiting[found].id.clone();
    let partner_for_me = partner_json_for(inner, id, &partner_id);
    let me_for_partner = partner_json_for(inner, &partner_id, id);
    if let Some(partner) = inner.sessions.get_mut(&partner_id) {
        partner.state = State::Matched {
            partner_id: id.to_owned(),
        };
        partner.searching_since = None;
        partner.reportable = None;
        partner.last_icebreaker = None;
        partner.send(json!({
            "type": "matched",
            "partner": me_for_partner,
        }));
    }
    if let Some(me) = inner.sessions.get_mut(id) {
        me.state = State::Matched {
            partner_id: partner_id.clone(),
        };
        me.searching_since = None;
        me.last_icebreaker = None;
    }
    inner.matches_total += 1;
    for side in [id, partner_id.as_str()] {
        if let Some(session) = inner.sessions.get_mut(side) {
            session.chat_started = Some(Instant::now());
        }
    }
    partner_for_me
}

/// End any room `id` is in: both sides go idle, record each other as
/// excluded for the session, and the partner is notified.
fn end_room(inner: &mut Inner, id: &str, reason: &str) {
    let partner_id = match inner.sessions.get(id).map(|session| &session.state) {
        Some(State::Matched { partner_id }) => partner_id.clone(),
        _ => return,
    };
    let my_client = inner.sessions.get(id).and_then(|session| session.client);
    let partner_client = inner.sessions.get(&partner_id).map(|session| session.client);
    if let Some(me) = inner.sessions.get_mut(id) {
        me.state = State::Idle;
        me.away_since = None;
        me.reportable = partner_client;
        me.backlog.clear();
        me.seen_up_to = 0;
        me.last_message = None;
        if let Some(started) = me.chat_started.take() {
            let length = started.elapsed();
            inner.chats_ended += 1;
            inner.chat_time += length;
            inner.quick_skips += u64::from(length < Duration::from_secs(10));
        }
        me.delivered.clear();
        me.last_icebreaker = None;
        me.recent.insert(partner_id.clone(), Instant::now());
        me.last_partner = Some(partner_id.clone());
    }
    if let Some(partner) = inner.sessions.get_mut(&partner_id) {
        if partner.state
            == (State::Matched {
                partner_id: id.to_owned(),
            })
        {
            partner.state = State::Idle;
        }
        partner.away_since = None;
        partner.reportable = Some(my_client);
        partner.backlog.clear();
        partner.seen_up_to = 0;
        partner.last_message = None;
        partner.delivered.clear();
        partner.last_icebreaker = None;
        partner.recent.insert(id.to_owned(), Instant::now());
        partner.last_partner = Some(id.to_owned());
        partner.send(json!({ "type": "partner_left", "reason": reason }));
    }
}

fn record_report(inner: &mut Inner, reporter: ClientKey, reported: ClientKey) {
    // Two tabs of one browser must not be able to block it.
    if reporter == reported {
        return;
    }
    let now = Instant::now();
    let reports = inner.reports.entry(reported).or_default();
    reports.retain(|(from, at)| *from != reporter && now.duration_since(*at) <= REPORT_WINDOW);
    reports.push((reporter, now));
    if reports.len() < BLOCK_THRESHOLD {
        return;
    }
    inner.reports.remove(&reported);
    let strikes = inner.strikes.get(&reported).map_or(0, |(count, _)| *count);
    let duration = (BLOCK_DURATION * 2u32.pow(strikes.min(6))).min(MAX_BLOCK);
    inner.strikes.insert(reported, (strikes + 1, now));
    inner.blocked.insert(reported, now + duration);
    tracing::warn!(
        minutes = duration.as_secs() / 60,
        repeat = strikes,
        "a browser was blocked after reports"
    );
    for session in inner.sessions.values_mut() {
        if session.client == Some(reported) && session.state == State::Searching {
            session.state = State::Idle;
            session.searching_since = None;
            session.send(json!({ "type": "blocked" }));
        }
    }
}

fn is_abandoned(session: &Session, now: Instant) -> bool {
    !session.connected && now.duration_since(session.last_seen) > UNCONNECTED_GRACE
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
    let abandoned: Vec<String> = inner
        .sessions
        .iter()
        .filter(|(_, session)| {
            matches!(session.state, State::Matched { .. })
                && match session.away_since {
                    Some(since) => now.duration_since(since) > RECONNECT_GRACE,
                    None => is_abandoned(session, now),
                }
        })
        .map(|(id, _)| id.clone())
        .collect();
    for id in abandoned {
        end_room(inner, &id, "disconnected");
    }
    inner
        .present
        .retain(|_, (seen, _)| now.duration_since(*seen) <= PRESENCE_TTL);
    inner.blocked.retain(|_, until| now < *until);
    inner
        .strikes
        .retain(|_, (_, at)| now.duration_since(*at) <= STRIKE_MEMORY);
    inner.reports.retain(|_, reports| {
        reports.retain(|(_, at)| now.duration_since(*at) <= REPORT_WINDOW);
        !reports.is_empty()
    });
    inner.sessions.retain(|_, session| {
        session.connected || session.state != State::Idle || now.duration_since(session.last_seen) <= SESSION_IDLE_TTL
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chat::matching::{Filters, Gender, Mode, ShownProfile, StartStyle, validate_join};

    fn request() -> JoinRequest {
        validate_join(
            true,
            Mode::World,
            StartStyle::Filter,
            ShownProfile::default(),
            Filters::default(),
            &[],
        )
        .unwrap()
    }

    fn request_with(shown: ShownProfile, interests: &[&str]) -> JoinRequest {
        let raw: Vec<String> = interests.iter().map(|tag| (*tag).to_owned()).collect();
        validate_join(true, Mode::World, StartStyle::Filter, shown, Filters::default(), &raw).unwrap()
    }

    fn join(store: &ChatStore) -> (String, String, Value) {
        join_with(store, request())
    }

    fn join_with(store: &ChatStore, request: JoinRequest) -> (String, String, Value) {
        let outcome = store.join(request, None).unwrap();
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
            Mode::World,
            StartStyle::Filter,
            ShownProfile {
                gender: Some(Gender::Female),
                age: None,
                age_range: None,
            },
            Filters::default(),
            &[],
        )
        .unwrap();
        store.join(shown, None).unwrap();
        let (_, _, second) = join(&store);
        assert_eq!(second["partner"]["gender"], "Female");
        assert!(second["partner"]["age"].is_null());
        assert!(second["partner"]["age_range"].is_null());
        assert_eq!(second["partner"]["common_interests"], json!([]));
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
        let outcome = store.report(&a_id, &a_token, None).unwrap();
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
        store
            .message(&a_id, &a_token, "hello stranger".to_owned(), None)
            .unwrap();
        let event = b_events.try_recv().unwrap();
        assert_eq!(event["type"], "message");
        assert_eq!(event["body"], "hello stranger");
        assert!(a_events.try_recv().is_err());
    }

    fn go_silent(store: &ChatStore, id: &str) {
        let mut inner = store.lock();
        inner.sessions.get_mut(id).unwrap().last_seen = Instant::now().checked_sub(Duration::from_secs(31)).unwrap();
    }

    #[test]
    fn abandoned_sessions_are_not_matched() {
        let store = ChatStore::new();
        let (ghost, _, _) = join(&store);
        go_silent(&store, &ghost);
        let (_, _, second) = join(&store);
        assert_eq!(second["state"], "searching");
    }

    #[test]
    fn a_room_with_a_partner_who_never_connected_is_closed() {
        let store = ChatStore::new();
        let (ghost, _, _) = join(&store);
        let (id, token, _) = join(&store);
        go_silent(&store, &ghost);
        store.counts();
        assert_eq!(store.poll(&id, &token).unwrap()["state"], "idle");
    }

    #[test]
    fn early_messages_are_delivered_when_the_stream_opens() {
        let store = ChatStore::new();
        let (a_id, a_token, _) = join(&store);
        let (b_id, b_token, _) = join(&store);
        store.message(&a_id, &a_token, "early".to_owned(), None).unwrap();
        let (mut b_events, _, _) = store.subscribe(&b_id, &b_token).unwrap();
        assert_eq!(b_events.try_recv().unwrap()["body"], "early");
    }

    fn matched_pair(store: &ChatStore) -> ((String, String), (String, String)) {
        let (a_id, a_token, _) = join(store);
        let (b_id, b_token, _) = join(store);
        ((a_id, a_token), (b_id, b_token))
    }

    #[test]
    fn a_dropped_stream_keeps_the_chat_until_it_returns() {
        let store = ChatStore::new();
        let ((a_id, a_token), (b_id, b_token)) = matched_pair(&store);
        let (_, a_generation, _) = store.subscribe(&a_id, &a_token).unwrap();
        let (mut b_events, _, _) = store.subscribe(&b_id, &b_token).unwrap();
        assert!(store.disconnect(&a_id, a_generation));
        assert_eq!(b_events.try_recv().unwrap()["type"], "partner_away");
        store
            .message(&b_id, &b_token, "still there?".to_owned(), Some(7))
            .unwrap();

        let (mut a_events, _, state) = store.subscribe(&a_id, &a_token).unwrap();
        assert_eq!(state["state"], "matched");
        assert_eq!(a_events.try_recv().unwrap()["id"], 7);
        assert_eq!(b_events.try_recv().unwrap()["type"], "partner_back");
        // The old stream's timer must not end the resumed chat.
        store.expire(&a_id, a_generation);
        assert_eq!(store.poll(&b_id, &b_token).unwrap()["state"], "matched");
    }

    #[test]
    fn a_stream_that_never_returns_ends_the_chat() {
        let store = ChatStore::new();
        let ((a_id, a_token), (b_id, b_token)) = matched_pair(&store);
        let (_, a_generation, _) = store.subscribe(&a_id, &a_token).unwrap();
        let (mut b_events, _, _) = store.subscribe(&b_id, &b_token).unwrap();
        store.disconnect(&a_id, a_generation);
        store.expire(&a_id, a_generation);
        assert_eq!(b_events.try_recv().unwrap()["type"], "partner_away");
        let event = b_events.try_recv().unwrap();
        assert_eq!(event["type"], "partner_left");
        assert_eq!(event["reason"], "disconnected");
    }

    #[test]
    fn skipping_is_limited() {
        let store = ChatStore::new();
        let (id, token, _) = join(&store);
        for _ in 0..SKIP_LIMIT {
            assert!(store.next(&id, &token).is_ok());
        }
        assert!(store.next(&id, &token).is_err());
    }

    #[test]
    fn repeat_blocks_last_longer() {
        let store = ChatStore::new();
        let bad = store.client_key("reported-browser-0001");
        let mut inner = store.lock();
        for round in 0..2 {
            for n in 0..BLOCK_THRESHOLD {
                record_report(&mut inner, store.client_key(&format!("reporter-{round}-{n:08}")), bad);
            }
        }
        assert!(inner.blocked[&bad] > Instant::now() + BLOCK_DURATION);
    }

    #[test]
    fn retries_deliver_once_and_new_chats_start_clean() {
        let store = ChatStore::new();
        let ((id, token), _) = matched_pair(&store);
        for _ in 0..5 {
            assert!(store.message(&id, &token, "hi".into(), Some(1)).is_ok());
        }
        assert_eq!(store.stats()["messages_total"], 1);
        assert!(store.message(&id, &token, "hi".into(), Some(2)).is_ok());
        assert!(store.message(&id, &token, "hi".into(), Some(3)).is_ok());
        assert!(store.next(&id, &token).is_ok());
        let ((id, token), _) = matched_pair(&store);
        assert!(store.message(&id, &token, "hi".into(), Some(4)).is_ok());
    }

    #[test]
    fn spam_is_limited() {
        let store = ChatStore::new();
        let ((id, token), _) = matched_pair(&store);
        for n in 0..3 {
            assert!(store.message(&id, &token, "same".into(), Some(n)).is_ok());
        }
        assert!(store.message(&id, &token, "same".into(), Some(9)).is_err());
        for n in 10..15 {
            assert!(store.message(&id, &token, format!("m{n}"), Some(n)).is_ok());
        }
        assert!(store.message(&id, &token, "one more".into(), None).is_err());
        assert_eq!(store.stats()["messages_total"], 8);
        assert_eq!(store.stats()["matches_total"], 1);
    }

    #[test]
    fn one_browser_cannot_flood_the_queue() {
        let store = ChatStore::new();
        let client = Some(store.client_key("browser-0123456789"));
        for _ in 0..SESSIONS_PER_BROWSER {
            assert!(store.join(request(), client).is_ok());
        }
        assert!(store.join(request(), client).is_err());
    }

    #[test]
    fn seen_receipts_reach_the_sender() {
        let store = ChatStore::new();
        let ((a_id, a_token), (b_id, b_token)) = matched_pair(&store);
        let (mut a_events, _, _) = store.subscribe(&a_id, &a_token).unwrap();
        store.seen(&b_id, &b_token, 3).unwrap();
        let event = a_events.try_recv().unwrap();
        assert_eq!(event["type"], "seen");
        assert_eq!(event["id"], 3);
    }

    /// One chat in which `reporter` reports a stranger from `reported`.
    fn report_once(store: &ChatStore, reporter: &str, reported: &str) {
        let offender = store.join(request(), Some(store.client_key(reported))).unwrap();
        let (id, token) = {
            let joined = store.join(request(), Some(store.client_key(reporter))).unwrap();
            assert_eq!(joined["state"], "matched");
            (
                joined["session_id"].as_str().unwrap().to_owned(),
                joined["token"].as_str().unwrap().to_owned(),
            )
        };
        store.report(&id, &token, Some(ReportReason::Harassment)).unwrap();
        store
            .leave(
                offender["session_id"].as_str().unwrap(),
                offender["token"].as_str().unwrap(),
            )
            .unwrap();
        store.leave(&id, &token).unwrap();
    }

    fn can_join(store: &ChatStore, network: &str) -> bool {
        match store.join(request(), Some(store.client_key(network))) {
            Ok(joined) => {
                let id = joined["session_id"].as_str().unwrap();
                store.leave(id, joined["token"].as_str().unwrap()).unwrap();
                true
            }
            Err(error) => {
                assert!(matches!(error, ChatError::Blocked));
                false
            }
        }
    }

    #[test]
    fn reports_from_three_browsers_block_for_a_while() {
        let store = ChatStore::new();
        report_once(&store, "one", "bad");
        report_once(&store, "one", "bad");
        report_once(&store, "two", "bad");
        assert!(can_join(&store, "bad"), "one reporter counts once");
        report_once(&store, "three", "bad");
        assert!(!can_join(&store, "bad"));
        assert!(can_join(&store, "one"));

        store
            .lock()
            .blocked
            .values_mut()
            .for_each(|until| *until = Instant::now());
        assert!(can_join(&store, "bad"));
    }

    #[test]
    fn each_browser_is_counted_once_including_the_lobby() {
        let store = ChatStore::new();
        let one = store.client_key("one");
        store.presence(one, Mode::World);
        let counts = store.presence(store.client_key("two"), Mode::Bangladesh);
        assert_eq!(counts["online"], 2);
        store.join(request(), Some(one)).unwrap();
        let counts = store.presence(one, Mode::World);
        assert_eq!(counts["online"], 2);
        assert_eq!(counts["waiting"], 1);
    }

    #[test]
    fn a_partner_who_left_can_still_be_reported_once() {
        let store = ChatStore::new();
        let ((a_id, a_token), (b_id, b_token)) = matched_pair(&store);
        store.leave(&b_id, &b_token).unwrap();
        store.report(&a_id, &a_token, Some(ReportReason::Spam)).unwrap();
        store.report(&a_id, &a_token, Some(ReportReason::Spam)).unwrap();
        assert_eq!(store.report_count_for(ReportReason::Spam), 1);
    }

    #[test]
    fn counts_track_online_and_waiting_through_a_match() {
        let store = ChatStore::new();
        assert_eq!(
            store.counts(),
            json!({ "online": 0, "waiting": 0, "modes": { "world": { "online": 0, "waiting": 0 }, "bangladesh": { "online": 0, "waiting": 0 } } })
        );
        let (_, _, first) = join(&store);
        assert_eq!(
            first["counts"],
            json!({ "online": 1, "waiting": 1, "modes": { "world": { "online": 1, "waiting": 1 }, "bangladesh": { "online": 0, "waiting": 0 } } })
        );
        let (_, _, second) = join(&store);
        assert_eq!(second["state"], "matched");
        assert_eq!(
            second["counts"],
            json!({ "online": 2, "waiting": 0, "modes": { "world": { "online": 2, "waiting": 0 }, "bangladesh": { "online": 0, "waiting": 0 } } })
        );
        assert_eq!(
            store.counts(),
            json!({ "online": 2, "waiting": 0, "modes": { "world": { "online": 2, "waiting": 0 }, "bangladesh": { "online": 0, "waiting": 0 } } })
        );
    }

    #[test]
    fn partner_sees_common_interests_and_age_bucket_only() {
        let store = ChatStore::new();
        let shown = ShownProfile {
            gender: None,
            age: None,
            age_range: Some((25, 34)),
        };
        let (a_id, a_token, _) = join_with(&store, request_with(shown, &["music", "chess"]));
        let (_, _, second) = join_with(&store, request_with(ShownProfile::default(), &["music", "art"]));
        assert_eq!(second["state"], "matched");
        // Only the shared tag is revealed, never the partner's full list,
        // and the bucket replaces the exact age.
        assert_eq!(second["partner"]["common_interests"], json!(["music"]));
        assert_eq!(second["partner"]["age_range"], json!([25, 34]));
        assert!(second["partner"]["age"].is_null());
        // The other side sees the same intersection via poll.
        let polled = store.poll(&a_id, &a_token).unwrap();
        assert_eq!(polled["state"], "matched");
        assert_eq!(polled["partner"]["common_interests"], json!(["music"]));
        assert_eq!(
            polled["counts"],
            json!({ "online": 2, "waiting": 0, "modes": { "world": { "online": 2, "waiting": 0 }, "bangladesh": { "online": 0, "waiting": 0 } } })
        );
    }

    #[test]
    fn poll_matches_after_the_interest_fallback_window() {
        let store = ChatStore::new();
        let (a_id, _, first) = join_with(&store, request_with(ShownProfile::default(), &["chess"]));
        assert_eq!(first["state"], "searching");
        let (b_id, b_token, second) = join_with(&store, request_with(ShownProfile::default(), &["music"]));
        // No common interest and both just started waiting: held back.
        assert_eq!(second["state"], "searching");
        assert_eq!(
            second["counts"],
            json!({ "online": 2, "waiting": 2, "modes": { "world": { "online": 2, "waiting": 2 }, "bangladesh": { "online": 0, "waiting": 0 } } })
        );

        let (seq_before, since_before) = {
            let inner = store.lock();
            let session = inner.sessions.get(&b_id).unwrap();
            (session.joined_seq, session.searching_since)
        };
        let polled = store.poll(&b_id, &b_token).unwrap();
        assert_eq!(polled["state"], "searching");
        assert!(polled["partner"].is_null());
        // An unmatched poll keeps the original queue position and clock.
        let inner = store.lock();
        let session = inner.sessions.get(&b_id).unwrap();
        assert_eq!(session.joined_seq, seq_before);
        assert_eq!(session.searching_since, since_before);
        drop(inner);

        // Once either side has waited out the fallback window, poll pairs
        // them despite having no interest in common.
        {
            let mut inner = store.lock();
            let session = inner.sessions.get_mut(&a_id).unwrap();
            session.searching_since = Instant::now().checked_sub(Duration::from_secs(16));
        }
        let polled = store.poll(&b_id, &b_token).unwrap();
        assert_eq!(polled["state"], "matched");
        assert_eq!(polled["partner"]["common_interests"], json!([]));
        assert_eq!(
            polled["counts"],
            json!({ "online": 2, "waiting": 0, "modes": { "world": { "online": 2, "waiting": 0 }, "bangladesh": { "online": 0, "waiting": 0 } } })
        );
    }

    #[test]
    fn icebreaker_reaches_the_partner_only_and_cools_down_for_both() {
        let store = ChatStore::new();
        let (a_id, a_token, _) = join(&store);
        let (b_id, b_token, _) = join(&store);
        let (mut a_events, _, _) = store.subscribe(&a_id, &a_token).unwrap();
        let (mut b_events, _, _) = store.subscribe(&b_id, &b_token).unwrap();

        let outcome = store.icebreaker(&a_id, &a_token).unwrap();
        let prompt_id = outcome["prompt_id"].as_str().unwrap().to_owned();
        assert!(prompt_id.starts_with("prompt-"));
        assert!(!outcome["prompt"].as_str().unwrap().is_empty());
        let event = b_events.try_recv().unwrap();
        assert_eq!(event["type"], "icebreaker");
        assert_eq!(event["prompt_id"], prompt_id);
        assert_eq!(event["prompt"], outcome["prompt"]);
        // The requester renders from the response, not from an SSE event.
        assert!(a_events.try_recv().is_err());

        // The cooldown binds both sides of the room.
        assert!(matches!(
            store.icebreaker(&b_id, &b_token),
            Err(ChatError::TooManyRequests(_))
        ));
        assert!(matches!(
            store.icebreaker(&a_id, &a_token),
            Err(ChatError::TooManyRequests(_))
        ));
    }

    #[test]
    fn icebreaker_requires_a_match() {
        let store = ChatStore::new();
        let (id, token, outcome) = join(&store);
        assert_eq!(outcome["state"], "searching");
        assert!(matches!(store.icebreaker(&id, &token), Err(ChatError::Conflict(_))));
    }

    #[test]
    fn report_reason_is_counted_by_category() {
        let store = ChatStore::new();
        let (a_id, a_token, _) = join(&store);
        let _ = join(&store);
        store.report(&a_id, &a_token, Some(ReportReason::Spam)).unwrap();
        assert_eq!(store.report_count_for(ReportReason::Spam), 1);
        assert_eq!(store.report_count_for(ReportReason::Harassment), 0);
    }

    #[test]
    fn reports_outside_a_live_chat_are_not_counted() {
        let store = ChatStore::new();
        let (a_id, a_token, _) = join(&store);
        // Still searching: there is no partner to report.
        store.report(&a_id, &a_token, Some(ReportReason::Spam)).unwrap();
        assert_eq!(store.report_count_for(ReportReason::Spam), 0);

        let (b_id, b_token, _) = join(&store);
        let _ = join(&store);
        store.report(&b_id, &b_token, Some(ReportReason::Spam)).unwrap();
        // The chat has ended, so reporting again cannot pad the count.
        store.report(&b_id, &b_token, Some(ReportReason::Spam)).unwrap();
        assert_eq!(store.report_count_for(ReportReason::Spam), 1);
    }

    #[test]
    fn bangladesh_and_world_pools_never_mix_and_counts_split_by_mode() {
        let store = ChatStore::new();
        let bd_request = validate_join(
            true,
            Mode::Bangladesh,
            StartStyle::Random,
            ShownProfile::default(),
            Filters::default(),
            &[],
        )
        .unwrap();
        let (_, _, first) = join_with(&store, bd_request);
        assert_eq!(first["state"], "searching");
        assert_eq!(
            first["counts"]["modes"]["bangladesh"],
            json!({ "online": 1, "waiting": 1 })
        );
        assert_eq!(first["counts"]["modes"]["world"], json!({ "online": 0, "waiting": 0 }));

        // A World joiner does not match the waiting Bangladesh stranger.
        let (_, _, second) = join(&store);
        assert_eq!(second["state"], "searching");
        assert_eq!(second["counts"]["online"], 2);
        assert_eq!(second["counts"]["waiting"], 2);
        assert_eq!(second["counts"]["modes"]["world"], json!({ "online": 1, "waiting": 1 }));
        assert_eq!(
            second["counts"]["modes"]["bangladesh"],
            json!({ "online": 1, "waiting": 1 })
        );

        // A second Bangladesh joiner matches inside the Bangladesh pool.
        let bd_request = validate_join(
            true,
            Mode::Bangladesh,
            StartStyle::Random,
            ShownProfile::default(),
            Filters::default(),
            &[],
        )
        .unwrap();
        let (_, _, third) = join_with(&store, bd_request);
        assert_eq!(third["state"], "matched");
        assert_eq!(
            third["counts"]["modes"]["bangladesh"],
            json!({ "online": 2, "waiting": 0 })
        );
        assert_eq!(third["counts"]["modes"]["world"], json!({ "online": 1, "waiting": 1 }));
    }

    #[test]
    fn two_people_alone_can_rematch_after_the_cooldown_unless_reported() {
        let mut inner = Inner::default();
        let store = ChatStore::new();
        let request = crate::chat::matching::validate_join(
            true,
            Mode::World,
            crate::chat::matching::StartStyle::Random,
            ShownProfile::default(),
            Default::default(),
            &[],
        )
        .expect("valid join");
        let join = |client| {
            let value = store.join(request.clone(), Some(client)).expect("join");
            let field = |key: &str| value[key].as_str().expect("string").to_owned();
            (field("session_id"), field("token"))
        };
        let (a, b) = (join(1), join(2));
        store.end(&a.0, &a.1).expect("end");
        for (id, token) in [&a, &b] {
            store.search(id, token, request.clone()).expect("search");
        }
        assert_eq!(store.poll(&a.0, &a.1).expect("poll")["state"], "searching");
        std::mem::swap(&mut inner, &mut *store.lock());
        for session in inner.sessions.values_mut() {
            for left in session.recent.values_mut() {
                *left -= REMATCH_COOLDOWN;
            }
        }
        std::mem::swap(&mut inner, &mut *store.lock());
        assert!(store.cancel_search(&b.0, "wrong").is_err());
        assert_eq!(store.poll(&a.0, &a.1).expect("poll")["state"], "matched");
        assert_eq!(store.cancel_search(&b.0, &b.1).expect("cancel")["state"], "matched");
        store.report(&a.0, &a.1, None).expect("report");
        for (id, token) in [&a, &b] {
            store.search(id, token, request.clone()).expect("search");
        }
        assert!(
            store.lock().sessions[&a.0]
                .excluded(Instant::now() + REMATCH_COOLDOWN)
                .contains(&b.0)
        );
    }
}
