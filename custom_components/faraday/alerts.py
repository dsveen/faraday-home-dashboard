"""Phone alerts for the things a household needs to know about.

Runs on the hub. Water, smoke and gas are sent the moment they happen; everything
else is checked once a minute, so a restart or a missed event can't lose an alert.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timedelta
import logging
import re
from typing import Any

from homeassistant.const import EVENT_STATE_CHANGED
from homeassistant.core import Event, HomeAssistant, State, callback
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_time_change
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util, slugify

_LOGGER = logging.getLogger(__name__)

RULES: dict[str, dict[str, Any]] = {
    "leak": {"on": True},
    "smoke": {"on": True},
    "freeze": {"on": True, "below": 45},
    "garage": {"on": True, "minutes": 15},
    "night": {"on": True, "time": "22:30"},
    "left": {"on": True},
    "battery": {"on": True},
}
DANGER = {
    "smoke": ("Smoke detected", "Get everyone out, then call 911."),
    "gas": ("Gas detected", "Get everyone out, then call 911."),
    "carbon_monoxide": (
        "Carbon monoxide detected",
        "Get everyone out into fresh air, then call 911.",
    ),
}
NO_READING = ("unavailable", "unknown")
SHUT = ("closed", "closing")
_GARAGE = re.compile(r"garage", re.I)
# Places and things that are meant to be cold, or aren't a room at all.
_COLD_OK = re.compile(
    r"outdoor|outside|exterior|porch|patio|deck|yard|garden|garage|shed|barn|attic|crawl"
    r"|fridge|refrigerator|freezer|cooler|wine|supply|duct|pool|pond|weather|forecast"
    r"|feels|dew|wind|solar|inverter|battery|cpu|processor|chip|device temp|vent|probe",
    re.I,
)
ACT_LOCK, ACT_GARAGE, ACT_WATER = "FARADAY_LOCK", "FARADAY_GARAGE", "FARADAY_WATER"
# A little under the round number, since checks land on the minute.
FREEZE_HOLD = timedelta(minutes=10, seconds=-10)
LEFT_HOLD = timedelta(minutes=3, seconds=-10)


def _join(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


class Alerts:
    """Watches the home and tells the right phones."""

    def __init__(self, hass: HomeAssistant, store) -> None:
        """Set up."""
        self.hass = hass
        self.store = store
        self._memory: Store[dict[str, Any]] = Store(hass, 1, "faraday.alerts")
        self.recent: list[dict[str, Any]] = []
        self._told_batteries: set[str] = set()
        self._active: set[str] = set()
        self._cold: dict[str, datetime] = {}
        self._empty_since: datetime | None = None
        self._was_home = False
        self._told_left = False
        self._stops: list = []
        self._busy = asyncio.Lock()
        self.vacation = None

    # -- settings ---------------------------------------------------------------
    @property
    def settings(self) -> dict[str, Any]:
        """Return the saved alert settings."""
        value = self.store.data.get("alerts")
        return value if isinstance(value, dict) else {}

    @property
    def enabled(self) -> bool:
        """Say whether alerts are switched on."""
        return bool(self.settings.get("on"))

    def rule(self, name: str) -> dict[str, Any]:
        """Return one rule with its defaults filled in."""
        saved = (self.settings.get("rules") or {}).get(name)
        return {**RULES[name], **(saved if isinstance(saved, dict) else {})}

    def _number(self, name: str, key: str, low: float, high: float) -> float:
        try:
            return max(low, min(high, float(self.rule(name)[key])))
        except (TypeError, ValueError):
            return RULES[name][key]

    # -- life cycle ---------------------------------------------------------------
    async def async_load(self) -> None:
        """Load what was already sent."""
        saved = await self._memory.async_load() or {}
        self.recent = saved.get("recent", [])
        self._told_batteries = set(saved.get("batteries", []))

    async def _async_remember(self) -> None:
        await self._memory.async_save(
            {"recent": self.recent[:30], "batteries": sorted(self._told_batteries)}
        )

    async def async_forget(self) -> None:
        """Delete the history."""
        await self._memory.async_remove()

    @callback
    def async_start(self) -> None:
        """Start watching once Home Assistant has finished starting."""
        self._stops.append(async_at_started(self.hass, self._async_begin))

    async def _async_begin(self, _hass: HomeAssistant) -> None:
        self._was_home = any(p.state == "home" for p in self._people())
        self._stops += [
            self.hass.bus.async_listen(EVENT_STATE_CHANGED, self._async_changed),
            self.hass.bus.async_listen(
                "mobile_app_notification_action", self._async_action
            ),
            async_track_time_change(self.hass, self._async_minute, second=0),
        ]
        await self.async_check()

    @callback
    def async_stop(self) -> None:
        """Stop watching."""
        while self._stops:
            self._stops.pop()()

    @callback
    def _async_changed(self, event: Event) -> None:
        new: State | None = event.data.get("new_state")
        if new is None or not self.enabled:
            return
        kind = new.attributes.get("device_class")
        urgent = new.domain == "binary_sensor" and (kind == "moisture" or kind in DANGER)
        shut = new.domain == "cover" and new.state == "closed"
        if urgent or shut:
            self.hass.async_create_task(self.async_check())

    async def _async_minute(self, now: datetime) -> None:
        await self.async_check(now)

    # -- what the home looks like ---------------------------------------------------
    def _all(self, domain: str) -> list[State]:
        """Return usable entities, leaving out any the family hid (never for danger)."""
        hidden = set(self.store.data.get("hidden") or [])
        registry = er.async_get(self.hass)
        out = []
        for state in self.hass.states.async_all(domain):
            entry = registry.async_get(state.entity_id)
            if state.entity_id in hidden or (entry and entry.hidden_by):
                continue
            out.append(state)
        return out

    def _place(self, entity_id: str) -> str:
        entry = er.async_get(self.hass).async_get(entity_id)
        if entry is None:
            return ""
        area_id = entry.area_id
        if not area_id and entry.device_id:
            device = dr.async_get(self.hass).async_get(entry.device_id)
            area_id = device.area_id if device else None
        area = ar.async_get(self.hass).async_get_area(area_id) if area_id else None
        return area.name if area else ""

    def _people(self) -> list[State]:
        return [
            p for p in self.hass.states.async_all("person") if p.state not in NO_READING
        ]

    def _unlocked(self) -> list[State]:
        return [
            s for s in self._all("lock") if s.state in ("unlocked", "open", "jammed")
        ]

    def _garages(self) -> list[State]:
        return [
            s
            for s in self._all("cover")
            if s.attributes.get("device_class") == "garage"
            or (not s.attributes.get("device_class") and _GARAGE.search(s.name))
        ]

    def _garages_open(self) -> list[State]:
        return [s for s in self._garages() if s.state not in (*SHUT, *NO_READING)]

    def _doors_open(self) -> list[State]:
        return [
            s
            for s in self._all("binary_sensor")
            if s.state == "on"
            and s.attributes.get("device_class") in ("door", "window", "opening")
        ]

    def _valves_open(self) -> list[State]:
        return [
            s
            for s in self._all("valve")
            if s.attributes.get("device_class") in ("water", None) and s.state == "open"
        ]

    # -- checks -----------------------------------------------------------------------
    async def async_check(self, now: datetime | None = None) -> None:
        """Look at everything once. `now` is set only on the minute."""
        if not self.enabled:
            self._active.clear()
            return
        async with self._busy:
            await self._check_danger()
            await self._check_garage()
            if now is not None:
                await self._check_freeze()
                await self._check_left()
                local = dt_util.as_local(now)
                if local.strftime("%H:%M") == str(self.rule("night").get("time")):
                    await self._check_night()
                if (local.hour, local.minute) == (10, 0):
                    await self._check_batteries()

    async def _check_danger(self) -> None:
        for state in self.hass.states.async_all("binary_sensor"):
            kind = state.attributes.get("device_class")
            if kind != "moisture" and kind not in DANGER:
                continue
            key = f"danger:{state.entity_id}"
            if state.state == "off":
                await self._clear(key)
            if state.state != "on" or key in self._active:
                continue
            where = state.name
            if (place := self._place(state.entity_id)) and place.lower() not in where.lower():
                where = f"{where} ({place})"
            if kind == "moisture":
                if self.rule("leak")["on"]:
                    actions = [(ACT_WATER, "Shut off water")] if self._valves_open() else []
                    await self._raise(
                        key, "Water leak detected", f"{where}. Check it now.", actions, True
                    )
            elif self.rule("smoke")["on"]:
                title, text = DANGER[kind]
                await self._raise(key, title, f"{where}. {text}", [], True)

    async def _check_garage(self) -> None:
        minutes = self._number("garage", "minutes", 1, 240)
        for state in self._garages():
            key = f"garage:{state.entity_id}"
            if state.state == "closed":
                await self._clear(key)
                continue
            if state.state in (*SHUT, *NO_READING) or key in self._active:
                continue
            open_for = dt_util.utcnow() - state.last_changed
            if self.rule("garage")["on"] and open_for >= timedelta(minutes=minutes):
                await self._raise(
                    key,
                    f"{state.name} is still open",
                    f"It has been open for {self._span(open_for)}.",
                    [(ACT_GARAGE, "Close garage")],
                )

    @staticmethod
    def _span(length: timedelta) -> str:
        minutes = max(1, int(length.total_seconds() // 60))
        if minutes < 60:
            return f"{minutes} minute{'s' if minutes != 1 else ''}"
        hours = minutes // 60
        return f"{'about ' if minutes % 60 else ''}{hours} hour{'s' if hours != 1 else ''}"

    async def _check_freeze(self) -> None:
        if not self.rule("freeze")["on"]:
            return
        metric = self.hass.config.units.temperature_unit == "°C"
        limit = self._number("freeze", "below", 33, 60)
        # Don't warn about a house that vacation mode is keeping cool on purpose.
        if self.vacation and (floor := self.vacation.heat_floor):
            limit = min(limit, floor - 5)
        now = dt_util.utcnow()
        for entity_id, name, value in self._room_temperatures():
            key = f"freeze:{entity_id}"
            fahrenheit = value * 9 / 5 + 32 if metric else value
            if fahrenheit >= limit:
                self._cold.pop(key, None)
                if fahrenheit >= limit + 3:
                    await self._clear(key)
                continue
            since = self._cold.setdefault(key, now)
            if key not in self._active and now - since >= FREEZE_HOLD:
                await self._raise(
                    key,
                    "It’s getting cold inside",
                    f"{name} reads {value:.0f}°. Check the heat before pipes can freeze.",
                    [],
                    True,
                )

    def _room_temperatures(self) -> list[tuple[str, str, float]]:
        """Return indoor readings, always in the home's own unit."""
        out = []
        metric = self.hass.config.units.temperature_unit == "°C"
        for state in self._all("climate"):
            value = state.attributes.get("current_temperature")
            name = f"{state.name} {self._place(state.entity_id)}"
            if isinstance(value, (int, float)) and not _COLD_OK.search(name):
                out.append((state.entity_id, state.name, float(value)))
        registry = er.async_get(self.hass)
        for state in self._all("sensor"):
            if state.attributes.get("device_class") != "temperature":
                continue
            place = self._place(state.entity_id)
            entry = registry.async_get(state.entity_id)
            if (
                not place
                or (entry and entry.entity_category)
                or _COLD_OK.search(f"{state.name} {place}")
            ):
                continue
            try:
                value = float(state.state)
            except ValueError:
                continue
            unit = state.attributes.get("unit_of_measurement")
            if unit == "°C" and not metric:
                value = value * 9 / 5 + 32
            elif unit == "°F" and metric:
                value = (value - 32) * 5 / 9
            out.append((state.entity_id, state.name, value))
        return out

    def _loose_ends(self) -> tuple[list[str], list[tuple[str, str]]]:
        """List what isn't shut, and the buttons that can fix it."""
        parts, actions = [], []
        if unlocked := self._unlocked():
            parts.append(
                f"{_join([s.name for s in unlocked])} {'is' if len(unlocked) == 1 else 'are'} unlocked"
            )
            actions.append((ACT_LOCK, "Lock doors"))
        if garages := self._garages_open():
            parts.append(
                f"{_join([s.name for s in garages])} {'is' if len(garages) == 1 else 'are'} open"
            )
            actions.append((ACT_GARAGE, "Close garage"))
        if doors := self._doors_open():
            names = [s.name for s in doors[:4]]
            if len(doors) > 4:
                names = [*names[:3], f"{len(doors) - 3} more"]
            parts.append(f"{_join(names)} {'is' if len(names) == 1 else 'are'} open")
        return parts, actions

    async def _check_night(self) -> None:
        if not self.rule("night")["on"]:
            return
        parts, actions = self._loose_ends()
        if parts:
            self._active.discard("night")
            await self._raise("night", "Before you turn in", ". ".join(parts) + ".", actions)

    async def _check_left(self) -> None:
        people = self._people()
        if not people or any(p.state == "home" for p in people):
            self._was_home = bool(people)
            self._empty_since = None
            self._told_left = False
            await self._clear("left")
            return
        now = dt_util.utcnow()
        if self._empty_since is None:
            self._empty_since = now
        if (
            self._told_left
            or not self._was_home
            or not self.rule("left")["on"]
            or now - self._empty_since < LEFT_HOLD
        ):
            return
        self._told_left = True
        parts, actions = self._loose_ends()
        if parts:
            await self._raise("left", "Everyone’s out", ". ".join(parts) + ".", actions)

    async def _check_batteries(self) -> None:
        if not self.rule("battery")["on"]:
            return
        low = low_batteries(self.hass, 10)
        still = {b["id"] for b in low_batteries(self.hass, 25)}
        self._told_batteries &= still
        fresh = [b for b in low if b["id"] not in self._told_batteries]
        if fresh:
            self._told_batteries |= {b["id"] for b in fresh}
            names = [b["name"] for b in fresh[:5]]
            text = f"{_join(names)} {'needs' if len(names) == 1 else 'need'} a fresh battery soon."
            await self._raise("battery", "Low battery", text, [], quiet=True)
            self._active.discard("battery")

    # -- sending ---------------------------------------------------------------------
    def phones(self) -> list[dict[str, str]]:
        """List the phones that can get alerts."""
        services = self.hass.services.async_services_for_domain("notify")
        names = {
            slugify(f"mobile_app_{e.data.get('device_name', e.title)}"): e.title
            for e in self.hass.config_entries.async_entries("mobile_app")
        }
        return [
            {
                "id": service,
                "name": names.get(service)
                or service.removeprefix("mobile_app_").replace("_", " ").title(),
            }
            for service in sorted(services)
            if service.startswith("mobile_app_")
        ]

    def targets(self) -> list[str]:
        have = [p["id"] for p in self.phones()]
        picked = self.settings.get("phones")
        return have if not isinstance(picked, list) else [p for p in have if p in picked]

    async def _send(self, target: str, payload: dict[str, Any]) -> bool:
        """Hand a message to one phone. The app's service hides delivery failures, so
        True means "sent", never "seen"."""
        try:
            async with asyncio.timeout(20):
                await self.hass.services.async_call(
                    "notify", target, payload, blocking=True
                )
        except Exception as err:  # noqa: BLE001 - one phone must not stop the others
            _LOGGER.warning("Alert to %s failed: %s", target, err)
            return False
        return True

    @staticmethod
    def _payload(tag, title, text, actions, critical=False, quiet=False) -> dict[str, Any]:
        data: dict[str, Any] = {
            "tag": f"faraday-{tag}",
            "group": "faraday",
            "url": "/faraday/security",
            "clickAction": "/faraday/security",
        }
        if critical:
            data |= {
                "ttl": 0,
                "priority": "high",
                "channel": "alarm_stream",
                "push": {
                    "interruption-level": "critical",
                    "sound": {"name": "default", "critical": 1, "volume": 1.0},
                },
            }
        elif quiet:
            data |= {"channel": "Faraday"}
        else:
            data |= {
                "ttl": 0,
                "priority": "high",
                "channel": "Faraday alerts",
                "importance": "high",
                "push": {"interruption-level": "time-sensitive"},
            }
        if actions:
            data["actions"] = [
                {
                    "action": action,
                    "title": label,
                    "authenticationRequired": action != ACT_LOCK,
                }
                for action, label in actions
            ]
        return {"title": title, "message": text, "data": data}

    async def _raise(self, key, title, text, actions, critical=False, quiet=False) -> None:
        self._active.add(key)
        await self._broadcast(key, title, text, actions, critical, quiet)

    async def _broadcast(self, key, title, text, actions=(), critical=False, quiet=False):
        payload = self._payload(slugify(key), title, text, actions, critical, quiet)
        targets = self.targets()
        results = await asyncio.gather(*(self._send(t, payload) for t in targets))
        self.recent.insert(
            0,
            {
                "at": dt_util.utcnow().isoformat(),
                "title": title,
                "text": text,
                "sent": sum(results),
                "of": len(targets),
                "critical": critical,
            },
        )
        del self.recent[30:]
        if not any(results):
            _LOGGER.warning("Alert reached no phones: %s. %s", title, text)
        await self._async_remember()

    async def _clear(self, key: str) -> None:
        """Take a notification off the phones once it's no longer true."""
        if key not in self._active:
            return
        self._active.discard(key)
        payload = {
            "message": "clear_notification",
            "data": {"tag": f"faraday-{slugify(key)}"},
        }
        await asyncio.gather(*(self._send(t, payload) for t in self.targets()))

    async def async_test(self) -> dict[str, int]:
        """Send a harmless alert to every chosen phone."""
        targets = self.targets()
        payload = self._payload(
            "test", "Alerts are working", "This is a test from your home.", []
        )
        results = await asyncio.gather(*(self._send(t, payload) for t in targets))
        return {"sent": sum(results), "of": len(targets)}

    # -- buttons on the notification -----------------------------------------------------
    async def _async_action(self, event: Event) -> None:
        action = event.data.get("action")
        if action == ACT_LOCK:
            await self._do(
                "lock", "lock", self._unlocked, "Doors are locked", "Couldn’t lock"
            )
        elif action == ACT_GARAGE:
            await self._do(
                "cover",
                "close_cover",
                self._garages_open,
                "Garage is closed",
                "Still open:",
                60,
            )
        elif action == ACT_WATER:
            await self._do(
                "valve", "close_valve", self._valves_open, "Water is shut off", "Still on:"
            )

    async def _do(self, domain, service, remaining, done, failed, wait=20) -> None:
        """Do it, wait to see it happen, and say honestly how it went."""

        async def run(entity_id: str) -> None:
            try:
                await self.hass.services.async_call(
                    domain, service, {"entity_id": entity_id}, blocking=True
                )
            except Exception as err:  # noqa: BLE001 - reported to the phone below
                _LOGGER.warning("%s.%s failed: %s", domain, service, err)

        await asyncio.gather(*(run(s.entity_id) for s in remaining()))
        for _ in range(wait):
            if self._settled(domain, remaining()):
                break
            await asyncio.sleep(1)
        left = remaining() + self._moving(domain)
        if left:
            names = _join([s.name for s in left])
            await self._broadcast(
                "result", f"{failed} {names}", "Check it in person.", [], False
            )
        else:
            await self._broadcast("result", done, "Done from your phone.", quiet=True)

    def _moving(self, domain: str) -> list[State]:
        busy = {"cover": ("closing", "opening"), "lock": ("locking", "unlocking")}
        busy["valve"] = ("closing", "opening")
        pool = self._garages() if domain == "cover" else self._all(domain)
        return [s for s in pool if s.state in busy[domain]]

    def _settled(self, domain: str, remaining: list[State]) -> bool:
        return not remaining and not self._moving(domain)


def low_batteries(hass: HomeAssistant, limit: float) -> list[dict[str, Any]]:
    """List batteries at or under a level, lowest first."""
    out = []
    for state in hass.states.async_all(("sensor", "binary_sensor")):
        if state.attributes.get("device_class") != "battery":
            continue
        level: float | None = None
        if state.domain == "binary_sensor":
            if state.state != "on":
                continue
        else:
            if state.attributes.get("unit_of_measurement") != "%":
                continue
            try:
                level = float(state.state)
            except ValueError:
                continue
            if level > limit:
                continue
        entry = er.async_get(hass).async_get(state.entity_id)
        if entry and entry.platform == "mobile_app":  # phones and tablets charge themselves
            continue
        name = re.sub(r"\s*battery( level| low)?$", "", state.name, flags=re.I)
        out.append({"id": state.entity_id, "name": name or state.name, "level": level})
    return sorted(out, key=lambda b: -1 if b["level"] is None else b["level"])
