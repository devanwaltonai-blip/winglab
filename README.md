# Winglab+

**Teach a drone to see. Then give it wings.**

Winglab+ is a free flight studio for the classroom. Students snap blocks together to plan a flight, test it in a built-in simulator, train their own image models, and then fly a real Tello drone with the very same program. It runs on the laptop, with no accounts and no internet needed.

[![Winglab+: a program waits for a sign, then turns the drone](docs/media/tour-poster.jpg)](https://devanwaltonai-blip.github.io/winglab/)

**[Watch the 80-second tour and read the teacher's guide →](https://devanwaltonai-blip.github.io/winglab/)**

## Download

| Computer | Download | Size |
|---|---|---|
| Windows 10 or 11 | [Winglab-Windows.zip](https://github.com/devanwaltonai-blip/winglab/releases/latest/download/Winglab-Windows.zip) | 220 MB |
| Mac with an Apple chip (M1 or newer) | [Winglab-Mac-AppleChip.dmg](https://github.com/devanwaltonai-blip/winglab/releases/latest/download/Winglab-Mac-AppleChip.dmg) | 177 MB |
| Older Mac with an Intel chip | [Winglab-Mac-Intel.dmg](https://github.com/devanwaltonai-blip/winglab/releases/latest/download/Winglab-Mac-Intel.dmg) | 191 MB |

Macs need macOS 13 or newer. Not sure which Mac you have? Apple menu → About This Mac: “Chip: Apple M…” means Apple chip, “Processor: Intel…” means Intel.

[SHA-256 checksums](https://github.com/devanwaltonai-blip/winglab/releases/latest/download/SHA256SUMS.txt) · [All releases](https://github.com/devanwaltonai-blip/winglab/releases)

## Key features

- **Code with blocks, fly in the simulator.** More than thirty blocks in five families (Flight, Logic, Vision, Hands & color, Sensors) snap together under “When I press Run”. Press Run and a drone flies the program on screen. There are six starter programs to change, a course builder with cones, gates and targets, and buttons for flying by hand.
- **Teach: train your own image model.** It works the way Teachable Machine does: make a class, hold a button to record samples from the webcam (or upload pictures), press Train, and try the model in a live preview. Training takes seconds and happens on the laptop.
- **Put the model in a program.** The classes students teach become blocks. “Wait until my model sees Go” holds the drone in the air until someone shows the Go sign.
- **Vision: ready-made detectors.** One switch each for everyday objects (people, bottles, cups, balls and more), seven hand gestures, and four colors, with blocks to match.
- **Then fly it for real.** Join the Tello's Wi-Fi, press Connect, and the same program flies a real drone. Stop or the Esc key lands it. Winglab+ will not take off under 25% battery, lands under 20%, lands if the connection drops, ends every flight after 90 seconds, and keeps the height between 20 cm and 2 m.
- **Private by design.** Pictures, models and detection all stay on the computer. Nothing is uploaded and there is nothing to sign in to.

## For teachers

The [website](https://devanwaltonai-blip.github.io/winglab/#teachers) has a 90-second quick-start video, a checklist for before the lesson, a first lesson of about 45 minutes, and a help section. The short version:

### Install on Windows

1. Download **Winglab-Windows.zip**.
2. Right-click the zip and choose **Extract All**. Opening the zip is not enough; it has to be unzipped.
3. Open the new folder and double-click **Winglab**.
4. Say yes when it offers a desktop shortcut.

Keep the folder together: Winglab needs the files beside it, so move the whole folder, never just the one file. If a blue box says “Windows protected your PC”, choose More info, then Run anyway. On a school-managed laptop that may need your IT team.

### Install on a Mac

1. Download the file for your Mac and open it.
2. Drag **Winglab** onto **Applications**.
3. Open Winglab. macOS says it cannot verify the app. Close that message with Done, OK or Cancel (not Move to Trash).
4. Open **System Settings → Privacy & Security**, scroll down, and choose **Open Anyway**. It asks for the Mac's password. This is needed once.

macOS also asks once before Winglab+ uses the camera, and once before it talks to devices on your local network (that is the drone). Choose Allow for both.

### A first flight

Winglab+ opens with a program that flies a square. Press **Run** and watch it in the simulator. Then change a number, drag in another block, and run it again. No drone is needed for any of this.

### Flying a real Tello

1. Test the program in the simulator first.
2. Turn on the Tello and set it on the floor with plenty of clear space.
3. On the laptop, join the Wi-Fi network that starts with **TELLO**. The laptop will say it has no internet; that is expected.
4. In Winglab+, press **Connect Tello**, then **Connect**. If the computer asks about its firewall or local network, choose **Allow**.
5. Next to the Run button, choose **Real Tello**, and press **Run**.
6. **Stop**, or the **Esc** key, lands the drone at any moment.

The safeguards listed above are safeguards, not guarantees: if the radio link breaks, a landing command may not arrive. Keep the flying space clear, fly one drone at a time, and fit the propeller guards.

## What has and has not been tested

- Every release is built by GitHub Actions on Windows, an Apple-chip Mac and an Intel Mac. On each one the finished app is started, its page and its drone bridge are checked, and it is closed again.
- The Windows version has been used day to day on Windows 11. It has not been tried on Windows 10 or on a school-managed laptop.
- The Mac versions have only ever been started on GitHub's Macs. They have not yet been tried on a Mac in a classroom, with a webcam or with a drone. Please [open an issue](https://github.com/devanwaltonai-blip/winglab/issues) if something is not right.
- The builds are not signed with a paid certificate. That is why macOS asks before opening the app, and why Windows gets a zip rather than an installer: Windows' Smart App Control blocks installers and re-branded apps that are unsigned, so the zip carries Electron's own signed program under the name Winglab.

## Building it yourself

You need [Node.js](https://nodejs.org) 24 or newer.

```
npm ci
npm run dev      # build the page and open the app
npm run dist     # make the download for this computer, into release/
npm run smoke    # start the packaged app and check it works
```

`npm run dist` makes the Windows zip on Windows, and the `.dmg` for the Mac's own chip on a Mac.

### How it is put together

| Path | What it is |
|---|---|
| `main.cjs` | The desktop app: opens the window, serves the page on `127.0.0.1`, starts the drone bridge, asks for the camera. |
| `src/winglab/web` | The app itself (React, TypeScript): blocks, simulator, Teach and Vision. |
| `src/winglab/bridge` | The drone bridge: talks to the Tello over its Wi-Fi and enforces the flight limits. |
| `src/winglab/public` | The vision models, which ship with the app so it works offline. |
| `scripts/` | Building the page, packaging the app, and the start-up check. |
| `docs/` | The website, served by GitHub Pages. |
| `video/` | How the two videos were recorded and cut. See [video/README.md](video/README.md). |
| `.github/workflows/build.yml` | Builds all three downloads, and publishes a release for a `v*` tag. |

To publish a new version, change `version` in `package.json`, commit, then tag it and push the tag:

```
git tag v1.0.1
git push origin main v1.0.1
```

The workflow builds the three downloads, checks each one starts, and publishes them as a release. The download links on the website always point at the latest release.

## Credits and licences

Winglab+ is free to download and use. The source is published here so schools can see what they are running; a licence for reusing the code has not been chosen yet.

It is built on other people's work, including Electron, FFmpeg, TensorFlow.js, MediaPipe, React and three.js. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Winglab+ is not affiliated with DJI, Ryze Tech or Google. Tello is a trademark of its owner. Teachable Machine is a Google project, and the Teach page follows its way of working so that it feels familiar.
