// Registers the Faraday mark, so the sidebar can use the icon "faraday:mark".
window.customIcons = window.customIcons || {};
window.customIcons.faraday = {
  getIcon: async () => ({
    viewBox: "-18 -72 276 276",
    path: "M0 131.25L35 53C49 21 74 0 110 0H240L214 28H113C84 28 66 42 62 68C72 56 86 50.5 106 50.5H194L168 78.5H104C79 78.5 64 87 55 107L44 131.25Z",
  }),
  getIconList: async () => [{ name: "mark", keywords: ["faraday", "home"] }],
};

// Home Assistant skips the theme when it arrives before the home's settings, and
// doesn't try again, which leaves white menus until a refresh. Apply it once both are in.
(function applyLate(tries) {
  const app = document.querySelector("home-assistant"), hass = app && app.hass;
  if (hass && hass.config && hass.themes) {
    if (!hass.themes.theme && hass.themes.default_theme === "Faraday" && typeof app._applyTheme === "function")
      app._applyTheme(matchMedia("(prefers-color-scheme: dark)").matches);
    return;
  }
  if (tries) setTimeout(applyLate, 500, tries - 1);
})(120);
