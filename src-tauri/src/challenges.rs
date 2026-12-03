//! Learning tracks and timed challenges (#107). LeetCode is the first track;
//! others (System Design, Databases…) are another entry in `TRACKS`.
//!
//! The list holds only titles, links, difficulty and topics, written by hand.
//! FocusTrack never contacts the site: links open in the user's own browser.
//! Results are what the user says, so they're `verified: false` ("Unverified").
//! Each challenge is one shared setting (`study.challenge:<id>`), like study
//! entries. Computers only.

use crate::db;
use crate::study::{load, one, put};
use chrono::{Duration, NaiveDateTime};
use rand::seq::SliceRandom;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};

pub(crate) const PREFIX: &str = "study.challenge:";
/// Random skips this many of the newest challenges, even when all were tried.
const NO_REPEAT: usize = 10;

pub struct Track {
    pub id: &'static str,
    pub name: &'static str,
    /// The item's link is this plus its ID plus "/".
    pub base: &'static str,
    /// (ID, title, difficulty, topics)
    pub items: &'static [(
        &'static str,
        &'static str,
        &'static str,
        &'static [&'static str],
    )],
}

pub const TRACKS: &[Track] = &[Track {
    id: "leetcode",
    name: "LeetCode",
    base: "https://leetcode.com/problems/",
    items: &[
        ("two-sum", "Two Sum", "easy", &["Arrays", "Hash tables"]),
        (
            "valid-parentheses",
            "Valid Parentheses",
            "easy",
            &["Stacks", "Strings"],
        ),
        (
            "merge-two-sorted-lists",
            "Merge Two Sorted Lists",
            "easy",
            &["Linked lists"],
        ),
        (
            "best-time-to-buy-and-sell-stock",
            "Best Time to Buy and Sell Stock",
            "easy",
            &["Arrays"],
        ),
        (
            "valid-palindrome",
            "Valid Palindrome",
            "easy",
            &["Two pointers", "Strings"],
        ),
        (
            "invert-binary-tree",
            "Invert Binary Tree",
            "easy",
            &["Trees"],
        ),
        (
            "valid-anagram",
            "Valid Anagram",
            "easy",
            &["Hash tables", "Strings"],
        ),
        (
            "binary-search",
            "Binary Search",
            "easy",
            &["Binary search", "Arrays"],
        ),
        (
            "linked-list-cycle",
            "Linked List Cycle",
            "easy",
            &["Linked lists", "Two pointers"],
        ),
        (
            "maximum-depth-of-binary-tree",
            "Maximum Depth of Binary Tree",
            "easy",
            &["Trees"],
        ),
        (
            "contains-duplicate",
            "Contains Duplicate",
            "easy",
            &["Arrays", "Hash tables"],
        ),
        (
            "climbing-stairs",
            "Climbing Stairs",
            "easy",
            &["Dynamic programming"],
        ),
        (
            "reverse-linked-list",
            "Reverse Linked List",
            "easy",
            &["Linked lists"],
        ),
        ("same-tree", "Same Tree", "easy", &["Trees"]),
        ("majority-element", "Majority Element", "easy", &["Arrays"]),
        (
            "single-number",
            "Single Number",
            "easy",
            &["Bit manipulation"],
        ),
        (
            "number-of-1-bits",
            "Number of 1 Bits",
            "easy",
            &["Bit manipulation"],
        ),
        (
            "missing-number",
            "Missing Number",
            "easy",
            &["Bit manipulation", "Arrays"],
        ),
        ("flood-fill", "Flood Fill", "easy", &["Graphs"]),
        ("last-stone-weight", "Last Stone Weight", "easy", &["Heaps"]),
        ("3sum", "3Sum", "medium", &["Arrays", "Two pointers"]),
        (
            "product-of-array-except-self",
            "Product of Array Except Self",
            "medium",
            &["Arrays"],
        ),
        (
            "maximum-subarray",
            "Maximum Subarray",
            "medium",
            &["Arrays", "Dynamic programming"],
        ),
        (
            "container-with-most-water",
            "Container With Most Water",
            "medium",
            &["Two pointers"],
        ),
        (
            "longest-substring-without-repeating-characters",
            "Longest Substring Without Repeating Characters",
            "medium",
            &["Sliding window", "Strings"],
        ),
        (
            "group-anagrams",
            "Group Anagrams",
            "medium",
            &["Hash tables", "Strings"],
        ),
        (
            "top-k-frequent-elements",
            "Top K Frequent Elements",
            "medium",
            &["Heaps", "Hash tables"],
        ),
        (
            "longest-consecutive-sequence",
            "Longest Consecutive Sequence",
            "medium",
            &["Arrays", "Hash tables"],
        ),
        (
            "search-in-rotated-sorted-array",
            "Search in Rotated Sorted Array",
            "medium",
            &["Binary search"],
        ),
        (
            "find-minimum-in-rotated-sorted-array",
            "Find Minimum in Rotated Sorted Array",
            "medium",
            &["Binary search"],
        ),
        (
            "koko-eating-bananas",
            "Koko Eating Bananas",
            "medium",
            &["Binary search"],
        ),
        (
            "number-of-islands",
            "Number of Islands",
            "medium",
            &["Graphs"],
        ),
        ("clone-graph", "Clone Graph", "medium", &["Graphs"]),
        ("course-schedule", "Course Schedule", "medium", &["Graphs"]),
        ("rotting-oranges", "Rotting Oranges", "medium", &["Graphs"]),
        (
            "pacific-atlantic-water-flow",
            "Pacific Atlantic Water Flow",
            "medium",
            &["Graphs"],
        ),
        (
            "binary-tree-level-order-traversal",
            "Binary Tree Level Order Traversal",
            "medium",
            &["Trees"],
        ),
        (
            "validate-binary-search-tree",
            "Validate Binary Search Tree",
            "medium",
            &["Trees"],
        ),
        (
            "kth-smallest-element-in-a-bst",
            "Kth Smallest Element in a BST",
            "medium",
            &["Trees"],
        ),
        (
            "lowest-common-ancestor-of-a-binary-tree",
            "Lowest Common Ancestor of a Binary Tree",
            "medium",
            &["Trees"],
        ),
        (
            "implement-trie-prefix-tree",
            "Implement Trie (Prefix Tree)",
            "medium",
            &["Tries"],
        ),
        (
            "coin-change",
            "Coin Change",
            "medium",
            &["Dynamic programming"],
        ),
        (
            "house-robber",
            "House Robber",
            "medium",
            &["Dynamic programming"],
        ),
        (
            "longest-increasing-subsequence",
            "Longest Increasing Subsequence",
            "medium",
            &["Dynamic programming"],
        ),
        (
            "word-break",
            "Word Break",
            "medium",
            &["Dynamic programming", "Strings"],
        ),
        (
            "unique-paths",
            "Unique Paths",
            "medium",
            &["Dynamic programming"],
        ),
        (
            "longest-common-subsequence",
            "Longest Common Subsequence",
            "medium",
            &["Dynamic programming", "Strings"],
        ),
        ("jump-game", "Jump Game", "medium", &["Greedy", "Arrays"]),
        (
            "merge-intervals",
            "Merge Intervals",
            "medium",
            &["Intervals", "Arrays"],
        ),
        (
            "insert-interval",
            "Insert Interval",
            "medium",
            &["Intervals"],
        ),
        (
            "non-overlapping-intervals",
            "Non-overlapping Intervals",
            "medium",
            &["Intervals", "Greedy"],
        ),
        (
            "combination-sum",
            "Combination Sum",
            "medium",
            &["Backtracking"],
        ),
        ("permutations", "Permutations", "medium", &["Backtracking"]),
        ("subsets", "Subsets", "medium", &["Backtracking"]),
        ("word-search", "Word Search", "medium", &["Backtracking"]),
        (
            "lru-cache",
            "LRU Cache",
            "medium",
            &["Design", "Linked lists"],
        ),
        ("min-stack", "Min Stack", "medium", &["Stacks", "Design"]),
        (
            "daily-temperatures",
            "Daily Temperatures",
            "medium",
            &["Stacks"],
        ),
        (
            "kth-largest-element-in-an-array",
            "Kth Largest Element in an Array",
            "medium",
            &["Heaps"],
        ),
        (
            "add-two-numbers",
            "Add Two Numbers",
            "medium",
            &["Linked lists"],
        ),
        (
            "remove-nth-node-from-end-of-list",
            "Remove Nth Node From End of List",
            "medium",
            &["Linked lists", "Two pointers"],
        ),
        (
            "set-matrix-zeroes",
            "Set Matrix Zeroes",
            "medium",
            &["Arrays"],
        ),
        ("spiral-matrix", "Spiral Matrix", "medium", &["Arrays"]),
        ("rotate-image", "Rotate Image", "medium", &["Arrays"]),
        (
            "task-scheduler",
            "Task Scheduler",
            "medium",
            &["Greedy", "Heaps"],
        ),
        (
            "trapping-rain-water",
            "Trapping Rain Water",
            "hard",
            &["Two pointers", "Stacks"],
        ),
        (
            "median-of-two-sorted-arrays",
            "Median of Two Sorted Arrays",
            "hard",
            &["Binary search"],
        ),
        (
            "minimum-window-substring",
            "Minimum Window Substring",
            "hard",
            &["Sliding window", "Strings"],
        ),
        (
            "sliding-window-maximum",
            "Sliding Window Maximum",
            "hard",
            &["Sliding window"],
        ),
        (
            "merge-k-sorted-lists",
            "Merge k Sorted Lists",
            "hard",
            &["Heaps", "Linked lists"],
        ),
        (
            "binary-tree-maximum-path-sum",
            "Binary Tree Maximum Path Sum",
            "hard",
            &["Trees"],
        ),
        (
            "serialize-and-deserialize-binary-tree",
            "Serialize and Deserialize Binary Tree",
            "hard",
            &["Trees", "Design"],
        ),
        (
            "find-median-from-data-stream",
            "Find Median from Data Stream",
            "hard",
            &["Heaps", "Design"],
        ),
        ("word-ladder", "Word Ladder", "hard", &["Graphs"]),
        (
            "word-search-ii",
            "Word Search II",
            "hard",
            &["Tries", "Backtracking"],
        ),
        ("n-queens", "N-Queens", "hard", &["Backtracking"]),
        (
            "edit-distance",
            "Edit Distance",
            "medium",
            &["Dynamic programming", "Strings"],
        ),
        (
            "largest-rectangle-in-histogram",
            "Largest Rectangle in Histogram",
            "hard",
            &["Stacks"],
        ),
        (
            "burst-balloons",
            "Burst Balloons",
            "hard",
            &["Dynamic programming"],
        ),
        (
            "regular-expression-matching",
            "Regular Expression Matching",
            "hard",
            &["Dynamic programming", "Strings"],
        ),
    ],
}];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    pub title: String,
    pub difficulty: String,
    pub topics: Vec<String>,
    pub attempts: i64,
    pub solved: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Challenge {
    pub id: String,
    pub track: String,
    pub item: String,
    pub title: String,
    pub difficulty: String,
    pub topics: Vec<String>,
    pub url: String,
    /// `YYYY-MM-DD HH:MM:SS`
    pub start: String,
    pub end: Option<String>,
    pub limit_mins: i64,
    /// `running` | `accepted` | `not_accepted` | `timed_out` | `given_up`
    pub outcome: String,
    /// Read from the site's own result (#108); false: the user's word.
    pub verified: bool,
    /// The device it runs on.
    pub device: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackInfo {
    pub id: String,
    pub name: String,
    pub topics: Vec<String>,
    pub items: Vec<Item>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub tracks: Vec<TrackInfo>,
    pub active: Option<Challenge>,
    /// Newest first, finished ones.
    pub history: Vec<Challenge>,
}

/// All challenges, oldest first.
pub fn all(conn: &Connection) -> rusqlite::Result<Vec<Challenge>> {
    let mut v: Vec<Challenge> = load(conn, PREFIX)?;
    v.sort_by(|a, b| (&a.start, &a.id).cmp(&(&b.start, &b.id)));
    Ok(v)
}

fn me(conn: &Connection) -> String {
    db::get_setting(conn, "device_id")
        .ok()
        .flatten()
        .unwrap_or_default()
}

fn due(c: &Challenge) -> Option<NaiveDateTime> {
    db::parse_time(&c.start).map(|s| s + Duration::minutes(c.limit_mins))
}

/// Ends this device's challenges whose time is up; returns them.
pub fn expire(conn: &Connection, now: NaiveDateTime) -> Result<Vec<Challenge>, String> {
    let me = me(conn);
    let mut out = Vec::new();
    for mut c in all(conn).map_err(|e| e.to_string())? {
        if c.outcome != "running" || c.device != me {
            continue;
        }
        let Some(end) = due(&c).filter(|d| *d <= now) else {
            continue;
        };
        c.outcome = "timed_out".into();
        c.end = Some(db::fmt_time(end));
        put(conn, PREFIX, &c.id, &c)?;
        out.push(c);
    }
    Ok(out)
}

pub fn overview(conn: &Connection) -> rusqlite::Result<Overview> {
    let list = all(conn)?;
    let me = me(conn);
    let tracks = TRACKS
        .iter()
        .map(|t| {
            let mut topics: Vec<String> = t
                .items
                .iter()
                .flat_map(|i| i.3.iter().map(|s| s.to_string()))
                .collect();
            topics.sort();
            topics.dedup();
            TrackInfo {
                id: t.id.into(),
                name: t.name.into(),
                topics,
                items: t
                    .items
                    .iter()
                    .map(|(id, title, difficulty, topics)| {
                        let mine = list.iter().filter(|c| c.track == t.id && c.item == *id);
                        Item {
                            id: id.to_string(),
                            title: title.to_string(),
                            difficulty: difficulty.to_string(),
                            topics: topics.iter().map(|s| s.to_string()).collect(),
                            attempts: mine.clone().count() as i64,
                            solved: mine.clone().any(|c| c.outcome == "accepted"),
                        }
                    })
                    .collect(),
            }
        })
        .collect();
    Ok(Overview {
        tracks,
        active: list
            .iter()
            .find(|c| c.outcome == "running" && c.device == me)
            .cloned(),
        history: list
            .into_iter()
            .rev()
            .filter(|c| c.outcome != "running")
            .take(100)
            .collect(),
    })
}

/// What to start: a chosen item, or a random one with these filters.
#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Choice {
    pub track: String,
    pub item: Option<String>,
    pub difficulty: Option<String>,
    pub topic: Option<String>,
    pub limit_mins: i64,
}

pub fn start(conn: &Connection, c: &Choice, now: NaiveDateTime) -> Result<Challenge, String> {
    if !(5..=180).contains(&c.limit_mins) {
        return Err("Choose a time limit between 5 minutes and 3 hours".into());
    }
    expire(conn, now)?;
    let list = all(conn).map_err(|e| e.to_string())?;
    let device = me(conn);
    if list
        .iter()
        .any(|x| x.outcome == "running" && x.device == device)
    {
        return Err("A challenge is already running. Finish it first.".into());
    }
    let track = TRACKS
        .iter()
        .find(|t| t.id == c.track)
        .ok_or("Unknown track")?;
    let given = |s: &Option<String>| s.clone().filter(|v| !v.is_empty());
    let picked = if let Some(id) = given(&c.item) {
        track
            .items
            .iter()
            .find(|i| i.0 == id)
            .ok_or("That problem isn't in the list")?
    } else {
        let (difficulty, topic) = (given(&c.difficulty), given(&c.topic));
        let matching: Vec<_> = track
            .items
            .iter()
            .filter(|i| difficulty.as_deref().is_none_or(|d| i.2 == d))
            .filter(|i| topic.as_deref().is_none_or(|t| i.3.contains(&t)))
            .collect();
        if matching.is_empty() {
            return Err("No problem matches. Choose another difficulty or topic.".into());
        }
        let tries = |id: &str| {
            list.iter()
                .filter(|x| x.track == track.id && x.item == id)
                .count()
        };
        let recent: Vec<&str> = list
            .iter()
            .rev()
            .filter(|x| x.track == track.id)
            .take(NO_REPEAT)
            .map(|x| x.item.as_str())
            .collect();
        // The least tried ones first, and not one from just now if avoidable.
        let fewest = matching.iter().map(|i| tries(i.0)).min().unwrap_or(0);
        let least: Vec<_> = matching
            .iter()
            .copied()
            .filter(|i| tries(i.0) == fewest)
            .collect();
        let fresh: Vec<_> = least
            .iter()
            .copied()
            .filter(|i| !recent.contains(&i.0))
            .collect();
        let pool = if fresh.is_empty() { least } else { fresh };
        pool.choose(&mut rand::thread_rng())
            .copied()
            .ok_or("No problem matches")?
    };
    let ch = Challenge {
        id: focustrack_sync_proto::new_id(),
        track: track.id.into(),
        item: picked.0.into(),
        title: picked.1.into(),
        difficulty: picked.2.into(),
        topics: picked.3.iter().map(|s| s.to_string()).collect(),
        url: format!("{}{}/", track.base, picked.0),
        start: db::fmt_time(now),
        end: None,
        limit_mins: c.limit_mins,
        outcome: "running".into(),
        verified: false,
        device,
    };
    put(conn, PREFIX, &ch.id, &ch)?;
    Ok(ch)
}

/// The user says how it went. After the time limit it's "timed out" whatever they say.
pub fn finish(
    conn: &Connection,
    id: &str,
    outcome: &str,
    now: NaiveDateTime,
) -> Result<Challenge, String> {
    if !matches!(outcome, "accepted" | "not_accepted" | "given_up") {
        return Err("Unknown result".into());
    }
    expire(conn, now)?;
    let mut c: Challenge = one(conn, PREFIX, id).ok_or("That challenge no longer exists")?;
    if c.outcome != "running" {
        return Ok(c); // already finished (time ran out)
    }
    c.outcome = outcome.into();
    c.end = Some(db::fmt_time(now));
    put(conn, PREFIX, &c.id, &c)?;
    Ok(c)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    fn at(h: u32, m: u32) -> NaiveDateTime {
        chrono::NaiveDate::from_ymd_opt(2026, 12, 3)
            .unwrap()
            .and_hms_opt(h, m, 0)
            .unwrap()
    }

    fn pick(difficulty: &str, topic: &str) -> Choice {
        Choice {
            track: "leetcode".into(),
            difficulty: Some(difficulty.into()),
            topic: Some(topic.into()),
            limit_mins: 30,
            ..Default::default()
        }
    }

    #[test]
    fn the_list_is_sound() {
        for t in TRACKS {
            let ids: HashSet<_> = t.items.iter().map(|i| i.0).collect();
            assert_eq!(ids.len(), t.items.len(), "no item twice");
            for (id, title, d, topics) in t.items {
                assert!(id
                    .chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-'));
                assert!(!title.is_empty() && !topics.is_empty(), "{id}");
                assert!(["easy", "medium", "hard"].contains(d), "{id}");
            }
        }
    }

    #[test]
    fn random_respects_filters_and_avoids_repeats() {
        let conn = db::open_in_memory().unwrap();
        let mut seen = HashSet::new();
        let wanted = TRACKS[0]
            .items
            .iter()
            .filter(|i| i.2 == "medium" && i.3.contains(&"Graphs"))
            .count();
        for n in 0..wanted as u32 {
            let c = start(&conn, &pick("medium", "Graphs"), at(8, n)).unwrap();
            assert_eq!(c.difficulty, "medium");
            assert!(c.topics.contains(&"Graphs".to_string()));
            assert!(c.url.starts_with("https://leetcode.com/problems/"));
            assert!(seen.insert(c.item.clone()), "repeated {}", c.item);
            finish(&conn, &c.id, "accepted", at(8, n)).unwrap();
        }
        // All tried: it still works.
        start(&conn, &pick("medium", "Graphs"), at(9, 0)).unwrap();
        assert!(
            start(&conn, &pick("easy", "Tries"), at(9, 1)).is_err(),
            "one at a time"
        );
    }

    #[test]
    fn time_runs_out_and_results_stay_unverified() {
        let conn = db::open_in_memory().unwrap();
        assert!(
            start(&conn, &pick("easy", "Tries"), at(9, 0)).is_err(),
            "no match"
        );
        let mut c = pick("", "");
        c.item = Some("two-sum".into());
        let a = start(&conn, &c, at(9, 0)).unwrap();
        assert!(expire(&conn, at(9, 29)).unwrap().is_empty());
        // Claimed too late.
        let late = finish(&conn, &a.id, "accepted", at(9, 45)).unwrap();
        assert_eq!(late.outcome, "timed_out");
        assert_eq!(late.end.as_deref(), Some("2026-12-03 09:30:00"));
        let b = start(&conn, &c, at(10, 0)).unwrap();
        let b = finish(&conn, &b.id, "accepted", at(10, 12)).unwrap();
        assert!(!b.verified);
        assert!(finish(&conn, &b.id, "cheated", at(10, 13)).is_err());
        let o = overview(&conn).unwrap();
        assert!(o.active.is_none());
        assert_eq!(o.history.len(), 2);
        assert_eq!(o.history[0].outcome, "accepted");
        let two = o.tracks[0]
            .items
            .iter()
            .find(|i| i.id == "two-sum")
            .unwrap();
        assert!(two.solved && two.attempts == 2);
        // The time counts as study.
        let s = crate::study::overview(&conn, at(0, 0).date()).unwrap();
        assert_eq!(s.today_secs, (30 + 12) * 60);
    }
}
