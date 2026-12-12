//! The checks that make a well-formed spec valid (docs/rest/chart-spec.md,
//! "Spec"): variables, values, the expressions of sources, attributes, and the
//! columns, units and group levels from node to node. A chart with such
//! problems can be saved, because a later change to a metric can cause them
//! anyway, but it cannot be run.
//!
//! Every node gets the [`Shape`] of its output: its group levels, its
//! columns with their units and the attributes its frames and points can
//! have. A setting that is a variable is checked with the variable's
//! default; without one, what depends on it is not known until the chart
//! runs. A node whose input could not be inferred gets no shape and no
//! further problems, so that one error does not cascade.

use std::collections::{BTreeMap, BTreeSet};

use serde::Serialize;

use super::attributes::{self, AttrType, Family};
use super::eval::axes::{is_axis, is_category, main_role};
use super::graph::Graph;
use super::problem::Problem;
use super::spec::{
    CombineNode, DEFAULT_LEVELS, DeriveNode, Expression, FlattenLevels, Function, HEATMAP_LEVELS,
    LevelRole, MatchNode, NodeKind, On, ReduceNode, RoleKind, SelectLatestNode, SortTarget,
    SourceNode, Spec, is_identifier,
};
use super::variables::{AttrList, Setting, check_variables};
use crate::dsl::check::{Env, Kind};
use crate::dsl::{self, Diagnostic};
use crate::units::UnitCatalogue;

/// A column of the frames of a node.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ColumnShape {
    pub name: String,
    /// `""` for no unit; `None` if the unit is not known: it comes from a
    /// variable without default, or from an expression whose unit is not
    /// inferred.
    pub unit: Option<String>,
}

impl ColumnShape {
    fn new(name: impl Into<String>, unit: Option<String>) -> Self {
        Self {
            name: name.into(),
            unit,
        }
    }

    fn count(name: &str) -> Self {
        Self::new(name, Some(String::new()))
    }
}

/// Where frames and points can have `run.id`, which select_latest reads.
/// A node that merges frames of different runs (reduce, concatenate,
/// combine with functions) keeps only what they share, so the new frame
/// has no `run.id`; its points keep it after a concatenate. `Points` and
/// `Neither` name that node.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "on", content = "lost_at", rename_all = "snake_case")]
pub enum RunIds {
    /// Every frame has it, and so its points.
    Frames,
    /// Frames lost it in the node named; points can have it.
    Points(String),
    /// Neither frames nor points have it after the node named.
    Neither(String),
}

impl RunIds {
    fn rank(&self) -> u8 {
        match self {
            RunIds::Neither(_) => 0,
            RunIds::Points(_) => 1,
            RunIds::Frames => 2,
        }
    }

    /// After a merge by the node `id`: `apart` if every merged group
    /// holds frames of one run.
    fn merged(&self, id: &str, apart: bool) -> RunIds {
        match self {
            RunIds::Frames if apart => RunIds::Frames,
            RunIds::Frames => RunIds::Points(id.to_owned()),
            other => other.clone(),
        }
    }

    /// After the node `id` makes new points, which have only the
    /// attributes of their frame (reduce, resample).
    fn new_points(&self, id: &str) -> RunIds {
        match self {
            RunIds::Points(_) => RunIds::Neither(id.to_owned()),
            other => other.clone(),
        }
    }

    /// The one with fewer `run.id`s: the first of equals.
    fn min(self, other: &RunIds) -> RunIds {
        if other.rank() < self.rank() {
            other.clone()
        } else {
            self
        }
    }
}

/// One input of a match level.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct MatchInput {
    pub name: String,
    pub columns: Vec<ColumnShape>,
    pub attributes: BTreeSet<String>,
    /// Where the frames of this input have `run.id`.
    pub run_ids: RunIds,
}

/// A group level, outermost first.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Level {
    /// Made by a group node.
    Group {
        by: Vec<String>,
        except: Vec<String>,
        /// True if each group holds frames of one run (the key has
        /// `run.id`, `sample.id` or `case_execution.id`), or if the key is
        /// not known before the chart runs.
        #[serde(skip)]
        runs_apart: bool,
    },
    /// Made by a match: each group holds a frame of `a` and its partners.
    Match { inputs: Vec<MatchInput> },
}

/// The output of a node as validation sees it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Shape {
    pub levels: Vec<Level>,
    /// The columns of the frames; of the frames of `a` below a match level.
    pub columns: Vec<ColumnShape>,
    /// The attributes frames and points can have. `param.*` and `asset.*`
    /// stand for every parameter and asset; their names come from the data.
    pub attributes: BTreeSet<String>,
    /// Where the frames (of `a` below a match level) have `run.id`.
    pub run_ids: RunIds,
}

impl Shape {
    pub fn column(&self, name: &str) -> Option<&ColumnShape> {
        self.columns.iter().find(|c| c.name == name)
    }

    pub fn has_attribute(&self, name: &str) -> bool {
        has(&self.attributes, name)
    }

    fn column_names(&self) -> String {
        if self.columns.is_empty() {
            return "none".into();
        }
        let names: Vec<&str> = self.columns.iter().map(|c| c.name.as_str()).collect();
        names.join(", ")
    }
}

/// True if the attribute `name` is in `set`, directly or through a pattern
/// such as `param.*`. A pattern is never a name itself: no frame has an
/// attribute `param.*`.
fn has(set: &BTreeSet<String>, name: &str) -> bool {
    if name.ends_with('*') {
        return false;
    }
    set.contains(name)
        || set.iter().any(|a| {
            a.strip_suffix('*').is_some_and(|p| {
                name.starts_with(p)
                    && (name.len() > p.len() || attributes::unqualified(name) == "param.")
            })
        })
}

/// The result of [`validate`].
#[derive(Debug, Clone, Default)]
pub struct Validation {
    pub problems: Vec<Problem>,
    /// The shape of each node whose inputs could be checked, by id.
    pub shapes: BTreeMap<String, Shape>,
}

/// Checks a well-formed spec. `env` gives the units of the metrics that
/// sources read.
pub fn validate(
    spec: &Spec,
    graph: &Graph,
    env: &mut dyn Env,
    catalogue: &UnitCatalogue,
) -> Validation {
    let mut problems = check_variables(spec);
    // Literals and defaults get the same value checks as bound values.
    let bound = spec.bind_defaults();
    for node in &bound.nodes {
        for (setting, message) in node.kind.check_values() {
            problems.push(Problem::setting(&node.id, setting, message));
        }
    }
    let mut shapes: Vec<Option<Shape>> = vec![None; spec.nodes.len()];
    for &i in graph.order() {
        let node = &bound.nodes[i];
        let inputs: Option<Vec<(Option<&str>, &Shape)>> = graph
            .inputs(i)
            .iter()
            .map(|(name, j)| shapes[*j].as_ref().map(|s| (name.as_deref(), s)))
            .collect();
        let Some(inputs) = inputs else {
            // What does not depend on the input is checked anyway.
            if let NodeKind::Derive(n) = &node.kind {
                let mut cx = Cx {
                    id: &node.id,
                    problems: &mut problems,
                    catalogue,
                };
                derive_syntax(&mut cx, n);
            }
            if let NodeKind::Combine(n) = &node.kind {
                let mut cx = Cx {
                    id: &node.id,
                    problems: &mut problems,
                    catalogue,
                };
                combine_syntax(&mut cx, n);
            }
            continue;
        };
        let mut cx = Cx {
            id: &node.id,
            problems: &mut problems,
            catalogue,
        };
        let shape = infer(&mut cx, env, &node.kind, &inputs);
        shapes[i] = shape;
    }
    let shapes = shapes
        .into_iter()
        .enumerate()
        .filter_map(|(i, s)| s.map(|s| (spec.nodes[i].id.clone(), s)))
        .collect();
    Validation { problems, shapes }
}

struct Cx<'a> {
    id: &'a str,
    problems: &'a mut Vec<Problem>,
    catalogue: &'a UnitCatalogue,
}

impl Cx<'_> {
    fn problem(&mut self, setting: &str, message: impl Into<String>) {
        self.problems
            .push(Problem::setting(self.id, setting, message));
    }

    fn node_problem(&mut self, message: impl Into<String>) {
        self.problems.push(Problem::node(self.id, message));
    }

    fn expression(&mut self, setting: &str, d: &Diagnostic) {
        self.problems.push(Problem::expression(self.id, setting, d));
    }

    /// Checks that `name` is a key entry: an attribute or a family.
    fn key_entry(&mut self, shape: &Shape, setting: &str, name: &str) {
        if Family::from_key(name).is_none() && !shape.has_attribute(name) {
            self.problem(
                setting,
                format!(
                    "{name:?} is neither an attribute nor a family (run, case, device, sample, \
                     source)"
                ),
            );
        }
    }

    fn key_list(&mut self, shape: &Shape, setting: &str, names: Option<&Setting<AttrList>>) {
        if let Some(Setting::Value(names)) = names {
            for (i, name) in names.known() {
                self.key_entry(shape, &format!("{setting}[{i}]"), name);
            }
        }
    }

    /// Checks that `name` is what a role takes.
    fn role(&mut self, shape: &Shape, setting: &str, name: &str, kind: RoleKind) {
        let column = shape.column(name).is_some();
        let attribute = shape.has_attribute(name);
        let message = match kind {
            RoleKind::Column if column => return,
            RoleKind::Any if column || attribute => return,
            RoleKind::Attribute if attribute => return,
            RoleKind::Column if attribute => format!(
                "{name:?} is an attribute; this takes a column: {}",
                shape.column_names()
            ),
            RoleKind::Attribute if column => {
                format!("{name:?} is a column; this takes an attribute")
            }
            RoleKind::Column => format!(
                "there is no column {name:?}; the columns are {}",
                shape.column_names()
            ),
            RoleKind::Any => format!(
                "{name:?} is neither a column ({}) nor an attribute",
                shape.column_names()
            ),
            RoleKind::Attribute => format!("there is no attribute {name:?}"),
        };
        self.problem(setting, message);
    }

    /// The column a reduce or combine with functions reads: the one named,
    /// or the only one that is not `x` or a count.
    fn reduced_column(
        &mut self,
        shape: &Shape,
        column: Option<&Setting<String>>,
    ) -> Option<ColumnShape> {
        match column {
            Some(Setting::Var(_)) => Some(ColumnShape::new("", None)),
            Some(Setting::Value(name)) => {
                let found = shape.column(name).cloned();
                if found.is_none() {
                    self.problem(
                        "column",
                        format!(
                            "there is no column {name:?}; the columns are {}",
                            shape.column_names()
                        ),
                    );
                }
                found
            }
            None => {
                let candidates: Vec<&ColumnShape> = shape
                    .columns
                    .iter()
                    .filter(|c| c.name != "x" && !is_count(&c.name))
                    .collect();
                match candidates.as_slice() {
                    [one] => Some((*one).clone()),
                    [] => {
                        self.problem("column", "the frames have no column to compute with");
                        None
                    }
                    _ => {
                        self.problem(
                            "column",
                            format!(
                                "the frames have the columns {}: name one in column",
                                shape.column_names()
                            ),
                        );
                        None
                    }
                }
            }
        }
    }
}

/// True if a group with the key `by` except `except` puts frames of
/// different runs into different groups, or if the key is not known yet.
fn runs_apart(by: &Setting<AttrList>, except: Option<&Setting<AttrList>>) -> bool {
    // The attributes that tell a run apart: samples and case executions
    // belong to one run.
    fn expand(names: Vec<String>) -> BTreeSet<String> {
        names
            .into_iter()
            .flat_map(|name| match Family::from_key(&name) {
                Some(Family::Run) => vec!["run.id".to_owned()],
                Some(Family::Sample) => {
                    vec!["sample.id".to_owned(), "case_execution.id".to_owned()]
                }
                _ => vec![name],
            })
            .collect()
    }
    let known = |s: &Setting<AttrList>| match s {
        Setting::Value(list) => list.names().ok().map(expand),
        Setting::Var(_) => None,
    };
    let Some(by) = known(by) else {
        return true;
    };
    let except = match except {
        None => BTreeSet::new(),
        Some(s) => match known(s) {
            Some(except) => except,
            None => return true,
        },
    };
    ["run.id", "sample.id", "case_execution.id"]
        .iter()
        .any(|a| by.contains(*a) && !except.contains(*a))
}

/// True if a node that merges the innermost groups of `levels` merges
/// frames of one run each: a group level keeps runs apart, or the merge
/// is inside a match, whose groups hold one frame per input.
fn merges_one_run(levels: &[Level]) -> bool {
    levels.iter().any(|l| match l {
        Level::Group { runs_apart, .. } => *runs_apart,
        Level::Match { .. } => true,
    })
}

/// Columns that count: they are never the default column of a reduce.
fn is_count(name: &str) -> bool {
    matches!(name, "n" | "n_no_value" | "count")
}

fn infer(
    cx: &mut Cx,
    env: &mut dyn Env,
    kind: &NodeKind,
    inputs: &[(Option<&str>, &Shape)],
) -> Option<Shape> {
    if let NodeKind::Source(s) = kind {
        return source(cx, env, s);
    }
    let input = inputs.first()?.1;
    match kind {
        NodeKind::Source(_) => None,
        NodeKind::Filter(n) => {
            for (i, c) in n.conditions.iter().enumerate() {
                let at = format!("conditions[{i}].attribute");
                match n.on {
                    On::Frames if input.column(&c.attribute).is_some() => cx.problem(
                        &at,
                        format!(
                            "{:?} is a column; conditions on columns filter points: apply \
                             the condition to points (`on: points`)",
                            c.attribute
                        ),
                    ),
                    On::Frames => cx.role(input, &at, &c.attribute, RoleKind::Attribute),
                    On::Points => cx.role(input, &at, &c.attribute, RoleKind::Any),
                }
            }
            Some(input.clone())
        }
        NodeKind::Derive(n) => {
            derive_expression(cx, n, input);
            let mut shape = input.clone();
            if is_identifier(&n.name) {
                let name = format!("attr.{}", n.name);
                if shape.attributes.contains(&name) {
                    cx.problem("name", format!("the attribute {name} exists already"));
                }
                // The partners of a match get it too.
                for level in &mut shape.levels {
                    if let Level::Match { inputs } = level {
                        for mi in inputs {
                            mi.attributes.insert(name.clone());
                        }
                    }
                }
                shape.attributes.insert(name);
            }
            Some(shape)
        }
        NodeKind::Group(n) => {
            cx.key_list(input, "by", Some(&n.by));
            cx.key_list(input, "except", n.except.as_ref());
            let list = |s: Option<&Setting<AttrList>>| match s {
                Some(Setting::Value(v)) => v.known().map(|(_, n)| n.to_owned()).collect(),
                _ => Vec::new(),
            };
            let mut shape = input.clone();
            shape.levels.push(Level::Group {
                by: list(Some(&n.by)),
                except: list(n.except.as_ref()),
                runs_apart: runs_apart(&n.by, n.except.as_ref()),
            });
            Some(shape)
        }
        NodeKind::Flatten(n) => {
            let mut shape = input.clone();
            let depth = shape.levels.len();
            if depth == 0 {
                cx.node_problem("the input has no group level to flatten");
                return Some(shape);
            }
            let remove = match n.levels.unwrap_or(FlattenLevels::Count(1)) {
                FlattenLevels::All => depth,
                FlattenLevels::Count(k) => {
                    let k = k as usize;
                    if k > depth {
                        cx.problem(
                            "levels",
                            format!("the input has only {depth} group levels, not {k}"),
                        );
                    }
                    k.min(depth)
                }
            };
            for level in shape.levels.drain(depth - remove..) {
                let Level::Match { inputs } = level else {
                    continue;
                };
                // The frames of all inputs end up in one list: they need the
                // same columns, as a reduce or concatenate would need them.
                let (a, others) = inputs.split_first().expect("a match has inputs");
                if let Some(other) = others
                    .iter()
                    .find(|o| !same_columns(&a.columns, &o.columns))
                {
                    cx.problem(
                        "levels",
                        format!(
                            "flattening the match puts the frames of {} ({}) and {} ({}) into one \
                             list, but they have different columns: combine them instead",
                            a.name,
                            show_columns(&a.columns),
                            other.name,
                            show_columns(&other.columns)
                        ),
                    );
                    return None;
                }
                for o in others {
                    shape.attributes.extend(o.attributes.iter().cloned());
                    shape.run_ids = shape.run_ids.clone().min(&o.run_ids);
                }
            }
            Some(shape)
        }
        NodeKind::Sort(n) => {
            if n.target == SortTarget::Groups && input.levels.is_empty() {
                cx.problem("target", "the input has no groups to sort");
            }
            for (i, key) in n.by.iter().enumerate() {
                let kind = if n.target == SortTarget::Points {
                    RoleKind::Any
                } else {
                    RoleKind::Attribute
                };
                cx.role(input, &format!("by[{i}].key"), &key.key, kind);
            }
            Some(input.clone())
        }
        NodeKind::SelectLatest(n) => {
            select_latest(cx, n, input);
            Some(input.clone())
        }
        NodeKind::Resample(_) => {
            if input.column("x").is_none() {
                cx.node_problem("resample needs frames with an x column: the points of a series");
            }
            // The points are new: they have the attributes of their frame.
            let mut shape = input.clone();
            shape.run_ids = shape.run_ids.new_points(cx.id);
            for_match_inputs(&mut shape, |mi| mi.run_ids = mi.run_ids.new_points(cx.id));
            Some(shape)
        }
        NodeKind::Match(n) => match_node(cx, n, inputs),
        NodeKind::Reduce(n) => reduce(cx, n, input),
        NodeKind::Concatenate(_) => {
            if matches!(input.levels.last(), Some(Level::Match { .. })) {
                cx.node_problem(
                    "concatenate needs frames with the same columns, but a match groups frames \
                     of different inputs: use combine",
                );
                return None;
            }
            let mut shape = input.clone();
            shape.levels.pop();
            // Points keep the attributes of their frames.
            shape.run_ids = input.run_ids.merged(cx.id, merges_one_run(&input.levels));
            Some(shape)
        }
        NodeKind::Combine(n) => combine(cx, n, input),
        NodeKind::Line(_)
        | NodeKind::Scatter(_)
        | NodeKind::Bar(_)
        | NodeKind::Box(_)
        | NodeKind::Heatmap(_)
        | NodeKind::Value(_)
        | NodeKind::Table(_) => {
            visualization(cx, kind, input);
            Some(axis_units(cx, kind, input))
        }
    }
}

fn source(cx: &mut Cx, env: &mut dyn Env, s: &SourceNode) -> Option<Shape> {
    // A metric from a variable without default: known when the chart runs.
    let Setting::Value(metric) = &s.metric else {
        return None;
    };
    let expr = match dsl::parse(metric) {
        Ok(expr) => expr,
        Err(d) => {
            cx.expression("metric", &d);
            return None;
        }
    };
    let declared = match &s.unit {
        Some(Setting::Value(u)) => Some(u.as_str()),
        _ => None,
    };
    let checked = match dsl::check::check(&expr, env, cx.catalogue, declared) {
        Ok(checked) => checked,
        Err(diagnostics) => {
            for d in &diagnostics {
                cx.expression("metric", d);
            }
            return None;
        }
    };
    let sig = checked.signature;
    let mut columns = Vec::new();
    match sig.kind {
        Kind::Series => {
            let x_unit = match &s.x_unit {
                None => Some(sig.x_unit.clone()),
                Some(Setting::Var(_)) => None,
                Some(Setting::Value(u)) => {
                    if !cx.catalogue.convertible(&sig.x_unit, u) {
                        cx.problem(
                            "x_unit",
                            format!(
                                "x is in {:?}, which cannot be converted to {u:?}",
                                sig.x_unit
                            ),
                        );
                    }
                    Some(u.clone())
                }
            };
            columns.push(ColumnShape::new("x", x_unit));
        }
        Kind::Scalar => {
            if s.x_unit.is_some() {
                cx.problem(
                    "x_unit",
                    "the expression gives a scalar, which has no x; x_unit is for series",
                );
            }
        }
    }
    let y_unit = match &s.unit {
        Some(Setting::Var(_)) => None,
        _ => Some(sig.unit),
    };
    columns.push(ColumnShape::new("y", y_unit));
    Some(Shape {
        levels: Vec::new(),
        columns,
        attributes: attributes::source_attributes().collect(),
        run_ids: RunIds::Frames,
    })
}

/// Checks the expression of a derive node: its syntax, that its names are
/// numeric attributes of the input, and, where all their units are known
/// (the fixed attributes have none), its units. The units of parameters
/// and derived attributes come from the data; the run checks them per
/// frame.
fn derive_expression(cx: &mut Cx, n: &DeriveNode, input: &Shape) {
    let Some(expr) = derive_syntax(cx, n) else {
        return;
    };
    let mut known = true;
    let mut ok = true;
    for (name, span) in expr.attributes() {
        let message = match attributes::lookup(attributes::unqualified(&name)) {
            _ if !input.has_attribute(&name) => format!("there is no attribute {name}"),
            Some(info) if matches!(info.ty, AttrType::Number | AttrType::Any) => {
                let fixed = attributes::unqualified(&name);
                known &= attributes::FIXED.iter().any(|(f, ..)| *f == fixed);
                continue;
            }
            _ => format!("{name} is not a number; derive computes with numeric attributes"),
        };
        ok = false;
        cx.expression("expression", &Diagnostic::new(span, message));
    }
    if !(ok && known) {
        return;
    }
    let mut env = FixedAttributes;
    if let Err(diagnostics) = dsl::check::check(&expr, &mut env, cx.catalogue, n.unit.as_deref()) {
        for d in &diagnostics {
            cx.expression("expression", d);
        }
    }
}

/// Parses the expression of a derive node and reports a syntax error.
fn derive_syntax(cx: &mut Cx, n: &DeriveNode) -> Option<dsl::Expr> {
    if n.expression.trim().is_empty() {
        return None; // reported with the values
    }
    match dsl::parse_attributes(&n.expression) {
        Ok(expr) => Some(expr),
        Err(d) => {
            cx.expression("expression", &d);
            None
        }
    }
}

/// The units of the fixed numeric attributes: none.
struct FixedAttributes;

impl Env for FixedAttributes {
    fn metric(&self, _: &str) -> Option<String> {
        None
    }

    fn series(&self, _: &str) -> Option<crate::dsl::check::SeriesUnits> {
        None
    }

    fn derived(&mut self, name: &str) -> Result<crate::dsl::Signature, String> {
        Err(format!("derived.{name} is a metric, not an attribute"))
    }

    fn attribute(&mut self, _: &str) -> Result<String, String> {
        Ok(String::new())
    }
}

fn match_node(cx: &mut Cx, n: &MatchNode, inputs: &[(Option<&str>, &Shape)]) -> Option<Shape> {
    // Frames know the one match input they belong to; a match inside the
    // group of another would replace it, and the outer combine would lose
    // its partners. Nested matches are not supported.
    if let Some((name, _)) = inputs
        .iter()
        .find(|(_, s)| s.levels.iter().any(|l| matches!(l, Level::Match { .. })))
    {
        cx.node_problem(format!(
            "input {} still has the groups of an earlier match, and a match within a match \
             is not supported: combine that match first",
            name.unwrap_or("a")
        ));
        return None;
    }
    let a = inputs[0].1;
    cx.key_list(a, "except", n.except.as_ref());
    cx.key_list(a, "only", n.only.as_ref());
    let mut shape = a.clone();
    shape.levels.push(Level::Match {
        inputs: inputs
            .iter()
            .map(|(name, s)| MatchInput {
                name: name.unwrap_or("a").to_owned(),
                columns: s.columns.clone(),
                attributes: s.attributes.clone(),
                run_ids: s.run_ids.clone(),
            })
            .collect(),
    });
    Some(shape)
}

/// Columns of functions over `column`: counts have no unit, the others the
/// unit of the column. Two functions with the same column are a problem.
fn function_columns(
    cx: &mut Cx,
    functions: &[super::spec::Function],
    column: &ColumnShape,
    out: &mut Vec<ColumnShape>,
) {
    for (i, f) in functions.iter().enumerate() {
        let name = f.column();
        if out.iter().any(|c| c.name == name) || is_count(&name) && !f.is_count() {
            cx.problem(
                &format!("functions[{i}]"),
                format!("two functions give the column {name}"),
            );
            continue;
        }
        let unit = if f.is_count() {
            Some(String::new())
        } else {
            column.unit.clone()
        };
        out.push(ColumnShape::new(name, unit));
    }
}

fn reduce(cx: &mut Cx, n: &ReduceNode, input: &Shape) -> Option<Shape> {
    if matches!(input.levels.last(), Some(Level::Match { .. })) {
        cx.node_problem(
            "reduce merges the frames of a group, but a match groups frames of different \
             inputs: combine them first",
        );
        return None;
    }
    let column = cx.reduced_column(input, n.column.as_ref())?;
    let mut columns = Vec::new();
    function_columns(cx, &n.functions, &column, &mut columns);
    for count in ["n", "n_no_value"] {
        if !columns.iter().any(|c| c.name == count) {
            columns.push(ColumnShape::count(count));
        }
    }
    let mut shape = input.clone();
    shape.levels.pop();
    shape.columns = columns;
    // A point per frame, with the attributes the frame does not share.
    shape.run_ids = input
        .run_ids
        .new_points(cx.id)
        .merged(cx.id, merges_one_run(&input.levels));
    // Inside a match, each frame is merged on its own and loses the
    // attributes of its points.
    for_match_inputs(&mut shape, |mi| mi.run_ids = mi.run_ids.new_points(cx.id));
    let named = n.column.as_ref().map(|_| column.name.as_str());
    merged_inside_match(&mut shape, &n.functions, named, false);
    Some(shape)
}

/// Calls `f` with every input of every match level of `shape`.
fn for_match_inputs(shape: &mut Shape, mut f: impl FnMut(&mut MatchInput)) {
    for level in &mut shape.levels {
        if let Level::Match { inputs } = level {
            inputs.iter_mut().for_each(&mut f);
        }
    }
}

/// select_latest reads `run.id` of frames, or of points, and drops those
/// without it: after a merge of frames of different runs it would drop
/// them all, which is hard to find in an empty chart.
fn select_latest(cx: &mut Cx, n: &SelectLatestNode, input: &Shape) {
    let lacking = |r: &RunIds| match (n.target, r) {
        (_, RunIds::Neither(at)) => {
            Some(format!("after {at}, neither frames nor points have run.id"))
        }
        (On::Frames, RunIds::Points(at)) => Some(format!(
            "after {at}, which merges frames of different runs, the frames have no run.id"
        )),
        _ => None,
    };
    let at = |r: &RunIds| match r {
        RunIds::Points(at) | RunIds::Neither(at) => at.clone(),
        RunIds::Frames => String::new(),
    };
    let advice = |r: &RunIds| match (n.target, r) {
        (On::Frames, RunIds::Points(at)) => format!(
            "select the latest runs before {at}, group by run.id before it, or set target to \
             points"
        ),
        _ => format!("select the latest runs before {}", at(r)),
    };
    let what = match n.target {
        On::Frames => "frames",
        On::Points => "points",
    };
    if let Some(why) = lacking(&input.run_ids) {
        cx.problem(
            "target",
            format!(
                "{why}, so select_latest would drop all {what}: {}",
                advice(&input.run_ids)
            ),
        );
        return;
    }
    let inputs = input.levels.iter().flat_map(|l| match l {
        Level::Match { inputs } => inputs.as_slice(),
        Level::Group { .. } => &[],
    });
    for mi in inputs {
        if let Some(why) = lacking(&mi.run_ids) {
            cx.problem(
                "target",
                format!(
                    "input {} of the match: {why}, so select_latest would drop all its {what}: \
                     {}",
                    mi.name,
                    advice(&mi.run_ids)
                ),
            );
        }
    }
}

/// After a reduce or a combine with functions below a match level (groups
/// inside a match group, merged again), the frames of every input of every
/// match have the columns of the functions, in the unit of that input's
/// column.
fn merged_inside_match(shape: &mut Shape, functions: &[Function], column: Option<&str>, x: bool) {
    // Every match level above describes the frames, which all have the
    // new columns.
    let inputs = shape.levels.iter_mut().flat_map(|level| match level {
        Level::Match { inputs } => inputs.as_mut_slice(),
        Level::Group { .. } => &mut [],
    });
    for mi in inputs {
        // The column the node reads in the frames of this input: the one
        // it names, else, as in evaluation, the input's only column other
        // than x and the counts.
        let read = match column {
            Some(name) => mi.columns.iter().find(|c| c.name == name),
            None => {
                let mut values = mi
                    .columns
                    .iter()
                    .filter(|c| c.name != "x" && !is_count(&c.name));
                match (values.next(), values.next()) {
                    (Some(one), None) => Some(one),
                    _ => None,
                }
            }
        };
        let unit = read.and_then(|c| c.unit.clone());
        let mut columns: Vec<ColumnShape> = Vec::new();
        if x {
            columns.extend(mi.columns.iter().find(|c| c.name == "x").cloned());
        }
        for f in functions {
            let name = f.column();
            if columns.iter().any(|c| c.name == name) {
                continue;
            }
            let unit = if f.is_count() {
                Some(String::new())
            } else {
                unit.clone()
            };
            columns.push(ColumnShape::new(name, unit));
        }
        for count in ["n", "n_no_value"] {
            if !columns.iter().any(|c| c.name == count) {
                columns.push(ColumnShape::count(count));
            }
        }
        mi.columns = columns;
    }
}

fn combine(cx: &mut Cx, n: &CombineNode, input: &Shape) -> Option<Shape> {
    let last = input.levels.last();
    let mut shape = input.clone();
    shape.levels.pop();
    if let Some(functions) = &n.functions {
        let mut columns: Vec<ColumnShape> = input.column("x").cloned().into_iter().collect();
        if matches!(last, Some(Level::Match { .. })) {
            cx.node_problem(
                "combine with functions merges the frames of a group; after a match, combine \
                 the inputs with expressions",
            );
            return None;
        }
        let column = cx.reduced_column(input, n.column.as_ref())?;
        function_columns(cx, functions, &column, &mut columns);
        // Every aggregate states its counts (FR-12a).
        for count in ["n", "n_no_value"] {
            if !columns.iter().any(|c| c.name == count) {
                columns.push(ColumnShape::count(count));
            }
        }
        shape.columns = columns;
        // Points keep what the frames with a value at them share.
        shape.run_ids = input.run_ids.merged(cx.id, merges_one_run(&input.levels));
        let named = n.column.as_ref().map(|_| column.name.as_str());
        merged_inside_match(&mut shape, functions, named, true);
        return Some(shape);
    }
    let Some(Level::Match { inputs }) = last else {
        cx.node_problem(
            "combine with expressions needs a match: the expressions name its inputs (a, b, ...)",
        );
        return None;
    };
    // A frame with one point and no x applies to every point of the others,
    // so x comes from the inputs that are series, whichever their names.
    let mut columns: Vec<ColumnShape> = Vec::new();
    let mut xs = inputs
        .iter()
        .filter_map(|mi| mi.columns.iter().find(|c| c.name == "x").map(|c| (mi, c)));
    if let Some((first, x)) = xs.next() {
        for (mi, other) in xs {
            if let (Some(u), Some(v)) = (&x.unit, &other.unit)
                && !cx.catalogue.convertible(u, v)
            {
                cx.node_problem(format!(
                    "x of {} is in {u:?} and x of {} in {v:?}, which cannot be converted",
                    first.name, mi.name
                ));
            }
        }
        columns.push(x.clone());
    }
    for mi in inputs {
        let values: Vec<&ColumnShape> = mi.columns.iter().filter(|c| c.name != "x").collect();
        match values.as_slice() {
            [one] => columns.push(ColumnShape::new(&mi.name, one.unit.clone())),
            many => columns.extend(
                many.iter()
                    .map(|c| ColumnShape::new(format!("{}.{}", mi.name, c.name), c.unit.clone())),
            ),
        }
    }
    for (i, e) in n.expressions.iter().flatten().enumerate() {
        if columns.iter().any(|c| c.name == e.name) {
            cx.problem(
                &format!("expressions[{i}].name"),
                format!(
                    "the column {} exists already; the inputs give {}",
                    e.name,
                    columns
                        .iter()
                        .map(|c| c.name.as_str())
                        .collect::<Vec<_>>()
                        .join(", ")
                ),
            );
            continue;
        }
        let unit = combine_expression(cx, i, e, inputs, input);
        columns.push(ColumnShape::new(&e.name, unit));
    }
    // As in evaluation, attributes of partners that a has from an earlier
    // combine give way to those of the partners here.
    let mut attributes = inputs[0].attributes.clone();
    for mi in &inputs[1..] {
        let prefix = format!("{}.", mi.name);
        attributes.retain(|a| !a.starts_with(&prefix));
    }
    for mi in &inputs[1..] {
        attributes.extend(mi.attributes.iter().map(|a| format!("{}.{a}", mi.name)));
    }
    shape.columns = columns;
    shape.attributes = attributes;
    Some(shape)
}

/// Checks an expression of a combine: its syntax, that its names are
/// columns of the inputs or numeric attributes, and, where all their units
/// are known, its units. Returns the unit of its column: inferred where it
/// could be checked, else the declared one, else not known.
fn combine_expression(
    cx: &mut Cx,
    i: usize,
    e: &Expression,
    inputs: &[MatchInput],
    input: &Shape,
) -> Option<String> {
    let setting = format!("expressions[{i}].expression");
    if e.expression.trim().is_empty() {
        return e.unit.clone(); // reported with the values
    }
    let expr = match dsl::parse_columns(&e.expression) {
        Ok(expr) => expr,
        Err(d) => {
            cx.expression(&setting, &d);
            return e.unit.clone();
        }
    };
    let mut units: BTreeMap<String, String> = BTreeMap::new();
    let mut known = true;
    let mut ok = true;
    for (name, span) in expr.attributes() {
        match name_unit(&name, inputs, input) {
            Ok(Some(unit)) => {
                units.insert(name, unit);
            }
            Ok(None) => known = false,
            Err(message) => {
                ok = false;
                cx.expression(&setting, &Diagnostic::new(span, message));
            }
        }
    }
    if !ok || !known {
        return e.unit.clone();
    }
    let inputs: Vec<String> = units.values().cloned().collect();
    let mut env = NameUnits(units);
    match dsl::check::check(&expr, &mut env, cx.catalogue, e.unit.as_deref()) {
        Ok(checked) => {
            let unit = checked.signature.unit;
            if crate::chart::eval::derive::grown(&unit, &inputs, e.unit.as_deref()) {
                cx.problem(
                    &format!("expressions[{i}].unit"),
                    format!(
                        "the unit of the expression is {} characters long, more than {}; \
                         declare a unit",
                        unit.chars().count(),
                        crate::chart::eval::derive::MAX_UNIT_LEN
                    ),
                );
                return None;
            }
            Some(unit)
        }
        Err(diagnostics) => {
            for d in &diagnostics {
                cx.expression(&setting, d);
            }
            e.unit.clone()
        }
    }
}

/// Reports the syntax errors of the expressions of a combine, which need no
/// input to be found.
fn combine_syntax(cx: &mut Cx, n: &CombineNode) {
    for (i, e) in n.expressions.iter().flatten().enumerate() {
        if e.expression.trim().is_empty() {
            continue; // reported with the values
        }
        if let Err(d) = dsl::parse_columns(&e.expression) {
            cx.expression(&format!("expressions[{i}].expression"), &d);
        }
    }
}

/// The unit of a name of a combine expression, as the node resolves it
/// (`eval::compute`): `<input>` or `<input>.<column>` is a column,
/// `<other input>.<attribute>` an attribute of that partner, any other
/// name an attribute of `a`'s point. `Ok(None)` if the unit is not known
/// before the chart runs.
fn name_unit(name: &str, inputs: &[MatchInput], input: &Shape) -> Result<Option<String>, String> {
    let (head, rest) = match name.split_once('.') {
        Some((h, r)) => (h, Some(r)),
        None => (name, None),
    };
    if let Some(k) = inputs.iter().position(|mi| mi.name == head) {
        let mi = &inputs[k];
        let values: Vec<&ColumnShape> = mi.columns.iter().filter(|c| c.name != "x").collect();
        return match rest {
            None => match values.as_slice() {
                [one] => Ok(one.unit.clone()),
                _ => Err(format!(
                    "{head} has the columns {}: name one, e.g. {head}.{}",
                    show_names(&mi.columns),
                    values.first().map_or("x", |c| c.name.as_str())
                )),
            },
            Some(r) => {
                if let Some(c) = mi.columns.iter().find(|c| c.name == r) {
                    return Ok(c.unit.clone());
                }
                if k > 0 && has(&mi.attributes, r) {
                    return numeric_attribute(r);
                }
                if k > 0 && attributes::lookup(attributes::unqualified(r)).is_some() {
                    return Err(format!("{head} has no attribute {r}"));
                }
                Err(format!(
                    "{head} has no column {r}; its columns are {}",
                    show_names(&mi.columns)
                ))
            }
        };
    }
    if input.has_attribute(name) {
        return numeric_attribute(name);
    }
    if attributes::lookup(attributes::unqualified(name)).is_some() {
        return Err(format!("there is no attribute {name}"));
    }
    let names: Vec<&str> = inputs.iter().map(|mi| mi.name.as_str()).collect();
    Err(format!(
        "unknown name {name}: name an input ({}), one of its columns (b.mean) or an attribute",
        names.join(", ")
    ))
}

/// The unit of a numeric attribute: none for the fixed ones; parameters
/// and derived attributes get theirs from the data.
fn numeric_attribute(name: &str) -> Result<Option<String>, String> {
    let fixed = attributes::unqualified(name);
    match attributes::lookup(fixed) {
        Some(info) if matches!(info.ty, AttrType::Number | AttrType::Any) => Ok(attributes::FIXED
            .iter()
            .any(|(f, ..)| *f == fixed)
            .then(String::new)),
        _ => Err(format!(
            "{name} is not a number; combine computes with columns and numeric attributes"
        )),
    }
}

fn show_names(columns: &[ColumnShape]) -> String {
    let names: Vec<&str> = columns.iter().map(|c| c.name.as_str()).collect();
    names.join(", ")
}

/// The units of the names of a combine expression.
struct NameUnits(BTreeMap<String, String>);

impl Env for NameUnits {
    fn metric(&self, _: &str) -> Option<String> {
        None
    }

    fn series(&self, _: &str) -> Option<crate::dsl::check::SeriesUnits> {
        None
    }

    fn derived(&mut self, name: &str) -> Result<crate::dsl::Signature, String> {
        Err(format!("derived.{name} is a metric, not a column"))
    }

    fn attribute(&mut self, name: &str) -> Result<String, String> {
        self.0
            .get(name)
            .cloned()
            .ok_or_else(|| format!("unknown name {name}"))
    }
}

fn visualization(cx: &mut Cx, kind: &NodeKind, input: &Shape) {
    let viz = kind.visualization().expect("a visualization");
    let node = kind;
    let heatmap = matches!(kind, NodeKind::Heatmap(_));
    let levels: &[LevelRole] = match viz.levels {
        Some(levels) => levels,
        None if heatmap => &HEATMAP_LEVELS,
        None => &DEFAULT_LEVELS,
    };
    let depth = input.levels.len();
    if heatmap && levels.contains(&LevelRole::Color) {
        cx.problem(
            "levels",
            "a heatmap colors its cells by their value, so a group level cannot become \
             colors: make it a panel, or flatten or merge it first",
        );
    } else if depth > levels.len() {
        let roles = levels.len();
        let what = if heatmap {
            "panels"
        } else {
            "panels or colors"
        };
        cx.problem(
            "levels",
            format!(
                "the input has {depth} group levels, but only {roles} can become {what}: \
                 flatten or merge them first"
            ),
        );
    }
    for (name, setting, kind) in &viz.roles {
        if let Setting::Value(v) = setting {
            cx.role(input, name, v, *kind);
        }
    }
    // Bounds and comparisons are drawn on the axis of the value they
    // belong to, so their units must convert to its unit.
    for (role, of) in [
        ("low", "y"),
        ("high", "y"),
        ("low", "value"),
        ("high", "value"),
        ("compare", "value"),
    ] {
        let column = |name: &str| {
            viz.roles
                .iter()
                .find(|(n, ..)| *n == name)
                .and_then(|(_, s, _)| s.value())
                .and_then(|c| input.column(c))
        };
        if let (Some(c), Some(main)) = (column(role), column(of))
            && let (Some(u), Some(v)) = (&c.unit, &main.unit)
            && !cx.catalogue.convertible(u, v)
        {
            cx.problem(
                role,
                format!(
                    "{} is in {u:?} and {of} ({}) in {v:?}, which cannot be converted",
                    c.name, main.name
                ),
            );
        }
    }
    for (name, setting, kind) in &viz.lists {
        if let Setting::Value(list) = setting {
            for (i, v) in list.known() {
                let at = format!("{name}[{i}]");
                cx.role(input, &at, v, *kind);
                if *name == "differs" && !has_partner(input, v) {
                    cx.problem(
                        &at,
                        format!(
                            "differs compares {v} with the same attribute of a matched partner \
                             (b.{v}), and the input has none: combine the inputs of a match first"
                        ),
                    );
                }
            }
        }
    }
    // Bands, errors and compare are drawn on the axis of y or value.
    let roles: Vec<&'static str> = viz.roles.iter().map(|(n, ..)| *n).collect();
    for (role, axis) in viz.axes.into_iter().flatten() {
        let Some((_, setting, kind)) = viz
            .roles
            .iter()
            .find(|(n, ..)| n == role && is_axis(&roles, n))
        else {
            let names: Vec<&str> = roles
                .iter()
                .copied()
                .filter(|n| is_axis(&roles, n))
                .collect();
            let message = match roles.iter().find(|n| *n == role) {
                Some(drawn) => {
                    let main = main_role(&roles, drawn);
                    format!("{role} is drawn on the axis of {main}: set axes.{main} instead")
                }
                None => format!("there is no axis {role}; the axes are {}", names.join(", ")),
            };
            cx.problem(&format!("axes.{role}"), message);
            continue;
        };
        if axis.log && is_category(node, role) {
            cx.problem(
                &format!("axes.{role}.log"),
                format!("{role} is a category axis, which has no log scale"),
            );
        }
        let (Some(Setting::Value(unit)), Setting::Value(column)) = (&axis.unit, setting) else {
            continue;
        };
        if *kind == RoleKind::Attribute {
            continue;
        }
        if let Some(ColumnShape {
            unit: Some(from), ..
        }) = input.column(column)
            && !cx.catalogue.convertible(from, unit)
        {
            cx.problem(
                &format!("axes.{role}.unit"),
                format!("{column} is in {from:?}, which cannot be converted to {unit:?}"),
            );
        }
    }
}

/// The unit an axis converts its values to, as far as validation knows it.
#[derive(Clone, PartialEq)]
enum AxisTarget {
    /// Values keep their units: a category axis without a unit, or an axis
    /// none of whose columns has a unit.
    Leave,
    /// Known only when the chart runs: from a variable, an attribute or a
    /// column of unknown unit.
    Unknown,
    Unit(String),
}

/// The shape a visualization returns: its input with the columns of each
/// axis in the unit of the axis, as a run converts them
/// (`eval::axes::convert`): the unit of `axes`, else the first unit of the
/// columns of the axis, in the order of its roles. Attributes have units
/// only in the data, so an axis that may take its unit from one has an
/// unknown unit. Reports a column on two axes with different units, which
/// fails a run.
fn axis_units(cx: &mut Cx, kind: &NodeKind, input: &Shape) -> Shape {
    let mut shape = input.clone();
    let Some(viz) = kind.visualization() else {
        return shape;
    };
    if matches!(kind, NodeKind::Table(_)) {
        return shape;
    }
    let roles: Vec<&'static str> = viz.roles.iter().map(|(r, ..)| *r).collect();
    // Each axis: its main role, the names of its roles (None for a
    // variable without a value) and whether `axes` sets its unit.
    let mut axes: Vec<(&'static str, Vec<Option<&str>>, bool)> = Vec::new();
    for (role, setting, _) in &viz.roles {
        let main = main_role(&roles, role);
        let name = setting.value().map(String::as_str);
        match axes.iter_mut().find(|(r, ..)| *r == main) {
            Some((_, names, _)) => names.push(name),
            None => axes.push((main, vec![name], false)),
        }
    }
    let targets: Vec<AxisTarget> = axes
        .iter_mut()
        .map(|(main, names, explicit)| {
            let unit = viz
                .axes
                .and_then(|a| a.get(*main))
                .and_then(|a| a.unit.as_ref());
            *explicit = unit.is_some();
            match unit {
                Some(Setting::Value(u)) => AxisTarget::Unit(u.clone()),
                Some(Setting::Var(_)) => AxisTarget::Unknown,
                None if is_category(kind, main) => AxisTarget::Leave,
                None => first_unit(&shape, names),
            }
        })
        .collect();
    for (i, (a, a_names, _)) in axes.iter().enumerate() {
        for (j, (b, b_names, b_explicit)) in axes.iter().enumerate().skip(i + 1) {
            let (AxisTarget::Unit(ta), AxisTarget::Unit(tb)) = (&targets[i], &targets[j]) else {
                continue;
            };
            if ta == tb {
                continue;
            }
            let shared = a_names
                .iter()
                .flatten()
                .find(|n| b_names.contains(&Some(**n)));
            if let Some(name) = shared {
                // The setting a run names (`eval::axes::convert`).
                let role = if *b_explicit { b } else { a };
                cx.problem(
                    &format!("axes.{role}.unit"),
                    format!(
                        "{name} is on the axes {a} and {b}, which show it in {ta:?} and in \
                         {tb:?}; give them the same unit"
                    ),
                );
            }
        }
    }
    for ((_, names, _), target) in axes.iter().zip(&targets) {
        for name in names.iter().flatten() {
            let Some(c) = shape.columns.iter_mut().find(|c| c.name == *name) else {
                continue;
            };
            let Some(from) = &c.unit else {
                continue;
            };
            if from.is_empty() {
                continue;
            }
            match target {
                AxisTarget::Leave => {}
                AxisTarget::Unknown => c.unit = None,
                AxisTarget::Unit(t) => {
                    if cx.catalogue.convertible(from, t) {
                        c.unit = Some(t.clone());
                    }
                }
            }
        }
    }
    shape
}

/// The unit an axis without a unit of its own takes, as `first_unit` in
/// `eval::axes` finds it: the first unit of its columns in the order of
/// its roles; columns without a unit are passed over.
fn first_unit(shape: &Shape, names: &[Option<&str>]) -> AxisTarget {
    for name in names {
        let Some(name) = name else {
            return AxisTarget::Unknown;
        };
        let Some(column) = shape.column(name) else {
            // An attribute, whose unit is only in the data.
            return AxisTarget::Unknown;
        };
        match &column.unit {
            None => return AxisTarget::Unknown,
            Some(u) if u.is_empty() => {}
            Some(u) => return AxisTarget::Unit(u.clone()),
        }
    }
    AxisTarget::Leave
}

/// True if two inputs of a match have the same columns: names, and units
/// where both are known.
fn same_columns(a: &[ColumnShape], b: &[ColumnShape]) -> bool {
    a.len() == b.len()
        && a.iter().zip(b).all(|(x, y)| {
            x.name == y.name
                && match (&x.unit, &y.unit) {
                    (Some(u), Some(v)) => u == v,
                    _ => true,
                }
        })
}

fn show_columns(columns: &[ColumnShape]) -> String {
    let shown: Vec<String> = columns
        .iter()
        .map(|c| match c.unit.as_deref() {
            Some("") | None => c.name.clone(),
            Some(u) => format!("{} in {u}", c.name),
        })
        .collect();
    shown.join(", ")
}

/// True if the input has `<input>.<name>` for some input of a match that
/// a combine merged.
fn has_partner(shape: &Shape, name: &str) -> bool {
    shape.attributes.iter().any(|a| {
        a.split_once('.').is_some_and(|(prefix, rest)| {
            is_identifier(prefix)
                && !attributes::is_prefix(prefix)
                && (rest == name
                    || rest.strip_suffix('*').is_some_and(|p| {
                        name.starts_with(p) && (name.len() > p.len() || p == "param.")
                    }))
        })
    })
}
