//! Metadata of attachments and their place on a series (FR-5, ADR 0030).
//!
//! The uploader stores a JSON object with an attachment and decides what
//! goes into it. Values keep their JSON type. A number, or an object
//! `{"value": <number>, "unit": "<unit>"}`, is a **quantity**. An attachment
//! of a sample sits on a series of that sample where its metadata has a
//! quantity under the name of the series' x-dimension whose unit converts
//! to the series' x unit: `"time": {"value": 5.1, "unit": "s"}` is at 5100
//! on a series over `time` in ms. Everything else is information only.
//!
//! No I/O here: the server loads the metadata and the catalogue.

use serde_json::Value;

use crate::units::UnitCatalogue;

/// Largest metadata in bytes of its JSON text, as uploaded.
pub const MAX_METADATA_BYTES: usize = 4096;

/// Checks uploaded metadata: an object whose own keys are not empty and
/// have no surrounding white space, and where every object with a `value`
/// or a `unit` (at any depth) is a quantity: exactly `value`, a number, and
/// `unit`, a text. So `{"value": 5.1, "units": "s"}` is rejected instead of
/// never finding its place.
/// Returns what is wrong.
pub fn check_metadata(metadata: &Value) -> Result<(), String> {
    let Value::Object(map) = metadata else {
        return Err("metadata must be a JSON object".to_owned());
    };
    for (key, value) in map {
        if key.trim().is_empty() {
            return Err("metadata keys must not be empty".to_owned());
        }
        if key.trim() != key {
            return Err(format!(
                "metadata key {key:?} must not start or end with white space"
            ));
        }
        check_value(key, value)?;
    }
    Ok(())
}

fn check_value(path: &str, value: &Value) -> Result<(), String> {
    match value {
        Value::Object(map) => {
            if map.contains_key("value") || map.contains_key("unit") {
                return match quantity(value) {
                    Some(_) => Ok(()),
                    None => Err(format!(
                        "metadata {path:?}: an object with \"value\" or \"unit\" is a quantity \
                         and has exactly \"value\" (a number) and \"unit\" (a text)"
                    )),
                };
            }
            map.iter()
                .try_for_each(|(k, v)| check_value(&format!("{path}.{k}"), v))
        }
        Value::Array(items) => items
            .iter()
            .enumerate()
            .try_for_each(|(i, v)| check_value(&format!("{path}[{i}]"), v)),
        _ => Ok(()),
    }
}

/// A quantity: a number without a unit, or `{"value": n, "unit": "u"}`
/// with nothing else. `None` for any other value.
pub fn quantity(value: &Value) -> Option<(f64, &str)> {
    match value {
        Value::Number(n) => n.as_f64().filter(|v| v.is_finite()).map(|v| (v, "")),
        Value::Object(map) if map.len() == 2 => {
            let v = map.get("value")?.as_f64().filter(|v| v.is_finite())?;
            let unit = map.get("unit")?.as_str()?;
            Some((v, unit))
        }
        _ => None,
    }
}

/// The place of an attachment on a series over `dimension` in `unit`: the
/// quantity its metadata has under the name `dimension`, converted to
/// `unit`. `None` if there is none, or its unit does not convert.
pub fn position(
    metadata: &Value,
    dimension: &str,
    unit: &str,
    catalogue: &UnitCatalogue,
) -> Option<f64> {
    let (value, from) = quantity(metadata.get(dimension)?)?;
    let factor = if from == unit {
        1.0
    } else {
        catalogue.conversion_factor(from, unit)?
    };
    Some(value * factor).filter(|x| x.is_finite())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::units::tests::catalogue;

    #[test]
    fn accepts_objects_with_any_values() {
        let ok = json!({
            "time": {"value": 5.1, "unit": "s"},
            "transferred": {"value": 1048576, "unit": "B"},
            "frame": 312,
            "camera": "front",
            "flags": [true, null],
            "nested": {"a": {"value": 1, "unit": "ms"}},
        });
        assert_eq!(check_metadata(&ok), Ok(()));
        assert_eq!(check_metadata(&json!({})), Ok(()));
    }

    #[test]
    fn rejects_other_shapes() {
        for bad in [
            json!([]),
            json!("time"),
            json!(null),
            json!({"": 1}),
            json!({" time": 1}),
            json!({"time": {"value": "5", "unit": "s"}}),
            json!({"time": {"value": 5, "unit": 1}}),
            json!({"time": {"unit": "s"}}),
            json!({"time": {"value": 5, "unit": "s", "note": "x"}}),
            json!({"list": [{"unit": "s"}]}),
            // Misspelt quantities, which would never find their place.
            json!({"time": {"value": 5.1, "units": "s"}}),
            json!({"time": {"value": 5.1}}),
        ] {
            assert!(check_metadata(&bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn reads_quantities() {
        assert_eq!(quantity(&json!(3)), Some((3.0, "")));
        assert_eq!(
            quantity(&json!({"value": 5.1, "unit": "s"})),
            Some((5.1, "s"))
        );
        assert_eq!(
            quantity(&json!({"unit": "s", "value": 2})),
            Some((2.0, "s"))
        );
        assert_eq!(quantity(&json!("5")), None);
        assert_eq!(quantity(&json!({"value": 5})), None);
        assert_eq!(quantity(&json!(true)), None);
    }

    #[test]
    fn places_on_series_of_the_same_dimension() {
        let c = catalogue();
        let m = json!({
            "time": {"value": 5.1, "unit": "s"},
            "transferred": {"value": 2, "unit": "MB"},
            "frame": 312,
            "codec": {"value": 1, "unit": "triangles"},
            "camera": "front",
        });
        let at = |dimension, unit| position(&m, dimension, unit, &c);
        assert!((at("time", "ms").unwrap() - 5100.0).abs() < 1e-9);
        assert_eq!(at("time", "s"), Some(5.1));
        assert_eq!(at("transferred", "kB"), Some(2000.0));
        assert_eq!(at("frame", ""), Some(312.0));
        // Units that do not convert, and keys that are no quantity.
        assert_eq!(at("time", "B"), None);
        assert_eq!(at("frame", "s"), None);
        assert_eq!(at("camera", ""), None);
        assert_eq!(at("missing", "s"), None);
        // A custom unit converts only to itself.
        assert_eq!(at("codec", "triangles"), Some(1.0));
        assert_eq!(at("codec", "s"), None);
    }

    #[test]
    fn a_plain_number_is_dimensionless_also_on_a_percent_series() {
        // As the catalogue converts: 33.37 without a unit is 3337 %.
        let c = catalogue();
        let m = json!({"loaded": 33.37, "shown": {"value": 33.37, "unit": "%"}});
        let at = |dimension| position(&m, dimension, "%", &c).unwrap();
        assert!((at("loaded") - 3337.0).abs() < 1e-9);
        assert!((at("shown") - 33.37).abs() < 1e-9);
    }
}
