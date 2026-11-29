//! The metric expressions of a spec (ADR 0022, "Storage and history"):
//! which metrics and derived metrics a chart uses, and rewriting them when
//! one is renamed.
//!
//! A spec holds metric expressions in two places: the literal `metric` of
//! each source, and the defaults of variables of type `metric` (a source's
//! `metric` can be such a variable). Derive and combine expressions read
//! attributes and columns, never metrics.

use serde_json::Value;

use super::NodeKind;
use super::spec::Spec;
use super::variables::{Setting, VarType};
use crate::dsl::{self, MAX_SOURCE_LEN, References};

impl Spec {
    /// The metric expressions of the spec, in order: sources first, then
    /// the defaults of metric variables.
    pub fn metric_expressions(&self) -> Vec<&str> {
        let mut out = Vec::new();
        for node in &self.nodes {
            if let NodeKind::Source(source) = &node.kind
                && let Setting::Value(metric) = &source.metric
            {
                out.push(metric.as_str());
            }
        }
        for v in self.variables.iter().filter(|v| v.ty == VarType::Metric) {
            match &v.default {
                Some(Value::String(s)) => out.push(s.as_str()),
                Some(Value::Array(items)) => out.extend(items.iter().filter_map(Value::as_str)),
                _ => {}
            }
        }
        out
    }

    /// What the metric expressions of the spec refer to directly. An
    /// expression that does not parse refers to nothing.
    pub fn metric_references(&self) -> References {
        let mut refs = References::default();
        for expression in self.metric_expressions() {
            if let Ok(expr) = dsl::parse(expression) {
                let r = expr.references();
                refs.metrics.extend(r.metrics);
                refs.series.extend(r.series);
                refs.derived.extend(r.derived);
            }
        }
        refs
    }

    /// The uploaded metrics the spec refers to, as scalar or as series.
    pub fn uploaded_metrics(&self) -> std::collections::BTreeSet<String> {
        let refs = self.metric_references();
        refs.metrics.into_iter().chain(refs.series).collect()
    }

    /// Changes every reference to the uploaded metric `old` into `new`.
    /// True if an expression changed. Fails if an expression would become
    /// longer than the DSL allows; the spec is then unchanged.
    pub fn rename_metric(&mut self, old: &str, new: &str) -> Result<bool, String> {
        self.rewrite(|e| dsl::rename_metric(e, old, new).ok().flatten())
    }

    /// Changes every reference to the derived metric `old` into `new`, as
    /// [`rename_metric`](Self::rename_metric) does.
    pub fn rename_derived(&mut self, old: &str, new: &str) -> Result<bool, String> {
        self.rewrite(|e| dsl::rename_derived(e, old, new).ok().flatten())
    }

    /// Replaces each metric expression by what `f` returns for it, if
    /// anything.
    fn rewrite(&mut self, mut f: impl FnMut(&str) -> Option<String>) -> Result<bool, String> {
        let mut out = self.clone();
        let mut changed = false;
        let mut apply = |s: &mut String| -> Result<(), String> {
            if let Some(new) = f(s) {
                if new.len() > MAX_SOURCE_LEN {
                    return Err(format!(
                        "the metric expression {s:?} would become longer than {MAX_SOURCE_LEN} \
                         bytes"
                    ));
                }
                *s = new;
                changed = true;
            }
            Ok(())
        };
        for node in &mut out.nodes {
            if let NodeKind::Source(source) = &mut node.kind
                && let Setting::Value(metric) = &mut source.metric
            {
                apply(metric)?;
            }
        }
        for v in out.variables.iter_mut().filter(|v| v.ty == VarType::Metric) {
            match &mut v.default {
                Some(Value::String(s)) => apply(s)?,
                Some(Value::Array(items)) => {
                    for item in items {
                        if let Value::String(s) = item {
                            apply(s)?;
                        }
                    }
                }
                _ => {}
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
                {"name": "branch", "type": "text", "default": "load_time"}
            ],
            "nodes": [
                {"id": "a", "type": "source", "metric": "load_time / 2",
                 "position": {"x": 1.0, "y": 2.0}},
                {"id": "b", "type": "source", "metric": {"var": "m"}},
                {"id": "c", "type": "source", "metric": "load_time +"},
                {"id": "d", "type": "derive", "input": "a",
                 "name": "load_time", "expression": "param.width"},
                {"id": "chart", "type": "table", "input": "a", "columns": ["y"]}
            ]
        }))
        .unwrap()
    }

    #[test]
    fn references_come_from_sources_and_metric_defaults() {
        let s = spec();
        assert_eq!(
            s.metric_expressions(),
            [
                "load_time / 2",
                "load_time +",
                "derived.score * load_time",
                "max(series.fps)",
                "other"
            ]
        );
        let refs = s.metric_references();
        assert_eq!(
            refs.metrics.iter().collect::<Vec<_>>(),
            ["load_time", "other"]
        );
        assert_eq!(refs.series.iter().collect::<Vec<_>>(), ["fps"]);
        assert_eq!(refs.derived.iter().collect::<Vec<_>>(), ["score"]);
        assert_eq!(
            s.uploaded_metrics().into_iter().collect::<Vec<_>>(),
            ["fps", "load_time", "other"]
        );
    }

    #[test]
    fn renames_rewrite_expressions_only() {
        let mut s = spec();
        assert_eq!(s.rename_metric("load_time", "load time"), Ok(true));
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
        // Text defaults and attributes are not metrics.
        assert_eq!(json["variables"][2]["default"], "load_time");
        assert_eq!(json["nodes"][3]["name"], "load_time");
        assert_eq!(json["nodes"][3]["expression"], "param.width");
        assert_eq!(json["nodes"][0]["position"], json!({"x": 1.0, "y": 2.0}));

        assert_eq!(s.rename_metric("fps", "frames"), Ok(true));
        let json = serde_json::to_value(&s).unwrap();
        assert_eq!(
            json["variables"][1]["default"],
            json!(["max(series.frames)", "other"])
        );

        assert_eq!(s.rename_derived("score", "points"), Ok(true));
        let json = serde_json::to_value(&s).unwrap();
        assert_eq!(
            json["variables"][0]["default"],
            "derived.points * `load time`"
        );

        let before = s.clone();
        assert_eq!(s.rename_metric("nothing", "else"), Ok(false));
        assert_eq!(s.rename_derived("load time", "else"), Ok(false));
        assert_eq!(s, before);
    }

    #[test]
    fn a_rename_that_makes_an_expression_too_long_changes_nothing() {
        let mut s = spec();
        let before = s.clone();
        let long = "x".repeat(MAX_SOURCE_LEN + 1);
        let e = s.rename_metric("other", &long).unwrap_err();
        assert!(e.contains("longer than"), "{e}");
        assert_eq!(s, before);
    }
}
