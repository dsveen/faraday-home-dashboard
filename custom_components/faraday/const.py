"""Constants for the Faraday Home dashboard."""

DOMAIN = "faraday"

PANEL_URL = "faraday"
PANEL_ELEMENT = "faraday-panel"
STATIC_URL = "/faraday_static"

STORAGE_KEY = "faraday.dashboard"
STORAGE_VERSION = 1
MAX_CONFIG_BYTES = 200_000
MAX_MODEL_BYTES = 80 * 1024 * 1024

CONF_HOME_NAME = "home_name"
CONF_MAKE_DEFAULT = "make_default"
CONF_THEME = "match_menus"

# Shown on every customer's dashboard. Change these here to change them for the
# whole fleet. Nobody can change them from a dashboard, not even an admin.
DEFAULT_CONFIG: dict = {
    "support": {
        "name": "Faraday",
        "phone": "(402) 704-6578",
        "url": "https://heyfaraday.com",
    },
}
