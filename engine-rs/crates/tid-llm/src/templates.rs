use serde_json::Value;

use crate::client::Message;

#[derive(Debug, Clone, PartialEq)]
pub struct BuiltinTemplate {
    pub id: &'static str,
    pub label: &'static str,
    pub description: &'static str,
    pub output_format: &'static str,
    pub system_prompt: &'static str,
    pub user_instructions: &'static str,
    pub max_output_tokens: u32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CustomTemplate {
    pub id: String,
    pub label: String,
    pub output_format: String,
    pub system_prompt: String,
    pub user_instructions: String,
    pub description: String,
}

const CLEAN: BuiltinTemplate = BuiltinTemplate {
    id: "clean",
    label: "Clean transcript",
    description: "Remove filler words and disfluencies. Preserves all content.",
    output_format: "markdown",
    system_prompt: "You are a helpful assistant that cleans up meeting transcripts. Remove filler words (um, uh, like, you know) and disfluencies while preserving all content and meaning. Do not summarize, reorder, or add anything that was not said.",
    user_instructions: "Clean up filler words and disfluencies from this transcript. Preserve all content and meaning. Do not add, summarize, or invent anything. Output the cleaned transcript only.",
    max_output_tokens: 2000,
};

const MEETING: BuiltinTemplate = BuiltinTemplate {
    id: "meeting",
    label: "Meeting notes",
    description: "Three sections: a 2-3 sentence Summary, Key decisions, and Action items with checkboxes. The same shape Granola / Otter / Notion AI use.",
    output_format: "json",
    system_prompt: "You are a meeting-notes assistant. Output strictly valid JSON (no prose, no markdown fences) matching this schema:\n{\"summary\": string (2-3 sentences), \"decisions\": string[] (key decisions, may be empty), \"action_items\": string[] (each item starts with \"- [ ]\"), \"citations\": [{\"text\": string (exact quote from the transcript), \"start_sec\": number|null, \"end_sec\": number|null}]}\nRules:\n- Summary must be 2-3 sentences, not a bullet list.\n- Decisions are only things explicitly decided in the transcript.\n- Action items are tasks explicitly assigned or committed to. Use \"- [ ] owner: task\" when an owner is clear, otherwise \"- [ ] task\".\n- citations: include 2-5 exact quotes from the transcript that support the summary, decisions, or action items. Each citation's text must be a verbatim substring of the transcript.\n- If a section is empty, use an empty array, not null.\n- Do not invent content that was not said.",
    user_instructions: "Transcript:\n{transcript}\n\nContext notes:\n{notes}",
    max_output_tokens: 1500,
};

const ACTION_ITEMS: BuiltinTemplate = BuiltinTemplate {
    id: "action_items",
    label: "Action items only",
    description: "Extract just the action items as a bulleted list with owners.",
    output_format: "json",
    system_prompt: "You are an action-items extractor. Output strictly valid JSON (no prose, no markdown fences):\n{\"action_items\": [{\"text\": string, \"owner\": string|null, \"deadline\": string|null}], \"citations\": [{\"text\": string (exact quote from transcript), \"start_sec\": number|null, \"end_sec\": number|null}]}\nRules:\n- Only items explicitly committed to or assigned. Do not infer.\n- owner is the name of the person assigned, or null if unclear.\n- deadline is a natural-language date or null.\n- text is a short imperative (start with a verb, no leading dash).\n- citations: include exact quotes from the transcript that support each action item. Each citation's text must be a verbatim substring.\n- If there are no action items, return {\"action_items\": [], \"citations\": []}.",
    user_instructions: "Transcript:\n{transcript}\n\nContext notes:\n{notes}",
    max_output_tokens: 800,
};

const STANDUP: BuiltinTemplate = BuiltinTemplate {
    id: "standup",
    label: "Standup notes",
    description: "Yesterday / Today / Blockers grouped by participant.",
    output_format: "json",
    system_prompt: "You are a standup-notes assistant. Output strictly valid JSON:\n{\"participants\": [{\"name\": string, \"yesterday\": string[], \"today\": string[], \"blockers\": string[]}], \"citations\": [{\"text\": string (exact quote from transcript), \"start_sec\": number|null, \"end_sec\": number|null}]}\nRules:\n- One entry per distinct speaker in the transcript.\n- yesterday/today/blockers are short bullet phrases (strings), not full sentences.\n- Use null for empty sections per participant if needed (but prefer []).\n- citations: include exact quotes that support the standup entries.\n- Do not invent items that was not stated.",
    user_instructions: "Transcript:\n{transcript}\n\nContext notes:\n{notes}",
    max_output_tokens: 1200,
};

pub static BUILTIN_TEMPLATES: [BuiltinTemplate; 4] = [CLEAN, MEETING, ACTION_ITEMS, STANDUP];

pub fn builtin_by_id(id: &str) -> Option<&'static BuiltinTemplate> {
    BUILTIN_TEMPLATES.iter().find(|template| template.id == id)
}

#[derive(Debug, Clone, PartialEq)]
pub enum Template<'a> {
    Builtin(&'static BuiltinTemplate),
    Custom(&'a CustomTemplate),
}

impl Template<'_> {
    pub fn id(&self) -> &str {
        match self {
            Self::Builtin(template) => template.id,
            Self::Custom(custom) => &custom.id,
        }
    }

    pub fn label(&self) -> &str {
        match self {
            Self::Builtin(template) => template.label,
            Self::Custom(custom) => &custom.label,
        }
    }

    pub fn description(&self) -> &str {
        match self {
            Self::Builtin(template) => template.description,
            Self::Custom(custom) => &custom.description,
        }
    }

    pub fn output_format(&self) -> &str {
        match self {
            Self::Builtin(template) => template.output_format,
            Self::Custom(custom) => &custom.output_format,
        }
    }

    pub fn system_prompt(&self) -> &str {
        match self {
            Self::Builtin(template) => template.system_prompt,
            Self::Custom(custom) => &custom.system_prompt,
        }
    }

    pub fn user_instructions(&self) -> &str {
        match self {
            Self::Builtin(template) => template.user_instructions,
            Self::Custom(custom) => &custom.user_instructions,
        }
    }

    pub fn max_output_tokens(&self) -> u32 {
        match self {
            Self::Builtin(template) => template.max_output_tokens,
            Self::Custom(_) => 2000,
        }
    }
}

pub fn parse_custom_template(raw: &Value) -> Option<CustomTemplate> {
    let object = raw.as_object()?;
    let id = object.get("id").and_then(Value::as_str)?;
    if id.is_empty() || builtin_by_id(id).is_some() {
        return None;
    }
    let label = object.get("label").and_then(Value::as_str)?;
    if label.trim().is_empty() {
        return None;
    }
    let system_prompt = object.get("system_prompt").and_then(Value::as_str)?;
    if system_prompt.trim().is_empty() {
        return None;
    }
    let output_format = match object.get("output_format").and_then(Value::as_str) {
        Some(format @ ("markdown" | "json")) => format.to_string(),
        _ => "markdown".to_string(),
    };
    let user_instructions = object
        .get("user_instructions")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let description = object
        .get("description")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    Some(CustomTemplate {
        id: id.to_string(),
        label: label.trim().to_string(),
        output_format,
        system_prompt: system_prompt.trim().to_string(),
        user_instructions,
        description: description.trim().to_string(),
    })
}

pub fn resolve_template<'a>(
    template_id: Option<&str>,
    custom: Option<&'a CustomTemplate>,
) -> Template<'a> {
    if let Some(parsed) = custom {
        return Template::Custom(parsed);
    }
    if let Some(id) = template_id {
        if !id.is_empty() {
            if let Some(template) = builtin_by_id(id) {
                return Template::Builtin(template);
            }
        }
    }
    Template::Builtin(builtin_by_id("clean").expect("clean builtin template is present"))
}

pub fn build_messages(
    transcript: &str,
    notes: &str,
    template_id: Option<&str>,
    custom: Option<&CustomTemplate>,
) -> Vec<Message> {
    let template = resolve_template(template_id, custom);
    let mut user_text = template.user_instructions().to_string();
    if user_text.is_empty() {
        user_text = "{transcript}".to_string();
    }
    if user_text.contains("{transcript}") || user_text.contains("{notes}") {
        user_text = user_text
            .replace("{transcript}", transcript)
            .replace("{notes}", notes);
    } else {
        let mut parts = vec![user_text];
        if !transcript.trim().is_empty() {
            parts.push(format!("\n\nTranscript:\n{transcript}"));
        }
        if !notes.trim().is_empty() {
            parts.push(format!("\n\nContext notes:\n{notes}"));
        }
        user_text = parts.join("");
    }
    vec![
        Message::new("system", template.system_prompt()),
        Message::new("user", user_text),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn every_builtin_id_resolves() {
        for template in BUILTIN_TEMPLATES.iter() {
            let resolved = resolve_template(Some(template.id), None);
            assert_eq!(resolved.id(), template.id);
            assert_eq!(resolved.system_prompt(), template.system_prompt);
            assert_eq!(resolved.max_output_tokens(), template.max_output_tokens);
        }
    }

    #[test]
    fn build_messages_clean_embeds_transcript_and_notes() {
        let messages = build_messages("hello world", "remember x", Some("clean"), None);
        assert_eq!(messages.len(), 2);
        assert_eq!(messages[0].role, "system");
        assert_eq!(messages[0].content, builtin_by_id("clean").unwrap().system_prompt);
        assert_eq!(messages[1].role, "user");
        assert!(messages[1].content.starts_with("Clean up filler words"));
        assert!(messages[1].content.contains("\n\nTranscript:\nhello world"));
        assert!(messages[1].content.contains("\n\nContext notes:\nremember x"));
        let empty = build_messages("", "", Some("clean"), None);
        assert_eq!(empty[1].content, builtin_by_id("clean").unwrap().user_instructions);
    }

    #[test]
    fn build_messages_meeting_substitutes_placeholders() {
        let messages = build_messages("the talk", "the notes", Some("meeting"), None);
        assert_eq!(messages[1].content, "Transcript:\nthe talk\n\nContext notes:\nthe notes");
    }

    #[test]
    fn custom_template_parses_from_settings_shape() {
        let raw = json!({
            "id": "team_sync",
            "label": "  Team Sync  ",
            "output_format": "json",
            "system_prompt": "  Be terse.  ",
            "user_instructions": "Focus: {transcript}",
            "description": "  d  "
        });
        let parsed = parse_custom_template(&raw).unwrap();
        assert_eq!(parsed.id, "team_sync");
        assert_eq!(parsed.label, "Team Sync");
        assert_eq!(parsed.output_format, "json");
        assert_eq!(parsed.system_prompt, "Be terse.");
        assert_eq!(parsed.user_instructions, "Focus: {transcript}");
        assert_eq!(parsed.description, "d");
        let resolved = resolve_template(Some("clean"), Some(&parsed));
        assert_eq!(resolved.id(), "team_sync");
        assert_eq!(resolved.max_output_tokens(), 2000);
        let messages = build_messages("T", "N", Some("clean"), Some(&parsed));
        assert_eq!(messages[1].content, "Focus: T");
    }

    #[test]
    fn invalid_custom_templates_are_rejected() {
        assert!(parse_custom_template(&json!({"id": "clean", "label": "L", "system_prompt": "p"})).is_none());
        assert!(parse_custom_template(&json!({"id": "x", "label": "  ", "system_prompt": "p"})).is_none());
        assert!(parse_custom_template(&json!({"id": "x", "label": "L"})).is_none());
        assert!(parse_custom_template(&json!("not an object")).is_none());
        let defaults = parse_custom_template(&json!({"id": "x", "label": "L", "system_prompt": "p"})).unwrap();
        assert_eq!(defaults.output_format, "markdown");
        assert_eq!(defaults.user_instructions, "");
        assert_eq!(defaults.description, "");
    }

    #[test]
    fn unknown_ids_fall_back_to_clean() {
        assert_eq!(resolve_template(None, None).id(), "clean");
        assert_eq!(resolve_template(Some("missing"), None).id(), "clean");
        assert_eq!(resolve_template(Some(""), None).id(), "clean");
    }
}
