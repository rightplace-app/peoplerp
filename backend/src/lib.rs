//! `@rightplace/people` methods in Rust (profile `portable-wasm-v1`).
//!
//! A port of `../src/methods/knowledge-provider.ts`. The Knowledge text is
//! built from the Applet's own `lists` and `people` state blobs
//! (`appletState.get`, the operation `host-ctx.ts` sends for
//! `ctx.sdk.appletState.get`).
//!
//! Known, intentional difference: a state blob that is not valid JSON fails
//! with serde_json's parse message instead of V8/QuickJS's `SyntaxError` text.

use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Map, Value};

rp_applet_guest::methods! {
    extractKnowledge => extract_knowledge,
    callSource => call_source,
}

const APPLET_ID: &str = "@rightplace/people";

type R = Result<Value, MethodError>;

/// The other Applets' methods the page reads (`page/sources/types.ts` `callMethod` call
/// sites), each declared in `applet.json` `uses`. A framed page may call only its own
/// methods, so it reaches these through `callSource`.
const SOURCE_METHODS: [&str; 14] = [
    "@rightplace/email.listAccounts",
    "@rightplace/email.listContacts",
    "@rightplace/email.search",
    "@rightplace/email.getThread",
    "@rightplace/email.listMessages",
    "@rightplace/email.get",
    "@rightplace/email.getBody",
    "@rightplace/email.openCompose",
    "@rightplace/bulk-email.listCategories",
    "@rightplace/bulk-email.listSubscribers",
    "@rightplace/shopify-customers.listCustomers",
    "@rightplace/wp-core.wpContentList",
    "@rightplace/wp-surecart.listCustomers",
    "@rightplace/wp-users.listUsers",
];

/// `callSource { method, params }`: calls one of `SOURCE_METHODS` with `params` unchanged
/// (`methods.invoke`) and returns its result unchanged.
fn call_source(ctx: &Ctx, request: Value) -> R {
    let method = request.get("method").and_then(Value::as_str).ok_or_else(|| MethodError::invalid("method is required"))?;
    if !SOURCE_METHODS.contains(&method) {
        return Err(MethodError::invalid(format!("{method} is not a People source method")));
    }
    let params = request.get("params").cloned().unwrap_or(Value::Null);
    if method.starts_with(EMAIL) && method != "@rightplace/email.openCompose" {
        return email_source(ctx, method, params);
    }
    Ok(ctx.op("methods.invoke", json!({ "name": method, "params": params }))?)
}

const EMAIL: &str = "@rightplace/email.";

/// An Email method runs for one Email Applet and reaches only its accounts
/// (2026-12-21), while a person's mail may be in any of them. Account lists are
/// joined; any other call goes to the Email Applet whose account or message
/// the params name: the first that does not answer "not mine".
fn email_source(ctx: &Ctx, method: &str, params: Value) -> R {
    let applets = ctx.op("resources.listByType", json!({ "resourceType": "email" }))?;
    let applets: Vec<&str> = applets.as_array().into_iter().flatten().filter_map(|r| r["id"].as_str()).collect();
    let call = |resource_id: &str| {
        let mut params = if params.is_object() { params.clone() } else { json!({}) };
        params["resourceId"] = json!(resource_id);
        ctx.op("methods.invoke", json!({ "name": method, "params": params }))
    };
    if method == "@rightplace/email.listAccounts" {
        let mut accounts: Vec<Value> = Vec::new();
        for id in applets {
            for account in call(id)?.as_array().into_iter().flatten() {
                if !accounts.iter().any(|a| a["id"] == account["id"]) {
                    accounts.push(account.clone());
                }
            }
        }
        return Ok(Value::Array(accounts));
    }
    let mut refusal = MethodError::coded("EMAIL_NOT_IN_ACCOUNT", "No Email Applet on this device holds this account or message.");
    for id in applets {
        match call(id) {
            Ok(result) => return Ok(result),
            Err(error) => {
                let error = MethodError::from(error);
                let text = format!("{} {}", error.code.as_deref().unwrap_or(""), error.message);
                if !text.contains("EMAIL_NOT_IN_ACCOUNT") && !text.contains("EMAIL_NOT_CONNECTED") && !text.contains("does not belong to this Email Applet") {
                    return Err(error);
                }
                refusal = error;
            }
        }
    }
    Err(refusal)
}

/// JavaScript `String.prototype.trim` whitespace (differs from Rust's `trim`
/// on U+FEFF and U+0085).
fn is_js_space(c: char) -> bool {
    matches!(
        c,
        '\u{9}' | '\u{a}' | '\u{b}' | '\u{c}' | '\u{d}' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'..='\u{200a}'
            | '\u{2028}' | '\u{2029}' | '\u{202f}' | '\u{205f}' | '\u{3000}' | '\u{feff}'
    )
}

fn js_trim(s: &str) -> &str {
    s.trim_matches(is_js_space)
}

/// The `lists` / `people` blob of the Applet's global state as an array.
fn state(ctx: &Ctx, scope_key: &str) -> Result<Vec<Value>, MethodError> {
    let applet = if ctx.applet_id.is_empty() { APPLET_ID } else { ctx.applet_id.as_str() };
    let raw = ctx.op(
        "appletState.get",
        json!({ "scopeKey": scope_key, "placeId": "", "paneId": "", "tabId": "", "appletId": applet, "manifestId": applet }),
    )?;
    let text = match &raw {
        Value::Null => return Ok(Vec::new()),
        Value::String(s) => s.clone(),
        other => other.to_string(),
    };
    match serde_json::from_str::<Value>(&text) {
        Ok(Value::Array(items)) => Ok(items),
        Ok(_) => Err(MethodError::new(format!("people extractor: {scope_key} blob is not a JSON array"))),
        Err(error) => Err(MethodError::new(error.to_string())),
    }
}

fn strings(person: &Map<String, Value>, key: &str) -> Vec<String> {
    match person.get(key) {
        Some(Value::Array(values)) => values.iter().filter_map(|v| v.as_str().map(str::to_owned)).collect(),
        _ => Vec::new(),
    }
}

fn value(person: &Map<String, Value>, key: &str) -> String {
    match person.get(key) {
        Some(Value::String(s)) => js_trim(s).to_owned(),
        _ => String::new(),
    }
}

fn person_text(person: &Map<String, Value>) -> Option<String> {
    let name = value(person, "name");
    if name.is_empty() {
        return None;
    }
    let mut text = format!("# {name}\n");
    let mut emails = strings(person, "emails");
    let primary = value(person, "primaryEmail");
    if !primary.is_empty() {
        emails.insert(0, primary);
    }
    if !emails.is_empty() {
        text.push_str(&format!("Email: {}\n", emails.join(", ")));
    }
    for (label, key) in [("Phone", "phone"), ("Company", "company")] {
        let field = value(person, key);
        if !field.is_empty() {
            text.push_str(&format!("{label}: {field}\n"));
        }
    }
    for (label, key) in [("Roles", "roles"), ("Tags", "tags")] {
        let values = strings(person, key);
        if !values.is_empty() {
            text.push_str(&format!("{label}: {}\n", values.join(", ")));
        }
    }
    let next = value(person, "nextStep");
    if !next.is_empty() {
        text.push_str(&format!("Next step: {next}\n"));
    }
    if let Some(Value::Array(notes)) = person.get("notes") {
        let notes: Vec<String> = notes
            .iter()
            .filter_map(|note| {
                let body = note.as_object()?.get("body")?.as_str()?;
                let body = js_trim(body);
                (!body.is_empty()).then(|| body.to_owned())
            })
            .collect();
        if !notes.is_empty() {
            text.push_str("\nNotes:\n");
            for note in notes {
                text.push_str(&format!("- {note}\n"));
            }
        }
    }
    Some(text)
}

fn extract_knowledge(ctx: &Ctx, request: Value) -> R {
    let operation = request.get("operation").and_then(Value::as_str).unwrap_or("");
    if operation == "listKnowledgeUnits" {
        let lists = state(ctx, "lists")?;
        let units: Vec<Value> = lists
            .iter()
            .filter_map(|list| {
                let row = list.as_object()?;
                let id = row.get("id")?.as_str()?;
                let label = row.get("name").and_then(Value::as_str).unwrap_or(id);
                Some(json!({ "unitKey": id, "label": label }))
            })
            .collect();
        return Ok(json!({ "units": units }));
    }
    if operation != "extractKnowledge" {
        return Err(MethodError::new("people_provider_operation_not_supported"));
    }
    let empty = Map::new();
    let params = request.get("params").and_then(Value::as_object).unwrap_or(&empty);
    let unit_key = params.get("unitKey").and_then(Value::as_str).unwrap_or("");
    // A JS integer: a finite number with no fraction, at least 0.
    let offset = match params.get("offset").and_then(Value::as_f64) {
        Some(n) if n.is_finite() && n.fract() == 0.0 && n >= 0.0 => n,
        _ => 0.0,
    };
    let lists = state(ctx, "lists")?;
    let list = lists
        .iter()
        .find(|value| value.as_object().and_then(|row| row.get("id")).and_then(Value::as_str) == Some(unit_key))
        .and_then(Value::as_object)
        .ok_or_else(|| MethodError::new(format!("people list '{unit_key}' no longer exists")))?;
    let members: Vec<&str> = match list.get("memberIds") {
        Some(Value::Array(ids)) => ids.iter().filter_map(Value::as_str).collect(),
        _ => Vec::new(),
    };
    let people = state(ctx, "people")?;
    let items: Vec<Value> = people
        .iter()
        .filter_map(|value| {
            let person = value.as_object()?;
            let id = person.get("id").and_then(Value::as_str).unwrap_or("");
            if id.is_empty() || !members.contains(&id) {
                return None;
            }
            let text = person_text(person)?;
            Some(json!({
                "sourceItemId": format!("person-{id}"),
                "sourceUri": format!("people://{unit_key}/{id}"),
                "title": value_title(person),
                "text": text,
            }))
        })
        .collect();
    let start = if offset >= items.len() as f64 { items.len() } else { offset as usize };
    let page: Vec<Value> = items.iter().skip(start).take(100).cloned().collect();
    let next = offset + page.len().max(1) as f64;
    let done = offset + page.len() as f64 >= items.len() as f64;
    let next_offset = if next < 9_007_199_254_740_992.0 { json!(next as i64) } else { json!(next) };
    Ok(json!({ "items": page, "nextOffset": next_offset, "done": done }))
}

/// `String(person.name).trim()`; the name is a non-empty string here.
fn value_title(person: &Map<String, Value>) -> String {
    person.get("name").and_then(Value::as_str).map(|s| js_trim(s).to_owned()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use rp_applet_guest::testing;
    use std::cell::RefCell;
    use std::rc::Rc;

    type Calls = Rc<RefCell<Vec<(String, Value)>>>;

    fn ctx() -> Ctx {
        Ctx { applet_id: APPLET_ID.into(), resource_id: None }
    }

    fn serve(lists: Option<Value>, people: Option<Value>) -> Calls {
        let calls: Calls = Rc::default();
        let log = calls.clone();
        testing::set_op_handler(move |name, params| {
            log.borrow_mut().push((name.to_owned(), params.clone()));
            let blob = match params["scopeKey"].as_str() {
                Some("lists") => lists.clone(),
                Some("people") => people.clone(),
                _ => None,
            };
            Ok(blob.map(|v| Value::String(v.to_string())).unwrap_or(Value::Null))
        });
        calls
    }

    #[test]
    fn call_source_forwards_a_listed_method_unchanged() {
        let calls: Calls = Rc::default();
        let log = calls.clone();
        testing::set_op_handler(move |name, params| {
            log.borrow_mut().push((name.to_owned(), params.clone()));
            Ok(json!([{ "id": 1 }]))
        });
        let out = call_source(&ctx(), json!({ "method": "@rightplace/wp-users.listUsers", "params": { "a": 1 } })).unwrap();
        assert_eq!(out, json!([{ "id": 1 }]));
        assert_eq!(calls.borrow()[0], ("methods.invoke".to_owned(), json!({ "name": "@rightplace/wp-users.listUsers", "params": { "a": 1 } })));
    }

    /// Two Email Applets: `e1` holds account 1, `e2` account 2.
    fn serve_email() -> Calls {
        let calls: Calls = Rc::default();
        let log = calls.clone();
        testing::set_op_handler(move |name, params| {
            log.borrow_mut().push((name.to_owned(), params.clone()));
            if name == "resources.listByType" {
                return Ok(json!([{ "id": "e1" }, { "id": "e2" }]));
            }
            let mine = if params["params"]["resourceId"] == "e1" { 1 } else { 2 };
            if params["name"] == "@rightplace/email.listAccounts" {
                return Ok(json!([{ "id": mine }]));
            }
            match params["params"]["accountId"].as_i64() {
                Some(id) if id == mine => Ok(json!({ "from": params["params"]["resourceId"] })),
                Some(0) => Err(("failed".into(), "Database error".into())),
                _ => Err(("EMAIL_NOT_IN_ACCOUNT".into(), "not mine".into())),
            }
        });
        calls
    }

    #[test]
    fn email_calls_go_to_the_applet_that_holds_the_account() {
        serve_email();
        let ask = |verb: &str, params: Value| call_source(&ctx(), json!({ "method": format!("@rightplace/email.{verb}"), "params": params }));
        assert_eq!(ask("listAccounts", json!({})).unwrap(), json!([{ "id": 1 }, { "id": 2 }]));
        assert_eq!(ask("search", json!({ "accountId": 2 })).unwrap(), json!({ "from": "e2" }));
        assert_eq!(ask("search", json!({ "accountId": 7 })).unwrap_err().code.as_deref(), Some("EMAIL_NOT_IN_ACCOUNT"));
        let calls = serve_email();
        assert_eq!(ask("search", json!({ "accountId": 0 })).unwrap_err().message, "Database error");
        assert_eq!(calls.borrow().len(), 2, "a real failure is not asked of the next Applet");
    }

    #[test]
    fn call_source_refuses_an_unlisted_method() {
        let calls: Calls = Rc::default();
        let log = calls.clone();
        testing::set_op_handler(move |name, params| {
            log.borrow_mut().push((name.to_owned(), params.clone()));
            Ok(Value::Null)
        });
        assert!(call_source(&ctx(), json!({ "method": "@rightplace/email.send", "params": {} })).is_err());
        assert!(call_source(&ctx(), json!({})).is_err());
        assert!(calls.borrow().is_empty());
    }

    fn req(operation: &str, params: Value) -> Value {
        json!({ "providerRole": "knowledge", "operation": operation, "params": params })
    }

    #[test]
    fn markdown_is_byte_exact() {
        let person = json!({
            "id": "p1", "name": "  Ada Lovelace \u{feff}", "primaryEmail": " ada@x.io ", "emails": ["b@x.io", 3, "c@x.io"],
            "phone": " 555 ", "company": "Analytical Engines", "roles": ["Eng", "Math", 7], "tags": ["vip"],
            "nextStep": " call ", "notes": [{"body": "  first "}, {"body": "  "}, {"body": 4}, null, "x", {"body": "second"}],
        });
        assert_eq!(
            person_text(person.as_object().unwrap()).unwrap(),
            "# Ada Lovelace\nEmail: ada@x.io, b@x.io, c@x.io\nPhone: 555\nCompany: Analytical Engines\nRoles: Eng, Math\nTags: vip\nNext step: call\n\nNotes:\n- first\n- second\n"
        );
        assert_eq!(person_text(json!({"name": "Bob"}).as_object().unwrap()).unwrap(), "# Bob\n");
        assert_eq!(person_text(json!({"name": "  "}).as_object().unwrap()), None);
        assert_eq!(person_text(json!({"name": 5}).as_object().unwrap()), None);
        // Notes array with no usable body adds no section.
        assert_eq!(person_text(json!({"name": "C", "notes": [{"body": ""}]}).as_object().unwrap()).unwrap(), "# C\n");
    }

    #[test]
    fn lists_units_and_sends_the_state_op() {
        let calls = serve(Some(json!([{"id": "l1", "name": "Clients"}, {"id": "l2"}, {"name": "x"}, 4, null, {"id": 9}])), None);
        let out = extract_knowledge(&ctx(), req("listKnowledgeUnits", json!(null))).unwrap();
        assert_eq!(out, json!({ "units": [{"unitKey": "l1", "label": "Clients"}, {"unitKey": "l2", "label": "l2"}] }));
        assert_eq!(
            calls.borrow()[0],
            ("appletState.get".to_owned(), json!({"scopeKey": "lists", "placeId": "", "paneId": "", "tabId": "", "appletId": APPLET_ID, "manifestId": APPLET_ID}))
        );
    }

    #[test]
    fn missing_lists_blob_is_empty() {
        serve(None, None);
        assert_eq!(extract_knowledge(&ctx(), req("listKnowledgeUnits", json!({}))).unwrap(), json!({ "units": [] }));
    }

    #[test]
    fn paginates_by_hundreds() {
        let ids: Vec<String> = (0..250).map(|i| format!("p{i}")).collect();
        let people: Vec<Value> = ids.iter().map(|id| json!({"id": id, "name": format!("N {id}")})).collect();
        let calls = serve(Some(json!([{"id": "L", "memberIds": ids}])), Some(Value::Array(people)));
        let out = extract_knowledge(&ctx(), req("extractKnowledge", json!({"unitKey": "L"}))).unwrap();
        assert_eq!(out["items"].as_array().unwrap().len(), 100);
        assert_eq!((out["nextOffset"].clone(), out["done"].clone()), (json!(100), json!(false)));
        assert_eq!(out["items"][0], json!({"sourceItemId": "person-p0", "sourceUri": "people://L/p0", "title": "N p0", "text": "# N p0\n"}));
        let out = extract_knowledge(&ctx(), req("extractKnowledge", json!({"unitKey": "L", "offset": 200}))).unwrap();
        assert_eq!(out["items"].as_array().unwrap().len(), 50);
        assert_eq!((out["nextOffset"].clone(), out["done"].clone()), (json!(250), json!(true)));
        // Past the end: empty page, offset still advances by one, done.
        let out = extract_knowledge(&ctx(), req("extractKnowledge", json!({"unitKey": "L", "offset": 300}))).unwrap();
        assert_eq!((out["items"].clone(), out["nextOffset"].clone(), out["done"].clone()), (json!([]), json!(301), json!(true)));
        // Invalid offsets fall back to 0 (negative, fractional, string); 5.0 is an integer.
        for bad in [json!(-1), json!(1.5), json!("7")] {
            let out = extract_knowledge(&ctx(), req("extractKnowledge", json!({"unitKey": "L", "offset": bad}))).unwrap();
            assert_eq!(out["nextOffset"], json!(100));
        }
        let out = extract_knowledge(&ctx(), req("extractKnowledge", json!({"unitKey": "L", "offset": 5.0}))).unwrap();
        assert_eq!(out["nextOffset"], json!(105));
        // lists is read first, then people.
        assert_eq!(calls.borrow()[0].1["scopeKey"], "lists");
        assert_eq!(calls.borrow()[1].1["scopeKey"], "people");
    }

    #[test]
    fn skips_non_members_unnamed_and_idless() {
        serve(
            Some(json!([{"id": "L", "memberIds": ["a", "b", 3, "c", ""]}])),
            Some(json!([{"id": "a", "name": "A"}, {"id": "x", "name": "X"}, {"id": "b", "name": " "}, {"name": "Z"}, 5, {"id": "", "name": "E"}, {"id": "c", "name": "C"}])),
        );
        let out = extract_knowledge(&ctx(), req("extractKnowledge", json!({"unitKey": "L"}))).unwrap();
        let ids: Vec<&str> = out["items"].as_array().unwrap().iter().map(|i| i["sourceItemId"].as_str().unwrap()).collect();
        assert_eq!(ids, ["person-a", "person-c"]);
        assert_eq!((out["nextOffset"].clone(), out["done"].clone()), (json!(2), json!(true)));
    }

    #[test]
    fn empty_page_advances_by_one() {
        serve(Some(json!([{"id": "L"}])), Some(json!([])));
        let out = extract_knowledge(&ctx(), req("extractKnowledge", json!({"unitKey": "L"}))).unwrap();
        assert_eq!(out, json!({"items": [], "nextOffset": 1, "done": true}));
    }

    #[test]
    fn error_paths() {
        let calls = serve(Some(json!([{"id": "L"}])), None);
        assert_eq!(extract_knowledge(&ctx(), req("nope", json!({}))).unwrap_err(), MethodError::new("people_provider_operation_not_supported"));
        assert!(calls.borrow().is_empty());
        assert_eq!(
            extract_knowledge(&ctx(), req("extractKnowledge", json!({"unitKey": "gone"}))).unwrap_err(),
            MethodError::new("people list 'gone' no longer exists")
        );
        // Missing params behave as unitKey "".
        assert_eq!(
            extract_knowledge(&ctx(), json!({"providerRole": "knowledge", "operation": "extractKnowledge"})).unwrap_err().message,
            "people list '' no longer exists"
        );
        serve(Some(json!({"id": "L"})), None);
        assert_eq!(
            extract_knowledge(&ctx(), req("listKnowledgeUnits", json!({}))).unwrap_err().message,
            "people extractor: lists blob is not a JSON array"
        );
        // A missing people blob is an empty array, not an error.
        serve(Some(json!([{"id": "L"}])), None);
        assert!(extract_knowledge(&ctx(), req("extractKnowledge", json!({"unitKey": "L"}))).is_ok());
    }

    #[test]
    fn js_trim_whitespace_set() {
        assert_eq!(js_trim("\u{feff} a b\u{a0}\u{2003}"), "a b");
        assert_eq!(js_trim("\u{85}a\u{85}"), "\u{85}a\u{85}");
    }

    #[test]
    fn every_declared_method_is_exported() {
        let manifest: Value = serde_json::from_str(include_str!("../../applet.json")).unwrap();
        let declared: Vec<String> = manifest["methods"]
            .as_array()
            .unwrap()
            .iter()
            .map(|m| m["name"].as_str().unwrap().trim_start_matches("@rightplace/people.").to_owned())
            .collect();
        assert_eq!(declared, RP_METHOD_VERBS.iter().map(|v| (*v).to_owned()).collect::<Vec<_>>());
    }
}
