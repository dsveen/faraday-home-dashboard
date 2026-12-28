"""Turns the roofline on and off every night, and picks the look for the season."""

from __future__ import annotations

from datetime import date, timedelta
import json
import logging
from pathlib import Path
import re
from typing import Any

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.event import (
    async_track_sunrise,
    async_track_sunset,
    async_track_time_change,
)
from homeassistant.util import dt as dt_util

_LOGGER = logging.getLogger(__name__)
LOOKS_FILE = Path(__file__).parent / "frontend" / "looks.json"
_PLACE = re.compile(r"roof|house|light|eave|outdoor|exterior", re.I)
_COLOR_MODES = {"hs", "rgb", "rgbw", "rgbww", "xy"}
_OFFLINE = ("unavailable", "unknown")


def load_looks() -> list[dict[str, Any]]:
    """Read the looks shared with the dashboard."""
    return json.loads(LOOKS_FILE.read_text(encoding="utf-8"))


def _season_length(look: dict[str, Any]) -> int:
    (m1, d1), (m2, d2) = look["season"]
    days = (date(2001, m2, d2) - date(2001, m1, d1)).days
    return days if days >= 0 else days + 365


def in_season(look: dict[str, Any], day: date) -> bool:
    """Say whether a day falls in a look's season, across New Year too."""
    if not look.get("season"):
        return False
    start, end = (tuple(x) for x in look["season"])
    now = (day.month, day.day)
    return start <= now <= end if start <= end else now >= start or now <= end


def look_for(looks: list[dict], schedule: dict[str, Any], day: date) -> str | None:
    """Pick tonight's look. The shortest season wins when two overlap."""
    choice = schedule.get("look", "auto")
    if choice == "keep":
        return None
    if choice != "auto":
        return choice
    picks = schedule.get("days") or {}
    fits = [
        look
        for look in looks
        if look.get("season")
        and picks.get(look["id"], look.get("auto", False))
        and in_season(look, day)
    ]
    if fits:
        return min(fits, key=_season_length)["id"]
    return schedule.get("base") or "warm"


def _clock(value: Any) -> tuple[int, int] | None:
    match = re.fullmatch(r"([01]?\d|2[0-3]):([0-5]\d)", str(value or ""))
    return (int(match[1]), int(match[2])) if match else None


class RooflineSchedule:
    """Runs on the hub, so it works with every screen in the house off."""

    def __init__(self, hass: HomeAssistant, store, looks: list[dict[str, Any]]) -> None:
        """Set up."""
        self.hass = hass
        self.store = store
        self.looks = looks
        self._stops: list = []

    @property
    def settings(self) -> dict[str, Any]:
        """Return the saved schedule."""
        value = self.store.data.get("schedule")
        return value if isinstance(value, dict) else {}

    @property
    def lights(self) -> list[str]:
        """Return the roofline lights that exist right now."""
        ids = self.store.data.get("roofline") or self.settings.get("lights") or []
        return [i for i in ids if isinstance(i, str) and self.hass.states.get(i)]

    @callback
    def async_stop(self) -> None:
        """Cancel tonight's plan."""
        while self._stops:
            self._stops.pop()()

    @callback
    def async_start(self) -> None:
        """Set the on and off times from the saved schedule."""
        self.async_stop()
        cfg = self.settings
        if not cfg.get("on"):
            return
        if at := _clock(cfg.get("at")):
            self._stops.append(
                async_track_time_change(self.hass, self._on_at, at[0], at[1], 0)
            )
        else:
            try:
                minutes = max(-180, min(180, int(cfg.get("offset") or 0)))
            except (TypeError, ValueError):
                minutes = 0
            self._stops.append(
                async_track_sunset(self.hass, self._on, timedelta(minutes=minutes))
            )
        if cfg.get("off") == "sunrise":
            self._stops.append(async_track_sunrise(self.hass, self._off))
        else:
            off = _clock(cfg.get("off")) or (23, 0)
            self._stops.append(
                async_track_time_change(self.hass, self._off_at, off[0], off[1], 0)
            )

    async def _on_at(self, _now) -> None:
        await self.async_turn_on()

    async def _off_at(self, _now) -> None:
        await self.async_turn_off()

    @callback
    def _on(self) -> None:
        self.hass.async_create_task(self.async_turn_on())

    @callback
    def _off(self) -> None:
        self.hass.async_create_task(self.async_turn_off())

    async def _call(self, domain: str, service: str, data: dict[str, Any]) -> None:
        try:
            await self.hass.services.async_call(domain, service, data, blocking=True)
        except Exception as err:  # noqa: BLE001 - one offline light must not stop the rest
            _LOGGER.warning("Roofline schedule: %s.%s failed: %s", domain, service, err)

    async def async_turn_off(self) -> None:
        """Turn the roofline off."""
        for entity_id in self.lights:
            await self._call(entity_id.split(".")[0], "turn_off", {"entity_id": entity_id})

    async def async_turn_on(self) -> None:
        """Turn the roofline on in tonight's look."""
        look_id = look_for(self.looks, self.settings, dt_util.now().date())
        look = next((x for x in self.looks if x["id"] == look_id), None)
        lights = [
            i for i in self.lights if self.hass.states.get(i).state not in _OFFLINE
        ]
        if not lights:
            _LOGGER.warning("Roofline schedule: no roofline lights are reachable")
            return
        if look is None:
            for entity_id in lights:
                await self._call(entity_id.split(".")[0], "turn_on", {"entity_id": entity_id})
            return

        full = False
        match = re.compile(look["alt"], re.I)
        scene = next(
            (
                s
                for s in self.hass.states.async_all(("scene", "script"))
                if match.search(s.name) and _PLACE.search(s.name)
            ),
            None,
        )
        if scene:
            full = True
            await self._call(scene.domain, "turn_on", {"entity_id": scene.entity_id})
        else:
            for index, entity_id in enumerate(lights):
                data, whole = self._look_data(entity_id, look, match, index)
                full = full or whole
                await self._call(entity_id.split(".")[0], "turn_on", data)
            full = full or len(lights) >= len(look["colors"])
        if full:
            await self.store.async_save(
                {
                    **self.store.data,
                    "look": {"id": look_id, "at": dt_util.utcnow().isoformat()},
                }
            )

    def _look_data(self, entity_id, look, match, index) -> tuple[dict[str, Any], bool]:
        """Work out how one light can show a look."""
        data: dict[str, Any] = {"entity_id": entity_id}
        if not entity_id.startswith("light."):
            return data, False
        attrs = self.hass.states.get(entity_id).attributes
        effects = attrs.get("effect_list") or []
        if effect := next((e for e in effects if match.search(str(e))), None):
            return {**data, "effect": effect}, True
        modes = set(attrs.get("supported_color_modes") or [])
        white = {"warm": 2700, "cool": 5500}.get(look["id"])
        if white and "color_temp" in modes:
            low = attrs.get("min_color_temp_kelvin") or white
            high = attrs.get("max_color_temp_kelvin") or white
            data["color_temp_kelvin"] = max(low, min(high, white))
        elif modes & _COLOR_MODES:
            color = look["colors"][index % len(look["colors"])]
            data["rgb_color"] = [int(color[i : i + 2], 16) for i in (1, 3, 5)]
        if attrs.get("effect") and "None" in effects:
            data["effect"] = "None"
        return data, False
