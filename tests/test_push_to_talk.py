"""Unit tests for engine/dictation/push_to_talk.py's pure edge-detection logic."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine.dictation.push_to_talk import (  # noqa: E402
    VK_RCONTROL,
    _PUSH_TO_TALK_KEY_VKS,
    _WM_KEYDOWN,
    _WM_KEYUP,
    _WM_SYSKEYDOWN,
    _WM_SYSKEYUP,
    _resolve_ptt_vk,
    edge,
)

_OTHER_VK = 0x41  # 'A'


def test_keydown_on_rcontrol_while_not_held_is_a_press():
    assert edge(VK_RCONTROL, _WM_KEYDOWN, held=False) == "press"


def test_repeated_keydown_while_held_is_not_another_press():
    """Windows fires WM_KEYDOWN repeatedly for a held key -- only the first
    down (the actual press) should count."""
    assert edge(VK_RCONTROL, _WM_KEYDOWN, held=True) is None


def test_keyup_on_rcontrol_while_held_is_a_release():
    assert edge(VK_RCONTROL, _WM_KEYUP, held=True) == "release"


def test_keyup_on_rcontrol_while_not_held_is_ignored():
    assert edge(VK_RCONTROL, _WM_KEYUP, held=False) is None


def test_syskeydown_and_syskeyup_are_treated_the_same_as_their_plain_variants():
    assert edge(VK_RCONTROL, _WM_SYSKEYDOWN, held=False) == "press"
    assert edge(VK_RCONTROL, _WM_SYSKEYUP, held=True) == "release"


def test_any_other_key_is_always_ignored():
    assert edge(_OTHER_VK, _WM_KEYDOWN, held=False) is None
    assert edge(_OTHER_VK, _WM_KEYUP, held=True) is None


# Regression coverage for the push_to_talk_key setting actually changing
# which physical key the hook reacts to -- proves target_vk isn't just
# structurally present but actually gates the match.

def test_rebinding_to_a_different_key_stops_matching_the_old_one():
    lctrl_vk = _PUSH_TO_TALK_KEY_VKS["lctrl"]
    assert edge(VK_RCONTROL, _WM_KEYDOWN, held=False, target_vk=lctrl_vk) is None


def test_rebinding_to_a_different_key_matches_the_new_one():
    lctrl_vk = _PUSH_TO_TALK_KEY_VKS["lctrl"]
    assert edge(lctrl_vk, _WM_KEYDOWN, held=False, target_vk=lctrl_vk) == "press"


def test_resolve_ptt_vk_covers_every_key_settings_allows():
    # Mirrors engine/settings/config.py's _PUSH_TO_TALK_KEYS exactly -- if
    # that vocabulary ever grows, this catches a key with no VK mapping here.
    for key_name, vk in _PUSH_TO_TALK_KEY_VKS.items():
        assert _resolve_ptt_vk(key_name) == vk


def test_resolve_ptt_vk_falls_back_to_rcontrol_for_an_unknown_key():
    assert _resolve_ptt_vk("not_a_real_key") == VK_RCONTROL
