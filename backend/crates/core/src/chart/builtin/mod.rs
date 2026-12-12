//! The built-in charts (FR-27, docs/rest/chart-spec.md, "Data rules and
//! built-in charts"): the trend (FR-18), the comparison (FR-16) and the series
//! view (FR-19), as specs that ship with the server and are addressed by their
//! names.
//!
//! They keep the rules of the analysis views by how they are built:
//!
//! - They group by `run.id` before the first node that merges frames, so
//!   samples of different runs are never pooled. Runs meet only as points
//!   of a frame or through a match.
//! - They group and match by `case`, never by `scenario.name` alone.
//! - Every aggregate carries `n` and `n_no_value`, and a difference
//!   against no value is no value.
//!
//! Their variables are the fields of the view specs they replace.

use std::sync::OnceLock;

use serde_json::Value;

use super::spec::Spec;

/// A chart that ships with the server.
#[derive(Debug)]
pub struct Builtin {
    /// The name that addresses it (`/charts/trends`).
    pub name: &'static str,
    pub title: &'static str,
    pub description: &'static str,
    json: &'static str,
}

impl Builtin {
    /// The spec as JSON.
    pub fn json(&self) -> Value {
        serde_json::from_str(self.json).expect("a built-in chart is JSON")
    }

    /// The spec.
    pub fn spec(&self) -> &'static Spec {
        let i = BUILTINS
            .iter()
            .position(|b| b.name == self.name)
            .expect("a built-in chart is listed");
        &specs()[i]
    }
}

/// The built-in charts, in the order they are listed.
pub static BUILTINS: [Builtin; 3] = [
    Builtin {
        name: "trends",
        title: "Trends",
        description: "A metric across runs over time or over SUT versions, one line per case \
                      and client device, with changes of SUT version, shared environment and \
                      device details marked and the annotations shown (FR-18).",
        json: include_str!("trends.json"),
    },
    Builtin {
        name: "compare",
        title: "Compare",
        description: "A metric side by side along runs, client devices or case parameters, \
                      with one value per run in a cell and the differences to the latest run \
                      of the reference (FR-16).",
        json: include_str!("compare.json"),
    },
    Builtin {
        name: "series",
        title: "Series",
        description: "The series of a metric on a common grid: the median with a band from \
                      the 25th to the 75th percentile per run, or one line per sample with the \
                      attachments placed on it (FR-19).",
        json: include_str!("series.json"),
    },
];

fn specs() -> &'static [Spec] {
    static SPECS: OnceLock<Vec<Spec>> = OnceLock::new();
    SPECS.get_or_init(|| {
        BUILTINS
            .iter()
            .map(|b| Spec::from_json(&b.json()).expect("a built-in chart is well-formed"))
            .collect()
    })
}

/// The built-in chart `name`.
pub fn get(name: &str) -> Option<&'static Builtin> {
    BUILTINS.iter().find(|b| b.name == name)
}

/// The names of the built-in charts.
pub fn names() -> impl Iterator<Item = &'static str> {
    BUILTINS.iter().map(|b| b.name)
}

#[cfg(test)]
mod tests;
