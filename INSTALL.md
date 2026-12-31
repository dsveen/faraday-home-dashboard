# Install guide

From a hub still in its box to a finished Faraday dashboard. No code.

The orange circles show what to select, in order.

| | Part | Skip it if |
| --- | --- | --- |
| 1 | [Set up the hub](#part-1-set-up-the-hub) | Home Assistant is already running. Use the [guide for existing homes](INSTALL-EXISTING.md) instead. |
| 2 | [Get the home ready](#part-2-get-the-home-ready) | |
| 3 | [Install the dashboard](#part-3-install-the-dashboard) | |
| 4 | [Make it theirs](#part-4-make-it-theirs) | |

**Bring:** the hub with its power supply, a network cable, a laptop, and a photo of the front of the house.

---

## Part 1: Set up the hub

### 1. Plug it in

Connect the network cable first, then the power. On a laptop on the same network, open `http://homeassistant.local`. If that doesn't load, try `http://homeassistant.local:8123`.

![The hub connected to the router with a network cable, then to power, with a laptop open to homeassistant.local](docs/install/draw-1-plug-in.jpg)

The page says **Preparing Home Assistant** while the hub gets ready. This can take 20 minutes or more.

### 2. Create the smart home

![The Welcome page with Create my smart home marked](docs/install/setup-1-welcome.jpg)

### 3. Create the owner account

Let the customer choose the name, username and password. This account owns the system, so make sure they write the password down.

![The Create user page, with the four boxes and Create account marked](docs/install/setup-2-account.jpg)

### 4. Answer the last few questions

| Enter the home's address, then select **Next** | Check the country |
| --- | --- |
| ![Home location with the address box marked](docs/install/setup-3-location.jpg) | ![Country with Next marked](docs/install/setup-4-country.jpg) |

| Choose what to share, if anything | Finish |
| --- | --- |
| ![Sharing choices with Next marked](docs/install/setup-5-sharing.jpg) | ![All set, with Finish marked](docs/install/setup-6-finish.jpg) |

The address matters: the dashboard uses it for sunrise, sunset and the weather.

---

## Part 2: Get the home ready

Everything in this part starts from **Settings**, at the bottom of the menu.

![The Home Assistant menu with Settings marked](docs/install/ready-1-settings.jpg)

### 5. Back up first

Go to **Settings > System > Backups**.

- **New hub:** select **Set up backups** and give the customer the emergency kit file. A backup can't be opened without the key inside it.
- **Home Assistant was already running:** select **Backup now**, make a manual backup, then download it together with the emergency kit.

![The Backups page with Set up backups marked](docs/install/ready-4-backup.jpg)

### 6. Update Home Assistant

Install any update shown in **Settings**. Then open **Settings > About** and check that **Core** says **2026.12.2 or later**, which includes a critical security fix.

![The About page with the Core version marked](docs/install/ready-3-version.jpg)

### 7. Create the rooms

Open **Areas, labels & zones**, then select **Add** for each room. The dashboard builds its rooms from this list.

| Open Areas, labels & zones | Add each room |
| --- | --- |
| ![Settings with Areas, labels and zones marked](docs/install/ready-2a-settings-areas.jpg) | ![The Areas page with Add marked](docs/install/ready-5-rooms.jpg) |

### 8. Add the devices

Open **Settings > Devices & services**, add the home's lights, locks, thermostats and cameras, and put every device in a room.

![Settings with Devices and services marked](docs/install/ready-2d-settings-devices.jpg)

> **Tip:** Use clear names. "Kitchen Pendants" works well. "Switch 4" doesn't.

---

## Part 3: Install the dashboard

### 9. Put the files on the hub

Pick one way.

<details open>
<summary><b>Way A: Copy the folder</b> (no GitHub account needed)</summary>

<br>

**Download it.** On this project's GitHub page, select **Code**, then **Download ZIP**, and unzip it.

![The GitHub page with Code and Download ZIP marked](docs/install/get-1-download.jpg)

**Open the hub's files.** In Home Assistant, go to **Settings > Apps**, choose **Install app** and install **Samba share**. On its **Configuration** tab set a username and password, then select **Start** on the **Info** tab.

![Settings with Apps marked](docs/install/ready-2b-settings-apps.jpg)

**Connect from the laptop.**

- Windows: type `\\homeassistant` in the File Explorer address bar.
- Mac: in Finder, choose **Go > Connect to Server** and enter `smb://homeassistant.local`.

**Copy the `faraday` folder** into `config/custom_components`.

![The faraday folder copied from the unzipped download into config, custom_components on the hub](docs/install/draw-2-copy.jpg)

Stop the Samba share app when you're done.

</details>

<details>
<summary><b>Way B: Add from link</b> (best: updates show up by themselves)</summary>

<br>

This way, new releases show up in the home as updates.

**Open the Marketplace** and accept the first-time notice.

| Settings > Marketplace | Accept the notice |
| --- | --- |
| ![Settings with Marketplace marked](docs/install/ready-2c-settings-marketplace.jpg) | ![The Marketplace notice with the checkbox and Continue marked](docs/install/link-1-agree.jpg) |

**Select Add from link** at the top right, paste this address and select **Add**:

```
https://github.com/dsveen/faraday-home-dashboard
```

![Add from a GitHub link, with the address box and Add marked](docs/install/link-2-paste.jpg)

Connect a GitHub account when asked. If it asks for a type, choose **Integration**. Then open **Faraday Home** and install it.

</details>

### 10. Restart Home Assistant

Go to **Settings > System** and select the power icon at the top right.

| Select the power icon | Select Restart Home Assistant |
| --- | --- |
| ![The System page with the power icon marked](docs/install/restart-1-power.jpg) | ![The restart window with Restart Home Assistant marked](docs/install/restart-2-menu.jpg) |

When it's back, refresh the browser.

### 11. Turn the dashboard on

Go to **Settings > Devices & services** and select **Add integration**.

![Devices and services with Add integration marked](docs/install/add-1-button.jpg)

Type `faraday` and select **Faraday Home**.

![The search window with faraday typed and Faraday Home marked](docs/install/add-2-search.jpg)

Name the home, choose the two options, and select **Submit**.

![Set up the Faraday dashboard, with the name, the two options and Submit marked](docs/install/add-3-form.jpg)

- **Open to this dashboard for everyone:** leave it on for a new hub. Turn it off if the family wants to try it beside their current dashboard first.
- **Give Home Assistant's own menus the Faraday look:** a matter of taste. It can be changed later.

### 12. Open it

Refresh the page. The home's name is now in the menu.

![The finished dashboard, with the home's name marked in the menu](docs/install/done-1-home.jpg)

---

## Part 4: Make it theirs

Open the dashboard's own **Settings** page. On a phone or small window it's under **More**.

### 13. Add a photo of the house

![The dashboard's Settings page with Add photo marked](docs/install/mine-1-photo-button.jpg)

**Position it.** Drag the photo until the house sits well on both a phone and a wall screen, then say when it was taken.

![The photo editor with the previews and the time of day marked](docs/install/mine-2-position.jpg)

**Trace the roofline.** Open **Roofline** and tap along each roof edge. Select **New edge** to start the next one, then **Save**.

![A house photo with its roof edges traced](docs/install/mine-3-roofline.jpg)

The house is now on their dashboard, and the traced edges glow in the color of the real lights when it gets dark.

![The Lights page showing the customer's own house](docs/install/mine-4-result.jpg)

**Put devices in the order they like.** Open a room, select **Edit**, hold and drag, then select **Done**.

| Select Edit | Hold and drag |
| --- | --- |
| ![A room with Edit marked](docs/install/ex-8-edit.jpg) | ![A light being dragged to a new place](docs/install/ex-9-drag.jpg) |

### 14. Set up the 3D home

Open **3D** and select **Set up**. Do this on a computer or tablet, where there's room to work. There are two ways to do it.

**Draw the rooms.** The dashboard starts with a layout made from the home's areas. Drag each room into place and pull its corner to size it. For a faster match, choose **Add a picture** under **Trace a floor plan** and draw over the real plan.

![The room editor with the kitchen selected](docs/install/mine-7-3d-rooms.jpg)

**Or upload a model.** Choose **Upload a model** and pick a `.glb` file, up to 80 MB. It finds the floors by itself. Then select **Mark the rooms** and tap each room when it asks.

Next, open **Devices**, choose a room, and drag each device to where it really is. Switch off anything that's clutter. Under **Look** you can save the opening view. Then select **Save**.

![Devices being placed in the living room](docs/install/mine-8-3d-devices.jpg)

### 15. Add a few automations

Open **Settings > Automations** (under **More** on a phone). **Ideas for this home** lists ones that fit the devices they have. Open one, check it, and select **Save**. Use **New** to start from nothing.

### 16. Turn on phone alerts

On each phone, install the **Home Assistant** app, sign in and allow notifications. Then open **Phone alerts**, turn it on, and use **Send a test**. Look at every phone, because Home Assistant can't tell whether one really received it.

![The Phone alerts page with the main switch marked](docs/install/mine-5-alerts.jpg)

> These alerts are an extra. They need power, internet and a working hub, and don't replace smoke, gas or carbon monoxide alarms.

### 17. Give each person a login

In Home Assistant, go to **Settings > People** and select **Add person**. Turn on **Allow login**, and leave **Administrator** off for family members.

![The People page with Add person marked](docs/install/mine-6-people.jpg)

---

### Music search (optional)

To search for music from the dashboard, the home needs Music Assistant. It's free, and it connects the family's music services to their speakers.

1. In Home Assistant, go to **Settings > Devices & services > Add integration** and choose **Music Assistant**. On Home Assistant Green, keep the official app selected and submit. It can take several minutes to install.
2. Open Music Assistant. Add the family's music service, with them signing in to their own account.
3. Still in Music Assistant, add the maker of their speakers, such as Sonos or Google Cast.
4. In Home Assistant, put each new speaker in its room.
5. On the dashboard, open **Media**, select **Search for music**, choose a speaker and play a song.

Sonos speakers can be searched without Music Assistant, but only for music saved in the family's own Sonos library.

### Calendars (optional)

The Calendar page shows every calendar that is connected to Home Assistant. Open the dashboard's **Settings > Calendars** and choose one to connect. The family should sign in to their own accounts.

| Calendar | Choose | What it needs | Add events from the dashboard |
| --- | --- | --- | --- |
| Google | Google Calendar | A one-time Google key (Home Assistant shows the steps) | Yes |
| Apple | Apple Calendar | The address `https://caldav.icloud.com`, their Apple email, and an app-specific password made on Apple's website | Yes |
| Outlook, school, team, or an Apple link | Calendar link: Apple, Outlook, school or team | The sharing link. It starts with `webcal://` or ends in `.ics` | No, view only |
| None yet | A new family calendar | Nothing | Yes |

1. Connect each calendar, then open **Calendar** on the dashboard and check a day you know.
2. Under **Settings > Calendars**, turn off anything private. Anyone near a wall screen can read what's on.
3. Changes made on a phone can take a while to appear, because Home Assistant checks outside calendars every so often.

### Photo frame (optional)

A slideshow of the family's photos, on the home screen and on wall screens. Ask before you add anyone's photos: everybody who can see a screen sees them.

1. Open the dashboard's **Settings > Photo frame > Photos to show**.
2. Select **Add photos** and pick them from a phone or computer. They are copied to the hub. Or connect **Apple iCloud** or **Immich**, then come back here and open an album.
3. On each wall screen, open **Settings > This screen**, choose when the screensaver starts, then choose **Photos and clock**.

Google Photos and Amazon Photos don't let Home Assistant open a person's albums. Save those photos to a phone or computer first, then use **Add photos**.

## Before you leave

- [ ] Turn a light on and off, and dim one by dragging across its tile
- [ ] Lock the front door, then press and hold to unlock it
- [ ] Open and close the garage with someone watching the door
- [ ] Change the thermostat by one degree and see it respond
- [ ] Tap a light in the **3D** view and see the real one change
- [ ] See a test alert arrive on every phone
- [ ] Open **Home health** and clear anything it lists
- [ ] Confirm the customer has the owner password and the emergency kit

## If something isn't right

| What you see | What to do |
| --- | --- |
| Faraday Home isn't in the search | Check that `config/custom_components/faraday/manifest.json` exists, with no extra folder in between. Restart, then refresh the browser. |
| A room is missing | Put at least one device in that room. |
| A device is missing | Give it a room, and check that it isn't under Hidden devices. |
| The old version still shows after an update | Restart Home Assistant, then close and reopen the app or refresh the browser. |

## Updating

Make a backup first. The photo, favorites and other settings stay.

- **Way A:** replace the `faraday` folder with the new one, then restart.
- **Way B:** install the update from **Settings > Updates**, then restart. New versions can take up to 48 hours to appear.

If an update causes trouble, restore the backup you made first.

---

*Pictures were taken on a new Home Assistant 2026.12.3 with sample devices and a sample house. On a Home Assistant Green, About shows "Home Assistant OS" as the installation method. The plug-in and folder pictures are drawings.*
