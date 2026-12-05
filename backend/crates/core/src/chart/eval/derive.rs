//! The derive node (docs/rest/chart-spec.md, "Nodes"): an attribute computed
//! from numeric attributes, `attr.<name>`.
//!
//! The expression uses the DSL's grammar, operators, scalar functions and
//! unit rules ([`crate::dsl::parse_attributes`]). The units of attributes
//! come from the data (a parameter has the unit its test case gives it), so
//! the expression is checked for each combination of units it meets. A
//! frame, or a point, that lacks an attribute of the expression, has one
//! that is not a number, has units that do not fit the expression, or for
//! which the expression has no value, does not get the new attribute. If
//! no frame and no point gets it, the node fails with the most common
//! reason: a chart that comes out empty without a word is hard to debug.

use std::collections::HashMap;

use super::{Result, map_frames};
use crate::chart::frame::{Attr, AttrValue, Tree};
use crate::chart::problem::Problem;
use crate::chart::spec::DeriveNode;
use crate::dsl::check::{Checked, Env, SeriesUnits, Signature, check};
use crate::dsl::eval::{EvalError, Inputs, Value, eval};
use crate::dsl::{Expr, parse_attributes};
use crate::units::UnitCatalogue;

/// Longest unit a derived attribute may get from its expression. Units of
/// chained derives multiply (`attr.a * attr.a` repeats the unit of
/// `attr.a`); a declared unit keeps them short. A unit the expression only
/// passes on (one of its attributes has it, or it is declared) may be
/// longer.
pub const MAX_UNIT_LEN: usize = 256;

/// True if the expression made `unit` from the `inputs` units and it is
/// longer than [`MAX_UNIT_LEN`].
pub(crate) fn grown(unit: &str, inputs: &[String], declared: Option<&str>) -> bool {
    unit.chars().count() > MAX_UNIT_LEN
        && declared != Some(unit)
        && !inputs.iter().any(|u| u == unit)
}

/// Adds `attr.<name>` to every frame whose attributes the expression can
/// read, and to every point that has attributes of its own for it.
pub fn derive(id: &str, n: &DeriveNode, tree: Tree, catalogue: &UnitCatalogue) -> Result<Tree> {
    let expr =
        parse_attributes(&n.expression).map_err(|d| Problem::expression(id, "expression", &d))?;
    let mut names: Vec<String> = expr.attributes().into_iter().map(|(n, _)| n).collect();
    names.sort();
    names.dedup();
    let mut d = Deriver {
        expr: &expr,
        names,
        declared: n.unit.as_deref(),
        catalogue,
        checked: HashMap::new(),
        grown: None,
        tally: Tally::default(),
    };
    let name = format!("attr.{}", n.name);
    let out = map_frames(tree, &mut |mut frames| {
        for f in &mut frames {
            d.tally.frames += 1;
            if let Some(attr) = d.value(|a| f.attrs.get(a)) {
                f.attrs.insert(name.clone(), attr);
            }
            // Points with attributes of their own for the expression can
            // have a value of their own.
            let Some(points) = &f.point_attrs else {
                continue;
            };
            let own: Vec<Option<Attr>> = points
                .iter()
                .map(|p| {
                    if !d.names.iter().any(|a| p.contains_key(a)) {
                        return None;
                    }
                    d.tally.points += 1;
                    d.value(|a| p.get(a).or_else(|| f.attrs.get(a)))
                })
                .collect();
            if let Some(points) = &mut f.point_attrs {
                for (p, attr) in points.iter_mut().zip(own) {
                    if let Some(attr) = attr {
                        p.insert(name.clone(), attr);
                    }
                }
            }
        }
        Ok(frames)
    })?;
    if let Some(len) = d.grown {
        return Err(Problem::setting(
            id,
            "unit",
            format!(
                "the unit of the expression is {len} characters long, more than {MAX_UNIT_LEN}; \
                 declare a unit"
            ),
        ));
    }
    if let Some(problem) = d.tally.problem(id, &name) {
        return Err(problem);
    }
    Ok(out)
}

/// Why a frame or point did not get the new attribute.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Miss {
    /// It has no attribute of this name.
    Missing(String),
    /// The attribute of this name is not a number, but of the type given.
    NotNumber(String, &'static str),
    /// The units of its attributes do not fit the expression: the units,
    /// the first message of the check, and whether the expression fits
    /// them without the declared unit.
    Units {
        units: String,
        message: String,
        declared: bool,
    },
    /// The unit the expression builds is too long; the node fails anyway.
    Grown,
    /// The expression has no value.
    NoValue,
}

/// What the derive gave and why it did not.
#[derive(Debug, Default)]
struct Tally {
    /// Frames, and points with attributes of their own, it computed for.
    frames: usize,
    points: usize,
    /// How many got the attribute.
    given: usize,
    /// The reasons of the others with their counts, in the order met.
    misses: Vec<(Miss, usize)>,
}

impl Tally {
    fn add(&mut self, miss: Miss) {
        match self.misses.iter_mut().find(|(m, _)| *m == miss) {
            Some((_, n)) => *n += 1,
            None => self.misses.push((miss, 1)),
        }
    }

    /// The problem if no frame or point got `name`, with the most common
    /// reason (the first of equals). Without frames there is nothing to
    /// say: the input is empty.
    fn problem(&self, id: &str, name: &str) -> Option<Problem> {
        let total = self.frames + self.points;
        if self.given > 0 || total == 0 {
            return None;
        }
        let (miss, count) =
            self.misses
                .iter()
                .fold(None::<&(Miss, usize)>, |best, m| match best {
                    Some(b) if b.1 >= m.1 => Some(b),
                    _ => Some(m),
                })?;
        let (one, all) = if self.points > 0 {
            ("frame or point", "frames and points")
        } else {
            ("frame", "frames")
        };
        let of = if total == 1 {
            "the only frame".to_owned()
        } else if *count == total {
            format!("all {total} {all}")
        } else {
            format!("{count} of {total} {all}")
        };
        let (setting, why) = match miss {
            Miss::Missing(a) => ("expression", format!("{a} is missing in {of}")),
            Miss::NotNumber(a, ty) => (
                "expression",
                format!("{a} is {ty} in {of}; derive computes with numbers"),
            ),
            Miss::Units {
                units,
                message,
                declared,
            } => (
                if *declared { "unit" } else { "expression" },
                format!("{message}, with {units} in {of}"),
            ),
            Miss::Grown => return None,
            Miss::NoValue => ("expression", format!("the expression has no value in {of}")),
        };
        Some(Problem::setting(
            id,
            setting,
            format!("no {one} gets {name}: {why}"),
        ))
    }
}

struct Deriver<'a> {
    expr: &'a Expr,
    /// The attributes the expression reads.
    names: Vec<String>,
    declared: Option<&'a str>,
    catalogue: &'a UnitCatalogue,
    /// The checked expression for each combination of the units of its
    /// attributes, or why they do not fit it.
    checked: HashMap<Vec<String>, std::result::Result<Checked, Miss>>,
    /// The length of a unit the expression grew past [`MAX_UNIT_LEN`].
    grown: Option<usize>,
    tally: Tally,
}

impl Deriver<'_> {
    /// The new attribute for the attributes `get` gives, if it has a
    /// value; counted in the tally.
    fn value<'v>(&mut self, get: impl Fn(&str) -> Option<&'v Attr>) -> Option<Attr> {
        match self.compute(get) {
            Ok(attr) => {
                self.tally.given += 1;
                Some(attr)
            }
            Err(miss) => {
                self.tally.add(miss);
                None
            }
        }
    }

    fn compute<'v>(
        &mut self,
        get: impl Fn(&str) -> Option<&'v Attr>,
    ) -> std::result::Result<Attr, Miss> {
        let mut values = Vec::with_capacity(self.names.len());
        let mut units = Vec::with_capacity(self.names.len());
        for name in &self.names {
            let attr = get(name).ok_or_else(|| Miss::Missing(name.clone()))?;
            let value = attr
                .value
                .as_f64()
                .ok_or_else(|| Miss::NotNumber(name.clone(), type_name(&attr.value)))?;
            values.push(value);
            units.push(attr.unit.clone());
        }
        let checked = self
            .checked
            .entry(units)
            .or_insert_with_key(|units| {
                let mut env = AttrEnv {
                    names: &self.names,
                    units,
                };
                let checked =
                    check(self.expr, &mut env, self.catalogue, self.declared).map_err(|d| {
                        let declared = self.declared.is_some()
                            && check(self.expr, &mut env, self.catalogue, None).is_ok();
                        Miss::Units {
                            units: show_units(&self.names, units),
                            message: d.first().map(|d| d.message.clone()).unwrap_or_default(),
                            declared,
                        }
                    })?;
                let unit = &checked.signature.unit;
                if grown(unit, units, self.declared) {
                    self.grown.get_or_insert(unit.chars().count());
                    return Err(Miss::Grown);
                }
                Ok(checked)
            })
            .as_ref()
            .map_err(Clone::clone)?;
        let mut inputs = AttrInputs {
            names: &self.names,
            values: &values,
        };
        let value = eval(&checked.node, &mut inputs).map_err(|_| Miss::NoValue)?;
        let Value::Scalar(Some(v)) = value.scale(checked.output_factor) else {
            return Err(Miss::NoValue);
        };
        let value = AttrValue::number(v).ok_or(Miss::NoValue)?;
        Ok(Attr::with_unit(value, checked.signature.unit.clone()))
    }
}

/// The type of a value that is not a number, for a message.
fn type_name(value: &AttrValue) -> &'static str {
    match value {
        AttrValue::Bool(_) => "a boolean",
        AttrValue::Number(_) => "a number beyond the range of f64",
        AttrValue::Text(_) => "a text",
        AttrValue::Time(_) => "a time",
        AttrValue::List(_) => "a list",
    }
}

/// The units of the attributes, e.g. `param.bandwidth in Mbit/s and
/// param.width without unit`.
fn show_units(names: &[String], units: &[String]) -> String {
    let shown: Vec<String> = names
        .iter()
        .zip(units)
        .map(|(n, u)| {
            if u.is_empty() {
                format!("{n} without unit")
            } else {
                format!("{n} in {u}")
            }
        })
        .collect();
    shown.join(" and ")
}

/// The units of the attributes of one frame.
struct AttrEnv<'a> {
    names: &'a [String],
    units: &'a [String],
}

impl Env for AttrEnv<'_> {
    fn metric(&self, _: &str) -> Option<String> {
        None
    }

    fn series(&self, _: &str) -> Option<SeriesUnits> {
        None
    }

    fn derived(&mut self, name: &str) -> std::result::Result<Signature, String> {
        Err(format!("derived.{name} is a metric, not an attribute"))
    }

    fn attribute(&mut self, name: &str) -> std::result::Result<String, String> {
        self.names
            .iter()
            .position(|n| n == name)
            .map(|i| self.units[i].clone())
            .ok_or_else(|| format!("unknown attribute {name}"))
    }
}

/// The values of the attributes of one frame or point.
struct AttrInputs<'a> {
    names: &'a [String],
    values: &'a [f64],
}

impl Inputs for AttrInputs<'_> {
    fn metric(&mut self, name: &str) -> std::result::Result<f64, EvalError> {
        Err(EvalError::Missing(name.to_owned()))
    }

    fn series(&mut self, name: &str) -> std::result::Result<crate::series::Series, EvalError> {
        Err(EvalError::Missing(name.to_owned()))
    }

    fn derived(&mut self, name: &str) -> std::result::Result<Value, EvalError> {
        Err(EvalError::Missing(name.to_owned()))
    }

    fn attribute(&mut self, name: &str) -> std::result::Result<f64, EvalError> {
        self.names
            .iter()
            .position(|n| n == name)
            .map(|i| self.values[i])
            .ok_or_else(|| EvalError::Missing(name.to_owned()))
    }
}
