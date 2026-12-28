"""The Faraday theme, so Home Assistant's own screens match the dashboard."""

from __future__ import annotations

from homeassistant.components import frontend
from homeassistant.core import HomeAssistant, callback

THEME_NAME = "Faraday"

_GLASS = "linear-gradient(160deg, rgba(255,255,255,.12), rgba(255,255,255,.03) 45%, rgba(255,255,255,.07)), rgba(28,40,50,.72)"
_SHEET = "rgba(24,34,43,.90)"  # a plain color: dialogs use it as background-color
_SKY = "linear-gradient(180deg, #14304f 0%, #2c4058 38%, #3a4152 52%, #1a262c 72%, #111b1f 100%) fixed"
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
            "primary-color": "#ecc98c",
            "accent-color": "#ecc98c",
            "text-primary-color": "#1b2120",
            "primary-text-color": "#ffffff",
            "secondary-text-color": "rgba(255,255,255,.76)",
            "disabled-text-color": "rgba(255,255,255,.45)",
            "primary-background-color": "#17242e",
            "secondary-background-color": "#22313c",
            "lovelace-background": _SKY,
            "view-background": _SKY,
            "divider-color": "rgba(255,255,255,.15)",
            "outline-color": "rgba(255,255,255,.22)",
            "card-background-color": "#263743",
            "ha-card-background": _GLASS,
            "ha-card-border-color": "rgba(255,255,255,.20)",
            "ha-card-border-width": "1px",
            "ha-card-box-shadow": "0 10px 30px -10px rgba(0,0,0,.4), inset 0 1px 0 rgba(255,255,255,.22)",
            "app-header-background-color": "#17242e",
            "app-header-text-color": "#ffffff",
            "app-theme-color": "#14304f",
            "sidebar-background-color": "#14212b",
            "sidebar-text-color": "rgba(255,255,255,.88)",
            "sidebar-icon-color": "rgba(255,255,255,.74)",
            "sidebar-selected-text-color": "#ecc98c",
            "sidebar-selected-icon-color": "#ecc98c",
            "ha-dialog-surface-background": _SHEET,
            "ha-dialog-surface-backdrop-filter": "blur(34px) saturate(1.6)",
            "ha-dialog-scrim-backdrop-filter": "none",
            "ha-bottom-sheet-surface-background": _SHEET,
            "ha-color-surface-default": "#22313c",
            "ha-color-surface-low": "#1b2832",
            "ha-color-surface-lower": "#17242e",
            "ha-color-text-secondary": "rgba(255,255,255,.76)",
            "ha-color-text-link": "#ecc98c",
            "ha-color-focus": "#ffffff",
            "ha-color-fill-primary-loud-resting": "#ecc98c",
            "ha-color-fill-primary-loud-hover": "#f4d9a8",
            "ha-color-on-primary-loud": "#1b2120",
            "ha-color-on-primary-normal": "#f4d9a8",
            "ha-color-on-primary-quiet": "#f4d9a8",
            "ha-color-fill-primary-normal-resting": "rgba(236,201,140,.24)",
            "ha-color-fill-primary-normal-hover": "rgba(236,201,140,.34)",
            "ha-color-fill-primary-quiet-resting": "rgba(236,201,140,.13)",
            "ha-color-fill-primary-quiet-hover": "rgba(236,201,140,.22)",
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


@callback
def async_apply_theme(hass: HomeAssistant, use_everywhere: bool) -> None:
    """Offer the theme in every profile, and make it the default when asked."""
    themes = hass.data.get(_THEMES)
    if themes is None:
        return
    changed = themes.get(THEME_NAME) is not THEME
    themes[THEME_NAME] = THEME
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
