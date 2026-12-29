# Add Faraday to a home that already runs Home Assistant

The Faraday dashboard goes in **beside** what's already there, so the family can try it before anything changes for them.

The orange circles show what to select, in order. Setting up a brand-new hub instead? Use the [full install guide](INSTALL.md).

| Stays exactly as it is | What gets added |
| --- | --- |
| Devices, automations, scenes and scripts | One new item in the menu, with the home's name |
| Existing dashboards and family logins | The dashboard's own settings |

The steps: [check](#1-check-what-they-have) · [back up](#2-back-up) · [update](#3-update-if-needed) · [tidy the rooms](#4-tidy-the-rooms) · [install](#5-put-the-files-on-the-hub) · [try it](#8-try-it-beside-the-old-dashboard) · [switch everyone](#10-switch-everyone-over) · [undo](#undo-it)

---

## Before you touch anything

### 1. Check what they have

Have the customer sign in with an **administrator** login. Open **Settings > About** and write down the installation method and the Core version.

![The About page with the Core version marked](docs/install/ready-3-version.jpg)

| Installation method | What it means for you |
| --- | --- |
| Home Assistant OS | Every step here works. |
| Container or Core | There is no Apps page. Copy the files into the `config` folder on the computer that runs Home Assistant instead (step 5). |

Next, open **Settings > System > Repairs**. Show the customer any problems already listed, so nobody wonders later whether the dashboard caused them.

### 2. Back up

Don't skip this. Go to **Settings > System > Backups** and select **Backup now**.

![The Backups page with Backup now marked](docs/install/ex-2-backup-now.jpg)

What you see next depends on whether backups were ever set up.

**Already set up:** choose **Manual backup** and follow the steps.

![The Backup now window with Manual backup marked](docs/install/ex-3c-manual.jpg)

**Never set up:** Home Assistant sets them up first. Download the emergency kit for the customer, then choose **Recommended**. That makes a full backup right away, and a new one every day.

| Save the emergency kit | Choose Recommended |
| --- | --- |
| ![The encryption key window with Download and Next marked](docs/install/ex-3-kit.jpg) | ![Automatic backups with Recommended marked](docs/install/ex-3b-auto.jpg) |

**Then download a copy.** Select **Show all backups**, open the three dots beside the new one, and select **Download**. Keep it off the hub, together with the emergency kit. A backup can't be opened without the key in that kit.

![The list of backups with the three dots marked](docs/install/ex-4-download.jpg)

### 3. Update, if needed

If Core is older than **2026.12.2**, update it. That version includes a critical security fix.

1. Read "Backward-incompatible changes" in the release notes, and look for anything this home uses.
2. In **Settings**, select the Home Assistant Core update, turn on its backup option and select **Update**.
3. Check that lights, locks and automations still work **before** you go on. If something broke, you'll know it was the update.

### 4. Tidy the rooms

The dashboard builds its rooms from **Settings > Areas, labels & zones**. In an older setup, some devices often have no room.

![Settings with Areas, labels and zones marked](docs/install/ready-2a-settings-areas.jpg)

- Put every device in a room.
- Fix unclear names such as "Switch 4".

> **Careful:** Change a device's **name**, not its **entity ID**. Existing automations and dashboards may use the ID, and changing it can break them.

---

## Install it

### 5. Put the files on the hub

On this project's GitHub page, select **Code**, then **Download ZIP**, and unzip it.

![The GitHub page with Code and Download ZIP marked](docs/install/get-1-download.jpg)

Open the hub's `config` folder. If the home already uses Samba share or a file editor, use that. If not, install **Samba share** under **Settings > Apps**, set a username and password, start it, then connect:

- Windows: type `\\homeassistant` in the File Explorer address bar.
- Mac: in Finder, choose **Go > Connect to Server** and enter `smb://homeassistant.local`.

Copy the `faraday` folder into `config/custom_components`.

![The faraday folder copied into config, custom_components on the hub](docs/install/draw-2-copy.jpg)

> **Careful:** `custom_components` may already hold other folders. **Add** `faraday` beside them. Don't replace the whole `custom_components` folder, or you'll remove the others.

<details>
<summary><b>Or use Add from link</b> (best: updates show up by themselves)</summary>

<br>

Go to **Settings > Marketplace**, select **Add from link** at the top right, and paste `https://github.com/dsveen/faraday-home-dashboard`. Connect a GitHub account when asked, then open **Faraday Home** and install it.

![Add from a GitHub link, with the address box and Add marked](docs/install/link-2-paste.jpg)

</details>

### 6. Restart Home Assistant

Tell the family first: automations pause while it restarts. Go to **Settings > System** and select the power icon.

| Select the power icon | Select Restart Home Assistant |
| --- | --- |
| ![The System page with the power icon marked](docs/install/restart-1-power.jpg) | ![The restart window with Restart Home Assistant marked](docs/install/restart-2-menu.jpg) |

When it's back, refresh the browser.

### 7. Turn it on, with both options off

Go to **Settings > Devices & services**, select **Add integration**, type `faraday` and select **Faraday Home**.

![The search window with faraday typed and Faraday Home marked](docs/install/add-2-search.jpg)

Name the home, then **clear both boxes**. This is the step that keeps everything else as it was.

![Setup with both options cleared and Submit marked](docs/install/ex-5-form.jpg)

---

## Try it, then switch

### 8. Try it beside the old dashboard

Refresh the page. Everyone still lands on their usual dashboard (1), and the new one is in the menu under the home's name (2).

![The menu with the existing dashboard and the new Faraday dashboard marked](docs/install/ex-6-beside.jpg)

### 9. Make it theirs

Add the house photo, trace the roofline and turn on phone alerts. The [full guide](INSTALL.md#part-4-make-it-theirs) shows each with pictures.

If the home already has automations for leaks, doors or the garage, choose which one sends the alerts. Otherwise people get two for the same thing. The same goes for automations that already run the roofline lights: use either those or the dashboard's schedule.

**Set up the 3D home.** Open **3D** and select **Set up** to draw the rooms or upload a model. [Pictures are in the full guide](INSTALL.md#14-set-up-the-3d-home).

**Look over their automations.** The dashboard's **Automations** page shows the ones they already have, and you can edit them there. Editing one updates it to Home Assistant's current wording but doesn't change what it does.

**Put devices in the order the family likes.** Open a room and select **Edit**. Hold a device, drag it into place, then select **Done**.

| Select Edit | Hold and drag |
| --- | --- |
| ![A room with Edit marked](docs/install/ex-8-edit.jpg) | ![A light being dragged to a new place](docs/install/ex-9-drag.jpg) |

### 10. Switch everyone over

Once the family is happy with it, open the dashboard's own **Settings** (under **More** on a phone) and turn on **Open to this dashboard** in the **For everyone** section. The switch below it gives Home Assistant's own menus the Faraday look.

![The dashboard's Settings with Open to this dashboard marked](docs/install/ex-7-everyone.jpg)

Their old dashboards stay in the menu. Someone who picked their own default dashboard in their profile may need to change it there.

---

## Before you leave

- [ ] Their old dashboard still opens
- [ ] One of their existing automations still runs
- [ ] Lights, locks, garage and thermostat work from the new dashboard
- [ ] **Home health** shows nothing new
- [ ] A test alert arrived on every phone, if alerts are on
- [ ] The customer has the downloaded backup and the emergency kit

## Undo it

Just want the old start page back? Turn off **Open to this dashboard** (step 10).

To remove it completely:

1. Go to **Settings > Devices & services > Faraday Home**, open the three dots and select **Delete**.
2. Delete the `faraday` folder from `config/custom_components`, or uninstall it in the Marketplace if you used the link.
3. Restart Home Assistant.

![Faraday Home with the three dots and Delete marked](docs/install/ex-10-delete.jpg)

> Home Assistant warns that "devices and entities will be permanently deleted". It says this for every integration. Faraday doesn't add any devices, so the home's own stay. Only the dashboard's settings are removed.

## If something isn't right

| What you see | What to do |
| --- | --- |
| Faraday Home isn't in the search | Check that `config/custom_components/faraday/manifest.json` exists, with no extra folder in between. Restart, then refresh the browser. |
| A device is missing | Give it a room, and check that it isn't under Hidden devices. |
| Too many devices show up | In the dashboard's Settings, open **Hidden devices** and hide what the family doesn't use. |
| People get two alerts for the same thing | An older automation is sending one too. Turn off either that automation or the alert under **Phone alerts**. |
| Home Assistant's colors changed | Turn off **Faraday look for Home Assistant** in the dashboard's Settings. Their own theme comes back. |

---

*Pictures were taken on Home Assistant 2026.12.3 with sample devices. Older versions may look a little different. The folder picture is a drawing.*
