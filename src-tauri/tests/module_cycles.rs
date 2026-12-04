//! Guards the backend's module structure: no new circular dependencies.
//!
//! It reads `src/*.rs`, notes which modules each one uses (`crate::name`,
//! outside its `#[cfg(test)] mod tests`), and finds the modules that depend on
//! each other in a circle. Some cycles remain from before this test; they are
//! listed below and the lists only shrink: when a refactor breaks a cycle, the
//! test fails until the list is updated, so the gain can't be lost again.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

/// Modules still in a cycle. Being reworked: `tracker::Shared` moves to its own
/// module, the background loops move out of `focus` and `limits`, and the
/// media card reads timers from a shared list.
const KNOWN_CYCLE_MODULES: &[&str] = &[
    "blocker",
    "browser",
    "challenges",
    "focus",
    "focusfirst",
    "goals",
    "limits",
    "mediacard",
    "mindful",
    "pause",
    "popup",
    "profiles",
    "progress",
    "schedules",
    "tracker",
];

/// Modules that use each other directly.
const KNOWN_MUTUAL_PAIRS: &[(&str, &str)] = &[
    ("blocker", "tracker"),
    ("browser", "tracker"),
    ("focus", "mediacard"),
    ("focus", "tracker"),
    ("limits", "progress"),
    ("pause", "tracker"),
];

type Graph = BTreeMap<String, BTreeSet<String>>;

/// The part of a file that ships: everything before its test module.
fn production_code(source: &str) -> &str {
    let mut from = 0;
    while let Some(i) = source[from..].find("#[cfg(test)]") {
        let at = from + i;
        let rest = source[at + "#[cfg(test)]".len()..].trim_start();
        if rest.starts_with("mod ") {
            return &source[..at];
        }
        from = at + 1;
    }
    source
}

fn idents(s: &str) -> impl Iterator<Item = &str> {
    s.split(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
        .filter(|w| !w.is_empty())
}

/// Modules named after `crate::` (also in `use crate::{a, b}`).
fn used_modules(code: &str) -> BTreeSet<String> {
    let mut out = BTreeSet::new();
    for part in code.split("crate::").skip(1) {
        if let Some(group) = part.strip_prefix('{') {
            let inner = group.split('}').next().unwrap_or("");
            out.extend(idents(inner).map(str::to_string));
        } else if let Some(name) = idents(part).next() {
            out.insert(name.to_string());
        }
    }
    out
}

fn graph(src: &Path) -> Graph {
    let mut files = BTreeMap::new();
    for entry in std::fs::read_dir(src).expect("src folder") {
        let path = entry.expect("dir entry").path();
        let name = path.file_stem().and_then(|n| n.to_str()).unwrap_or("");
        if path.extension().is_some_and(|e| e == "rs") && name != "main" {
            let text = std::fs::read_to_string(&path).expect("readable source");
            files.insert(name.to_string(), text);
        }
    }
    files
        .iter()
        .map(|(name, text)| {
            let uses = used_modules(production_code(text))
                .into_iter()
                .filter(|m| m != name && files.contains_key(m))
                .collect();
            (name.clone(), uses)
        })
        .collect()
}

/// Modules reachable from `start`.
fn reachable(g: &Graph, start: &str) -> BTreeSet<String> {
    let mut seen = BTreeSet::new();
    let mut todo = vec![start.to_string()];
    while let Some(m) = todo.pop() {
        for next in g.get(&m).into_iter().flatten() {
            if seen.insert(next.clone()) {
                todo.push(next.clone());
            }
        }
    }
    seen
}

/// Modules that can reach themselves through others.
fn in_cycles(g: &Graph) -> BTreeSet<String> {
    g.keys()
        .filter(|m| reachable(g, m).contains(*m))
        .cloned()
        .collect()
}

fn mutual_pairs(g: &Graph) -> BTreeSet<(String, String)> {
    g.iter()
        .flat_map(|(a, uses)| uses.iter().map(move |b| (a, b)))
        .filter(|(a, b)| a < b && g[*b].contains(*a))
        .map(|(a, b)| (a.clone(), b.clone()))
        .collect()
}

fn src() -> std::path::PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("src")
}

#[test]
fn no_new_module_cycles() {
    let found = in_cycles(&graph(&src()));
    let known: BTreeSet<String> = KNOWN_CYCLE_MODULES.iter().map(|s| s.to_string()).collect();
    let new: Vec<_> = found.difference(&known).collect();
    let fixed: Vec<_> = known.difference(&found).collect();
    assert!(
        new.is_empty(),
        "these modules are now in a circular dependency: {new:?}. Break the cycle \
         (move what both sides need into a module of its own) rather than listing them."
    );
    assert!(
        fixed.is_empty(),
        "these modules are no longer in a cycle: {fixed:?}. Remove them from KNOWN_CYCLE_MODULES."
    );
}

#[test]
fn no_new_mutual_dependencies() {
    let found = mutual_pairs(&graph(&src()));
    let known: BTreeSet<(String, String)> = KNOWN_MUTUAL_PAIRS
        .iter()
        .map(|(a, b)| (a.to_string(), b.to_string()))
        .collect();
    let new: Vec<_> = found.difference(&known).collect();
    let fixed: Vec<_> = known.difference(&found).collect();
    assert!(new.is_empty(), "these modules now use each other: {new:?}");
    assert!(
        fixed.is_empty(),
        "these modules no longer use each other: {fixed:?}. Remove them from KNOWN_MUTUAL_PAIRS."
    );
}

#[test]
fn the_checker_finds_uses_and_cycles() {
    let code = "use crate::a;\nfn f() { crate::b::go(); }\nuse crate::{c, d::X};\n\
                #[cfg(test)]\nmod tests { use crate::e; }";
    let used = used_modules(production_code(code));
    assert_eq!(
        used,
        ["a", "b", "c", "d", "X"]
            .iter()
            .map(|s| s.to_string())
            .collect()
    );

    let g: Graph = [
        ("a", vec!["b"]),
        ("b", vec!["c"]),
        ("c", vec!["a"]),
        ("d", vec!["a"]),
    ]
    .into_iter()
    .map(|(m, uses)| (m.into(), uses.into_iter().map(String::from).collect()))
    .collect();
    let cyc: Vec<_> = in_cycles(&g).into_iter().collect();
    assert_eq!(cyc, ["a", "b", "c"]);
    assert!(
        mutual_pairs(&g).is_empty(),
        "a circle of three, no direct pair"
    );
}
