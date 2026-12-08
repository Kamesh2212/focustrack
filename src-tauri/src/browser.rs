//! Local API for the FocusTrack browser extensions (SRS 2.3, 2.6).
//!
//! The extension POSTs the active tab's *domain* (never URL paths, titles or
//! page content) to `http://127.0.0.1:17865/v1/heartbeat` whenever the active
//! tab or window focus changes, and every 30 s. The response carries the list
//! of domains to block (website limits with blocking enabled).
//!
//! Only requests from browser extensions are accepted:
//!   * bound to 127.0.0.1 only;
//!   * `Host` must be 127.0.0.1/localhost (blocks DNS rebinding);
//!   * an `Origin` header, if present, must be an extension origin;
//!   * heartbeats need an `X-FocusTrack` header, which forces a CORS preflight
//!     that ordinary web pages cannot pass;
//!   * every data request needs a paired browser's token (`X-FocusTrack-Token`,
//!     #16), so other extensions and local programs can't use the API. A
//!     browser pairs once with a code from Settings (`/v1/pair`).

use crate::clock::now;
use crate::state::BrowserReport;
use crate::state::Shared;
use serde::{Deserialize, Serialize};
use std::io::Read;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use std::thread;
use tiny_http::{Header, Method, Request, Response, Server};

/// A report older than this is ignored (extensions resend every 30 s).
pub const FRESH_SECS: i64 = 75;
pub const BROWSERS: &[&str] = &["chrome", "edge", "brave", "firefox", "opera", "vivaldi"];

#[derive(Deserialize)]
struct Heartbeat {
    browser: String,
    domain: Option<String>,
    #[serde(default)]
    focused: bool,
    /// The extension may read results on leetcode.com (#108).
    #[serde(default)]
    checker: bool,
}

#[derive(Deserialize)]
struct UrgeBody {
    domain: String,
    outcome: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct HeartbeatReply<'a> {
    tracking: bool,
    /// Blocked because a daily limit was reached.
    blocked: &'a [String],
    /// Blocked because a focus session is running.
    focus_blocked: &'a [String],
    /// "Allow only" sessions: every other site is blocked.
    focus_allow_only: Option<&'a [String]>,
    focus_ends_at: Option<String>,
    /// #32: sites that get a breathing pause first (None: the pause is off).
    pause: Option<crate::state::PauseSites>,
    /// Blocked sites can be solved for now.
    unlock: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppRow {
    name: String,
    category: String,
    color: String,
    secs: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SiteRow {
    domain: String,
    category: String,
    color: String,
    secs: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Summary {
    date: String,
    screen_secs: i64,
    active_secs: i64,
    web_secs: i64,
    top_sites: Vec<SiteRow>,
    top_apps: Vec<AppRow>,
    productive_secs: i64,
    neutral_secs: i64,
    distracting_secs: i64,
    limits: Vec<crate::limits::LimitStatus>,
    goals: Vec<crate::goals::GoalStatus>,
    focus: Option<crate::focus::FocusStatus>,
    focus_today_secs: i64,
}

/// Today's usage for the extension's popup and new-tab page.
fn summary(conn: &rusqlite::Connection, shared: &Shared) -> rusqlite::Result<Summary> {
    use crate::analytics as an;
    let day = an::fmt_day(now().date());
    let (active, idle) = an::totals(conn, &day, &day)?;
    let sites = an::site_usage(conn, &day, &day)?;
    let (focus_secs, _) = crate::focus::totals(conn, &day, &day)?;
    let cats = an::category_usage(conn, &day, &day)?;
    let (productive, distracting) = an::productive_split(&cats);
    Ok(Summary {
        top_apps: an::app_usage(conn, &day, &day)?
            .into_iter()
            .filter(|a| a.secs > 0)
            .take(8)
            .map(|a| AppRow {
                name: a.name,
                category: a.category,
                color: a.color,
                secs: a.secs,
            })
            .collect(),
        productive_secs: productive,
        distracting_secs: distracting,
        neutral_secs: (active - productive - distracting).max(0),
        screen_secs: active + idle,
        active_secs: active,
        web_secs: an::site_total(conn, &day, &day)?,
        top_sites: sites
            .into_iter()
            .filter(|s| s.secs > 0)
            .take(8)
            .map(|s| SiteRow {
                domain: s.domain,
                category: s.category,
                color: s.color,
                secs: s.secs,
            })
            .collect(),
        limits: crate::limits::current_status(conn, now())?
            .into_iter()
            .filter(|l| l.enabled)
            .collect(),
        goals: crate::goals::goal_status(conn, &day)?
            .into_iter()
            .filter(|g| g.enabled)
            .collect(),
        focus: crate::focus::status(shared),
        focus_today_secs: focus_secs,
        date: day,
    })
}

/// Lower-cases, strips `www.` and trailing dots, and rejects anything that is
/// not a plain host name.
pub fn normalize_domain(raw: &str) -> Option<String> {
    let d = raw.trim().trim_end_matches('.').to_ascii_lowercase();
    let d = d.strip_prefix("www.").unwrap_or(&d).to_string();
    let valid = !d.is_empty()
        && d.len() <= 253
        && d.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
        && !d.starts_with('.')
        && !d.contains("..");
    valid.then_some(d)
}

/// Browser-extension origins we talk to.
fn is_extension_origin(o: &str) -> bool {
    o.starts_with("chrome-extension://")
        || o.starts_with("moz-extension://")
        || o.starts_with("extension://")
}

/// Which `Origin` values may use the API. Absent (non-browser or privileged
/// extension request) and `null` (Firefox can send an opaque origin for
/// extension requests) are allowed: every data endpoint also requires the
/// `X-FocusTrack` header, which forces a CORS preflight that web pages can't
/// pass because we only answer it for extension origins.
pub fn origin_allowed(origin: Option<&str>) -> bool {
    match origin {
        None => true,
        Some(o) => o == "null" || is_extension_origin(o),
    }
}

/// The origin to echo in CORS headers: extension origins only, never web pages.
pub fn cors_origin(origin: Option<&str>) -> Option<String> {
    origin
        .filter(|o| is_extension_origin(o))
        .map(str::to_string)
}

fn header_line(s: &str) -> Header {
    s.parse().expect("static header")
}

fn with_cors<R: std::io::Read>(
    mut r: Response<R>,
    cors: &Option<String>,
    preflight: bool,
) -> Response<R> {
    if let Some(o) = cors {
        r = r.with_header(header_line(&format!("Access-Control-Allow-Origin: {o}")));
        r = r.with_header(header_line("Vary: Origin"));
        if preflight {
            r = r
                .with_header(header_line(
                    "Access-Control-Allow-Methods: GET, POST, OPTIONS",
                ))
                .with_header(header_line(
                    "Access-Control-Allow-Headers: Content-Type, X-FocusTrack, X-FocusTrack-Token",
                ))
                .with_header(header_line("Access-Control-Allow-Private-Network: true"))
                .with_header(header_line("Access-Control-Max-Age: 600"));
        }
    }
    r
}

fn json_response(
    cors: &Option<String>,
    status: u16,
    body: String,
) -> Response<std::io::Cursor<Vec<u8>>> {
    let ct: Header = "Content-Type: application/json"
        .parse()
        .expect("static header");
    let r = Response::from_string(body)
        .with_status_code(status)
        .with_header(ct);
    with_cors(r, cors, false)
}

fn header(req: &Request, name: &'static str) -> Option<String> {
    req.headers()
        .iter()
        .find(|h| h.field.equiv(name))
        .map(|h| h.value.as_str().to_string())
}

fn leetcode(
    conn: &rusqlite::Connection,
    shared: &Shared,
    url: &str,
    v: &serde_json::Value,
) -> Result<serde_json::Value, String> {
    use crate::challenges as ch;
    let text = |k: &str| v.get(k).and_then(|x| x.as_str()).unwrap_or("");
    match url {
        "/v1/unlock" => {
            let domain = normalize_domain(text("domain")).ok_or("bad domain")?;
            if let Some(why) = crate::focus::unlock_blocker(shared, now()) {
                return Err(why.into());
            }
            let covers = |l: &[String]| {
                l.iter()
                    .find(|b| domain == **b || domain.ends_with(&format!(".{b}")))
                    .cloned()
            };
            // A used-up limit stays used up.
            if shared.blocklist.lock().is_ok_and(|b| covers(&b).is_some()) {
                return Err("This site's usage limit is used up".into());
            }
            let blocked = shared.focus_blocklist.lock().ok().and_then(|b| covers(&b));
            let outside = shared
                .focus_allow_sites
                .lock()
                .is_ok_and(|a| a.as_ref().is_some_and(|a| covers(a).is_none()));
            let key = match blocked {
                Some(b) => b,
                None if outside => domain.clone(),
                None => return Err("Focus first doesn't block this site".into()),
            };
            let u = ch::Unlock {
                kind: "site".into(),
                name: key.clone(),
                key,
            };
            let c = ch::start_unlock(conn, u, now())?;
            Ok(serde_json::json!({ "url": c.url, "title": c.title }))
        }
        "/v1/challenge" => {
            let item = ch::slug(text("slug")).ok_or("bad problem")?;
            let c = ch::report(conn, &item, text("result"), now())?;
            let accepted = c.as_ref().is_some_and(|c| c.verified);
            let opened = c.filter(|c| c.verified).and_then(|c| c.unlock);
            if opened.is_some() {
                crate::focus::refresh_focus_first(conn, shared, now())
                    .map_err(|e| e.to_string())?;
            }
            Ok(serde_json::json!({
                "accepted": accepted,
                "opened": opened.map(|u| u.name),
                "minutes": ch::UNLOCK_OPEN_MINS,
            }))
        }
        _ => ch::add(conn, text("slug"), text("title"), text("difficulty"), &[])
            .map(|p| serde_json::json!({ "title": p.title })),
    }
}

/// Who may call a route.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Access {
    /// Anyone past the origin check: the extension asks whether the app runs.
    Open,
    /// Requests with the `X-FocusTrack` header, which a web page can't send
    /// without a CORS preflight that fails.
    Header,
    /// Paired extensions only (#16).
    Paired,
}

/// A route's answer: an HTTP status and a JSON body.
struct Reply {
    status: u16,
    body: String,
}

impl Reply {
    fn json(value: &impl Serialize) -> Reply {
        Reply {
            status: 200,
            body: serde_json::to_string(value).unwrap_or_default(),
        }
    }

    fn error(status: u16, message: impl std::fmt::Display) -> Reply {
        Reply {
            status,
            body: serde_json::json!({ "error": message.to_string() }).to_string(),
        }
    }
}

/// What a route gets once the shared checks passed.
struct Call<'a> {
    shared: &'a Shared,
    conn: Option<&'a rusqlite::Connection>,
    body: &'a str,
}

impl Call<'_> {
    /// The body as JSON; null when it isn't JSON.
    fn json(&self) -> serde_json::Value {
        serde_json::from_str(self.body).unwrap_or_default()
    }
}

const KIB: usize = 1024;

struct Route {
    method: Method,
    path: &'static str,
    access: Access,
    /// Bytes of the request body read (more is cut off); 0 reads none.
    max_body: usize,
    run: fn(&Call) -> Reply,
}

/// The local API. Every route is checked the same way (see [`answer`]).
const ROUTES: &[Route] = &[
    Route {
        method: Method::Get,
        path: "/v1/status",
        access: Access::Open,
        max_body: 0,
        run: status,
    },
    Route {
        method: Method::Get,
        path: "/v1/summary",
        access: Access::Paired,
        max_body: 0,
        run: usage_summary,
    },
    Route {
        method: Method::Post,
        path: "/v1/show",
        access: Access::Header,
        max_body: 0,
        run: show,
    },
    Route {
        method: Method::Post,
        path: "/v1/pair",
        access: Access::Header,
        max_body: 4 * KIB,
        run: pair,
    },
    Route {
        method: Method::Get,
        path: "/v1/quote",
        access: Access::Paired,
        max_body: 0,
        run: quote,
    },
    Route {
        method: Method::Post,
        path: "/v1/goals/toggle",
        access: Access::Paired,
        max_body: 32 * KIB,
        run: toggle_goal,
    },
    Route {
        method: Method::Post,
        path: "/v1/notes",
        access: Access::Paired,
        max_body: 32 * KIB,
        run: add_note,
    },
    Route {
        method: Method::Post,
        path: "/v1/heartbeat",
        access: Access::Paired,
        max_body: 16 * KIB,
        run: heartbeat,
    },
    Route {
        method: Method::Post,
        path: "/v1/unlock",
        access: Access::Paired,
        max_body: 4 * KIB,
        run: unlock,
    },
    Route {
        method: Method::Post,
        path: "/v1/challenge",
        access: Access::Paired,
        max_body: 4 * KIB,
        run: challenge_result,
    },
    Route {
        method: Method::Post,
        path: "/v1/problem",
        access: Access::Paired,
        max_body: 4 * KIB,
        run: add_problem,
    },
    Route {
        method: Method::Post,
        path: "/v1/urge",
        access: Access::Paired,
        max_body: 4 * KIB,
        run: urge,
    },
    Route {
        method: Method::Post,
        path: "/v1/blocked",
        access: Access::Paired,
        max_body: 4 * KIB,
        run: blocked,
    },
    Route {
        method: Method::Post,
        path: "/v1/extend",
        access: Access::Paired,
        max_body: 4 * KIB,
        run: extend,
    },
];

/// A paired browser's request (#16)? Otherwise the answer to give: 403
/// without the header, 401 "not paired", and the attempt is noted so the app
/// can offer to pair.
fn authorised(
    req: &Request,
    conn: Option<&rusqlite::Connection>,
    shared: &Shared,
) -> Result<(), Reply> {
    if header(req, "X-FocusTrack").is_none() {
        return Err(Reply::error(403, "missing header"));
    }
    let token = header(req, "X-FocusTrack-Token");
    if conn
        .and_then(|c| crate::pairing::check(c, token.as_deref()))
        .is_some()
    {
        return Ok(());
    }
    if let Ok(mut seen) = shared.unpaired_seen.lock() {
        *seen = Some(now());
    }
    Err(Reply::error(401, "not paired"))
}

/// Finds the route and runs it after the checks every route shares: who is
/// asking, then the body (up to the route's limit).
fn answer(req: &mut Request, shared: &Shared, conn: Option<&rusqlite::Connection>) -> Reply {
    let Some(route) = ROUTES
        .iter()
        .find(|r| r.method == *req.method() && r.path == req.url())
    else {
        return Reply::error(404, "not found");
    };
    let allowed = match route.access {
        Access::Open => Ok(()),
        Access::Header if header(req, "X-FocusTrack").is_none() => {
            Err(Reply::error(403, "missing header"))
        }
        Access::Header => Ok(()),
        Access::Paired => authorised(req, conn, shared),
    };
    if let Err(reply) = allowed {
        return reply;
    }
    let mut body = String::new();
    if route.max_body > 0
        && req
            .as_reader()
            .take(route.max_body as u64)
            .read_to_string(&mut body)
            .is_err()
    {
        return Reply::error(400, "bad body");
    }
    (route.run)(&Call {
        shared,
        conn,
        body: &body,
    })
}

fn handle(mut req: Request, shared: &Shared, conn: Option<&rusqlite::Connection>) {
    let origin = header(&req, "Origin");
    let origin_ok = origin_allowed(origin.as_deref());
    let cors = cors_origin(origin.as_deref());
    let host_ok = header(&req, "Host").is_some_and(|h| {
        let port = crate::profile::api_port();
        h == format!("127.0.0.1:{port}") || h == format!("localhost:{port}")
    });
    #[cfg(debug_assertions)]
    crate::applog!(
        "[browser] {} {} origin={:?} ok={}",
        req.method(),
        req.url(),
        header(&req, "Origin").map(|o| o.split("://").next().unwrap_or("").to_string()),
        origin_ok && host_ok
    );
    if !origin_ok || !host_ok {
        let _ = req.respond(json_response(
            &cors,
            403,
            Reply::error(403, "forbidden").body,
        ));
        return;
    }
    // Preflights get CORS headers only for extension origins, so web pages fail them.
    if *req.method() == Method::Options {
        let _ = req.respond(with_cors(Response::empty(204), &cors, true));
        return;
    }
    let reply = answer(&mut req, shared, conn);
    let _ = req.respond(json_response(&cors, reply.status, reply.body));
}

// ------------------------------------------------------------------ routes

/// Whether FocusTrack runs; extensions must pair before anything else works.
fn status(c: &Call) -> Reply {
    Reply::json(&serde_json::json!({
        "app": "focustrack",
        "version": env!("CARGO_PKG_VERSION"),
        "tracking": c.shared.website_tracking.load(Ordering::SeqCst),
        "pairing": true,
        "mediaCard": crate::mediacard::state(),
    }))
}

/// Today's usage for the side panel and popup.
fn usage_summary(c: &Call) -> Reply {
    let Some(conn) = c.conn else {
        return Reply::error(500, "database unavailable");
    };
    match summary(conn, c.shared) {
        Ok(s) => Reply::json(&s),
        Err(e) => Reply::error(500, e),
    }
}

/// A second FocusTrack start (without administrator rights) asks this one to
/// show its window.
fn show(c: &Call) -> Reply {
    c.shared.show_requested.store(true, Ordering::SeqCst);
    Reply::json(&serde_json::json!({ "ok": true }))
}

/// Pairing (#16): the code from FocusTrack → Settings gets a token, once.
fn pair(c: &Call) -> Reply {
    #[derive(Deserialize)]
    struct Pair {
        code: String,
        browser: String,
    }
    let Ok(p) = serde_json::from_str::<Pair>(c.body) else {
        return Reply::error(400, "bad json");
    };
    let browser = if BROWSERS.contains(&p.browser.as_str()) {
        p.browser
    } else {
        "browser".into()
    };
    let result = match (c.conn, c.shared.pairing.lock()) {
        (Some(conn), Ok(mut open)) => {
            crate::pairing::claim(conn, &mut open, &p.code, &browser, now())
        }
        _ => Err(crate::pairing::ClaimError::NoPairing),
    };
    use crate::pairing::ClaimError;
    match result {
        Ok(token) => Reply::json(&serde_json::json!({ "token": token })),
        Err(ClaimError::WrongCode) => Reply::error(403, "wrong code"),
        Err(ClaimError::TooManyTries) => Reply::error(429, "too many tries"),
        Err(ClaimError::NoPairing) => Reply::error(409, "no pairing open"),
    }
}

/// A motivational quote for the blocked page (#49); null when turned off.
fn quote(_: &Call) -> Reply {
    Reply::json(&crate::quotes::pick(240))
}

/// A goal ticked off (or not) from the side panel.
fn toggle_goal(c: &Call) -> Reply {
    let Some(conn) = c.conn else {
        return Reply::error(500, "database unavailable");
    };
    let Some(id) = c.json().get("id").and_then(|i| i.as_i64()) else {
        return Reply::error(400, "missing id");
    };
    match crate::goals::toggle_check(conn, id, &crate::analytics::fmt_day(now().date())) {
        Ok(done) => Reply::json(&serde_json::json!({ "done": done })),
        Err(e) => Reply::error(400, e),
    }
}

/// A quick note from the side panel, linked to the running focus session.
fn add_note(c: &Call) -> Reply {
    let Some(conn) = c.conn else {
        return Reply::error(500, "database unavailable");
    };
    let v = c.json();
    let text = v.get("text").and_then(|t| t.as_str()).unwrap_or("").trim();
    if text.is_empty() {
        return Reply::error(400, "empty note");
    }
    let title: String = text.lines().next().unwrap_or("").chars().take(60).collect();
    let session = c
        .shared
        .focus
        .lock()
        .ok()
        .and_then(|f| f.as_ref().map(|a| a.session_id));
    match crate::notes::create(
        conn,
        crate::notes::QUICK_NOTEBOOK,
        &title,
        text,
        session,
        now(),
    ) {
        Ok(n) => Reply::json(&serde_json::json!({ "id": n.id })),
        Err(e) => Reply::error(400, e),
    }
}

/// The active tab's domain, every 30 s and on changes; the answer says what
/// to block.
fn heartbeat(c: &Call) -> Reply {
    let Ok(beat) = serde_json::from_str::<Heartbeat>(c.body) else {
        return Reply::error(400, "bad json");
    };
    if !BROWSERS.contains(&beat.browser.as_str()) {
        return Reply::error(400, "unknown browser");
    }
    let shared = c.shared;
    if beat.checker {
        if let Ok(mut seen) = shared.checker_seen.lock() {
            *seen = Some(now());
        }
    }
    let tracking = shared.website_tracking.load(Ordering::SeqCst);
    if let Ok(mut map) = shared.browsers.lock() {
        let report = BrowserReport {
            domain: if tracking {
                beat.domain.as_deref().and_then(normalize_domain)
            } else {
                None
            },
            focused: beat.focused,
            at: now(),
        };
        map.insert(beat.browser, report);
    }
    let blocked = shared
        .blocklist
        .lock()
        .map(|b| b.clone())
        .unwrap_or_default();
    let focus = crate::focus::status(shared);
    let focus_blocked = shared
        .focus_blocklist
        .lock()
        .map(|b| b.clone())
        .unwrap_or_default();
    let allow_only = shared.focus_allow_sites.lock().ok().and_then(|b| b.clone());
    Reply::json(&HeartbeatReply {
        tracking,
        blocked: &blocked,
        focus_blocked: &focus_blocked,
        focus_allow_only: allow_only.as_deref(),
        focus_ends_at: focus.map(|f| f.plan_ends_at),
        pause: shared.pause_sites.lock().ok().and_then(|p| p.clone()),
        unlock: crate::focus::can_unlock(shared, now())
            && c.conn
                .is_some_and(|conn| crate::challenges::unlock_left(conn, now()).is_ok()),
    })
}

/// LeetCode (#107, #108): solve to unlock a blocked site.
fn unlock(c: &Call) -> Reply {
    leetcode_reply(c, "/v1/unlock")
}

/// LeetCode's result of a submission, read on the user's page.
fn challenge_result(c: &Call) -> Reply {
    leetcode_reply(c, "/v1/challenge")
}

/// A LeetCode problem to add to the list.
fn add_problem(c: &Call) -> Reply {
    leetcode_reply(c, "/v1/problem")
}

fn leetcode_reply(c: &Call, path: &str) -> Reply {
    let result = match c.conn {
        Some(conn) => leetcode(conn, c.shared, path, &c.json()),
        None => Err("database unavailable".into()),
    };
    match result {
        Ok(v) => Reply::json(&v),
        Err(e) => Reply::error(409, e),
    }
}

/// #32: the blocked page was shown, or the pause page answered.
fn urge(c: &Call) -> Reply {
    let urge = serde_json::from_str::<UrgeBody>(c.body).ok().and_then(|u| {
        let domain = normalize_domain(&u.domain)?;
        Some(crate::mindful::Urge {
            kind: "site".into(),
            key: domain.clone(),
            name: domain,
            outcome: u.outcome,
            at: None,
        })
    });
    let Some(urge) = urge else {
        return Reply::error(400, "bad urge");
    };
    if let Ok(mut q) = c.shared.urge_queue.lock() {
        q.push(urge);
    }
    Reply::json(&serde_json::json!({ "ok": true }))
}

/// #125: the blocked page asks which limit closed a site (only its domain is
/// sent) and how many +15 min are left today.
fn blocked(c: &Call) -> Reply {
    site_reply(c, |conn, domain| {
        let t = now();
        let all = crate::limits::current_status(conn, t).map_err(|e| e.to_string())?;
        let (left, per_day) = crate::limits::extensions_left(conn, t)?;
        let limit = crate::limits::limit_for_site(&all, &domain).map(|l| {
            serde_json::json!({
                "name": l.display_name(),
                "limitSecs": l.allowed_secs(),
                "period": l.period,
                "reach": l.reach,
            })
        });
        Ok(serde_json::json!({ "limit": limit, "extensionsLeft": left, "perDay": per_day }))
    })
}

/// #125: +15 min from the blocked page, the same as the app's button.
fn extend(c: &Call) -> Reply {
    site_reply(c, |conn, domain| {
        let t = now();
        let all = crate::limits::current_status(conn, t).map_err(|e| e.to_string())?;
        let Some(limit) = crate::limits::limit_for_site(&all, &domain) else {
            return Err("No limit is blocking this site.".into());
        };
        let left = crate::limits::extend(conn, c.shared, limit.id, t)?;
        Ok(serde_json::json!({ "extensionsLeft": left }))
    })
}

/// A route about one site, `{"domain"}`; errors answer 409 like `/v1/unlock`.
fn site_reply(
    c: &Call,
    run: impl FnOnce(&rusqlite::Connection, String) -> Result<serde_json::Value, String>,
) -> Reply {
    let Some(conn) = c.conn else {
        return Reply::error(409, "database unavailable");
    };
    let domain = c.json()["domain"].as_str().and_then(normalize_domain);
    let Some(domain) = domain else {
        return Reply::error(409, "bad domain");
    };
    match run(conn, domain) {
        Ok(v) => Reply::json(&v),
        Err(e) => Reply::error(409, e),
    }
}

fn serve(server: &Server, shared: &Shared, conn: Option<&rusqlite::Connection>) {
    for req in server.incoming_requests() {
        handle(req, shared, conn);
    }
}

pub fn spawn_server(shared: Arc<Shared>, db_path: std::path::PathBuf) {
    thread::Builder::new()
        .name("focustrack-browser-api".into())
        .spawn(move || {
            let port = crate::profile::api_port();
            let server = match Server::http(("127.0.0.1", port)) {
                Ok(s) => s,
                Err(e) => {
                    crate::applog!("[browser] cannot listen on 127.0.0.1:{port}: {e}");
                    return;
                }
            };
            shared.server_running.store(true, Ordering::SeqCst);
            let conn = crate::db::open(&db_path)
                .map_err(|e| crate::applog!("[browser] database: {e}"))
                .ok();
            serve(&server, &shared, conn.as_ref());
            shared.server_running.store(false, Ordering::SeqCst);
        })
        .expect("failed to spawn browser API thread");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    /// Runs the real request handler on a spare port and talks raw HTTP to it,
    /// the way each kind of client would.
    /// The real request handler on a spare port, with an in-memory database.
    struct TestApi {
        port: u16,
        shared: Arc<Shared>,
    }

    impl TestApi {
        fn start() -> TestApi {
            let server = Server::http("127.0.0.1:0").unwrap();
            let port = server.server_addr().to_ip().unwrap().port();
            let shared = Arc::new(Shared::new(false, 300));
            let server_shared = shared.clone();
            thread::spawn(move || {
                let conn = crate::db::open_in_memory().unwrap();
                serve(&server, &server_shared, Some(&conn));
            });
            TestApi { port, shared }
        }

        /// Sends a raw HTTP request and returns the raw response.
        fn send(&self, raw: &str) -> String {
            use std::io::Write;
            let mut s = std::net::TcpStream::connect(("127.0.0.1", self.port)).unwrap();
            s.write_all(raw.as_bytes()).unwrap();
            let mut out = String::new();
            let _ = s.read_to_string(&mut out);
            out
        }

        fn host() -> String {
            format!("Host: 127.0.0.1:{}", crate::profile::api_port())
        }

        /// Pairs an extension and returns the headers a paired one sends.
        fn paired_headers(&self) -> String {
            let p = crate::pairing::start(crate::pairing::now());
            let code = p.code.clone();
            *self.shared.pairing.lock().unwrap() = Some(p);
            let body = format!(r#"{{"code":"{code}","browser":"chrome"}}"#);
            let r = self.send(&format!(
                "POST /v1/pair HTTP/1.1\r\n{}\r\nOrigin: chrome-extension://abc\r\nX-FocusTrack: 1\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                Self::host(),
                body.len()
            ));
            let token = &r.split("\"token\":\"").nth(1).expect("a token")[..64];
            format!("X-FocusTrack: 1\r\nX-FocusTrack-Token: {token}\r\n")
        }
    }

    /// Status line and body of a raw response, e.g. `401 {"error":"not paired"}`.
    fn outcome(raw: &str) -> String {
        let status = raw.get(9..12).unwrap_or("???");
        let body = raw.split("\r\n\r\n").nth(1).unwrap_or("");
        format!("{status} {body}")
    }

    #[test]
    fn http_behaviour_for_extensions_and_web_pages() {
        let api = TestApi::start();
        let shared = api.shared.clone();
        let send = |raw: &str| api.send(raw);
        let host = TestApi::host();
        let get = |origin: &str, extra: &str| {
            send(&format!(
                "GET /v1/summary HTTP/1.1\r\n{host}\r\n{origin}{extra}Connection: close\r\n\r\n"
            ))
        };
        let pair = |code: &str| {
            let body = format!(r#"{{"code":"{code}","browser":"chrome"}}"#);
            send(&format!(
                "POST /v1/pair HTTP/1.1\r\n{host}\r\nOrigin: chrome-extension://abc\r\nX-FocusTrack: 1\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            ))
        };

        // #16: an extension that hasn't paired gets "not paired", and the app notices.
        let r = get("Origin: chrome-extension://abc\r\n", "X-FocusTrack: 1\r\n");
        assert!(
            r.starts_with("HTTP/1.1 401") && r.contains("not paired"),
            "{r}"
        );
        assert!(shared.unpaired_seen.lock().unwrap().is_some());
        // No pairing open in Settings: no token.
        assert!(pair("123456").starts_with("HTTP/1.1 409"));
        // Settings opens a pairing; a wrong code is refused, the right one gets a token.
        let code = {
            let p = crate::pairing::start(crate::pairing::now());
            let c = p.code.clone();
            *shared.pairing.lock().unwrap() = Some(p);
            c
        };
        let wrong = if code == "000000" { "000001" } else { "000000" };
        assert!(pair(wrong).starts_with("HTTP/1.1 403"));
        let r = pair(&code);
        assert!(r.starts_with("HTTP/1.1 200"), "{r}");
        let token = r.split("\"token\":\"").nth(1).unwrap()[..64].to_string();
        assert!(pair(&code).starts_with("HTTP/1.1 409"), "a code works once");
        let tok = format!("X-FocusTrack: 1\r\nX-FocusTrack-Token: {token}\r\n");
        let wrong_tok = format!(
            "X-FocusTrack: 1\r\nX-FocusTrack-Token: {}\r\n",
            "0".repeat(64)
        );
        assert!(get("Origin: chrome-extension://abc\r\n", &wrong_tok).starts_with("HTTP/1.1 401"));

        // Firefox: opaque origin with the header and token -> allowed.
        assert!(get("Origin: null\r\n", &tok).starts_with("HTTP/1.1 200"));
        // Chrome/Firefox extension origin -> allowed, and CORS echoes the origin.
        let r = get("Origin: moz-extension://abc\r\n", &tok);
        assert!(r.starts_with("HTTP/1.1 200"), "{r}");
        assert!(
            r.contains("Access-Control-Allow-Origin: moz-extension://abc"),
            "{r}"
        );
        // Preflight from an extension gets CORS approval (the token header included)…
        let pre = |origin: &str| {
            send(&format!(
                "OPTIONS /v1/summary HTTP/1.1\r\n{host}\r\nOrigin: {origin}\r\nAccess-Control-Request-Method: GET\r\nAccess-Control-Request-Headers: x-focustrack\r\nConnection: close\r\n\r\n"
            ))
        };
        let ok = pre("chrome-extension://abc");
        assert!(
            ok.contains(
                "Access-Control-Allow-Headers: Content-Type, X-FocusTrack, X-FocusTrack-Token"
            ),
            "{ok}"
        );
        // …but web pages don't, so browsers never send their real request.
        assert!(!pre("https://evil.example").contains("Access-Control-Allow-Origin"));
        assert!(!pre("null").contains("Access-Control-Allow-Origin"));
        // Direct web-page requests and missing headers are refused, token or not.
        assert!(get("Origin: https://evil.example\r\n", &tok).starts_with("HTTP/1.1 403"));
        assert!(get("Origin: null\r\n", "").starts_with("HTTP/1.1 403"));
        let rebinding = send(&format!("GET /v1/summary HTTP/1.1\r\nHost: evil.example:17865\r\n{tok}Connection: close\r\n\r\n"));
        assert!(rebinding.starts_with("HTTP/1.1 403"));

        // The blocked page's quote (#49): a paired extension only, with text and author.
        let quote = |extra: &str| {
            send(&format!(
                "GET /v1/quote HTTP/1.1\r\n{host}\r\nOrigin: chrome-extension://abc\r\n{extra}Connection: close\r\n\r\n"
            ))
        };
        let q = quote(&tok);
        assert!(
            q.starts_with("HTTP/1.1 200") && q.contains("\"author\""),
            "{q}"
        );
        assert!(quote("").starts_with("HTTP/1.1 403"));
        assert!(quote("X-FocusTrack: 1\r\n").starts_with("HTTP/1.1 401"));
        // #32: the blocked page reports an urge; only a paired extension can.
        let urge = |extra: &str| {
            let body = r#"{"domain":"www.YouTube.com","outcome":"blocked"}"#;
            send(&format!(
                "POST /v1/urge HTTP/1.1\r\n{host}\r\nOrigin: chrome-extension://abc\r\n{extra}Content-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            ))
        };
        assert!(urge("X-FocusTrack: 1\r\n").starts_with("HTTP/1.1 401"));
        assert!(urge(&tok).starts_with("HTTP/1.1 200"));
        let queued = shared.urge_queue.lock().unwrap().clone();
        assert_eq!(queued.len(), 1);
        assert_eq!(
            (queued[0].key.as_str(), queued[0].kind.as_str()),
            ("youtube.com", "site")
        );
        // Status stays open (the extension checks whether the app runs), and says pairing is needed.
        let st = send(&format!(
            "GET /v1/status HTTP/1.1\r\n{host}\r\nConnection: close\r\n\r\n"
        ));
        assert!(
            st.starts_with("HTTP/1.1 200") && st.contains("\"pairing\":true"),
            "{st}"
        );
    }

    /// Every route's answer to who is asking and what they send. The handler's
    /// shared checks (origin, header, pairing, body) are the same for all.
    #[test]
    fn every_route_answers_as_before() {
        let api = TestApi::start();
        let tok = api.paired_headers();
        let request = |method: &str, path: &str, headers: &str, body: &str| {
            outcome(&api.send(&format!(
                "{method} {path} HTTP/1.1\r\n{}\r\nOrigin: chrome-extension://abc\r\n{headers}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
                TestApi::host(),
                body.len()
            )))
        };
        let header = "X-FocusTrack: 1\r\n";
        let json_status = |r: &str| r.split(' ').next().unwrap_or("").to_string();

        // Who may ask: (method, path, status without the header, with the header only).
        let routes = [
            ("GET", "/v1/status", "200", "200"),
            ("GET", "/v1/summary", "403", "401"),
            ("GET", "/v1/quote", "403", "401"),
            ("POST", "/v1/show", "403", "200"),
            ("POST", "/v1/pair", "403", "409"),
            ("POST", "/v1/heartbeat", "403", "401"),
            ("POST", "/v1/goals/toggle", "403", "401"),
            ("POST", "/v1/notes", "403", "401"),
            ("POST", "/v1/unlock", "403", "401"),
            ("POST", "/v1/challenge", "403", "401"),
            ("POST", "/v1/problem", "403", "401"),
            ("POST", "/v1/urge", "403", "401"),
            ("POST", "/v1/blocked", "403", "401"),
            ("POST", "/v1/extend", "403", "401"),
            ("GET", "/v1/nothing-here", "404", "404"),
            ("POST", "/v1/status", "404", "404"),
        ];
        for (method, path, bare, with_header) in routes {
            let body = if path == "/v1/pair" {
                r#"{"code":"1","browser":"x"}"#
            } else {
                "{}"
            };
            assert_eq!(
                json_status(&request(method, path, "", body)),
                bare,
                "{method} {path} without the header"
            );
            assert_eq!(
                json_status(&request(method, path, header, body)),
                with_header,
                "{method} {path} with the header"
            );
        }
        assert_eq!(
            request("POST", "/v1/summary", &tok, ""),
            r#"404 {"error":"not found"}"#
        );

        // What a paired extension gets for good and bad bodies.
        let cases = [
            (
                "POST",
                "/v1/heartbeat",
                r#"{"browser":"chrome","domain":"www.Example.com","focused":true}"#,
                "200",
            ),
            (
                "POST",
                "/v1/heartbeat",
                r#"{"browser":"netscape","domain":"a.com","focused":true}"#,
                r#"400 {"error":"unknown browser"}"#,
            ),
            (
                "POST",
                "/v1/heartbeat",
                "not json",
                r#"400 {"error":"bad json"}"#,
            ),
            (
                "POST",
                "/v1/goals/toggle",
                "{}",
                r#"400 {"error":"missing id"}"#,
            ),
            (
                "POST",
                "/v1/goals/toggle",
                r#"{"id":1}"#,
                r#"400 {"error":"That goal no longer exists"}"#,
            ),
            (
                "POST",
                "/v1/notes",
                r#"{"text":"  "}"#,
                r#"400 {"error":"empty note"}"#,
            ),
            (
                "POST",
                "/v1/notes",
                r#"{"text":"Idea\nmore"}"#,
                r#"200 {"id":1}"#,
            ),
            (
                "POST",
                "/v1/unlock",
                r#"{"domain":"bad domain!"}"#,
                r#"409 {"error":"bad domain"}"#,
            ),
            (
                "POST",
                "/v1/unlock",
                r#"{"domain":"youtube.com"}"#,
                r#"409 {"error":"Focus first isn't what's blocking this site."}"#,
            ),
            (
                "POST",
                "/v1/challenge",
                r#"{"slug":"???"}"#,
                r#"409 {"error":"bad problem"}"#,
            ),
            (
                "POST",
                "/v1/challenge",
                r#"{"slug":"two-sum","result":"Accepted"}"#,
                r#"200 {"accepted":false,"minutes":10,"opened":null}"#,
            ),
            (
                "POST",
                "/v1/urge",
                r#"{"domain":"","outcome":"blocked"}"#,
                r#"400 {"error":"bad urge"}"#,
            ),
            (
                "POST",
                "/v1/urge",
                "not json",
                r#"400 {"error":"bad urge"}"#,
            ),
            (
                "POST",
                "/v1/pair",
                "not json",
                r#"400 {"error":"bad json"}"#,
            ),
            ("POST", "/v1/show", "", r#"200 {"ok":true}"#),
            (
                "POST",
                "/v1/blocked",
                r#"{"domain":"www.Example.com"}"#,
                r#"200 {"extensionsLeft":1,"limit":null,"perDay":1}"#,
            ),
            (
                "POST",
                "/v1/blocked",
                r#"{"domain":"bad domain!"}"#,
                r#"409 {"error":"bad domain"}"#,
            ),
            (
                "POST",
                "/v1/extend",
                r#"{"domain":"example.com"}"#,
                r#"409 {"error":"No limit is blocking this site."}"#,
            ),
        ];
        for (method, path, body, want) in cases {
            let got = request(method, path, &tok, body);
            if want.len() == 3 {
                assert_eq!(json_status(&got), want, "{path} {body}");
            } else {
                assert_eq!(got, want, "{path} {body}");
            }
        }
        // The heartbeat's report reached the shared state, normalised.
        let report = api
            .shared
            .browsers
            .lock()
            .unwrap()
            .get("chrome")
            .cloned()
            .unwrap();
        assert_eq!(report.domain.as_deref(), Some("example.com"));
        assert!(api.shared.show_requested.load(Ordering::SeqCst));
    }

    #[test]
    fn origins_and_cors() {
        assert!(origin_allowed(None));
        assert!(
            origin_allowed(Some("null")),
            "Firefox may send an opaque origin"
        );
        assert!(origin_allowed(Some("moz-extension://abc")));
        assert!(origin_allowed(Some("chrome-extension://abc")));
        assert!(!origin_allowed(Some("https://evil.example")));
        assert!(!origin_allowed(Some("http://localhost:3000")));
        assert_eq!(
            cors_origin(Some("moz-extension://abc")).as_deref(),
            Some("moz-extension://abc")
        );
        assert_eq!(
            cors_origin(Some("null")),
            None,
            "never grant CORS to opaque origins"
        );
        assert_eq!(cors_origin(Some("https://evil.example")), None);
        assert_eq!(cors_origin(None), None);
    }

    #[test]
    fn domains_are_normalized() {
        assert_eq!(
            normalize_domain("WWW.YouTube.com").as_deref(),
            Some("youtube.com")
        );
        assert_eq!(
            normalize_domain("github.com.").as_deref(),
            Some("github.com")
        );
        assert_eq!(normalize_domain("localhost").as_deref(), Some("localhost"));
        assert_eq!(normalize_domain(""), None);
        assert_eq!(normalize_domain("evil.com/path"), None);
        assert_eq!(normalize_domain("a..b"), None);
        assert_eq!(normalize_domain("<script>"), None);
    }

    /// #125: the blocked page reads a used-up limit and adds 15 minutes to it.
    #[test]
    fn blocked_page_reads_and_extends_a_used_up_limit() {
        let conn = crate::db::open_in_memory().unwrap();
        let shared = Shared::new(false, 300);
        let t = now();
        let yt = crate::db::get_or_create_website(&conn, "youtube.com", t).unwrap();
        conn.execute(
            "INSERT INTO usage_limits (target_type, target_id, daily_limit_secs, action, reach, period)
             VALUES ('website', ?1, 0, 'block', 'all', 'week')",
            [yt],
        )
        .unwrap();
        crate::db::set_setting(&conn, "overrides_per_day", "2").unwrap();
        shared.blocklist.lock().unwrap().push("youtube.com".into());
        let call = |run: fn(&Call) -> Reply, body: &str| {
            let r = run(&Call {
                shared: &shared,
                conn: Some(&conn),
                body,
            });
            format!("{} {}", r.status, r.body)
        };
        assert_eq!(
            call(blocked, r#"{"domain":"m.youtube.com"}"#),
            r#"200 {"extensionsLeft":2,"limit":{"limitSecs":0,"name":"youtube.com","period":"week","reach":"all"},"perDay":2}"#
        );
        assert_eq!(
            call(blocked, r#"{"domain":"vimeo.com"}"#),
            r#"200 {"extensionsLeft":2,"limit":null,"perDay":2}"#
        );
        assert_eq!(
            call(extend, r#"{"domain":"www.youtube.com"}"#),
            r#"200 {"extensionsLeft":1}"#
        );
        assert!(shared.blocklist.lock().unwrap().is_empty());
        assert_eq!(
            call(extend, r#"{"domain":"youtube.com"}"#),
            r#"200 {"extensionsLeft":0}"#
        );
        assert_eq!(
            call(extend, r#"{"domain":"youtube.com"}"#),
            r#"409 {"error":"You've used all 2 extensions for today"}"#
        );
        assert!(call(blocked, r#"{"domain":"youtube.com"}"#).contains(r#""limitSecs":1800"#));
    }
}
