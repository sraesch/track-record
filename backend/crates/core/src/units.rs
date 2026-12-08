//! Units (FR-13a).
//!
//! Units are stored as symbols. The predefined catalogue (the `unit` table)
//! gives every known symbol a quantity and a factor to the base unit of that
//! quantity. Symbols outside the catalogue are custom units: they are allowed
//! everywhere but only convert to themselves.
//!
//! For derived metrics, units are combined with `*`, `/` and integer powers,
//! e.g. `B/s` or `MB*s`. Every quantity of the catalogue maps to a dimension
//! (a product of base dimensions with integer exponents), so `MB / s` and
//! `kB/s` are recognised as the same dimension and convert with a factor.

use std::collections::{BTreeMap, HashMap};
use std::fmt;

/// One unit of the predefined catalogue.
#[derive(Debug, Clone, PartialEq)]
pub struct CatalogueUnit {
    pub symbol: String,
    pub quantity: String,
    /// Value in this unit times `to_base` is the value in the base unit.
    pub to_base: f64,
    pub name: String,
}

/// The mark of a dimension whose exponents overflowed (no base dimension
/// has this name).
const OVERFLOW: &str = "!overflow";

/// Product of base dimensions with integer exponents. Empty means
/// dimensionless.
#[derive(Debug, Clone, Default, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct Dimension(BTreeMap<String, i32>);

impl Dimension {
    pub fn dimensionless() -> Self {
        Self::default()
    }

    pub fn base(name: &str) -> Self {
        let mut map = BTreeMap::new();
        map.insert(name.to_owned(), 1);
        Self(map)
    }

    fn from_pairs(pairs: &[(&str, i32)]) -> Self {
        let mut d = Self::default();
        for (name, exp) in pairs {
            d.add(name, *exp);
        }
        d
    }

    /// Units of chained derives can square a dimension over and over. An
    /// exponent that overflows saturates and marks the dimension for good
    /// (`OVERFLOW`, kept through all later arithmetic), so that it neither
    /// wraps to another dimension nor cancels to a known one.
    fn add(&mut self, name: &str, exp: i32) {
        if name == OVERFLOW {
            self.0.insert(OVERFLOW.to_owned(), 1);
            return;
        }
        let entry = self.0.entry(name.to_owned()).or_insert(0);
        let overflow = entry.checked_add(exp).is_none();
        *entry = entry.saturating_add(exp);
        if *entry == 0 {
            self.0.remove(name);
        }
        if overflow {
            self.0.insert(OVERFLOW.to_owned(), 1);
        }
    }

    pub fn is_dimensionless(&self) -> bool {
        self.0.is_empty()
    }

    /// True if an exponent overflowed, here or in the units it was made
    /// of: the dimension is not known, and a unit with it converts to no
    /// other unit.
    pub fn overflowed(&self) -> bool {
        self.0.contains_key(OVERFLOW)
    }

    /// True if a custom unit (a symbol outside the catalogue) is part of
    /// it, or it overflowed: a unit with it converts only to units built
    /// from the same custom units, never into the catalogue.
    pub fn is_custom(&self) -> bool {
        self.overflowed() || self.0.keys().any(|name| name.starts_with("custom:"))
    }

    pub fn mul(&self, other: &Self) -> Self {
        let mut d = self.clone();
        for (name, exp) in &other.0 {
            d.add(name, *exp);
        }
        d
    }

    pub fn pow(&self, exp: i32) -> Self {
        let mut d = Self::default();
        if exp == 0 {
            return d;
        }
        for (name, e) in &self.0 {
            if name == OVERFLOW {
                d.add(OVERFLOW, 1);
                continue;
            }
            if e.checked_mul(exp).is_none() {
                d.add(OVERFLOW, 1);
            }
            d.add(name, e.saturating_mul(exp));
        }
        d
    }

    pub fn inverse(&self) -> Self {
        self.pow(-1)
    }

    /// Square root, if every exponent is even.
    pub fn sqrt(&self) -> Option<Self> {
        self.0
            .iter()
            .map(|(name, e)| match name.as_str() {
                OVERFLOW => Some((name.clone(), 1)),
                _ => (e % 2 == 0).then(|| (name.clone(), e / 2)),
            })
            .collect::<Option<BTreeMap<_, _>>>()
            .map(Self)
    }
}

/// Dimension of a catalogue quantity. Quantities unknown here are treated as
/// base dimensions of their own, so the catalogue can grow through migrations
/// without a code change (they just don't combine with other quantities).
pub fn quantity_dimension(quantity: &str) -> Dimension {
    match quantity {
        "time" => Dimension::from_pairs(&[("time", 1)]),
        "data size" => Dimension::from_pairs(&[("data", 1)]),
        "data rate" => Dimension::from_pairs(&[("data", 1), ("time", -1)]),
        "frequency" => Dimension::from_pairs(&[("time", -1)]),
        "frame rate" => Dimension::from_pairs(&[("frames", 1), ("time", -1)]),
        "ratio" => Dimension::dimensionless(),
        "count" => Dimension::from_pairs(&[("count", 1)]),
        "length" => Dimension::from_pairs(&[("length", 1)]),
        "pixels" => Dimension::from_pairs(&[("pixels", 1)]),
        "power" => Dimension::from_pairs(&[("energy", 1), ("time", -1)]),
        "energy" => Dimension::from_pairs(&[("energy", 1)]),
        other => Dimension::base(&format!("quantity:{other}")),
    }
}

/// A unit expression resolved against the catalogue: its dimension and the
/// factor that converts a value in this unit to the base units.
#[derive(Debug, Clone, PartialEq)]
pub struct ResolvedUnit {
    pub symbol: String,
    pub dimension: Dimension,
    pub to_base: f64,
    /// The symbol as a product of symbols with integer powers, in the
    /// order they first appear, so that unit algebra can cancel them
    /// (`s/s` is no unit, `sqrt(B^2)` is `B`). `None` where the symbol is
    /// not such a product (a square root of an odd power).
    factors: Option<Vec<(String, i32)>>,
}

impl ResolvedUnit {
    pub fn dimensionless() -> Self {
        Self {
            symbol: String::new(),
            dimension: Dimension::dimensionless(),
            to_base: 1.0,
            factors: Some(Vec::new()),
        }
    }

    /// A unit of one symbol.
    fn atom(symbol: &str, dimension: Dimension, to_base: f64) -> Self {
        Self {
            symbol: symbol.to_owned(),
            dimension,
            to_base,
            factors: Some(vec![(symbol.to_owned(), 1)]),
        }
    }

    /// The unit with its symbol written as `symbol`; its factors stay.
    fn written_as(mut self, symbol: &str) -> Self {
        self.symbol = symbol.to_owned();
        self
    }

    /// Factor that converts a value in `self` to `other` (value * factor), or
    /// `None` if the dimensions differ.
    pub fn conversion_factor(&self, other: &ResolvedUnit) -> Option<f64> {
        if self.symbol == other.symbol {
            return Some(1.0);
        }
        (self.dimension == other.dimension && !self.dimension.overflowed())
            .then(|| self.to_base / other.to_base)
    }

    pub fn mul(&self, other: &ResolvedUnit) -> ResolvedUnit {
        let (symbol, factors) = self.combined(other, 1, '*');
        ResolvedUnit {
            symbol,
            dimension: self.dimension.mul(&other.dimension),
            to_base: self.to_base * other.to_base,
            factors,
        }
    }

    pub fn div(&self, other: &ResolvedUnit) -> ResolvedUnit {
        let (symbol, factors) = self.combined(other, -1, '/');
        ResolvedUnit {
            symbol,
            dimension: self.dimension.mul(&other.dimension.inverse()),
            to_base: self.to_base / other.to_base,
            factors,
        }
    }

    /// The symbol and factors of `self` times `other` to the power `sign`
    /// (1 or -1): the factors cancelled and written out where both have
    /// them, else the symbols joined by `op`.
    fn combined(
        &self,
        other: &ResolvedUnit,
        sign: i32,
        op: char,
    ) -> (String, Option<Vec<(String, i32)>>) {
        if let (Some(a), Some(b)) = (&self.factors, &other.factors) {
            let mut factors = a.clone();
            let mut ok = true;
            for (symbol, exp) in b {
                ok &= add_factor(&mut factors, symbol, exp * sign);
            }
            if ok {
                return (write_factors(&factors), Some(factors));
            }
        }
        (combine(&self.symbol, op, &other.symbol), None)
    }

    /// Square root of the unit, if its dimension has one (e.g. `s^2` -> `s`).
    pub fn sqrt(&self) -> Option<ResolvedUnit> {
        let dimension = self.dimension.sqrt()?;
        let halved = self.factors.as_ref().and_then(|factors| {
            factors
                .iter()
                .map(|(s, e)| (e % 2 == 0).then(|| (s.clone(), e / 2)))
                .collect::<Option<Vec<_>>>()
        });
        let (symbol, factors) = match halved {
            Some(f) => (write_factors(&f), Some(f)),
            None if self.symbol.is_empty() => (String::new(), Some(Vec::new())),
            None => (format!("sqrt({})", self.symbol), None),
        };
        Some(ResolvedUnit {
            symbol,
            dimension,
            to_base: self.to_base.sqrt(),
            factors,
        })
    }

    pub fn powi(&self, exp: i32) -> ResolvedUnit {
        let factors = self.factors.as_ref().and_then(|factors| {
            let mut out = Vec::new();
            for (s, e) in factors {
                if !add_factor(&mut out, s, e.checked_mul(exp)?) {
                    return None;
                }
            }
            Some(out)
        });
        let symbol = match (&factors, exp, self.symbol.is_empty()) {
            (Some(f), ..) => write_factors(f),
            (None, _, true) | (None, 0, _) => String::new(),
            (None, 1, _) => self.symbol.clone(),
            (None, ..) => format!("({})^{exp}", self.symbol),
        };
        ResolvedUnit {
            symbol,
            dimension: self.dimension.pow(exp),
            to_base: self.to_base.powi(exp),
            factors,
        }
    }
}

/// Multiplies `factors` by `symbol^exp`; false if the power overflows.
fn add_factor(factors: &mut Vec<(String, i32)>, symbol: &str, exp: i32) -> bool {
    if exp == 0 {
        return true;
    }
    match factors.iter().position(|(s, _)| s == symbol) {
        Some(i) => {
            let Some(e) = factors[i].1.checked_add(exp) else {
                return false;
            };
            if e == 0 {
                factors.remove(i);
            } else {
                factors[i].1 = e;
            }
        }
        None => factors.push((symbol.to_owned(), exp)),
    }
    true
}

/// A product of symbols as the unit parser reads it back: `MB*s`,
/// `B/s`, `1/s`, `s^2`, `(render passes)^2`, `B/(MB/s)`.
fn write_factors(factors: &[(String, i32)]) -> String {
    let mut out = String::new();
    for (i, (symbol, exp)) in factors.iter().enumerate() {
        let simple = !symbol.contains(['*', '·', '/', '^', '(', ')', ' ']);
        let power = exp.unsigned_abs();
        let part = match (power, simple) {
            (1, true) => symbol.clone(),
            (1, false) => format!("({symbol})"),
            (_, true) => format!("{symbol}^{power}"),
            (_, false) => format!("({symbol})^{power}"),
        };
        match (i, *exp > 0) {
            (0, true) => out.push_str(&part),
            (0, false) => {
                out.push_str("1/");
                out.push_str(&part);
            }
            (_, true) => {
                out.push('*');
                out.push_str(&part);
            }
            (_, false) => {
                out.push('/');
                out.push_str(&part);
            }
        }
    }
    // A single symbol with spaces needs no parentheses.
    if let [(symbol, 1)] = factors {
        return symbol.clone();
    }
    out
}

fn combine(a: &str, op: char, b: &str) -> String {
    let wrap = |s: &str| {
        if s.contains(['*', '·', '/']) {
            format!("({s})")
        } else {
            s.to_owned()
        }
    };
    match (a.is_empty(), b.is_empty(), op) {
        (_, true, _) => a.to_owned(),
        (true, false, '*') => b.to_owned(),
        (true, false, _) => format!("1/{}", wrap(b)),
        (false, false, _) => format!("{a}{op}{}", wrap(b)),
    }
}

impl fmt::Display for ResolvedUnit {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.symbol)
    }
}

#[derive(Debug, Clone, PartialEq, thiserror::Error)]
pub enum UnitError {
    #[error("invalid unit expression {0:?}: {1}")]
    Syntax(String, &'static str),
}

/// The predefined unit catalogue, loaded from the database.
#[derive(Debug, Clone, Default)]
pub struct UnitCatalogue {
    units: HashMap<String, CatalogueUnit>,
}

impl UnitCatalogue {
    pub fn new(units: impl IntoIterator<Item = CatalogueUnit>) -> Self {
        Self {
            units: units.into_iter().map(|u| (u.symbol.clone(), u)).collect(),
        }
    }

    pub fn get(&self, symbol: &str) -> Option<&CatalogueUnit> {
        self.units.get(symbol)
    }

    pub fn is_empty(&self) -> bool {
        self.units.is_empty()
    }

    /// Resolves a single symbol. Symbols outside the catalogue are custom
    /// units: a base dimension of their own with factor 1.
    pub fn resolve_symbol(&self, symbol: &str) -> ResolvedUnit {
        match self.units.get(symbol) {
            None | Some(_) if symbol.is_empty() => ResolvedUnit::dimensionless(),
            Some(u) => ResolvedUnit::atom(symbol, quantity_dimension(&u.quantity), u.to_base),
            None => ResolvedUnit::atom(symbol, Dimension::base(&format!("custom:{symbol}")), 1.0),
        }
    }

    /// Resolves a unit expression. A symbol from the catalogue (including
    /// ones that contain `/`, such as `B/s`) is taken as is. Otherwise the
    /// expression is parsed as factors joined by `*` and `/` (each `/`
    /// divides by the next factor only), with optional integer powers `^n`
    /// and parentheses. A string that does not parse is a custom unit.
    pub fn resolve(&self, expr: &str) -> ResolvedUnit {
        let expr = expr.trim();
        if self.units.contains_key(expr) || expr.is_empty() {
            return self.resolve_symbol(expr);
        }
        match UnitParser::new(self, expr).parse() {
            Ok(unit) => unit.written_as(expr),
            Err(_) => self.resolve_symbol(expr),
        }
    }

    /// Factor converting a value in unit `from` to unit `to`, or `None` if
    /// they cannot be converted.
    pub fn conversion_factor(&self, from: &str, to: &str) -> Option<f64> {
        self.resolve(from).conversion_factor(&self.resolve(to))
    }

    /// True if both units have the same dimension.
    pub fn convertible(&self, from: &str, to: &str) -> bool {
        self.conversion_factor(from, to).is_some()
    }

    /// True if a unit is or contains a custom unit (`triangles`,
    /// `triangles/s`). A unit built from catalogue units (`kB/ms`, `1/s`)
    /// is not custom: it converts like its parts.
    pub fn is_custom(&self, expr: &str) -> bool {
        self.resolve(expr).dimension.is_custom()
    }

    /// The quantity of the catalogue that a unit measures: that of its
    /// symbol, or for a unit built from catalogue units the quantity with
    /// its dimension (`kB/ms` is a `data rate`, `1/s` a `frequency`).
    /// `None` for a custom unit and for a product that no quantity has
    /// (`B*s`).
    pub fn quantity_of(&self, expr: &str) -> Option<&str> {
        if let Some(unit) = self.units.get(expr.trim()) {
            return Some(&unit.quantity);
        }
        let dimension = self.resolve(expr).dimension;
        if dimension.is_custom() {
            return None;
        }
        // The first by name, should two quantities share a dimension.
        self.units
            .values()
            .map(|u| u.quantity.as_str())
            .filter(|q| quantity_dimension(q) == dimension)
            .min()
    }
}

/// Deepest nesting of parentheses and square roots the unit parser reads;
/// a deeper unit is a custom unit as it is. Units come from the data, so
/// the nesting must not run the parser out of stack.
const MAX_UNIT_DEPTH: usize = 64;

struct UnitParser<'a> {
    catalogue: &'a UnitCatalogue,
    input: &'a str,
    pos: usize,
    depth: usize,
}

impl<'a> UnitParser<'a> {
    fn new(catalogue: &'a UnitCatalogue, input: &'a str) -> Self {
        Self {
            catalogue,
            input,
            pos: 0,
            depth: 0,
        }
    }

    fn err(&self, msg: &'static str) -> UnitError {
        UnitError::Syntax(self.input.to_owned(), msg)
    }

    fn rest(&self) -> &'a str {
        &self.input[self.pos..]
    }

    fn skip_ws(&mut self) {
        let trimmed = self.rest().trim_start();
        self.pos = self.input.len() - trimmed.len();
    }

    fn peek(&mut self) -> Option<char> {
        self.skip_ws();
        self.rest().chars().next()
    }

    fn bump(&mut self) {
        if let Some(c) = self.rest().chars().next() {
            self.pos += c.len_utf8();
        }
    }

    fn parse(mut self) -> Result<ResolvedUnit, UnitError> {
        let unit = self.product()?;
        if self.peek().is_some() {
            return Err(self.err("unexpected character"));
        }
        Ok(unit)
    }

    fn product(&mut self) -> Result<ResolvedUnit, UnitError> {
        let mut unit = self.power()?;
        loop {
            match self.peek() {
                Some('*' | '·') => {
                    self.bump();
                    unit = unit.mul(&self.power()?);
                }
                Some('/') => {
                    self.bump();
                    unit = unit.div(&self.power()?);
                }
                _ => return Ok(unit),
            }
        }
    }

    fn power(&mut self) -> Result<ResolvedUnit, UnitError> {
        let base = self.atom()?;
        if self.peek() == Some('^') {
            self.bump();
            self.skip_ws();
            let start = self.pos;
            if self.rest().starts_with('-') {
                self.bump();
            }
            while self.rest().starts_with(|c: char| c.is_ascii_digit()) {
                self.bump();
            }
            let exp: i32 = self.input[start..self.pos]
                .parse()
                .map_err(|_| self.err("invalid exponent"))?;
            return Ok(base.powi(exp));
        }
        Ok(base)
    }

    /// A product inside parentheses or a square root.
    fn nested(&mut self) -> Result<ResolvedUnit, UnitError> {
        if self.depth >= MAX_UNIT_DEPTH {
            return Err(self.err("nested too deeply"));
        }
        self.depth += 1;
        let inner = self.product();
        self.depth -= 1;
        inner
    }

    fn atom(&mut self) -> Result<ResolvedUnit, UnitError> {
        match self.peek() {
            Some('(') => {
                self.bump();
                let inner = self.nested()?;
                if self.peek() != Some(')') {
                    return Err(self.err("missing ')'"));
                }
                self.bump();
                Ok(inner)
            }
            // The symbol `ResolvedUnit::sqrt` writes, so that it reads back.
            Some('s') if self.rest().starts_with("sqrt(") => {
                self.pos += "sqrt(".len();
                let inner = self.nested()?;
                if self.peek() != Some(')') {
                    return Err(self.err("missing ')'"));
                }
                self.bump();
                inner
                    .sqrt()
                    .ok_or_else(|| self.err("the unit has no square root"))
            }
            // A symbol runs to the next operator and may contain spaces
            // (`render passes`), so that a custom unit with spaces reads
            // back from the symbols that unit algebra writes
            // (`render passes*render passes`, `(render passes)^2`).
            Some(_) => {
                let start = self.pos;
                while let Some(c) = self.rest().chars().next() {
                    if matches!(c, '*' | '·' | '/' | '^' | '(' | ')') {
                        break;
                    }
                    self.bump();
                }
                match self.input[start..self.pos].trim_end() {
                    "" => Err(self.err("expected a unit symbol")),
                    // `1/s`; a symbol that only starts with 1 (`1000 ops`)
                    // is a unit of its own.
                    "1" => Ok(ResolvedUnit::dimensionless()),
                    symbol => Ok(self.catalogue.resolve_symbol(symbol)),
                }
            }
            None => Err(self.err("expected a unit symbol")),
        }
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    /// A slice of the catalogue from migration 0010.
    pub(crate) fn catalogue() -> UnitCatalogue {
        let rows: &[(&str, &str, f64)] = &[
            ("time", "ms", 1e-3),
            ("time", "s", 1.0),
            ("time", "min", 60.0),
            ("data size", "B", 1.0),
            ("data size", "kB", 1e3),
            ("data size", "MB", 1e6),
            ("data size", "bit", 0.125),
            ("data rate", "B/s", 1.0),
            ("data rate", "MB/s", 1e6),
            ("data rate", "Mbit/s", 125000.0),
            ("frequency", "Hz", 1.0),
            ("frame rate", "fps", 1.0),
            ("ratio", "", 1.0),
            ("ratio", "%", 1e-2),
            ("power", "W", 1.0),
            ("energy", "J", 1.0),
            ("energy", "Wh", 3600.0),
        ];
        UnitCatalogue::new(rows.iter().map(|(q, s, f)| CatalogueUnit {
            symbol: (*s).to_owned(),
            quantity: (*q).to_owned(),
            to_base: *f,
            name: (*s).to_owned(),
        }))
    }

    fn approx(a: Option<f64>, b: f64) -> bool {
        a.is_some_and(|a| (a - b).abs() <= 1e-12 * b.abs().max(1.0))
    }

    #[test]
    fn converts_within_a_quantity() {
        let c = catalogue();
        assert!(approx(c.conversion_factor("ms", "s"), 1e-3));
        assert!(approx(c.conversion_factor("min", "ms"), 60_000.0));
        assert!(approx(c.conversion_factor("MB/s", "Mbit/s"), 8.0));
        assert!(approx(c.conversion_factor("%", ""), 0.01));
        assert_eq!(c.conversion_factor("s", "B"), None);
    }

    #[test]
    fn composite_units_match_catalogue_quantities() {
        let c = catalogue();
        assert!(approx(c.conversion_factor("MB / s", "B/s"), 1e6));
        assert!(approx(c.conversion_factor("kB/ms", "MB/s"), 1.0));
        assert!(approx(c.conversion_factor("1/s", "Hz"), 1.0));
        assert!(approx(c.conversion_factor("W*s", "J"), 1.0));
        assert!(approx(c.conversion_factor("Wh", "W*min"), 60.0));
        assert!(approx(c.conversion_factor("B/s^2*s", "B/s"), 1.0));
        assert!(approx(c.conversion_factor("(B/s)*s", "B"), 1.0));
        assert!(approx(c.conversion_factor("s^-1", "Hz"), 1.0));
    }

    #[test]
    fn units_built_from_the_catalogue_are_not_custom() {
        let c = catalogue();
        for (unit, quantity) in [
            ("ms", Some("time")),
            ("", Some("ratio")),
            ("kB/ms", Some("data rate")),
            ("kB / ms", Some("data rate")),
            ("1/s", Some("frequency")),
            ("MB/s/s", None),
            ("B*s", None),
        ] {
            assert!(!c.is_custom(unit), "{unit}");
            assert_eq!(c.quantity_of(unit), quantity, "{unit}");
        }
        for unit in ["triangles", "triangles/s", "kB/triangles", "°C", "(B"] {
            assert!(c.is_custom(unit), "{unit}");
            assert_eq!(c.quantity_of(unit), None, "{unit}");
        }
    }

    #[test]
    fn frame_rate_is_not_frequency() {
        let c = catalogue();
        assert_eq!(c.conversion_factor("fps", "Hz"), None);
    }

    #[test]
    fn custom_units_only_convert_to_themselves() {
        let c = catalogue();
        assert!(approx(c.conversion_factor("triangles", "triangles"), 1.0));
        assert_eq!(c.conversion_factor("triangles", "count"), None);
        // Composite with a custom unit keeps the custom dimension.
        assert!(approx(
            c.conversion_factor("triangles/ms", "triangles/s"),
            1000.0
        ));
        assert_eq!(c.conversion_factor("°C", "K"), None);
    }

    #[test]
    fn custom_units_with_spaces_read_back_from_their_symbols() {
        let c = catalogue();
        let rp = c.resolve("render passes");
        assert_eq!(rp.dimension, Dimension::base("custom:render passes"));
        assert_eq!(c.resolve(" render passes ").dimension, rp.dimension);
        // The symbols unit algebra writes read back as the same unit.
        let squared = rp.mul(&rp);
        assert_eq!(squared.symbol, "(render passes)^2");
        assert_eq!(c.resolve(&squared.symbol).dimension, squared.dimension);
        let root = squared.sqrt().unwrap();
        assert_eq!(root.symbol, "render passes");
        assert_eq!(c.resolve(&root.symbol).dimension, rp.dimension);
        let ticks = c.resolve("frame ticks");
        for u in [ticks.powi(2), ticks.div(&c.resolve("s")), rp.div(&ticks)] {
            let back = c.resolve(&u.symbol);
            assert_eq!(back.dimension, u.dimension, "{}", u.symbol);
            assert!(approx(back.conversion_factor(&u), 1.0));
        }
        assert!(approx(
            c.conversion_factor("render passes / ms", "render passes/s"),
            1000.0
        ));
        // Catalogue symbols are found with spaces around them.
        assert!(approx(c.conversion_factor("kB / s", "B/s"), 1000.0));
        assert_ne!(
            c.resolve("frame ticks").dimension,
            c.resolve("frame").dimension
        );
        // A name that starts with 1 is a unit of its own, also in products.
        let ops = c.resolve("1000 ops");
        assert_eq!(ops.dimension, Dimension::base("custom:1000 ops"));
        let sq = ops.mul(&ops);
        assert_eq!(c.resolve(&sq.symbol).dimension, sq.dimension);
        assert_eq!(
            c.resolve(&sq.sqrt().unwrap().symbol).dimension,
            ops.dimension
        );
        assert_eq!(c.resolve("1/s").dimension, c.resolve("Hz").dimension);
        assert_eq!(c.resolve(" 1 / s").dimension, c.resolve("Hz").dimension);
        // `·` multiplies like `*`, so equal symbols become a power.
        let m = c.resolve("m");
        let acc = m.div(&c.resolve("s·s"));
        assert_eq!(acc.symbol, "m/s^2");
        assert!(approx(
            c.resolve(&acc.symbol)
                .conversion_factor(&c.resolve("m/s^2")),
            1.0
        ));
    }

    #[test]
    fn unparsable_expressions_are_custom_units() {
        let c = catalogue();
        let u = c.resolve("a/(b");
        assert_eq!(u.symbol, "a/(b");
        assert!(approx(c.conversion_factor("a/(b", "a/(b"), 1.0));
        assert_eq!(c.conversion_factor("a/(b", "a"), None);
    }

    #[test]
    fn deeply_nested_units_are_custom_units() {
        let c = catalogue();
        let nested = |n: usize, open: &str| format!("{}s{}", open.repeat(n), ")".repeat(n));
        let ok = c.resolve(&nested(MAX_UNIT_DEPTH, "("));
        assert_eq!(ok.dimension, c.resolve("s").dimension);
        let roots = c.resolve(&nested(6, "sqrt("));
        assert!(roots.dimension != c.resolve("s").dimension);
        // Beyond the limit, and far beyond it, the unit is taken as it is.
        for n in [MAX_UNIT_DEPTH + 1, 100_000] {
            for open in ["(", "sqrt("] {
                let deep = nested(n, open);
                let u = c.resolve(&deep);
                assert_eq!(u.dimension, Dimension::base(&format!("custom:{deep}")));
            }
        }
    }

    #[test]
    fn unit_algebra_builds_symbols() {
        let c = catalogue();
        let b = c.resolve("B");
        let s = c.resolve("s");
        let rate = b.div(&s);
        assert_eq!(rate.symbol, "B/s");
        assert!(approx(rate.conversion_factor(&c.resolve("MB/s")), 1e-6));
        assert_eq!(rate.mul(&s).dimension, b.dimension);
        assert_eq!(ResolvedUnit::dimensionless().div(&s).symbol, "1/s");
        assert_eq!(b.div(&rate).symbol, "s");
        // A catalogue symbol with `/` is one symbol, written in brackets.
        let mbs = c.resolve("MB/s");
        assert_eq!(b.div(&mbs).symbol, "B/(MB/s)");
        assert!(approx(c.resolve("B/(MB/s)").conversion_factor(&s), 1e-6));
        assert_eq!(mbs.mul(&mbs).symbol, "(MB/s)^2");
        assert_eq!(mbs.mul(&mbs).sqrt().unwrap().symbol, "MB/s");
        // Equal symbols cancel; others stay.
        assert_eq!(s.div(&s).symbol, "");
        assert_eq!(c.resolve("ms").div(&s).symbol, "ms/s");
        assert_eq!(
            c.resolve("MB / s").div(&c.resolve("MB/s")).symbol,
            "MB/s/(MB/s)"
        );
        assert!(rate.powi(0).dimension.is_dimensionless());
        let s2 = s.powi(2).sqrt().unwrap();
        assert_eq!(s2.dimension, s.dimension);
        assert!(s.sqrt().is_none());
        // The symbol of a square root reads back as that unit.
        let back = c.resolve(&s2.symbol);
        assert_eq!(s2.symbol, "s");
        let odd = c.resolve("ms").mul(&s).sqrt().unwrap();
        assert_eq!(odd.symbol, "sqrt(ms*s)");
        assert!(approx(
            c.resolve(&odd.symbol).conversion_factor(&s),
            1e-3f64.sqrt()
        ));
        assert_eq!(back.dimension, s.dimension);
        assert!(approx(c.resolve("sqrt(ms^2)").conversion_factor(&s), 1e-3));
        assert_ne!(c.resolve("sqrt(s)").dimension, s.dimension);
        // Exponents saturate instead of overflowing (or wrapping to a
        // dimensionless unit) when units of chained derives square again
        // and again.
        let huge = c.resolve("((s)^65536)^65536");
        assert!(!huge.dimension.is_dimensionless());
        assert_ne!(huge.dimension, s.dimension);
        assert!(!huge.powi(2).dimension.is_dimensionless());
        // A saturated exponent converts to no other unit, also not to one
        // with the largest exponent.
        assert!(huge.dimension.overflowed());
        let max = c.resolve(&format!("s^{}", i32::MAX));
        assert_eq!(huge.conversion_factor(&max), None);
        assert_eq!(
            c.conversion_factor("((s)^65536)^65536", "((s)^65536)^65537"),
            None
        );
        // The same symbol is the same unit.
        assert!(approx(huge.conversion_factor(&huge), 1.0));
        // The mark stays through later arithmetic: dividing the saturated
        // exponent away gives no dimensionless unit.
        let cancelled = huge.div(&max);
        assert!(cancelled.dimension.overflowed());
        assert!(!cancelled.dimension.is_dimensionless());
        assert_eq!(
            cancelled.conversion_factor(&ResolvedUnit::dimensionless()),
            None
        );
        let back = c.resolve(&cancelled.symbol);
        assert!(back.dimension.overflowed());
        assert!(huge.mul(&s).sqrt().is_none_or(|u| u.dimension.overflowed()));
        assert!(huge.powi(-1).dimension.overflowed());
        assert!(huge.powi(0).dimension.is_dimensionless());
    }

    #[test]
    fn unknown_quantities_are_their_own_dimension() {
        let c = UnitCatalogue::new([CatalogueUnit {
            symbol: "lm".into(),
            quantity: "luminous flux".into(),
            to_base: 1.0,
            name: "lumen".into(),
        }]);
        assert_eq!(c.conversion_factor("lm", "s"), None);
        assert!(approx(c.conversion_factor("lm", "lm"), 1.0));
    }
}
