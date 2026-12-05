//! The units of the axes of a visualization (docs/rest/chart-spec.md,
//! "Visualizations", FR-13).
//!
//! A visualization draws what reaches it, with one step before: the values
//! of each axis are put into one unit, so that the picture, an export and
//! the result of `run_chart` show the same numbers.
//!
//! - An axis with a `unit` converts every column and numeric attribute its
//!   role names to that unit. A value that does not convert fails the node.
//! - An axis without one converts them to the unit of the first frame or
//!   point that has one, where they convert; others keep their unit, since
//!   an own chart may put anything on an axis.
//! - Bands and errors (`low`, `high`) and `compare` are drawn on the axis of
//!   `y` or `value` and follow its unit.
//! - Categories keep their values unless their axis names a unit: `10 MB`
//!   and `10 kB` are two categories. The axes of categories are `category`
//!   of a bar or box and `x` and `y` of a heatmap, whose cells are drawn
//!   at categories.
//! - Values without a unit and the columns of a table are left as they are.
//!
//! A value that the conversion takes out of range is no value, as in a
//! reduce.

use super::{Result, bound, map_frames};
use crate::chart::frame::{Attr, AttrValue, Frame, Tree};
use crate::chart::problem::Problem;
use crate::chart::spec::NodeKind;
use crate::units::UnitCatalogue;

/// One axis: the roles drawn on it, its main role first, and its unit.
struct Axis<'a> {
    role: &'static str,
    names: Vec<&'a str>,
    unit: Option<&'a str>,
    category: bool,
}

/// The role whose axis `role` is drawn on: bands and errors (`low`,
/// `high`) on the axis of `y`, or of `value` in a bar; `compare` on the
/// axis of `value`. `roles` are the roles of the visualization.
pub(crate) fn main_role(roles: &[&'static str], role: &'static str) -> &'static str {
    match role {
        "low" | "high" if roles.contains(&"y") => "y",
        "low" | "high" | "compare" => "value",
        other => other,
    }
}

/// True if the axis of `main` (a main role) shows categories.
pub(crate) fn is_category(kind: &NodeKind, main: &str) -> bool {
    match kind {
        NodeKind::Heatmap(_) => matches!(main, "x" | "y"),
        _ => main == "category",
    }
}

/// True if `role` has an axis of its own; bands, errors and `compare` are
/// drawn on the axis of another role.
pub(crate) fn is_axis(roles: &[&'static str], role: &'static str) -> bool {
    main_role(roles, role) == role
}

/// Converts the values of the axes of the visualization `kind`.
pub fn convert(id: &str, kind: &NodeKind, tree: Tree, catalogue: &UnitCatalogue) -> Result<Tree> {
    let Some(viz) = kind.visualization() else {
        return Ok(tree);
    };
    // A table has no axes.
    if matches!(kind, NodeKind::Table(_)) {
        return Ok(tree);
    }
    let roles: Vec<&'static str> = viz.roles.iter().map(|(r, ..)| *r).collect();
    let mut axes: Vec<Axis> = Vec::new();
    for (role, setting, _) in &viz.roles {
        let name = bound(id, role, setting)?.as_str();
        let main = main_role(&roles, role);
        if let Some(axis) = axes.iter_mut().find(|a| a.role == main) {
            axis.names.push(name);
            continue;
        }
        let unit = match viz
            .axes
            .and_then(|a| a.get(main))
            .and_then(|a| a.unit.as_ref())
        {
            Some(u) => Some(bound(id, &format!("axes.{main}.unit"), u)?.as_str()),
            None => None,
        };
        axes.push(Axis {
            role: main,
            names: vec![name],
            unit,
            category: is_category(kind, main),
        });
    }
    // The unit each axis converts to; None leaves its values as they are.
    let targets: Vec<Option<String>> = axes
        .iter()
        .map(|axis| match axis.unit {
            Some(u) => Some(u.to_owned()),
            None if axis.category => None,
            None => first_unit(&tree, &axis.names),
        })
        .collect();
    // A column or attribute on two axes is converted once: the axes must
    // agree on its unit (`x` and `y` of a scatter of `mean` against itself).
    for (i, a) in axes.iter().enumerate() {
        for (j, b) in axes.iter().enumerate().skip(i + 1) {
            let (Some(ta), Some(tb)) = (&targets[i], &targets[j]) else {
                continue;
            };
            if ta == tb {
                continue;
            }
            if let Some(name) = a.names.iter().find(|n| b.names.contains(n)) {
                let role = if b.unit.is_some() { b.role } else { a.role };
                return Err(Problem::setting(
                    id,
                    format!("axes.{role}.unit"),
                    format!(
                        "{name} is on the axes {} and {}, which show it in {ta:?} and in \
                         {tb:?}; give them the same unit",
                        a.role, b.role
                    ),
                ));
            }
        }
    }
    let mut tree = tree;
    for (axis, target) in axes.iter().zip(&targets) {
        let Some(target) = target else {
            continue;
        };
        let strict = axis.unit.is_some();
        convert_keys(id, axis, &mut tree, target, strict, catalogue)?;
        tree = map_frames(tree, &mut |mut frames| {
            for frame in &mut frames {
                for name in &axis.names {
                    convert_frame(id, axis.role, frame, name, target, strict, catalogue)?;
                }
            }
            Ok(frames)
        })?;
    }
    Ok(tree)
}

/// Converts the values that group keys hold for the names of an axis, so
/// that a panel or a color says what its points show. A value out of
/// range is no value, as in a key of frames without one.
fn convert_keys(
    id: &str,
    axis: &Axis,
    tree: &mut Tree,
    target: &str,
    strict: bool,
    catalogue: &UnitCatalogue,
) -> Result<()> {
    let Tree::Groups(groups) = tree else {
        return Ok(());
    };
    for group in groups {
        for (name, value) in &mut group.key {
            if !axis.names.contains(&name.as_str()) {
                continue;
            }
            if let Some(a) = value
                && !convert_attr(id, axis.role, name, a, target, strict, catalogue)?
            {
                *value = None;
            }
        }
        convert_keys(id, axis, &mut group.tree, target, strict, catalogue)?;
    }
    Ok(())
}

/// The unit of the first frame or point that has one for any of `names`,
/// in the order of the roles.
fn first_unit(tree: &Tree, names: &[&str]) -> Option<String> {
    for name in names {
        for frame in tree.frames() {
            if let Some(c) = frame.column(name) {
                let unit = &frame.columns[c].unit;
                if !unit.is_empty() {
                    return Some(unit.clone());
                }
                continue;
            }
            if let Some(a) = frame.attrs.get(*name)
                && numeric_with_unit(a)
            {
                return Some(a.unit.clone());
            }
            for points in frame.point_attrs.iter().flatten() {
                if let Some(a) = points.get(*name)
                    && numeric_with_unit(a)
                {
                    return Some(a.unit.clone());
                }
            }
        }
    }
    None
}

fn numeric_with_unit(a: &Attr) -> bool {
    !a.unit.is_empty() && matches!(a.value, AttrValue::Number(_))
}

/// Converts the column `name` of a frame, or else its attribute `name`, to
/// `target`.
fn convert_frame(
    id: &str,
    role: &str,
    frame: &mut Frame,
    name: &str,
    target: &str,
    strict: bool,
    catalogue: &UnitCatalogue,
) -> Result<()> {
    if let Some(c) = frame.column(name) {
        let from = frame.columns[c].unit.clone();
        if let Some(k) = factor(id, role, name, &from, target, strict, catalogue)? {
            for v in &mut frame.values[c] {
                *v = v.map(|x| x * k).filter(|x| x.is_finite());
            }
            frame.columns[c].unit = target.to_owned();
        }
        return Ok(());
    }
    // A value that the conversion takes out of range is no value: the
    // attribute goes.
    if let Some(a) = frame.attrs.get_mut(name)
        && !convert_attr(id, role, name, a, target, strict, catalogue)?
    {
        frame.attrs.remove(name);
    }
    for points in frame.point_attrs.iter_mut().flatten() {
        if let Some(a) = points.get_mut(name)
            && !convert_attr(id, role, name, a, target, strict, catalogue)?
        {
            points.remove(name);
        }
    }
    Ok(())
}

/// Converts a numeric attribute with a unit; false if its value is out of
/// range in `target`.
fn convert_attr(
    id: &str,
    role: &str,
    name: &str,
    a: &mut Attr,
    target: &str,
    strict: bool,
    catalogue: &UnitCatalogue,
) -> Result<bool> {
    let AttrValue::Number(n) = &a.value else {
        return Ok(true);
    };
    let Some(k) = factor(id, role, name, &a.unit, target, strict, catalogue)? else {
        return Ok(true);
    };
    if k != 1.0 {
        match n.as_f64().map(|x| x * k).and_then(AttrValue::number) {
            Some(v) => a.value = v,
            None => return Ok(false),
        }
    }
    a.unit = target.to_owned();
    Ok(true)
}

/// The factor from `from` to `target`; `None` for a value that stays as it
/// is: one without a unit, or one that does not convert on an axis without
/// a unit of its own.
fn factor(
    id: &str,
    role: &str,
    name: &str,
    from: &str,
    target: &str,
    strict: bool,
    catalogue: &UnitCatalogue,
) -> Result<Option<f64>> {
    if from == target {
        return Ok(Some(1.0));
    }
    if from.is_empty() {
        return Ok(None);
    }
    match catalogue.conversion_factor(from, target) {
        Some(k) => Ok(Some(k)),
        None if strict => Err(Problem::setting(
            id,
            format!("axes.{role}.unit"),
            format!("{name} is in {from:?}, which cannot be converted to {target:?}"),
        )),
        None => Ok(None),
    }
}
