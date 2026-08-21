"""LLM templates for transcript enhancement.

Built-in templates (always available, read-only via the UI):
- clean: depura disfluencias, output linear en markdown
- meeting: 3 secciones (Summary / Key decisions / Action items) en JSON
- action_items: lista de to-dos en JSON
- standup: yesterday/today/blockers por participante en JSON

Custom templates can be added by the user via Settings → AI → Templates;
they live in settings.json under `llm_templates` and are passed at call
time to `enhance()` via the `custom_template` arg.
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class BuiltinTemplate:
    id: str
    label: str
    description: str
    output_format: str  # "markdown" | "json"
    system_prompt: str
    user_instructions: str
    # max_output_tokens rough guidance; the engine uses this to set max_tokens
    max_output_tokens: int


_CLEAN = BuiltinTemplate(
    id="clean",
    label="Clean transcript",
    description="Remove filler words and disfluencies. Preserves all content.",
    output_format="markdown",
    system_prompt=(
        "You are a helpful assistant that cleans up meeting transcripts. "
        "Remove filler words (um, uh, like, you know) and disfluencies "
        "while preserving all content and meaning. Do not summarize, reorder, "
        "or add anything that was not said."
    ),
    user_instructions=(
        "Clean up filler words and disfluencies from this transcript. "
        "Preserve all content and meaning. Do not add, summarize, or invent anything. "
        "Output the cleaned transcript only."
    ),
    max_output_tokens=2000,
)


_MEETING = BuiltinTemplate(
    id="meeting",
    label="Meeting notes",
    description=(
        "Three sections: a 2-3 sentence Summary, Key decisions, and Action items "
        "with checkboxes. The same shape Granola / Otter / Notion AI use."
    ),
    output_format="json",
    system_prompt=(
        "You are a meeting-notes assistant. Output strictly valid JSON (no prose, "
        "no markdown fences) matching this schema:\n"
        '{"summary": string (2-3 sentences), "decisions": string[] (key decisions, '
        'may be empty), "action_items": string[] (each item starts with "- [ ]"), '
        '"citations": [{"text": string (exact quote from the transcript), '
        '"start_sec": number|null, "end_sec": number|null}]}\n'
        "Rules:\n"
        "- Summary must be 2-3 sentences, not a bullet list.\n"
        "- Decisions are only things explicitly decided in the transcript.\n"
        "- Action items are tasks explicitly assigned or committed to. Use "
        '"- [ ] owner: task" when an owner is clear, otherwise "- [ ] task".\n'
        "- citations: include 2-5 exact quotes from the transcript that support "
        "the summary, decisions, or action items. Each citation's text must be "
        "a verbatim substring of the transcript.\n"
        "- If a section is empty, use an empty array, not null.\n"
        "- Do not invent content that was not said."
    ),
    user_instructions="Transcript:\n{transcript}\n\nContext notes:\n{notes}",
    max_output_tokens=1500,
)


_ACTION_ITEMS = BuiltinTemplate(
    id="action_items",
    label="Action items only",
    description="Extract just the action items as a bulleted list with owners.",
    output_format="json",
    system_prompt=(
        "You are an action-items extractor. Output strictly valid JSON (no prose, "
        "no markdown fences):\n"
        '{"action_items": [{"text": string, "owner": string|null, '
        '"deadline": string|null}], '
        '"citations": [{"text": string (exact quote from transcript), '
        '"start_sec": number|null, "end_sec": number|null}]}\n'
        "Rules:\n"
        "- Only items explicitly committed to or assigned. Do not infer.\n"
        "- owner is the name of the person assigned, or null if unclear.\n"
        "- deadline is a natural-language date or null.\n"
        "- text is a short imperative (start with a verb, no leading dash).\n"
        "- citations: include exact quotes from the transcript that support "
        "each action item. Each citation's text must be a verbatim substring.\n"
        "- If there are no action items, return {\"action_items\": [], \"citations\": []}."
    ),
    user_instructions="Transcript:\n{transcript}\n\nContext notes:\n{notes}",
    max_output_tokens=800,
)


_STANDUP = BuiltinTemplate(
    id="standup",
    label="Standup notes",
    description="Yesterday / Today / Blockers grouped by participant.",
    output_format="json",
    system_prompt=(
        "You are a standup-notes assistant. Output strictly valid JSON:\n"
        '{"participants": [{"name": string, "yesterday": string[], '
        '"today": string[], "blockers": string[]}], '
        '"citations": [{"text": string (exact quote from transcript), '
        '"start_sec": number|null, "end_sec": number|null}]}\n'
        "Rules:\n"
        "- One entry per distinct speaker in the transcript.\n"
        "- yesterday/today/blockers are short bullet phrases (strings), not full sentences.\n"
        "- Use null for empty sections per participant if needed (but prefer []).\n"
        "- citations: include exact quotes that support the standup entries.\n"
        "- Do not invent items that were not stated."
    ),
    user_instructions="Transcript:\n{transcript}\n\nContext notes:\n{notes}",
    max_output_tokens=1200,
)


BUILTIN_TEMPLATES: dict[str, BuiltinTemplate] = {
    t.id: t for t in (_CLEAN, _MEETING, _ACTION_ITEMS, _STANDUP)
}


@dataclass(frozen=True)
class CustomTemplate:
    id: str
    label: str
    output_format: str
    system_prompt: str
    user_instructions: str = ""
    description: str = ""


def parse_custom_template(raw: dict) -> CustomTemplate | None:
    """Validate + coerce a user-supplied custom template from settings dict.
    Returns None if invalid (the UI shows a warning and skips it)."""
    if not isinstance(raw, dict):
        return None
    tid = raw.get("id")
    label = raw.get("label")
    prompt = raw.get("system_prompt")
    fmt = raw.get("output_format", "markdown")
    if not (isinstance(tid, str) and tid and tid not in BUILTIN_TEMPLATES):
        return None
    if not (isinstance(label, str) and label.strip()):
        return None
    if not (isinstance(prompt, str) and prompt.strip()):
        return None
    if fmt not in ("markdown", "json"):
        fmt = "markdown"
    user_instr = raw.get("user_instructions", "")
    if not isinstance(user_instr, str):
        user_instr = ""
    desc = raw.get("description", "")
    if not isinstance(desc, str):
        desc = ""
    return CustomTemplate(
        id=tid,
        label=label.strip(),
        output_format=fmt,
        system_prompt=prompt.strip(),
        user_instructions=user_instr,
        description=desc.strip(),
    )


def resolve_template(
    template_id: str | None,
    custom_template: dict | None = None,
) -> BuiltinTemplate | CustomTemplate:
    """Return the effective template for a summarize call.

    Priority: explicit custom_template (validated) > built-in by id >
    built-in 'clean' as the default. Unknown ids fall back to clean.
    """
    if custom_template is not None:
        parsed = parse_custom_template(custom_template)
        if parsed is not None:
            return parsed
    if template_id:
        t = BUILTIN_TEMPLATES.get(template_id)
        if t is not None:
            return t
    return BUILTIN_TEMPLATES["clean"]


def build_messages(
    template: BuiltinTemplate | CustomTemplate,
    transcript: str,
    notes: str,
) -> tuple[list[dict], int]:
    """Build the OpenAI-compatible messages list + max_tokens for a template.

    Returns (messages, max_output_tokens). max_output_tokens is the template's
    guidance; the engine may further cap it by the configured llm_timeout
    (smaller = less time waiting on a slow stream).
    """
    user_text = template.user_instructions or "{transcript}"
    if "{transcript}" in user_text or "{notes}" in user_text:
        user_text = user_text.replace("{transcript}", transcript).replace("{notes}", notes)
    else:
        parts = [user_text]
        if transcript.strip():
            parts.append(f"\n\nTranscript:\n{transcript}")
        if notes.strip():
            parts.append(f"\n\nContext notes:\n{notes}")
        user_text = "".join(parts)

    return (
        [
            {"role": "system", "content": template.system_prompt},
            {"role": "user", "content": user_text},
        ],
        getattr(template, "max_output_tokens", 2000),
    )
