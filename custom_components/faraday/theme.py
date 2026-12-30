"""The Faraday theme, so Home Assistant's own screens match the dashboard."""

from __future__ import annotations

import re
from typing import Any

from homeassistant.components import frontend
from homeassistant.core import HomeAssistant, callback

THEME_NAME = "Faraday"

_GLASS = "linear-gradient(160deg, rgba(255,255,255,.12), rgba(255,255,255,.03) 45%, rgba(255,255,255,.07)), rgba(28,43,36,.72)"
_SHEET = "rgba(24,36,31,.90)"  # a plain color: dialogs use it as background-color
_SKY = "linear-gradient(180deg, #1c2e27 0%, #263b32 40%, #2f463b 54%, #1f2f28 74%, #16211c 100%) fixed"
_FONT = "'Faraday Sans', -apple-system, 'SF Pro Text', Roboto, system-ui, sans-serif"

THEME: dict = {
    "ha-font-family-body": _FONT,
    "ha-font-family-heading": _FONT,
    "ha-card-border-radius": "26px",
    "ha-dialog-border-radius": "36px",
    "ha-bottom-sheet-border-radius": "36px",
    # One mode only: the dashboard follows the real sky, so the menus stay dark.
    "modes": {
        "dark": {
            "primary-color": "#dcc398",
            "accent-color": "#dcc398",
            "text-primary-color": "#1d2120",
            "primary-text-color": "#ffffff",
            "secondary-text-color": "rgba(255,255,255,.76)",
            "disabled-text-color": "rgba(255,255,255,.45)",
            "primary-background-color": "#182620",
            "secondary-background-color": "#22342c",
            "lovelace-background": _SKY,
            "view-background": _SKY,
            "divider-color": "rgba(255,255,255,.15)",
            "outline-color": "rgba(255,255,255,.22)",
            "card-background-color": "#263a32",
            "ha-card-background": _GLASS,
            "ha-card-border-color": "rgba(255,255,255,.20)",
            "ha-card-border-width": "1px",
            "ha-card-box-shadow": "0 10px 30px -10px rgba(0,0,0,.4), inset 0 1px 0 rgba(255,255,255,.22)",
            "app-header-background-color": "#182620",
            "app-header-text-color": "#ffffff",
            "app-theme-color": "#20312a",
            "sidebar-background-color": "#16221d",
            "sidebar-text-color": "rgba(255,255,255,.88)",
            "sidebar-icon-color": "rgba(255,255,255,.74)",
            "sidebar-selected-text-color": "#dcc398",
            "sidebar-selected-icon-color": "#dcc398",
            "ha-dialog-surface-background": _SHEET,
            "ha-dialog-surface-backdrop-filter": "blur(34px) saturate(1.6)",
            "ha-dialog-scrim-backdrop-filter": "none",
            "ha-bottom-sheet-surface-background": _SHEET,
            "ha-color-surface-default": "#22342c",
            "ha-color-surface-low": "#1b2a24",
            "ha-color-surface-lower": "#182620",
            "ha-color-text-secondary": "rgba(255,255,255,.76)",
            "ha-color-text-link": "#dcc398",
            "ha-color-focus": "#ffffff",
            "ha-color-fill-primary-loud-resting": "#dcc398",
            "ha-color-fill-primary-loud-hover": "#ead9b8",
            "ha-color-on-primary-loud": "#1d2120",
            "ha-color-on-primary-normal": "#ead9b8",
            "ha-color-on-primary-quiet": "#ead9b8",
            "ha-color-fill-primary-normal-resting": "rgba(220,195,152,.24)",
            "ha-color-fill-primary-normal-hover": "rgba(220,195,152,.34)",
            "ha-color-fill-primary-quiet-resting": "rgba(220,195,152,.13)",
            "ha-color-fill-primary-quiet-hover": "rgba(220,195,152,.22)",
            "input-fill-color": "rgba(255,255,255,.08)",
            "input-ink-color": "#ffffff",
            "input-label-ink-color": "rgba(255,255,255,.76)",
            "state-light-active-color": "#ffc872",
            "state-active-color": "#ffc872",
            "state-icon-color": "rgba(255,255,255,.74)",
            "switch-checked-color": "#e0a144",
            "success-color": "#7fd3ad",
            "warning-color": "#ffcf86",
            "error-color": "#ff8f86",
            "info-color": "#8fc6ff",
        }
    },
}


_THEMES = getattr(frontend, "DATA_THEMES", "frontend_themes")
_DEFAULTS = (
    getattr(frontend, "DATA_DEFAULT_THEME", "frontend_default_theme"),
    getattr(frontend, "DATA_DEFAULT_DARK_THEME", "frontend_default_dark_theme"),
)
_BEFORE = "faraday_theme_before"
_BUILT = "faraday_theme_built"
_HEX = re.compile(r"#[0-9a-fA-F]{6}")


def _rgb(value: str) -> list[int]:
    return [int(value[i : i + 2], 16) for i in (1, 3, 5)]


def _luma(c: list[int]) -> float:
    return c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11


def _in_color(color: dict[str, Any]) -> dict:
    """The theme in another color. Same rules as src/themes.js."""
    tint, deep = _rgb(color["tint"]), color["deep"]
    level = _luma(tint)
    ratio = [v / level for v in tint] if level else [1.0, 1.0, 1.0]  # pure black has no tint
    if (top := max(ratio)) > 1.7:
        ratio = [1 + (v - 1) * 0.7 / (top - 1) for v in ratio]
    seen = sum(w * v**2.2 for w, v in zip((0.2126, 0.7152, 0.0722), ratio, strict=True))
    ratio = [v * min(1, (1.13 / seen) ** (1 / 2.2)) for v in ratio]

    def shade(c: list[int]) -> list[int] | None:
        r, g, b = c
        if _luma(c) >= 110 or g - r < 4 or g < b or (g - r) / g >= 0.6:
            return None  # not one of the dark evergreens
        light = _luma(c) * (deep + (1 - deep) * min(1, _luma(c) / 160))
        return [min(255, round(light * v)) for v in ratio]

    def in_hex(m: re.Match) -> str:
        if m[0] == "#1d2120" or not (new := shade(_rgb(m[0]))):
            return m[0]
        return "#" + "".join(f"{v:02x}" for v in new)

    def in_rgb(m: re.Match) -> str:
        new = shade([int(m[i]) for i in (2, 3, 4)])
        return m[1] + ",".join(map(str, new)) if new else m[0]

    def swap(value: Any) -> Any:
        if isinstance(value, dict):
            return {k: swap(v) for k, v in value.items()}
        value = value.replace("#dcc398", color["accent"]).replace("#ead9b8", color["soft"])
        value = value.replace("220,195,152", ",".join(map(str, _rgb(color["accent"]))))
        return re.sub(r"(rgba?\()(\d+),(\d+),(\d+)", in_rgb, _HEX.sub(in_hex, value))

    return swap(THEME)


def _theme_for(hass: HomeAssistant, color: Any) -> dict:
    """The theme in the home's color, or evergreen when that isn't a usable color."""
    if not isinstance(color, dict) or not all(
        isinstance(color.get(k), str) and _HEX.fullmatch(color[k])
        for k in ("tint", "accent", "soft")
    ):
        return THEME
    deep = color.get("deep")
    deep = min(1.0, max(0.3, float(deep))) if isinstance(deep, (int, float)) else 1.0
    clean = {k: color[k] for k in ("tint", "accent", "soft")} | {"deep": deep}
    built = hass.data.get(_BUILT)
    if not built or built[0] != clean:
        built = hass.data[_BUILT] = (clean, _in_color(clean))
    return built[1]


@callback
def async_apply_theme(
    hass: HomeAssistant, use_everywhere: bool, color: Any = None
) -> None:
    """Offer the theme in every profile, and make it the default when asked."""
    themes = hass.data.get(_THEMES)
    if themes is None:
        return
    theme = _theme_for(hass, color)
    changed = themes.get(THEME_NAME) is not theme
    themes[THEME_NAME] = theme
    if use_everywhere and hass.data.get(_DEFAULTS[0]) != THEME_NAME:
        # Remember the home's own choice, so turning this off puts it back.
        hass.data[_BEFORE] = [hass.data.get(key) for key in _DEFAULTS]
        for key in _DEFAULTS:
            hass.data[key] = THEME_NAME
        changed = True
    elif not use_everywhere and _BEFORE in hass.data:
        _restore(hass)
        changed = True
    if changed:
        hass.bus.async_fire("themes_updated")


@callback
def _restore(hass: HomeAssistant) -> None:
    before = hass.data.pop(_BEFORE, None) or ["default", None]
    for key, value in zip(_DEFAULTS, before, strict=True):
        if hass.data.get(key) == THEME_NAME:
            hass.data[key] = value


@callback
def async_remove_theme(hass: HomeAssistant) -> None:
    """Take the theme away again."""
    (hass.data.get(_THEMES) or {}).pop(THEME_NAME, None)
    _restore(hass)
    hass.bus.async_fire("themes_updated")
