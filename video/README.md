# The videos

Two short videos live on the website: **Meet Winglab+** (`docs/media/tour.mp4`, 80 seconds) and **Quick start for teachers** (`docs/media/quickstart.mp4`, 88 seconds). Both are recorded from the real app by the scripts in this folder, so they can be made again whenever the app changes.

```
npm run sync                  # build the page the videos record
node video/tour.mjs           # record every scene of the tour, then cut it
node video/quickstart.mjs     # the same for the quick start
node video/tour.mjs cut       # cut again from the takes already recorded
node video/tour.mjs teach     # record one scene again, then cut
```

You need Google Chrome (or Edge) installed. Set `CHROME` to its path if it is somewhere unusual. Working files go into `video/work/`, which git ignores.

## How it works

1. **The narration comes first.** Each video has one continuous reading in `audio/`, with a long pause between scenes. `film.mjs` finds those pauses, so every scene knows how long its words last and where each sentence starts.
2. **Each scene is acted out in the real app.** `studio.mjs` opens Winglab+ in Chrome with no window, moves a real mouse, presses real keys, and records what the page draws. `moves.mjs` holds the things a person does (drag a block into the program, hold to record, train). `tour.mjs` and `quickstart.mjs` say when each thing happens, timed to the narration.
3. **Everything is cut together.** `film.mjs` turns each take into an even 30 frames a second, joins them, lays the narration underneath, and writes captions (`.vtt`) from the same timings. After cutting, it checks that each scene's words start where the pictures expect them, and says so if they do not.

Installing on Windows and on a Mac happens outside the app, so those scenes are title cards (`cards/card.html`) whose steps appear in time with the narration.

## What is not real

Three things, all said on the website too:

- **The camera.** A studio with no window has no webcam and nobody to hold a sign up. When the page asks for the camera, `camera.js` gives it a drawing instead: a paddle sign held up in a room, green for Go or orange for Turn, swaying a little so no two samples are alike. Everything Winglab+ then does with the picture (recording samples, training, recognising) is the real thing.
- **The pointer.** A page recording has no mouse pointer, so `pointer.js` draws one where the real mouse events land.
- **The wait for training.** Training takes about eight seconds, most of them with nothing moving. `tour.mjs` plays that stretch in under two (`squeeze` in the plan).

There is no footage of a real drone. The drone bridge is switched off in the studio.

## The narration

The voice is computer-generated with ElevenLabs: the voice “Frankie - Friendly Instructor” on the `eleven_v4` model. Words in square brackets are directions to the voice, not spoken. `[long pause]` marks the scene breaks the scripts rely on.

To change the words, generate a new reading from the new text, save it over the file in `audio/`, and adjust the scene timings in the script to match. The scripts stop with a message if the number of scenes is not the seven they expect.

### Meet Winglab+ (`audio/tour.mp3`)

> [excited] Meet Winglab Plus! [warmly] The flight studio where students teach a drone to see… and then give it wings. [long pause] It all starts with code. Snap big, friendly blocks together to plan a flight, press Run, and watch it fly in the built-in simulator. No drone required! [long pause] Now for the clever part. In Teach, students train their very own image model, just like Teachable Machine. Hold to record a few samples for each class, press Train, and seconds later, the model is ready to try. [long pause] Then drop that model straight into a program. Hold up the Go sign, and the drone flies forward. Show it Turn, and it turns. [excited] Your students just built a drone that can SEE! [long pause] [warmly] Want a head start? Vision comes with ready-made detectors for objects, hand gestures and colors. Each one is a single switch away. [long pause] And when the class is ready for the real thing, join the Tello's Wi-Fi, press Connect, and the very same program takes off for real. [long pause] Everything runs right on the laptop. No accounts, no internet, and nothing else to install. [excited] Winglab Plus is free for Windows and Mac. Download it, and let's fly!

### Quick start for teachers (`audio/quickstart.mp3`)

> [warmly] Hi, teachers! Here's how to get Winglab Plus ready for your class. It only takes a few minutes. [long pause] On Windows, download the zip file, right-click it, and choose Extract All. Open the new folder, and double-click Winglab. It will offer to add a shortcut to your desktop, so next time, it's one click away. [long pause] On a Mac, open the disk image, and drag Winglab into Applications. The first time you open it, macOS asks you to confirm. Open System Settings, go to Privacy and Security, and choose Open Anyway. You only do that once. [long pause] Winglab opens with a starter program, so there's something to fly right away. Press Run, and watch it in the simulator. Then let students change a number, add a block, and run it again. Every idea gets tested safely on screen first. [long pause] Ready for a real flight? Turn on the Tello, and set it on the floor with plenty of clear space. On the laptop, join the Wi-Fi network that starts with Tello. Then press Connect Tello. If your computer asks about its firewall, choose Allow. [long pause] Once it's connected, choose Real Tello next to the Run button, and press Run. If anything looks wrong, press Stop, or the Escape key, and the drone lands. [long pause] [excited] And that's it. You're cleared for takeoff!
