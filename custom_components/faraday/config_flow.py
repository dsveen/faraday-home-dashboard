"""Setup form for the Faraday Home dashboard."""

from __future__ import annotations

from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import CONF_HOME_NAME, CONF_MAKE_DEFAULT, CONF_THEME, DOMAIN

try:
    import probatio as vol
except ImportError:
    import voluptuous as vol


class FaradayConfigFlow(ConfigFlow, domain=DOMAIN):
    """One short form: what to call the home, and whether to open to it."""

    VERSION = 1

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask the two things the dashboard can't work out by itself."""
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")
        if user_input is not None:
            name = user_input[CONF_HOME_NAME].strip() or "Home"
            return self.async_create_entry(
                title=name, data={**user_input, CONF_HOME_NAME: name}
            )
        name = self.hass.config.location_name or "Home"
        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema(
                {
                    vol.Required(CONF_HOME_NAME, default=name): str,
                    vol.Required(CONF_MAKE_DEFAULT, default=True): bool,
                    vol.Required(CONF_THEME, default=True): bool,
                }
            ),
        )
