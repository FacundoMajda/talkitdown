"""Post-transcription numeric normalizer.

Beta feedback (v0.5.2): the model renders numbers inconsistently in the same
session -- spelled-out words ("cincuenta y seis"), bare digit runs with no
grouping ("354270"), and already-grouped digits ("154.277") all show up side
by side, sometimes even within one phrase ("200 millones 354.270" for
200,354,270). This normalizes all of it into one canonical Spanish-style
digit form: period thousands separators, no decimals, currency symbols kept
but hugging the number.

Called from transcription/pipeline.py on each FINAL_TRANSCRIPT segment --
after the ASR produces text, before EngineAPI persists it or the dictation
injector types it (see run_pipeline's `language` handling).
"""
from __future__ import annotations

import re

# Spanish cardinal number words -> value. Compound tens ("treinta y dos") are
# handled by summing tokens as they're scanned, not as dict entries -- only
# 0-29 need their own irregular entries (16-29 are single words in spoken/
# written Spanish); 30-90 combine with a unit via "y".
_UNITS = {
    "cero": 0, "un": 1, "uno": 1, "una": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5,
    "seis": 6, "siete": 7, "ocho": 8, "nueve": 9, "diez": 10, "once": 11, "doce": 12,
    "trece": 13, "catorce": 14, "quince": 15,
    "dieciseis": 16, "dieciséis": 16, "diecisiete": 17, "dieciocho": 18, "diecinueve": 19,
    "veinte": 20, "veintiuno": 21, "veintiun": 21, "veintiún": 21, "veintidos": 22, "veintidós": 22,
    "veintitres": 23, "veintitrés": 23, "veinticuatro": 24, "veinticinco": 25,
    "veintiseis": 26, "veintiséis": 26, "veintisiete": 27, "veintiocho": 28, "veintinueve": 29,
}
_TENS = {"treinta": 30, "cuarenta": 40, "cincuenta": 50, "sesenta": 60, "setenta": 70, "ochenta": 80, "noventa": 90}
_HUNDREDS = {
    "cien": 100, "ciento": 100, "doscientos": 200, "doscientas": 200,
    "trescientos": 300, "trescientas": 300, "cuatrocientos": 400, "cuatrocientas": 400,
    "quinientos": 500, "quinientas": 500, "seiscientos": 600, "seiscientas": 600,
    "setecientos": 700, "setecientas": 700, "ochocientos": 800, "ochocientas": 800,
    "novecientos": 900, "novecientas": 900,
}
_NUMBER_WORDS = {**_UNITS, **_TENS, **_HUNDREDS}
_SCALE_WORDS = {"mil": 1_000, "millon": 1_000_000, "millón": 1_000_000, "millones": 1_000_000}
_CONNECTORS = {"y", "e"}

# A "word" (letters, including accented Spanish vowels/ñ) or a digit run with
# optional . / , separators embedded, e.g. "354.270" or "154,50". Deliberately
# does NOT allow a bare space inside the run -- otherwise two unrelated
# numbers separated only by a space (no connecting word) would merge into one.
_TOKEN_RE = re.compile(r"[A-Za-zÀ-ÿ]+|\d[\d.,]*\d|\d")


def _parse_digit_run(raw: str) -> int:
    """Digits-with-separators -> int, dropping any decimal remainder.

    A trailing comma marks a decimal fraction in Spanish convention (e.g.
    "154,50") -- everything from it onward is dropped per the "strip
    trailing decimals" requirement. Periods and stray spaces are thousands
    grouping and are simply removed.
    """
    integer_part = raw.split(",")[0]
    digits = re.sub(r"[.\s]", "", integer_part)
    return int(digits) if digits else 0


def format_es_number(n: int) -> str:
    """Format an integer with period thousands separators: 200354270 -> "200.354.270"."""
    sign = "-" if n < 0 else ""
    s = str(abs(n))
    groups = []
    while s:
        groups.insert(0, s[-3:])
        s = s[:-3]
    return sign + ".".join(groups)


def _classify(token: str):
    """Return the token's numeric value (bare word/digit contribution),
    scale multiplier, connector marker, or None if it's ordinary text."""
    if token[0].isdigit():
        return ("literal", _parse_digit_run(token))
    lower = token.lower()
    if lower in _SCALE_WORDS:
        return ("scale", _SCALE_WORDS[lower])
    if lower in _NUMBER_WORDS:
        return ("literal", _NUMBER_WORDS[lower])
    if lower in _CONNECTORS:
        return ("connector", None)
    return None


def _accumulate(run_kinds: list[tuple[str, int | None]]) -> int:
    """Classic word-to-number accumulation: literals add into the current
    group, a scale word (mil/millón) multiplies the current group and folds
    it into the total, connectors are no-ops. Digit-run literals (already
    large, e.g. 354270 from "354.270") behave the same as a word literal --
    this is what lets "200 millones 354.270" merge into one 200,354,270
    instead of treating the trailing group as a separate number."""
    total = 0
    current = 0
    for kind, value in run_kinds:
        if kind == "literal":
            current += value
        elif kind == "scale":
            current = (current or 1) * value
            total += current
            current = 0
    return total + current


def _normalize_run_text(text: str) -> str:
    """Re-run the tokenizer over one already-identified numeric span and
    render its accumulated value in canonical Spanish digit form."""
    tokens = _TOKEN_RE.findall(text)
    kinds = [c for c in (_classify(t) for t in tokens) if c is not None and c[0] != "connector"]
    if not kinds:
        return text
    return format_es_number(_accumulate(kinds))


def normalize_numbers(text: str, language: str = "es") -> str:
    """Rewrite every number-like span in `text` into canonical Spanish digit
    form. No-op for any language other than "es" -- the word vocabulary and
    grouping convention here are Spanish-specific (see
    engine/settings/config.py's resolve_effective_language)."""
    if language != "es" or not text:
        return text

    tokens = list(_TOKEN_RE.finditer(text))
    out = []
    cursor = 0
    i = 0
    while i < len(tokens):
        match = tokens[i]
        kind = _classify(match.group())
        if kind is None or kind[0] == "connector":
            i += 1
            continue

        # Extend the run forward: keep including tokens that are numeric,
        # and connectors ("y"/"e") only when sandwiched between two numeric
        # tokens with nothing but whitespace around them -- otherwise a
        # connector ends the run rather than swallowing unrelated text.
        run_end = i + 1
        while run_end < len(tokens):
            gap = text[tokens[run_end - 1].end():tokens[run_end].start()]
            if gap.strip():
                break
            next_kind = _classify(tokens[run_end].group())
            if next_kind is None:
                break
            if next_kind[0] == "connector":
                if run_end + 1 >= len(tokens):
                    break
                after_gap = text[tokens[run_end].end():tokens[run_end + 1].start()]
                after_kind = _classify(tokens[run_end + 1].group()) if not after_gap.strip() else None
                if after_kind is None:
                    break
            run_end += 1

        span_start, span_end = tokens[i].start(), tokens[run_end - 1].end()
        out.append(text[cursor:span_start])
        out.append(_normalize_run_text(text[span_start:span_end]))
        cursor = span_end
        i = run_end

    out.append(text[cursor:])
    result = "".join(out)
    result = re.sub(r"([$€])\s+(\d)", r"\1\2", result)
    result = re.sub(r"(\d)\s+([$€])", r"\1\2", result)
    return result
