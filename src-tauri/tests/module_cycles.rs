//! Guards the backend's module structure: no circular dependencies.
//!
//! It reads `src/*.rs`, notes which modules each one uses (`crate::name`,
//! outside its `#[cfg(test)] mod tests`), and fails if any modules depend on
//! each other in a circle. Dependencies point one way, so each module can be
//! understood, tested and changed without the ones that use it.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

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

fn rust_files(dir: &Path) -> Vec<std::path::PathBuf> {
    let mut out: Vec<_> = std::fs::read_dir(dir)
        .expect("readable folder")
        .map(|e| e.expect("dir entry").path())
        .filter(|p| p.extension().is_some_and(|e| e == "rs"))
        .collect();
    out.sort();
    out
}

fn shipped(path: &Path) -> String {
    let text = std::fs::read_to_string(path).expect("readable source");
    production_code(&text).to_string()
}

/// Each module's production code: a file `src/name.rs`, or a folder
/// `src/name/` whose files (except its `tests.rs`) make up one module.
fn modules(src: &Path) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    for path in rust_files(src) {
        let name = path.file_stem().and_then(|n| n.to_str()).unwrap_or("");
        if name != "main" {
            out.insert(name.to_string(), shipped(&path));
        }
    }
    for entry in std::fs::read_dir(src).expect("src folder") {
        let dir = entry.expect("dir entry").path();
        if !dir.is_dir() {
            continue;
        }
        let name = dir
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();
        let code: String = rust_files(&dir)
            .iter()
            .filter(|p| p.file_stem().is_some_and(|s| s != "tests"))
            .map(|p| shipped(p))
            .collect::<Vec<_>>()
            .join("\n");
        out.insert(name, code);
    }
    out
}

fn graph(src: &Path) -> Graph {
    let files = modules(src);
    files
        .iter()
        .map(|(name, text)| {
            let uses = used_modules(text)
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
fn no_module_cycles() {
    let g = graph(&src());
    let cycles = in_cycles(&g);
    assert!(
        cycles.is_empty(),
        "these modules depend on each other in a circle: {cycles:?} (directly: {:?}). Move what both sides need into a module of its own, or have the caller pass it in.",
        mutual_pairs(&g)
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
