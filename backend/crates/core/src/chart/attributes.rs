//! Attributes: the dimensions of the domain model that frames and points
//! carry, under fixed names (docs/rest/chart-spec.md, "Attributes").

use serde::Serialize;

/// The family of an attribute. A family name stands for all its attributes
/// in a key.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Family {
    Run,
    Case,
    Device,
    Sample,
    Source,
    /// `attr.<name>`, added by a derive node. Not a family name in keys.
    Derived,
}

impl Family {
    /// The families that can stand for their attributes in a key.
    pub const KEYS: [Family; 5] = [
        Family::Run,
        Family::Case,
        Family::Device,
        Family::Sample,
        Family::Source,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Family::Run => "run",
            Family::Case => "case",
            Family::Device => "device",
            Family::Sample => "sample",
            Family::Source => "source",
            Family::Derived => "derived",
        }
    }

    /// The family a key names, e.g. `case`.
    pub fn from_key(name: &str) -> Option<Family> {
        Family::KEYS.into_iter().find(|f| f.as_str() == name)
    }
}

/// The type of an attribute's values.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum AttrType {
    Number,
    Time,
    Text,
    Bool,
    /// A list of texts (`run.tags`).
    List,
    /// The JSON type of the value: number, text or bool (parameters).
    Any,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AttrInfo {
    pub family: Family,
    pub ty: AttrType,
}

use AttrType as T;
use Family as F;

/// The attributes with a fixed name.
pub const FIXED: &[(&str, Family, AttrType)] = &[
    ("run.id", F::Run, T::Text),
    ("run.started_at", F::Run, T::Time),
    ("run.ended_at", F::Run, T::Time),
    ("run.status", F::Run, T::Text),
    ("run.trigger", F::Run, T::Text),
    ("run.valid", F::Run, T::Bool),
    ("run.tags", F::Run, T::List),
    ("suite.name", F::Run, T::Text),
    ("suite.version", F::Run, T::Number),
    ("sut.id", F::Run, T::Number),
    ("sut.commit", F::Run, T::Text),
    ("sut.branch", F::Run, T::Text),
    ("sut.build_config", F::Run, T::Text),
    ("sut.tag", F::Run, T::Text),
    ("environment.id", F::Run, T::Number),
    ("scenario.name", F::Case, T::Text),
    ("scenario.version", F::Case, T::Number),
    ("device.name", F::Device, T::Text),
    ("device.details", F::Device, T::Number),
    ("case_execution.id", F::Sample, T::Text),
    ("test_case.id", F::Sample, T::Number),
    ("sample.id", F::Sample, T::Text),
    ("sample.repetition", F::Sample, T::Number),
    ("sample.warmup", F::Sample, T::Bool),
    ("source", F::Source, T::Text),
    ("metric", F::Source, T::Text),
];

/// The attributes whose names come from the data or the graph:
/// `<prefix><name>`.
pub const PREFIXED: &[(&str, Family, AttrType)] = &[
    ("asset.", F::Case, T::Text),
    ("param.", F::Case, T::Any),
    ("attr.", F::Derived, T::Number),
];

/// Family and type of the attribute `name`, or `None` if there is no such
/// attribute. Names after a prefix (`param.width`) are not checked: they
/// come from the data, which allows a parameter with an empty name
/// (`param.`).
pub fn lookup(name: &str) -> Option<AttrInfo> {
    if let Some((_, family, ty)) = FIXED.iter().find(|(n, ..)| *n == name) {
        return Some(AttrInfo {
            family: *family,
            ty: *ty,
        });
    }
    PREFIXED
        .iter()
        .find(|(p, ..)| name.starts_with(p) && (name.len() > p.len() || *p == "param."))
        .map(|(_, family, ty)| AttrInfo {
            family: *family,
            ty: *ty,
        })
}

/// True if attribute names start with `name` and a dot (`run`, `sut`,
/// `param`, ...). Match inputs cannot have such names: after a combine,
/// `b.sut.id` has to say which input it comes from.
pub fn is_prefix(name: &str) -> bool {
    FIXED
        .iter()
        .any(|(n, ..)| n.split_once('.').is_some_and(|(p, _)| p == name))
        || PREFIXED
            .iter()
            .any(|(p, ..)| p.strip_suffix('.') == Some(name))
}

/// The attribute `name` without the names of match inputs in front of it:
/// `run.id` for `b.run.id` or `c.b.run.id`, which a combine makes of the
/// attributes of its other inputs.
/// A name that is no attribute after them stays as it is.
pub fn unqualified(name: &str) -> &str {
    let mut rest = name;
    while lookup(rest).is_none() {
        match rest.split_once('.') {
            Some((prefix, after)) if super::spec::is_identifier(prefix) && !is_prefix(prefix) => {
                rest = after;
            }
            _ => return name,
        }
    }
    rest
}

/// The family of the attribute `name`, if it is one. The attributes of the
/// other inputs of a combine (`b.run.id`) are in the family of the
/// attribute they come from.
pub fn family_of(name: &str) -> Option<Family> {
    lookup(unqualified(name)).map(|i| i.family)
}

/// The attributes every frame of a source has: the fixed ones and the
/// patterns `asset.*` and `param.*`.
pub fn source_attributes() -> impl Iterator<Item = String> {
    FIXED
        .iter()
        .map(|(n, ..)| (*n).to_owned())
        .chain(["asset.*".to_owned(), "param.*".to_owned()])
}

/// True if the key entry `entry` (an attribute or a family name) covers the
/// attribute `name`.
fn covers(entry: &str, name: &str) -> bool {
    entry == name || Family::from_key(entry).is_some_and(|f| family_of(name) == Some(f))
}

/// The key of a group node: the attributes of `by`, families expanded,
/// without those of `except`.
#[derive(Debug, Clone, Copy)]
pub struct Key<'a> {
    pub by: &'a [String],
    pub except: &'a [String],
}

impl Key<'_> {
    pub fn includes(&self, name: &str) -> bool {
        self.position(name).is_some()
    }

    /// The index of the first entry of `by` that covers the attribute
    /// `name`, if the key includes it.
    pub fn position(&self, name: &str) -> Option<usize> {
        if self.except.iter().any(|e| covers(e, name)) {
            return None;
        }
        self.by.iter().position(|e| covers(e, name))
    }

    /// The attributes of the key among `names`, in the order of `by`; the
    /// attributes of a family in the order of the table of fixed names,
    /// then by name (`asset.*`, `param.*`).
    pub fn names<'n>(&self, names: impl IntoIterator<Item = &'n str>) -> Vec<String> {
        let mut out: Vec<((usize, usize), &str)> = names
            .into_iter()
            .filter_map(|n| Some((self.rank(n)?, n)))
            .collect();
        out.sort_unstable();
        out.dedup_by(|a, b| a.1 == b.1);
        out.into_iter().map(|(_, n)| n.to_owned()).collect()
    }

    /// Where the attribute `name` comes in the key, if it is part of it:
    /// the entry of `by` that covers it, then its place in the table of
    /// fixed names (`usize::MAX` for `asset.*`, `param.*`, ...). Names of
    /// the same rank go by name.
    pub fn rank(&self, name: &str) -> Option<(usize, usize)> {
        let entry = self.position(name)?;
        let fixed = FIXED
            .iter()
            .position(|(f, ..)| *f == unqualified(name))
            .unwrap_or(usize::MAX);
        Some((entry, fixed))
    }

    /// The entries of `by` that name an attribute, not a family, and that
    /// `except` does not take out. A group key always has them, also where
    /// no frame has a value.
    pub fn named(&self) -> impl Iterator<Item = &str> {
        self.by
            .iter()
            .filter(|e| Family::from_key(e).is_none() && self.includes(e))
            .map(String::as_str)
    }
}

/// The key of a match node: all attributes except the named ones, or only
/// the named ones. The family `source` is never part of it, so that frames
/// of two sources can match.
#[derive(Debug, Clone, Copy)]
pub enum MatchKey<'a> {
    Except(&'a [String]),
    Only(&'a [String]),
}

impl MatchKey<'_> {
    pub fn includes(&self, name: &str) -> bool {
        if family_of(name) == Some(Family::Source) {
            return false;
        }
        match self {
            MatchKey::Except(except) => !except.iter().any(|e| covers(e, name)),
            MatchKey::Only(only) => only.iter().any(|e| covers(e, name)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| (*s).to_owned()).collect()
    }

    #[test]
    fn fixed_and_prefixed_names_are_attributes() {
        assert_eq!(lookup("run.started_at").unwrap().ty, AttrType::Time);
        assert_eq!(lookup("sut.id").unwrap().family, Family::Run);
        assert_eq!(lookup("param.width").unwrap().ty, AttrType::Any);
        assert_eq!(lookup("asset.model").unwrap().family, Family::Case);
        assert_eq!(lookup("attr.pixels").unwrap().family, Family::Derived);
        assert_eq!(lookup("param.").unwrap().family, Family::Case);
        assert_eq!(lookup("asset."), None);
        assert_eq!(lookup("attr."), None);
        assert_eq!(lookup("run"), None);
        assert_eq!(lookup("load_time"), None);
        assert!(is_prefix("sut"));
        assert!(is_prefix("param"));
        assert!(is_prefix("case_execution"));
        assert!(!is_prefix("b"));
        assert!(!is_prefix("source"));
    }

    #[test]
    fn a_family_expands_and_except_removes() {
        let by = names(&["case", "device.name"]);
        let except = names(&["param.codec"]);
        let key = Key {
            by: &by,
            except: &except,
        };
        assert!(key.includes("scenario.version"));
        assert!(key.includes("scenario.name"));
        assert!(key.includes("param.width"));
        assert!(key.includes("asset.model"));
        assert!(key.includes("device.name"));
        assert!(!key.includes("param.codec"));
        assert!(!key.includes("device.details"));
        assert!(!key.includes("run.id"));

        let except = names(&["case"]);
        let key = Key {
            by: &names(&["case", "run"]),
            except: &except,
        };
        assert!(!key.includes("param.width"));
        assert!(key.includes("run.id"));
    }

    #[test]
    fn source_is_never_part_of_a_match_key() {
        let none: Vec<String> = Vec::new();
        let key = MatchKey::Except(&none);
        assert!(key.includes("run.id"));
        assert!(key.includes("param.width"));
        assert!(!key.includes("source"));
        assert!(!key.includes("metric"));

        let only = names(&["case", "source", "metric"]);
        let key = MatchKey::Only(&only);
        assert!(key.includes("scenario.version"));
        assert!(!key.includes("run.id"));
        assert!(!key.includes("source"));
        assert!(!key.includes("metric"));

        let except = names(&["run", "sample"]);
        let key = MatchKey::Except(&except);
        assert!(!key.includes("run.id"));
        assert!(!key.includes("sample.repetition"));
        assert!(key.includes("device.name"));
    }

    #[test]
    fn attributes_of_other_inputs_keep_their_family() {
        assert_eq!(unqualified("b.run.id"), "run.id");
        assert_eq!(unqualified("c.b.param.width"), "param.width");
        assert_eq!(unqualified("run.id"), "run.id");
        assert_eq!(unqualified("b.mean"), "b.mean");
        assert_eq!(family_of("b.source"), Some(Family::Source));
        assert_eq!(family_of("c.b.run.id"), Some(Family::Run));

        // A later match neither keys on the sources of partners nor keeps
        // their runs when runs are excepted.
        let except = names(&["run"]);
        let key = MatchKey::Except(&except);
        assert!(!key.includes("b.source"));
        assert!(!key.includes("b.metric"));
        assert!(!key.includes("b.run.id"));
        assert!(!key.includes("c.b.sut.id"));
        assert!(key.includes("b.device.name"));
    }
}
