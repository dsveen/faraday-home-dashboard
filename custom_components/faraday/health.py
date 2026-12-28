"""A plain check-up of the home: what's offline, low, out of date or unprotected."""

from __future__ import annotations

import asyncio
from datetime import datetime
from typing import Any

from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import __version__ as HA_VERSION
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers import issue_registry as ir
from homeassistant.util import dt as dt_util

from .alerts import low_batteries

_BAD = {
    ConfigEntryState.SETUP_ERROR: "Failed to start",
    ConfigEntryState.SETUP_RETRY: "Can’t connect, still trying",
    ConfigEntryState.MIGRATION_ERROR: "Needs attention after an update",
    ConfigEntryState.FAILED_UNLOAD: "Needs a restart",
}


async def _last_backup(hass: HomeAssistant) -> dict[str, Any]:
    """Find the newest backup. Backup storage can be slow or missing, so never wait long."""
    try:
        from homeassistant.components.backup import async_get_manager  # noqa: PLC0415

        manager = async_get_manager(hass)
        newest: datetime | None = None
        async with asyncio.timeout(8):
            backups, _errors = await manager.async_get_backups()
        for backup in backups.values():
            when = dt_util.parse_datetime(backup.date)
            if when and when.tzinfo is None:
                when = when.replace(tzinfo=dt_util.UTC)
            if when and (newest is None or when > newest):
                newest = when
        schedule = getattr(manager.config.data, "schedule", None)
        recurrence = str(getattr(schedule, "recurrence", "never"))
        return {
            "known": True,
            "last": newest.isoformat() if newest else None,
            "automatic": recurrence != "never",
        }
    except Exception:  # noqa: BLE001 - reported on the page as "couldn't check"
        return {"known": False}


def _offline(hass: HomeAssistant) -> list[dict[str, Any]]:
    """List devices where nothing responds, one line per device."""
    entities, devices = er.async_get(hass), dr.async_get(hass)
    areas = ar.async_get(hass)
    by_device: dict[str, list] = {}
    out: list[dict[str, Any]] = []

    def place(area_id: str | None) -> str:
        area = areas.async_get_area(area_id) if area_id else None
        return area.name if area else ""

    for state in hass.states.async_all():
        entry = entities.async_get(state.entity_id)
        if entry is None or state.attributes.get("restored"):
            continue
        if entry.platform == "mobile_app" or entry.hidden_by:
            continue
        # A button or update that has never been used proves nothing either way.
        if state.domain in ("button", "event", "update", "scene", "automation", "script"):
            continue
        if entry.device_id:
            by_device.setdefault(entry.device_id, []).append((entry, state))
        elif state.state == "unavailable" and not entry.entity_category:
            out.append(
                {
                    "name": state.name,
                    "area": place(entry.area_id),
                    "since": state.last_changed.isoformat(),
                }
            )
    for device_id, items in by_device.items():
        if any(state.state != "unavailable" for _, state in items):
            continue
        device = devices.async_get(device_id)
        if device is None or device.disabled_by:
            continue
        out.append(
            {
                "name": device.name_by_user or device.name or items[0][1].name,
                "area": place(device.area_id or items[0][0].area_id),
                "since": max(s.last_changed for _, s in items).isoformat(),
            }
        )
    return sorted(out, key=lambda d: d["since"])


async def async_health(hass: HomeAssistant, version: str, alerts) -> dict[str, Any]:
    """Put the check-up together."""
    updates = [
        {
            "name": s.attributes.get("title") or s.name,
            "from": s.attributes.get("installed_version"),
            "to": s.attributes.get("latest_version"),
        }
        for s in hass.states.async_all("update")
        if s.state == "on"
    ]
    problems = [
        {"name": entry.title, "text": _BAD[entry.state]}
        for entry in hass.config_entries.async_entries(
            include_ignore=False, include_disabled=False
        )
        if entry.state in _BAD
    ]
    repairs = [
        issue
        for issue in ir.async_get(hass).issues.values()
        if issue.active and not issue.dismissed_version
    ]
    total = {
        entry.device_id
        for entry in er.async_get(hass).entities.values()
        if entry.device_id and not entry.disabled_by
    }
    return {
        "at": dt_util.utcnow().isoformat(),
        "home": hass.config.location_name,
        "dashboard": version,
        "core": HA_VERSION,
        "devices": len(total),
        "offline": _offline(hass)[:60],
        "batteries": low_batteries(hass, 20)[:40],
        "updates": updates[:40],
        "problems": problems[:40],
        "repairs": len(repairs),
        "backup": await _last_backup(hass),
        "alerts": {"on": alerts.enabled, "phones": len(alerts.targets())},
    }
