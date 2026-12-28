"""Vacation mode: looks lived in, saves energy, and watches the doors.

Nothing happens until the house is really empty, so packing is never interrupted.
Whatever it changes it writes down first, and it only puts back what is still the way
it left it. Every step is worked out again each minute, so a restart changes nothing.
"""

from __future__ import annotations

import asyncio
from datetime import date, datetime, time, timedelta
import logging
import random
import re
from typing import Any

from homeassistant.const import EVENT_STATE_CHANGED
from homeassistant.core import Event, HomeAssistant, State, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_time_change
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.storage import Store
from homeassistant.helpers.sun import get_astral_event_date
from homeassistant.util import dt as dt_util

from .alerts import NO_READING, Alerts, _join

_LOGGER = logging.getLogger(__name__)

DEFAULTS: dict[str, Any] = {
    "on": False,
    "from": None,
    "until": None,
    "lights": True,
    "picks": None,
    "thermostat": True,
    "heat": 60,
    "cool": 82,
    "early": 2,
    "guard": True,
    "motion": False,
    "loud": True,
}
ACT_BACK = "FARADAY_BACK"
EMPTY_HOLD = timedelta(minutes=3, seconds=-10)
# From half a day before the planned return, the first person home ends it.
ARRIVE_EARLY = timedelta(hours=12)
ARRIVE_LATE = timedelta(hours=24)
STILL_HOME_NUDGE = timedelta(hours=3)
QUIET = timedelta(minutes=10)
QUIET_MOTION = timedelta(minutes=30)
TRIES = 3

_NOT_INSIDE = re.compile(
    r"roof ?line|\beaves?\b|permanent|jellyfish|trimlight|everlights|gemstone|\boelo\b"
    r"|soffit|outdoor|outside|exterior|porch|patio|deck|yard|garden|landscape|path"
    r"|driveway|walkway|pool|balcony|terrace|tree|garage|shed|barn|closet|pantry|attic"
    r"|crawl|utility|cabinet|\bled\b|indicator|status|backlight|display|screen|fish|aquarium"
    r"|grow|heat ?lamp|infrared|night ?light",
    re.I,
)
_LIVING = re.compile(r"living|family|great|lounge|kitchen|dining|breakfast|den\b|theat|media|office|study|entry|foyer|hall", re.I)
_BED = re.compile(r"bed|primary|master|suite|guest|nursery", re.I)
_KITCHEN = re.compile(r"kitchen|breakfast|dining", re.I)
OPENINGS = ("door", "window", "opening", "garage_door")
MOTION = ("motion", "occupancy", "presence", "moving")


def _when(value: Any) -> datetime | None:
    """Read a date and time typed on the dashboard, in the home's own time zone."""
    try:
        parsed = datetime.strptime(str(value)[:16], "%Y-%m-%dT%H:%M")
    except ValueError:
        return None
    return parsed.replace(tzinfo=dt_util.get_default_time_zone())


def clean(patch: dict[str, Any]) -> dict[str, Any]:
    """Keep only settings that make sense."""
    out: dict[str, Any] = {}
    for key, value in patch.items():
        if key in ("on", "lights", "thermostat", "guard", "motion", "loud"):
            out[key] = bool(value)
        elif key in ("from", "until"):
            out[key] = str(value)[:16] if _when(value) else None
        elif key in ("heat", "cool", "early"):
            low, high = {"heat": (50, 70), "cool": (74, 90), "early": (0, 24)}[key]
            if isinstance(value, (int, float)) and not isinstance(value, bool):
                out[key] = max(low, min(high, value))
        elif key == "picks":
            out[key] = (
                [i for i in value if isinstance(i, str)][:60]
                if isinstance(value, list)
                else None
            )
    return out


def make_plan(
    day: date,
    seed: int,
    rooms: dict[str, list[str]],
    sunset: datetime,
    sunrise: datetime,
) -> list[dict[str, Any]]:
    """Work out one day of lights that looks like somebody is living there.

    The evening moves between the living rooms with short overlaps, then ends in a
    bedroom. Times and rooms differ every day. On dark mornings a light comes on early.
    """
    rng = random.Random(f"{seed}:{day.isoformat()}")
    minutes = lambda n: timedelta(minutes=n)  # noqa: E731
    at = lambda h, m: datetime.combine(day, time(h, m), sunset.tzinfo)  # noqa: E731
    names = sorted(rooms)
    living = [n for n in names if _LIVING.search(n)]
    beds = [n for n in names if _BED.search(n) and n not in living]
    if not living:
        living = [n for n in names if n not in beds] or names
    plan: list[dict[str, Any]] = []
    if not names:
        return plan

    def add(room: str, start: datetime, end: datetime) -> None:
        lights = rooms[room]
        some = rng.sample(lights, min(len(lights), rng.choice((1, 1, 2))))
        plan.append(
            {
                "room": room,
                "lights": sorted(some),
                "on": start.isoformat(timespec="minutes"),
                "off": end.isoformat(timespec="minutes"),
            }
        )

    if sunrise > at(6, 50):
        cooks = [n for n in names if _KITCHEN.search(n)] or living
        start = at(6, 15) + minutes(rng.randint(0, 30))
        add(rng.choice(cooks), start, start + minutes(rng.randint(25, 50)))

    now = max(at(16, 0), sunset + minutes(rng.randint(-20, 20)))
    bed = at(22, 10) + minutes(rng.randint(0, 50))
    bed = min(max(bed, now + minutes(40)), at(23, 25))
    last = None
    while now < bed - minutes(15):
        room = rng.choice([n for n in living if n != last] or living)
        end = min(now + minutes(rng.randint(40, 100)), bed)
        if bed - end < minutes(20):
            end = bed
        add(room, now, end)
        others = [n for n in living if n != room]
        if others and end - now > minutes(50) and rng.random() < 0.5:
            start = now + minutes(rng.randint(10, 25))
            add(rng.choice(others), start, start + minutes(rng.randint(12, 30)))
        # A few minutes with both on, the way people walk from room to room.
        now = end - minutes(rng.randint(1, 6)) if end < bed else end
        last = room
    if beds:
        add(rng.choice(beds), bed - minutes(rng.randint(2, 8)), bed + minutes(rng.randint(12, 30)))
    return sorted(plan, key=lambda s: s["on"])


class Vacation:
    """Runs a trip from the last person out to the first person back."""

    def __init__(self, hass: HomeAssistant, store, alerts: Alerts) -> None:
        """Set up."""
        self.hass = hass
        self.store = store
        self.alerts = alerts
        self._memory: Store[dict[str, Any]] = Store(hass, 1, "faraday.vacation")
        self.settings: dict[str, Any] = dict(DEFAULTS)
        self.run: dict[str, Any] = {}
        self._told: dict[str, datetime] = {}
        self._stops: list = []
        self._busy = asyncio.Lock()
        self._shown: dict[str, Any] | None = None

    # -- life cycle ---------------------------------------------------------------
    async def async_load(self) -> None:
        """Load the settings and the trip in progress."""
        saved = await self._memory.async_load() or {}
        self.settings = {**DEFAULTS, **(saved.get("settings") or {})}
        self.run = saved.get("run") or {}

    async def _async_remember(self) -> None:
        await self._memory.async_save({"settings": self.settings, "run": self.run})

    async def async_forget(self) -> None:
        """Delete the settings."""
        await self._memory.async_remove()

    @callback
    def async_start(self) -> None:
        """Start once Home Assistant has finished starting."""
        self._stops.append(async_at_started(self.hass, self._async_begin))

    async def _async_begin(self, _hass: HomeAssistant) -> None:
        self._stops += [
            self.hass.bus.async_listen(EVENT_STATE_CHANGED, self._async_changed),
            self.hass.bus.async_listen(
                "mobile_app_notification_action", self._async_action
            ),
            async_track_time_change(self.hass, self._async_minute, second=5),
        ]
        await self.async_step()

    @callback
    def async_stop(self) -> None:
        """Stop."""
        while self._stops:
            self._stops.pop()()

    async def _async_minute(self, _now: datetime) -> None:
        await self.async_step()

    # -- who is where -----------------------------------------------------------------
    def _home(self) -> list[State]:
        return [p for p in self.alerts._people() if p.state == "home"]

    @property
    def watching(self) -> bool:
        """Say whether the house is empty on a trip right now."""
        return bool(self.settings["on"] and self.run.get("gone") and not self._home())

    @property
    def heat_floor(self) -> float | None:
        """Return the heat setting while it is held low, in °F."""
        return self.settings["heat"] if self.run.get("climate") else None

    # -- changing it --------------------------------------------------------------------
    async def async_set(self, patch: dict[str, Any]) -> None:
        """Start, change or end a trip."""
        async with self._busy:
            was = self.settings["on"]
            self.settings = {**self.settings, **clean(patch)}
            now = dt_util.now()
            until = _when(self.settings["until"])
            if self.settings["on"] and not was:
                if until and until <= now:
                    self.settings["until"] = until = None
                start = _when(self.settings["from"])
                if start and (start <= now or (until and start >= until)):
                    self.settings["from"] = None
                # Anything still waiting to be put back from the last trip stays.
                self.run = {"seed": random.randrange(1 << 30), **self._leftovers()}
            elif was and not self.settings["on"]:
                await self._end()
            if "picks" in patch or "lights" in patch:
                self.run.pop("plan", None)
            await self._async_remember()
        self._show()
        self.hass.async_create_task(self.async_step())

    def _leftovers(self) -> dict[str, Any]:
        return {"climate": c} if (c := self.run.get("climate")) else {}

    async def _end(self, note: str | None = None) -> None:
        """Finish the trip. The lights stay on if someone is standing under them."""
        if self.run.get("lit") and not self._home():
            await self._lights(list(self.run["lit"]), False)
        self.settings |= {"on": False, "from": None, "until": None}
        self.run = self._leftovers()
        await self._climate(False)
        if note:
            await self._tell("vacation", "Vacation mode is off", note, quiet=True)

    async def async_step(self) -> None:
        """Look at the clock and the house, and do whatever is due."""
        async with self._busy:
            before = repr((self.settings, self.run))
            try:
                await self._step(dt_util.now())
            finally:
                if repr((self.settings, self.run)) != before:
                    await self._async_remember()
        self._show()

    async def _step(self, now: datetime) -> None:
        s, run = self.settings, self.run
        if not s["on"]:
            if run.get("climate"):
                await self._climate(False)
            return
        start, until = _when(s["from"]), _when(s["until"])
        if start and now < start:
            return
        people, home = self.alerts._people(), self._home()

        if not run.get("gone"):
            run.setdefault("began", now.isoformat())
            if until and now >= until + (ARRIVE_LATE if people else timedelta()):
                await self._end("The trip ended before everyone had left.")
                return
            if home:
                run.pop("empty", None)
                if (
                    not run.get("nudged")
                    and now - datetime.fromisoformat(run["began"]) >= STILL_HOME_NUDGE
                ):
                    run["nudged"] = True
                    names = _join([p.name for p in home])
                    verb = "shows" if len(home) == 1 else "show"
                    await self._tell(
                        "vacation",
                        "Vacation mode is still waiting",
                        f"{names} still {verb} as home, so it hasn’t started.",
                        [(ACT_BACK, "Turn it off")],
                    )
                return
            run.setdefault("empty", now.isoformat())
            if people and now - datetime.fromisoformat(run["empty"]) < EMPTY_HOLD:
                return
            run["gone"] = now.isoformat()
            await self._climate(self._holding(now, until))
            await self._tell("vacation", "Vacation mode is on", self._opening_line(), quiet=True)
        elif home:
            if until and now >= until - ARRIVE_EARLY:
                await self._end(self._welcome())
                return
            if not run.get("asked"):
                run["asked"] = True
                names = _join([p.name for p in home])
                await self._tell(
                    "vacation",
                    f"{names} {'is' if len(home) == 1 else 'are'} home",
                    "Vacation mode is paused. Turn it off if the trip is over.",
                    [(ACT_BACK, "Turn it off")],
                )
        else:
            run.pop("asked", None)
            if until and now >= until + (ARRIVE_LATE if people else timedelta()):
                await self._end(
                    "The trip’s end date has passed. If you’re still away, turn it on again."
                )
                return

        await self._climate(self._holding(now, until))
        await self._evening(now, bool(home))

    def _opening_line(self) -> str:
        parts = []
        if self.settings["lights"]:
            parts.append("Lights will look lived in")
        if held := [r for r in (self.run.get("climate") or {}).values() if r.get("set")]:
            parts.append(f"{'the thermostat is' if len(held) == 1 else 'thermostats are'} set back")
        if self.settings["guard"] and self.alerts.enabled:
            parts.append("you’ll hear about any door")
        text = _join(parts) if parts else "Have a good trip"
        return f"{text[0].upper()}{text[1:]}."

    def _welcome(self) -> str:
        heat = " The thermostat goes back to what it was." if self.settings["thermostat"] else ""
        return f"Welcome back.{heat}"

    async def _tell(self, key, title, text, actions=(), critical=False, quiet=False) -> None:
        if self.alerts.enabled:
            await self.alerts._broadcast(key, title, text, actions, critical, quiet)

    # -- the thermostat -------------------------------------------------------------------
    def _holding(self, now: datetime, until: datetime | None) -> bool:
        """Say whether the temperature should be set back right now."""
        if not self.settings["thermostat"]:
            return False
        return not until or now < until - timedelta(hours=self.settings["early"])

    def _local_degrees(self, fahrenheit: float) -> float:
        if self.hass.config.units.temperature_unit == "°C":
            return round((fahrenheit - 32) * 5 / 9 * 2) / 2
        return float(fahrenheit)

    @staticmethod
    def _targets(state: State) -> dict[str, float]:
        keys = ("temperature", "target_temp_low", "target_temp_high")
        return {
            k: float(v)
            for k in keys
            if isinstance(v := state.attributes.get(k), (int, float))
        }

    def _setback(self, mode: str, was: dict[str, float], state: State) -> dict[str, float] | None:
        """Work out the vacation setting. Never uses more energy than before."""
        low = state.attributes.get("min_temp", -100)
        high = state.attributes.get("max_temp", 200)
        heat = max(low, min(high, self._local_degrees(self.settings["heat"])))
        cool = max(low, min(high, self._local_degrees(self.settings["cool"])))
        if mode == "heat" and "temperature" in was:
            return {"temperature": min(was["temperature"], heat)}
        if mode == "cool" and "temperature" in was:
            return {"temperature": max(was["temperature"], cool)}
        if {"target_temp_low", "target_temp_high"} <= was.keys():
            return {
                "target_temp_low": min(was["target_temp_low"], heat),
                "target_temp_high": max(was["target_temp_high"], cool),
            }
        return None

    @staticmethod
    def _same(a: dict[str, float], b: dict[str, float]) -> bool:
        return all(abs(a.get(k, 999) - v) < 0.6 for k, v in b.items())

    async def _set_climate(self, entity_id: str, targets: dict[str, float]) -> bool:
        try:
            async with asyncio.timeout(20):
                await self.hass.services.async_call(
                    "climate",
                    "set_temperature",
                    {"entity_id": entity_id, **targets},
                    blocking=True,
                )
        except Exception as err:  # noqa: BLE001 - tried again next minute
            _LOGGER.warning("Vacation: could not set %s: %s", entity_id, err)
            return False
        return True

    async def _climate(self, hold: bool) -> None:
        records: dict[str, Any] = self.run.setdefault("climate", {})
        failed: list[str] = []
        if hold:
            for state in self.alerts._all("climate"):
                if state.state not in NO_READING:
                    failed += await self._hold(state, records)
        else:
            for entity_id in list(records):
                failed += await self._release(entity_id, records)
        if not records:
            self.run.pop("climate", None)
        if failed:
            await self._tell(
                "vacation-heat",
                f"Couldn’t change {_join(failed)}",
                "Check it in the thermostat’s own app.",
            )

    async def _hold(self, state: State, records: dict[str, Any]) -> list[str]:
        rec = records.get(state.entity_id)
        now = dt_util.utcnow()
        current = self._targets(state)
        if rec is None:
            wanted = None if state.state == "off" else self._setback(state.state, current, state)
            rec = records[state.entity_id] = {"mode": state.state, "was": current, "set": wanted}
            if wanted is None or self._same(current, wanted):
                return []
        elif not rec.get("set") or state.state != rec["mode"]:
            return []
        else:
            wanted = self._setback(rec["mode"], rec["was"], state)
            waiting = not self._same(current, rec["set"])
            if not waiting:
                rec["held"] = True
                rec.pop("failed", None)
                if wanted == rec["set"]:
                    rec.pop("tries", None)
                    return []
            elif rec.get("held"):
                return []  # it took, then somebody chose otherwise
            else:
                # Changed to something else by a person or its own schedule: leave it be.
                if not self._same(current, rec["was"]) or "at" not in rec:
                    return []
                if now - datetime.fromisoformat(rec["at"]) < timedelta(seconds=100):
                    return []
                if rec.get("tries", 0) >= TRIES:
                    if rec.get("failed"):
                        return []
                    rec["failed"] = True
                    return [state.name]
            rec["set"] = wanted
            rec.pop("held", None)
        rec["at"] = now.isoformat()
        rec["tries"] = rec.get("tries", 0) + 1
        await self._set_climate(state.entity_id, wanted)
        return []

    async def _release(self, entity_id: str, records: dict[str, Any]) -> list[str]:
        rec, state = records[entity_id], self.hass.states.get(entity_id)
        now = dt_util.utcnow()
        if not rec.get("set") or self._same(rec["was"], rec["set"]):
            records.pop(entity_id)
            return []
        since = rec.setdefault("back", now.isoformat())
        if now - datetime.fromisoformat(since) > timedelta(days=2):
            records.pop(entity_id)
            return [state.name if state else entity_id]
        if state is None or state.state in NO_READING:
            return []  # offline: keep the note and try again next minute
        current = self._targets(state)
        if rec.get("sent"):
            if self._same(current, rec["was"]):
                records.pop(entity_id)
                return []
            if now - datetime.fromisoformat(rec["sent"]) < timedelta(seconds=100):
                return []
        just_set = "at" in rec and now - datetime.fromisoformat(rec["at"]) < timedelta(seconds=100)
        if state.state != rec["mode"] or not (self._same(current, rec["set"]) or just_set):
            records.pop(entity_id)  # someone changed it since: theirs wins
            return []
        rec["sent"] = now.isoformat()
        rec["undo"] = rec.get("undo", 0) + 1
        await self._set_climate(entity_id, rec["was"])
        return [state.name] if rec["undo"] == TRIES + 1 else []

    # -- the lights ------------------------------------------------------------------------
    def pool(self) -> dict[str, list[str]]:
        """Return the lights that can take part, by room."""
        registry = er.async_get(self.hass)
        picks = self.settings["picks"]
        roofline = set(self.store.data.get("roofline") or [])
        rooms: dict[str, list[str]] = {}
        if isinstance(picks, list):
            states = [st for i in picks if (st := self.hass.states.get(i))]
        else:
            states = []
            for state in self.alerts._all("light"):
                entry = registry.async_get(state.entity_id)
                name = f"{state.name} {self.alerts._place(state.entity_id)}"
                if (
                    state.entity_id in roofline
                    or isinstance(state.attributes.get("entity_id"), (list, tuple))
                    or (entry and entry.entity_category)
                    or _NOT_INSIDE.search(name)
                ):
                    continue
                states.append(state)
        for state in states:
            room = self.alerts._place(state.entity_id) or state.name
            rooms.setdefault(room, []).append(state.entity_id)
        return rooms

    def _today(self, now: datetime) -> list[dict[str, Any]]:
        """Return today's plan, made once a day."""
        day = now.date()
        plan = self.run.get("plan")
        if not plan or plan["day"] != day.isoformat():
            zone = dt_util.get_default_time_zone()

            def sun(event: str, hour: int, minute: int) -> datetime:
                found = get_astral_event_date(self.hass, event, day)
                if found is None:  # far north, where the sun may not set
                    return datetime.combine(day, time(hour, minute), zone)
                return dt_util.as_local(found)

            slots = make_plan(
                day,
                self.run.setdefault("seed", random.randrange(1 << 30)),
                self.pool(),
                sun("sunset", 18, 0),
                sun("sunrise", 7, 0),
            )
            plan = self.run["plan"] = {"day": day.isoformat(), "slots": slots}
        return plan["slots"]

    async def _evening(self, now: datetime, someone_home: bool) -> None:
        lit: list[str] = self.run.setdefault("lit", [])
        if someone_home:
            return  # don't switch lights on or off around someone who is there
        wanted: set[str] = set()
        if self.settings["lights"]:
            for slot in self._today(now):
                if datetime.fromisoformat(slot["on"]) <= now < datetime.fromisoformat(slot["off"]):
                    wanted.update(slot["lights"])
        done = [i for i in lit if i not in wanted]
        if done:
            await self._lights(done, False)
            # Keep trying one that is offline, so nothing stays on for a week.
            self.run["lit"] = lit = [
                i
                for i in lit
                if i in wanted
                or ((s := self.hass.states.get(i)) and s.state in NO_READING)
            ]
        fresh = [
            i
            for i in sorted(wanted)
            if i not in lit and (s := self.hass.states.get(i)) and s.state == "off"
        ]
        if fresh:
            await self._lights(fresh, True)
            lit.extend(fresh)

    async def _lights(self, ids: list[str], on: bool) -> None:
        async def one(entity_id: str) -> None:
            try:
                async with asyncio.timeout(20):
                    await self.hass.services.async_call(
                        "homeassistant",
                        "turn_on" if on else "turn_off",
                        {"entity_id": entity_id},
                        blocking=True,
                    )
            except Exception as err:  # noqa: BLE001 - one light must not stop the rest
                _LOGGER.warning("Vacation: %s did not respond: %s", entity_id, err)

        await asyncio.gather(*(one(i) for i in ids))

    # -- the doors ---------------------------------------------------------------------------
    @callback
    def _async_changed(self, event: Event) -> None:
        old: State | None = event.data.get("old_state")
        new: State | None = event.data.get("new_state")
        if new is None or old is None or new.state == old.state:
            return
        if new.domain == "person":
            if self.settings["on"]:
                self.hass.async_create_task(self.async_step())
            return
        if (
            new.domain not in ("binary_sensor", "lock", "cover")
            or old.state in NO_READING
            or not self.settings["guard"]
            or not self.alerts.enabled
            or not self.watching
        ):
            return
        kind = new.attributes.get("device_class")
        text, quiet_for = None, QUIET
        if new.domain == "binary_sensor" and new.state == "on":
            if kind in OPENINGS:
                text = f"{new.name} just opened"
            elif kind in MOTION and self.settings["motion"]:
                text, quiet_for = f"Motion: {new.name}", QUIET_MOTION
        elif new.domain == "lock" and new.state in ("unlocked", "open"):
            if old.state not in ("unlocked", "open", "jammed"):
                text = f"{new.name} was unlocked"
        elif new.domain == "cover" and old.state in ("closed", "closing"):
            if new.state in ("opening", "open") and any(
                g.entity_id == new.entity_id for g in self.alerts._garages()
            ):
                text = f"{new.name} is opening"
        if text is None or new.entity_id not in {
            s.entity_id for s in self.alerts._all(new.domain)
        }:
            return
        now = dt_util.utcnow()
        last = self._told.get(new.entity_id)
        if last and now - last < quiet_for:
            return
        self._told[new.entity_id] = now
        # Around the planned return it is most likely the family, whose phones can
        # take a minute to show as home. Tell them, but don't sound an alarm.
        until = _when(self.settings["until"])
        due = bool(until and dt_util.now() >= until - ARRIVE_EARLY)
        place = self.alerts._place(new.entity_id)
        where = f"In {place}. " if place and place.lower() not in new.name.lower() else ""
        self.hass.async_create_task(
            self._tell(
                f"away-{new.entity_id}",
                text,
                f"{where}Nobody shows as home.",
                [(ACT_BACK, "We’re home")],
                critical=bool(self.settings["loud"]) and not due,
            )
        )

    async def _async_action(self, event: Event) -> None:
        if event.data.get("action") == ACT_BACK and self.settings["on"]:
            await self.async_set({"on": False})
            await self._tell(
                "vacation", "Vacation mode is off", "Turned off from a phone.", quiet=True
            )

    # -- what the dashboard shows ----------------------------------------------------------------
    def status(self) -> dict[str, Any]:
        """Describe the trip for every screen."""
        s, run, now = self.settings, self.run, dt_util.now()
        start = _when(s["from"])
        home = [p.name for p in self._home()]
        if not s["on"]:
            state = "off"
        elif start and now < start:
            state = "planned"
        elif not run.get("gone"):
            state = "waiting"
        else:
            state = "paused" if home else "away"
        out = {
            **s,
            "state": state,
            "home": home,
            "tracked": bool(self.alerts._people()),
            "alerts": self.alerts.enabled,
            "pool": sorted(i for ids in self.pool().values() for i in ids),
            "climate": [
                {
                    "id": i,
                    "mode": r["mode"],
                    "was": r["was"],
                    "set": r["set"],
                    "failed": bool(r.get("failed")),
                }
                for i, r in (run.get("climate") or {}).items()
            ],
            "tonight": [],
        }
        if state in ("away", "paused") and s["lights"]:
            plan = run.get("plan") or {}
            out["tonight"] = [
                {k: slot[k] for k in ("room", "on", "off")} for slot in plan.get("slots", [])
            ]
        return out

    @callback
    def _show(self) -> None:
        """Update open screens, only when something they show has changed."""
        status = self.status()
        if status != self._shown:
            self._shown = status
            self.store.push()
