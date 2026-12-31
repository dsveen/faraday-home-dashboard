"""Faraday Home: a glass dashboard that builds itself from the home it is installed in."""

from __future__ import annotations

import hashlib
import inspect
import json
import logging
from pathlib import Path
from typing import Any

from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.storage import Store
from homeassistant.loader import async_get_integration

from .const import (
    CONF_HOME_NAME,
    CONF_MAKE_DEFAULT,
    CONF_THEME,
    DEFAULT_CONFIG,
    DOMAIN,
    MAX_CONFIG_BYTES,
    PANEL_ELEMENT,
    PANEL_URL,
    STATIC_URL,
    STORAGE_KEY,
    STORAGE_VERSION,
)

from .alerts import RULES, Alerts
from .health import async_health
from .models import ModelUploadView, ModelView, forget, tidy, used
from .schedule import RooflineSchedule, load_looks
from .theme import async_apply_theme, async_remove_theme
from .vacation import Vacation

try:  # Home Assistant moved from voluptuous to its drop-in replacement, probatio
    import probatio as vol
except ImportError:
    import voluptuous as vol

_LOGGER = logging.getLogger(__name__)
FRONTEND_DIR = Path(__file__).parent / "frontend"


def _fingerprint() -> str:
    """Hash the bundle, so browsers and the phone apps pick up an update right away."""
    digest = hashlib.sha1(usedforsecurity=False)
    for name in (
        "faraday-panel.js",
        "faraday-3d.js",
        "faraday-icons.js",
        "house.jpg",
        "looks.json",
    ):
        digest.update((FRONTEND_DIR / name).read_bytes())
    return digest.hexdigest()[:10]


class DashboardStore:
    """The dashboard settings for this home, shared by every screen in it."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Set up the store."""
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self.data: dict[str, Any] = {}
        self.listeners: set = set()  # react to saved settings
        self.screens: set = set()  # open dashboards
        self.vacation: Vacation | None = None

    async def async_load(self) -> None:
        """Load what was saved for this home."""
        self.data = await self._store.async_load() or {}

    async def async_save(self, data: dict[str, Any]) -> None:
        """Save, then tell every open screen."""
        self.data = data
        await self._store.async_save(data)
        for listener in list(self.listeners):
            listener()
        self.push()

    @callback
    def push(self) -> None:
        """Send everything to every open screen."""
        for screen in list(self.screens):
            screen()

    async def async_remove(self) -> None:
        """Forget the settings."""
        await self._store.async_remove()

    def merged(self) -> dict[str, Any]:
        """Return the saved settings on top of the Faraday defaults."""
        merged = {**DEFAULT_CONFIG, **self.data}
        merged["support"] = dict(DEFAULT_CONFIG["support"])  # never from a home
        if self.vacation:
            merged["vacation"] = self.vacation.status()
        return merged


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up the dashboard."""
    domain_data = hass.data.setdefault(DOMAIN, {})

    store = DashboardStore(hass)
    await store.async_load()
    if not store.data.get("name") and entry.data.get(CONF_HOME_NAME):
        store.data["name"] = entry.data[CONF_HOME_NAME]
    # Only the first time: after that the dashboard's own switch decides.
    if "theme" not in store.data and CONF_THEME in entry.data:
        store.data["theme"] = bool(entry.data[CONF_THEME])
    domain_data["store"] = store

    # Static paths and websocket commands can't be unregistered, so add them once.
    if not domain_data.get("registered"):
        await hass.http.async_register_static_paths(
            [StaticPathConfig(STATIC_URL, str(FRONTEND_DIR), True)]
        )
        for command in (ws_get, ws_save, ws_subscribe, ws_alerts, ws_test, ws_health, ws_vacation):
            websocket_api.async_register_command(hass, command)
        hass.http.register_view(ModelUploadView())
        hass.http.register_view(ModelView())
        domain_data["registered"] = True

    version = await hass.async_add_executor_job(_fingerprint)
    icons_url = f"{STATIC_URL}/faraday-icons.js?v={version}"
    domain_data["icons_url"] = icons_url
    frontend.add_extra_js_url(hass, icons_url)

    kwargs: dict[str, Any] = {}
    # Lets the dashboard run edge to edge behind the status bar (Home Assistant 2026+).
    if "handle_safe_area" in inspect.signature(
        panel_custom.async_register_panel
    ).parameters:
        kwargs["handle_safe_area"] = True

    frontend.async_remove_panel(hass, PANEL_URL, warn_if_unknown=False)
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL,
        webcomponent_name=PANEL_ELEMENT,
        sidebar_title=store.data.get("name") or "Home",
        sidebar_icon="faraday:mark",
        module_url=f"{STATIC_URL}/faraday-panel.js?v={version}",
        embed_iframe=False,
        trust_external=False,
        config={
            "version": str((await async_get_integration(hass, DOMAIN)).version),
            "assets": STATIC_URL,
            "v": version,
            "safe_area": bool(kwargs),
        },
        require_admin=False,
        **kwargs,
    )

    # Unload runs these newest first, so the theme goes once nothing can put it back.
    entry.async_on_unload(lambda: async_remove_theme(hass))
    looks = await hass.async_add_executor_job(load_looks)
    schedule = RooflineSchedule(hass, store, looks)
    schedule.async_start()
    entry.async_on_unload(schedule.async_stop)

    alerts = Alerts(hass, store)
    await alerts.async_load()
    alerts.async_start()
    entry.async_on_unload(alerts.async_stop)
    domain_data["alerts"] = alerts

    vacation = Vacation(hass, store, alerts)
    await vacation.async_load()
    alerts.vacation = vacation
    store.vacation = vacation
    vacation.async_start()
    entry.async_on_unload(vacation.async_stop)

    @callback
    def apply_settings(*_: Any) -> None:
        async_apply_theme(hass, bool(store.data.get("theme")), store.data.get("color"))

    @callback
    def settings_saved() -> None:
        apply_settings()
        schedule.async_start()

    apply_settings()
    store.listeners.add(settings_saved)
    entry.async_on_unload(lambda: store.listeners.discard(settings_saved))
    # Reloading themes from YAML drops ours, so put it back.
    entry.async_on_unload(hass.bus.async_listen("themes_updated", apply_settings))

    if entry.data.get(CONF_MAKE_DEFAULT) and not store.data.get("default_applied"):
        if await _async_set_default_panel(hass, PANEL_URL):
            store.data["default_applied"] = True
            await store.async_save(store.data)

    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Take the dashboard out of the sidebar."""
    frontend.async_remove_panel(hass, PANEL_URL, warn_if_unknown=False)
    if url := hass.data[DOMAIN].pop("icons_url", None):
        frontend.remove_extra_js_url(hass, url)
    return True


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Clean up when the integration is deleted."""
    await _async_set_default_panel(hass, None, only_if=PANEL_URL)
    store: DashboardStore = hass.data.get(DOMAIN, {}).get("store") or DashboardStore(
        hass
    )
    await store.async_remove()
    await hass.async_add_executor_job(forget, hass)
    alerts = Alerts(hass, store)
    await alerts.async_forget()
    await Vacation(hass, store, alerts).async_forget()


async def _async_set_default_panel(
    hass: HomeAssistant, panel: str | None, only_if: str | None = None
) -> bool:
    """Make a panel the one Home Assistant opens to, for everyone (2025.12 or newer)."""
    try:
        from homeassistant.components.frontend.storage import (  # noqa: PLC0415
            async_system_store,
        )

        system = await async_system_store(hass)
        core = dict(system.data.get("core") or {})
        if only_if is not None and core.get("default_panel") != only_if:
            return False
        if panel is None:
            core.pop("default_panel", None)
        else:
            core["default_panel"] = panel
        await system.async_set_item("core", core)
    except Exception:  # noqa: BLE001 - a nicety must never stop the dashboard loading
        _LOGGER.warning(
            "Could not change the default dashboard; set it in Settings > Dashboards"
        )
        return False
    return True


def _store(hass: HomeAssistant) -> DashboardStore:
    return hass.data[DOMAIN]["store"]


@websocket_api.websocket_command({vol.Required("type"): "faraday/get"})
@callback
def ws_get(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Return the settings for this home."""
    connection.send_result(msg["id"], _store(hass).merged())


@websocket_api.websocket_command(
    {vol.Required("type"): "faraday/save", vol.Required("config"): dict}
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_save(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Save the settings for this home."""
    if len(json.dumps(msg["config"], default=str)) > MAX_CONFIG_BYTES:
        connection.send_error(msg["id"], "too_large", "Dashboard settings are too large")
        return
    store = _store(hass)
    config = dict(msg["config"])
    config.pop("vacation", None)  # kept by the hub, never by a screen
    config.pop("support", None)  # Faraday's own contact, the same in every home
    config["default_applied"] = store.data.get("default_applied", False)
    await store.async_save(config)
    connection.send_result(msg["id"], store.merged())
    await hass.async_add_executor_job(tidy, hass, used(config))


@websocket_api.websocket_command({vol.Required("type"): "faraday/subscribe"})
@callback
def ws_subscribe(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Send the settings now and again on every change."""
    store = _store(hass)

    @callback
    def push() -> None:
        connection.send_message(
            websocket_api.event_message(msg["id"], _store(hass).merged())
        )

    store.screens.add(push)
    connection.subscriptions[msg["id"]] = lambda: store.screens.discard(push)
    connection.send_result(msg["id"])
    push()


@websocket_api.websocket_command({vol.Required("type"): "faraday/alerts"})
@websocket_api.require_admin
@callback
def ws_alerts(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Return the phones that can get alerts, and what was sent lately."""
    alerts: Alerts = hass.data[DOMAIN]["alerts"]
    connection.send_result(
        msg["id"],
        {"phones": alerts.phones(), "recent": alerts.recent, "rules": RULES},
    )


@websocket_api.websocket_command({vol.Required("type"): "faraday/alerts/test"})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_test(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Send a test alert to the chosen phones."""
    connection.send_result(msg["id"], await hass.data[DOMAIN]["alerts"].async_test())


@websocket_api.websocket_command({vol.Required("type"): "faraday/health"})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_health(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Return the check-up."""
    version = str((await async_get_integration(hass, DOMAIN)).version)
    connection.send_result(
        msg["id"], await async_health(hass, version, hass.data[DOMAIN]["alerts"])
    )


# Not only for admins: whoever gets home first has to be able to turn it off.
@websocket_api.websocket_command(
    {vol.Required("type"): "faraday/vacation", vol.Required("set"): dict}
)
@websocket_api.async_response
async def ws_vacation(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Start, change or end vacation mode."""
    vacation = _store(hass).vacation
    await vacation.async_set(msg["set"])
    connection.send_result(msg["id"], vacation.status())
