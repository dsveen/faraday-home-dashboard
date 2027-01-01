# Faraday Home

The Faraday dashboard for Home Assistant. It builds itself from the rooms and devices already in a home, so there is nothing to lay out by hand.

![The home screen at dusk, with the house and its roofline lights behind the controls](docs/images/home.jpg)

## Screenshots

Taken with a sample home. The picture of the house can be replaced with a photo of the customer's own, and its roofline follows the real lights.

**Roofline lights, with holiday looks and a nightly schedule**

![The Lights page with the roofline set to Christmas red and green](docs/images/lights.jpg)

**The 3D home, with live devices in every room**

| Whole home | Inside a room |
| --- | --- |
| ![Every room in 3D, glowing where the lights are on](docs/images/3d.jpg) | ![The living room in 3D with its devices in place](docs/images/3d-room.jpg) |

**Search for music and play it on any speaker**

![Search results for songs, albums and playlists, with a choice of speakers](docs/images/music.jpg)

Search uses [Music Assistant](https://www.home-assistant.io/integrations/music_assistant/), which is free. The [install guide](INSTALL.md#music-search-optional) shows how to add it.

**Everyone's calendars in one place**

![A week laid out by the hour, with every event at its time](docs/images/calendar-week.jpg)

There are month, week, day and list views. Tap any date to see that day's events.

![A month with family, school and work events](docs/images/calendar.jpg)

Google, Apple, Outlook and other calendars connect through Home Assistant. The [install guide](INSTALL.md#calendars-optional) shows how.

**Automations, written the way you'd say them**

![A new automation: when motion is seen and it's dark, turn on the entry lights](docs/images/automation.jpg)

| Security | Energy |
| --- | --- |
| ![Alarm, locks, cameras and sensors](docs/images/security.jpg) | ![Energy use by the hour, with solar](docs/images/energy.jpg) |

**On a phone**

<p>
  <img src="docs/images/phone-home.jpg" alt="Home screen on a phone" width="19%">
  <img src="docs/images/phone-room.jpg" alt="A room, with lights, climate and shades" width="19%">
  <img src="docs/images/phone-climate.jpg" alt="Thermostat dials" width="19%">
  <img src="docs/images/phone-alerts.jpg" alt="Phone alert settings" width="19%">
  <img src="docs/images/phone-vacation.jpg" alt="Vacation mode" width="19%">
  <img src="docs/images/phone-3d.jpg" alt="The 3D home" width="19%">
  <img src="docs/images/phone-automation.jpg" alt="An automation" width="19%">
</p>

Tested on Home Assistant 2026.12.3 (version 1.0.0 also on 2026.2.3).

## Install in a customer's home

With a picture of every step:

- **[Brand-new hub](INSTALL.md):** from still in its box to a finished dashboard
- **[Home Assistant is already running](INSTALL-EXISTING.md):** add Faraday beside what's there, try it, then switch

The short version:

**From the link (best, because updates then show up by themselves)**

1. In Home Assistant 2026.11 or newer, go to Settings, then Marketplace, and choose Add from link.
2. Paste `https://github.com/dsveen/faraday-home-dashboard`. Connect a GitHub account if asked. If it asks for a type, choose Integration.
3. Open Faraday Home and install it, then restart Home Assistant.
4. Go to Settings, then Devices & services, then Add integration, and pick **Faraday Home**.

New versions show up under Settings, Updates. Install the update, restart, then refresh the browser.

**Or copy the folder**

1. Copy `custom_components/faraday` into the `config/custom_components/` folder on the customer's hub. The Samba share or Studio Code Server app both work. Create `custom_components` if it isn't there.
2. Restart Home Assistant.
3. Go to Settings, then Devices & services, then Add integration, and pick **Faraday Home**.
4. Enter the name of the home and leave "Open to this dashboard for everyone" on.

## Before you leave the house

- **Rooms.** Put every device in an area. Areas become rooms, and floors group them.
- **Names.** "Kitchen Pendants" reads as "Pendants" inside the kitchen. Avoid names like "Switch 4".
- **Order.** An admin can tap Edit in any room, or beside Favorites, and drag. Rooms and scenes are ordered in Settings. Anything not arranged is sorted by name.
- **Roofline lights.** Found automatically when the name has "roofline", "eaves" or "permanent" in it. Otherwise pick them in the dashboard under Settings, Roofline lights.
- **Roofline schedule.** Lights, Every night. Comes on at sunset or a set time, goes off at a set time or sunrise, and can change with the holidays. It runs on the hub.
- **Scenes.** Good Morning, Welcome Home, Away, Movie Night, Dinner and Good Night get their own icons and order.
- **Home photo.** Settings, Home photo, Add photo. Take it from across the street so the whole roofline shows. Drag to position it, then open Roofline and tap along each roof edge. The traced edges glow in the color the real lights are set to. If you already have the same shot with the lights on, choose Use it instead of tracing. Only an admin login can change it, and every screen in the home updates at once.
- **Cameras that never go blank.** While a camera connects, or when it doesn't answer, its last picture stays up with a small tag in the corner, "Connecting" or "Offline, 5 min ago". A live feed that freezes is noticed and tagged too. The pictures are kept on that screen only, for up to a week.
- **Photo frame.** A slideshow on the home screen, full screen, and as a screensaver with the clock on any wall screen. Add photos from a phone or computer, use a folder in Home Assistant's media folder, or open an album from Apple iCloud or Immich. Google Photos and Amazon Photos don't let Home Assistant open a person's albums.

  ![Photo frame](docs/images/photo-frame.jpg)

- **People in each room.** Add a presence sensor to a room and its card, its page and the 3D home say "Person here". With a sensor that counts people, they say how many, and the 3D room shows a figure for each one. Counts that are really body parts ("mmWave Target Count") are ignored. A starter automation makes a room's lights follow people. Turn it all off with "Show who's in each room" in Settings.
- **Color.** Settings, Color. Green is the default. Pick blue, black, gold, burgundy, purple, teal or gray, or press "Your color" for anything else; it is toned so the text stays readable. An admin's choice changes every screen in the home, and Home Assistant's own menus when the Faraday look is on. "Only on this screen" gives one tablet or phone its own color. People without admin rights can only change the screen they are on. To add a color for every customer, add a line to `THEMES` in `dev/src/themes.js`.

  ![The eight colors](docs/images/colors.jpg)

- **Phone alerts.** Off until an admin turns them on in Settings, Phone alerts. Each phone needs the Home Assistant app, signed in, with notifications allowed. Use "Send a test" and look at every phone: Home Assistant can't tell whether a phone really received a message.
- **Home health.** Settings, Home health lists offline devices, low batteries, failing integrations, updates and the last backup. "Copy report" puts it all on the clipboard for your job notes.
- **3D home.** The 3D page starts with a layout made from the home's areas. Admins press Set up (or Edit) to draw the real rooms, or upload a `.glb` model of the home, up to 80 MB. Drag devices to where they really are, hide clutter, and save the opening view. Set it up on a computer or tablet. Family members can look and use it, not change it. The model is stored on the hub in `config/faraday`, so Home Assistant backups include it.
- **Automations.** Settings, Automations (under More on a phone). Admins can create, edit, copy, try and delete them. They are Home Assistant's own automations, saved in `automations.yaml`, so they show in Home Assistant's editor too and keep running if the dashboard is removed. Steps the form doesn't cover are kept as they are and can be edited as YAML. Automations written in another file on the hub open as view only. Family members can turn automations on and off.
- **Vacation mode.** Settings, Vacation mode. It starts a few minutes after the last person leaves, moves lights around the house in the evening, sets the thermostats back, and sends a phone alert when a door opens. Anyone with a login can turn it on or off. It relies on phone alerts, and on each phone sharing its location so the hub knows who is home. If a thermostat runs its own schedule, pause that schedule in its app.
- **Wall screens.** On each tablet turn on "Hide the Home Assistant sidebar" and "Keep the screen on", and pick a clock delay. These are remembered per screen. "Keep the screen on" only works over https; otherwise use the tablet's own setting.
- **Users.** Give each family member their own non-admin login. They can use everything but can't change the setup.

## Holiday looks

What the lights can show depends on the controller. For each look the dashboard uses the first of these that exists:

1. A scene or script named for it, such as "Christmas roofline".
2. An effect with a matching name in the light's own effect list (common on WLED).
3. Several roofline zones: the colors alternate from zone to zone.
4. One single-color light: the look's main color.

To get true multicolor patterns from a controller that has no matching effect, save the pattern in the maker's app and make a scene that turns it on.

## Change it for every customer

- Phone number and website: `custom_components/faraday/const.py`
- Design and behavior: `dev/src`, then `cd dev && npm install && npm run build`. The build also makes a preview with sample devices in `dev/preview/out`.
- This repository is public: never add customer names, addresses, photos or floor plans.

## Send out a new version

Homes that installed from the link are only offered published releases. Saving changes to the main branch doesn't reach them.

1. Raise `version` in `manifest.json`, for example to `1.8.0`, and save it to main.
2. On GitHub, open **Releases** and select **Draft a new release**. Create the tag `v1.8.0`, matching `version`, on the main branch.
3. Write what changed in plain words. Customers can read it in Home Assistant before they update.
4. To try it on your own hub first, tick **Set as a pre-release** and publish. Only hubs set to get pre-releases are offered it. On your hub, open Faraday Home in the Marketplace and choose **Include pre-releases** from the menu.
5. When it's good, edit the release, untick **Set as a pre-release** and save. Every home is then offered it.

Never change or reuse a version that is already published. Fix the problem and publish the next number, such as `v1.8.1`.

Someone selects Update at each home, so customers can be on different versions. To see a home's version, open **Settings > Home health** on its dashboard.

**Going back:** restore the backup made before the update. That's the safest way. You can also choose **Install another version** from the Faraday Home menu in the Marketplace, then restart.

## Good to know

- Holiday dates and colors live in `dev/src/looks.json`. The hub and the dashboard both read that one file.
- Phone alerts are extra. They need power, internet and a working hub, and don't replace smoke, gas or carbon monoxide alarms.
- The lock, garage and water buttons on an alert need the phone to reach the hub, so away from home they need remote access (Home Assistant Cloud or similar).
- Vacation mode only puts back what it changed. A light or thermostat someone else changed since is left alone. It is not an alarm system.
- The Faraday theme covers Home Assistant's own screens. Anyone can still pick another theme in their profile.
- Everything runs on the hub. Fonts, icons and pictures are included, and nothing is loaded from the internet.
- Full lens-style glass needs a Chromium browser (Android tablets, Chrome, Edge). iPhone, iPad and Safari get the same design with blurred glass.
- Slow tablets step down to simpler glass on their own. It can also be set per screen.
- Unlocking, opening the garage and shutting off water need a press and hold.
- Removing the integration also removes its settings and gives Home Assistant its normal start page back.

## Credits

Lit (BSD-3-Clause), three.js (MIT), meshoptimizer (MIT), Draco decoder (Apache-2.0), js-yaml (MIT), Phosphor Icons (MIT), Inter and Gelasio (SIL Open Font License). Full texts are in [THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt).
