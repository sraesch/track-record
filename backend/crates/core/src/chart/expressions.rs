//! The metrics a spec names (docs/rest/chart-spec.md, "Storage and history"):
//! which metrics and derived metrics a chart or dashboard uses, and rewriting
//! them when one is renamed.
//!
//! Metric expressions sit in two places: the literal `metric` of each
//! source, and values of variables of type `metric` (a source's `metric`
//! can be such a variable). Derive and combine expressions read attributes
//! and columns, never metrics.
//!
//! A run filter names an uploaded metric too: its field `metric` (runs with
//! results for that metric), a plain name and not an expression. It counts
//! as a use and is renamed where it is a literal, in a source's filter or
//! in a value of a variable of type `run_filter`. A text variable put into
//! that field is text and is left alone.
//!
//! The values of variables are their defaults in a spec, and the defaults
//! and placement values of a dashboard ([`MetricUses::add_value`],
//! [`Rename::value`]).

use std::collections::BTreeSet;

use serde_json::Value;

use super::NodeKind;
use super::spec::Spec;
use super::variables::{Setting, VarType};
use crate::dsl::{self, MAX_SOURCE_LEN, References};

/// What metric expressions and run filters name.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct MetricUses {
    /// What the expressions refer to directly. An expression that does not
    /// parse refers to nothing.
    pub expressions: References,
    /// Metrics named in the field `metric` of run filters.
    pub filter_metrics: BTreeSet<String>,
}

impl MetricUses {
    pub fn add_expression(&mut self, expression: &str) {
        if let Ok(expr) = dsl::parse(expression) {
            let r = expr.references();
            self.expressions.metrics.extend(r.metrics);
            self.expressions.series.extend(r.series);
            self.expressions.derived.extend(r.derived);
        }
    }

    /// Adds what `value`, a value of a variable of type `ty`, names: the
    /// expressions of a metric (one or a list), the metric of a run filter.
    /// A list of run filters names nothing: no setting takes one.
    pub fn add_value(&mut self, ty: VarType, value: &Value) {
        match (ty, value) {
            (VarType::Metric, Value::String(e)) => self.add_expression(e),
            (VarType::Metric, Value::Array(items)) => {
                for e in items.iter().filter_map(Value::as_str) {
                    self.add_expression(e);
                }
            }
            (VarType::RunFilter, Value::Object(fields)) => {
                if let Some(Value::String(metric)) = fields.get("metric") {
                    self.filter_metrics.insert(metric.clone());
                }
            }
            _ => {}
        }
    }

    /// The uploaded metrics named, as scalar, as series or in a run filter.
    pub fn uploaded(&self) -> BTreeSet<String> {
        let r = &self.expressions;
        r.metrics
            .iter()
            .chain(&r.series)
            .chain(&self.filter_metrics)
            .cloned()
            .collect()
    }

    /// The derived metrics named.
    pub fn derived(&self) -> &BTreeSet<String> {
        &self.expressions.derived
    }
}

/// A rename of an uploaded metric (`derived` false) or a derived metric.
#[derive(Debug, Clone, Copy)]
pub struct Rename<'a> {
    pub derived: bool,
    pub old: &'a str,
    pub new: &'a str,
}

impl Rename<'_> {
    /// The expression with the new name, if it refers to the old one.
    /// Fails if it would become longer than the DSL allows. An expression
    /// that does not parse refers to nothing.
    pub fn expression(&self, expression: &str) -> Result<Option<String>, String> {
        let renamed = if self.derived {
            dsl::rename_derived(expression, self.old, self.new)
        } else {
            dsl::rename_metric(expression, self.old, self.new)
        };
        match renamed.ok().flatten() {
            Some(new) if new.len() > MAX_SOURCE_LEN => Err(format!(
                "the metric expression {expression:?} would become longer than \
                 {MAX_SOURCE_LEN} bytes"
            )),
            other => Ok(other),
        }
    }

    fn string(&self, expression: &mut String) -> Result<bool, String> {
        Ok(match self.expression(expression)? {
            Some(new) => {
                *expression = new;
                true
            }
            None => false,
        })
    }

    fn filter_metric(&self, metric: &mut String) -> bool {
        let renames = !self.derived && metric == self.old;
        if renames {
            *metric = self.new.to_owned();
        }
        renames
    }

    /// Renames in `value`, a value of a variable of type `ty`. True if it
    /// changed. On an error, part of a list may be changed already.
    pub fn value(&self, ty: VarType, value: &mut Value) -> Result<bool, String> {
        match (ty, value) {
            (VarType::Metric, Value::String(e)) => self.string(e),
            (VarType::Metric, Value::Array(items)) => {
                let mut changed = false;
                for item in items {
                    if let Value::String(e) = item {
                        changed |= self.string(e)?;
                    }
                }
                Ok(changed)
            }
            (VarType::RunFilter, Value::Object(fields)) => Ok(match fields.get_mut("metric") {
                Some(Value::String(metric)) => self.filter_metric(metric),
                _ => false,
            }),
            _ => Ok(false),
        }
    }
}

impl Spec {
    /// What the metric expressions and run filters of the spec name.
    pub fn metric_uses(&self) -> MetricUses {
        let mut uses = MetricUses::default();
        for node in &self.nodes {
            if let NodeKind::Source(source) = &node.kind {
                if let Setting::Value(metric) = &source.metric {
                    uses.add_expression(metric);
                }
                if let Some(Setting::Value(filter)) = &source.filter
                    && let Some(Setting::Value(Value::String(metric))) = filter.get("metric")
                {
                    uses.filter_metrics.insert(metric.clone());
                }
            }
        }
        for v in &self.variables {
            if let Some(default) = &v.default {
                uses.add_value(v.ty, default);
            }
        }
        uses
    }

    /// Renames in the metric expressions and run filters of the spec. True
    /// if something changed. Fails if an expression would become longer
    /// than the DSL allows; the spec is then unchanged.
    pub fn rename(&mut self, rename: &Rename) -> Result<bool, String> {
        let mut out = self.clone();
        let mut changed = false;
        for node in &mut out.nodes {
            if let NodeKind::Source(source) = &mut node.kind {
                if let Setting::Value(metric) = &mut source.metric {
                    changed |= rename.string(metric)?;
                }
                if let Some(Setting::Value(filter)) = &mut source.filter
                    && let Some(Setting::Value(Value::String(metric))) = filter.get_mut("metric")
                {
                    changed |= rename.filter_metric(metric);
                }
            }
        }
        for v in &mut out.variables {
            if let Some(default) = &mut v.default {
                changed |= rename.value(v.ty, default)?;
            }
        }
        if changed {
            *self = out;
        }
        Ok(changed)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn spec() -> Spec {
        Spec::from_json(&json!({
            "format": 1,
            "variables": [
                {"name": "m", "type": "metric", "default": "derived.score * load_time"},
                {"name": "ms", "type": "metric", "list": true,
                 "default": ["max(series.fps)", "other"]},
                {"name": "branch", "type": "text", "default": "load_time"},
                {"name": "runs", "type": "run_filter",
                 "default": {"metric": "fps", "suite": "load_time"}}
            ],
            "nodes": [
                {"id": "a", "type": "source", "metric": "load_time / 2",
                 "position": {"x": 1.0, "y": 2.0}},
                {"id": "b", "type": "source", "metric": {"var": "m"}},
                {"id": "c", "type": "source", "metric": "load_time +",
                 "filter": {"metric": "load_time", "suite": "load_time",
                            "sut_branch": {"var": "branch"}}},
                {"id": "e", "type": "source", "metric": "other",
                 "filter": {"metric": "seen"}},
                {"id": "d", "type": "derive", "input": "a",
                 "name": "load_time", "expression": "param.width"},
                {"id": "chart", "type": "table", "input": "a", "columns": ["y"]}
            ]
        }))
        .unwrap()
    }

    fn rename_metric(s: &mut Spec, old: &str, new: &str) -> Result<bool, String> {
        s.rename(&Rename {
            derived: false,
            old,
            new,
        })
    }

    fn rename_derived(s: &mut Spec, old: &str, new: &str) -> Result<bool, String> {
        s.rename(&Rename {
            derived: true,
            old,
            new,
        })
    }

    fn names(set: &BTreeSet<String>) -> Vec<&str> {
        set.iter().map(String::as_str).collect()
    }

    #[test]
    fn uses_come_from_sources_and_variable_defaults() {
        let uses = spec().metric_uses();
        // Expressions of sources and metric defaults; the one that does
        // not parse refers to nothing.
        assert_eq!(names(&uses.expressions.metrics), ["load_time", "other"]);
        assert_eq!(names(&uses.expressions.series), ["fps"]);
        assert_eq!(names(uses.derived()), ["score"]);
        // Run filters name metrics as literals only.
        assert_eq!(names(&uses.filter_metrics), ["fps", "load_time", "seen"]);
        assert_eq!(
            names(&uses.uploaded()),
            ["fps", "load_time", "other", "seen"]
        );
    }

    #[test]
    fn values_of_variables_name_metrics_by_type() {
        let mut uses = MetricUses::default();
        uses.add_value(VarType::Metric, &json!("derived.a + b"));
        uses.add_value(VarType::Metric, &json!(["max(series.c)", 1]));
        uses.add_value(VarType::RunFilter, &json!({"metric": "d", "suite": "e"}));
        uses.add_value(VarType::RunFilter, &json!({"metric": {"var": "f"}}));
        uses.add_value(VarType::Text, &json!("g"));
        assert_eq!(names(&uses.uploaded()), ["b", "c", "d"]);
        assert_eq!(names(uses.derived()), ["a"]);

        let rename = Rename {
            derived: false,
            old: "b",
            new: "b 2",
        };
        let mut v = json!(["b * 2", "c"]);
        assert_eq!(rename.value(VarType::Metric, &mut v), Ok(true));
        assert_eq!(v, json!(["`b 2` * 2", "c"]));
        let mut v = json!({"metric": "b", "suite": "b"});
        assert_eq!(rename.value(VarType::RunFilter, &mut v), Ok(true));
        assert_eq!(v, json!({"metric": "b 2", "suite": "b"}));
        let mut v = json!("b");
        assert_eq!(rename.value(VarType::Text, &mut v), Ok(false));
        assert_eq!(v, json!("b"));
        // A derived metric is never a run filter's metric.
        let mut v = json!({"metric": "b"});
        let derived = Rename {
            derived: true,
            ..rename
        };
        assert_eq!(derived.value(VarType::RunFilter, &mut v), Ok(false));
    }

    #[test]
    fn renames_rewrite_expressions_and_run_filters() {
        let mut s = spec();
        assert_eq!(rename_metric(&mut s, "load_time", "load time"), Ok(true));
        let json = serde_json::to_value(&s).unwrap();
        assert_eq!(json["nodes"][0]["metric"], "`load time` / 2");
        // A variable stays a variable, and its default is rewritten.
        assert_eq!(json["nodes"][1]["metric"], json!({"var": "m"}));
        assert_eq!(
            json["variables"][0]["default"],
            "derived.score * `load time`"
        );
        // An expression that does not parse refers to nothing.
        assert_eq!(json["nodes"][2]["metric"], "load_time +");
        // The run filter's metric is renamed; other fields and the text
        // variable put into one stay.
        assert_eq!(
            json["nodes"][2]["filter"],
            json!({"metric": "load time", "suite": "load_time",
                   "sut_branch": {"var": "branch"}})
        );
        assert_eq!(
            json["variables"][3]["default"],
            json!({"metric": "fps", "suite": "load_time"})
        );
        // Text defaults and attributes are not metrics.
        assert_eq!(json["variables"][2]["default"], "load_time");
        assert_eq!(json["nodes"][4]["name"], "load_time");
        assert_eq!(json["nodes"][4]["expression"], "param.width");
        assert_eq!(json["nodes"][0]["position"], json!({"x": 1.0, "y": 2.0}));

        assert_eq!(rename_metric(&mut s, "fps", "frames"), Ok(true));
        let json = serde_json::to_value(&s).unwrap();
        assert_eq!(
            json["variables"][1]["default"],
            json!(["max(series.frames)", "other"])
        );
        assert_eq!(json["variables"][3]["default"]["metric"], "frames");

        // A name only a run filter has is renamed too.
        assert_eq!(rename_metric(&mut s, "seen", "watched"), Ok(true));
        let json = serde_json::to_value(&s).unwrap();
        assert_eq!(json["nodes"][3]["filter"]["metric"], "watched");
        // A derived metric is never a run filter's metric.
        assert_eq!(rename_derived(&mut s, "watched", "else"), Ok(false));

        assert_eq!(rename_derived(&mut s, "score", "points"), Ok(true));
        let json = serde_json::to_value(&s).unwrap();
        assert_eq!(
            json["variables"][0]["default"],
            "derived.points * `load time`"
        );

        let before = s.clone();
        assert_eq!(rename_metric(&mut s, "nothing", "else"), Ok(false));
        assert_eq!(rename_derived(&mut s, "load time", "else"), Ok(false));
        assert_eq!(s, before);
    }

    #[test]
    fn a_rename_that_makes_an_expression_too_long_changes_nothing() {
        let mut s = spec();
        let before = s.clone();
        let long = "x".repeat(MAX_SOURCE_LEN + 1);
        let e = rename_metric(&mut s, "other", &long).unwrap_err();
        assert!(e.contains("longer than"), "{e}");
        assert_eq!(s, before);
    }
}
