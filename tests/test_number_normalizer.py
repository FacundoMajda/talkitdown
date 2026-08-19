"""Unit tests for engine.transcription.number_normalizer -- the post-ASR
pass that unifies spelled-out numbers, ungrouped digit runs, and
already-grouped digit runs into one canonical Spanish digit form.

Run: pytest tests/test_number_normalizer.py
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.transcription.number_normalizer import format_es_number, normalize_numbers  # noqa: E402


def test_format_es_number_groups_by_thousands():
    assert format_es_number(0) == "0"
    assert format_es_number(154) == "154"
    assert format_es_number(1234) == "1.234"
    assert format_es_number(154277) == "154.277"
    assert format_es_number(200354270) == "200.354.270"


def test_spelled_out_number_becomes_digits():
    assert normalize_numbers("tengo cincuenta y seis anos") == "tengo 56 anos"


def test_mixed_words_and_grouped_digits_merge_into_one_number():
    """The core beta-report case: '200 millones 354.270' is one number
    (200,354,270), not two -- the scale word must fold the trailing
    already-grouped digit run into the running total."""
    assert normalize_numbers("Vendieron 200 millones 354.270 unidades") == "Vendieron 200.354.270 unidades"


def test_already_grouped_digits_are_idempotent():
    assert normalize_numbers("El total fue 154.277") == "El total fue 154.277"


def test_ungrouped_digit_run_gets_grouped():
    assert normalize_numbers("hubo 354270 asistentes") == "hubo 354.270 asistentes"


def test_trailing_decimal_is_stripped():
    assert normalize_numbers("costo 154,50 euros") == "costo 154 euros"


def test_currency_symbol_spacing_is_unified_both_sides():
    assert normalize_numbers("precio $ 200") == "precio $200"
    assert normalize_numbers("precio 1000 €") == "precio 1.000€"


def test_mil_and_millon_scale_words():
    assert normalize_numbers("son mil doscientos") == "son 1.200"
    assert normalize_numbers("un millon doscientos mil") == "1.200.000"
    assert normalize_numbers("treinta y dos mil cien") == "32.100"


def test_unrelated_numbers_are_not_merged_across_a_connector():
    """'y' only joins a number span when a number word/digit follows it --
    otherwise it's just the ordinary conjunction."""
    assert normalize_numbers("tengo dos hijos y quiero tres mas") == "tengo 2 hijos y quiero 3 mas"


def test_non_spanish_language_is_a_no_op():
    assert normalize_numbers("fifty six", language="en") == "fifty six"


def test_plain_text_without_numbers_is_unchanged():
    assert normalize_numbers("hola como estas") == "hola como estas"


def test_empty_string_is_a_no_op():
    assert normalize_numbers("") == ""
