# A1 Plotter

[![CI](https://github.com/rasid369/a1-plotter/actions/workflows/ci.yml/badge.svg)](https://github.com/rasid369/a1-plotter/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Live Demo](https://img.shields.io/badge/Web_App-a1--plotter.r45id.net-2ea44f)](https://a1-plotter.r45id.net/)
[![Release](https://img.shields.io/github/v/release/rasid369/a1-plotter?label=Windows_.exe)](https://github.com/rasid369/a1-plotter/releases/latest)

A browser-based generative pen plotter studio built specifically for the **Bambu Lab A1**. Create vector, text, and algorithmic artwork, then export ready-to-print `.gcode.3mf` files for Bambu Studio, or print directly to your A1 over your local network using the standalone desktop executable.

* 🌐 **Web App (No Install):** [https://a1-plotter.r45id.net/](https://a1-plotter.r45id.net/)
* 💻 **Windows Desktop App (Direct LAN Print):** [Download the latest installer (`.exe`) from Releases](https://github.com/rasid369/a1-plotter/releases/latest)
* 🖨️ **3D-Printable Pen Holder:** [A1 Plotter Module on MakerWorld](https://makerworld.com/en/models/2433877-a1-plotter-module) *(community model by `@TeQiller`, the one used with this app; other A1 pen holders work too, just set your pen offsets in Machine settings)*

![A1 Plotter editor with the twisting squares template open](docs/images/editor.png)

---

## Key Features

* **Start fast:** an empty bed offers **Try an example**, **Write text**, **Import file** and **Browse templates**. The project library includes seven ready-made starter projects (greeting, name badge, card, stamp, spiral, and more).
* **Vector, 3D and generative studio:** import SVG, STL, and PNG/JPG; 20 pattern tools and 13 seeded generative tools; arrays, boolean operations, path offsets, and advanced line modifiers.
* **Two font families:** 22 single-stroke Hershey fonts, plus **normal outline fonts** (13 bundled OFL fonts and your own `.ttf` / `.otf` / `.woff` uploads, stored in your browser's IndexedDB and embedded in project files). Draw outlines or hatch fills, compensated for the pen tip size.
* **Per-pen settings:** up to 8 pens with color, Z pressure, and **tip size**; every object can use a different pen in a single job.
* **Bambu Lab A1 setup:** optional **bed leveling** toggle (off by default, with the matching `G29` block when on), pen Z-offsets, dynamic Z-hop, dry run, calibration patterns, and a **Z calibration** file that holds the pen at a chosen height.
* **Repeat passes for bolder lines:** draw each object, each pen or the whole job up to 10 times in a single print (the counts multiply), for thin or nearly empty pens. Repeating the whole job can pause before each round so you can print several copies on fresh paper.
* **Native `.gcode.3mf` packaging in the browser:** no cloud backend and no upload. The web build creates the archive on your device.
* **Direct LAN printing (FTPS + MQTT):** send jobs straight to your A1 over local Wi-Fi without opening Bambu Studio (desktop app and local dev only).
* **Export workflow dialogs:** after exporting, a short checklist tells you what to do next in Bambu Studio or on the printer.
* **Reset and project library:** one-click reset to defaults (with confirmation), clear project (undoable), multi-project library in IndexedDB, undo/redo, autosave, and `.a1plot.json` project files.

<details>
<summary>Full feature list</summary>

- **Multi-object canvas:** SVG, STL, images, text, freehand strokes, and shapes on one bed, with a layers panel (show/hide, lock, rename, reorder, delete), pan/zoom, scale and rotate handles (Shift snaps), marquee selection, and edge/margin/center snapping (Alt disables snapping).
- **Single-stroke text:** 22 Hershey fonts (Cyrillic, Greek, symbols, math, astrology, meteorology, music), letter/line spacing, alignment, multi-line, **circular** layout, and layout **along another path**. Point text and box text with word wrap.
- **Image trace** in a web worker: hybrid, centerline, contour, and hatching modes. Source images are kept in IndexedDB so you can re-trace.
- **Paper:** A4/A5/A6/business card/square/custom presets, orientation, margins, **Fit to paper** and **Fill page**.
- **Multi-pen:** per-pen colors and Z pressure, pen change pause (`M400 U1`), and path ordering per pen.
- **Pattern fill** for closed shapes (parallel lines, grid, spiral, hexagon, auto angle, zigzag), **boolean** operations, and **path offset**.
- **Path optimization** (nearest-first with optional reversing, run in a Web Worker) and an animated **simulation** with scrubber, 1x/4x/16x speed, and time estimate.
- **Array and modifier tools:** linear, radial, spiral, and mirror arrays; dash; mask; Bow, Bulge, Swirl, and Ripple distortions.
- **Generators:** QR Code, Spirograph, Lissajous, Rose, Superformula, Harmonograph, Guilloche, Moire, Loom, Coil, Tally, Pattern Maker, Surface Grid, Terrain, L-system, Calendar, Dial, Drafting Sheet, Plot Frame, Stipple, Growth, Turing, Crystal, Marbling, Spin Art, Fern, Circuit, Attractor, Meander, Wake, Deflection, Bloom, and Pebbles.
- **Advanced modifiers:** Line Edit, Hatch, Underlay/Overlay, Morph/Loft, Anamorph, Shatter, Droop, a pen palette, and saved elements.
- **Calibration patterns:** 10 mm grid, X/Y rulers, size boxes, and a 5-point pen height test.

Only the Bambu Lab A1 (256 x 256 mm) is supported; there are no other printer presets.

</details>

---

## How to Use

### Option 1: Web App

Best for designing anywhere and sending plots through Bambu Studio:

1. Open [https://a1-plotter.r45id.net/](https://a1-plotter.r45id.net/).
2. Create or import your design and set up your pens (Z-offset, tip size) in the **Machine** tab.
3. Click **.gcode.3mf** in the top bar.
4. Drag the downloaded file into **Bambu Studio** (or choose File, Open Project), check the Preview tab, and click **Print Plate**.

### Option 2: Windows Standalone App (`.exe`, Direct LAN Print)

Browsers cannot open direct FTPS (port 990) and MQTT (port 8883) connections to devices on your local network, so Direct LAN Print needs a local bridge. No Node.js installation is needed:

1. Download `A1-Plotter-Setup-<version>.exe` from the [Releases](https://github.com/rasid369/a1-plotter/releases/latest) page. Optionally verify it against `SHA256SUMS.txt` (`Get-FileHash .\A1-Plotter-Setup-<version>.exe`).
2. Run the installer and follow the wizard. It installs for your user account (no administrator rights needed) and adds **A1 Plotter** and **Stop A1 Plotter** to the Start Menu, with an optional Desktop shortcut.
3. Start **A1 Plotter**. It runs a local server at `http://127.0.0.1:3467` in the background (no console window), opens your browser, and shows an icon in the system tray (it may be under the `^` overflow arrow). **Left-click** the icon to open the app; **right-click** it for **Open A1 Plotter** and **Exit**. **Exit** stops the server and removes the icon. If it is already running, starting it again only opens the browser. **Stop A1 Plotter** in the Start Menu does the same as **Exit**. Uninstall it from Windows Settings, Apps.
4. Prepare the printer as described in [Direct LAN Print: Printer Setup](#direct-lan-print-printer-setup).
5. Click **LAN** in the top bar (next to **G-code**) to open the **Direct print (LAN)** dialog, and enter your printer's **IP address**, **access code**, and **serial number**.
6. Choose **.gcode.3mf (send and print)** and click **Send and print**, or choose **Raw G-code (send only)** to only upload the file and start it yourself from the printer screen.

> **Windows SmartScreen:** the `.exe` is not code-signed, so Windows may warn you the first time. Choose *More info*, then *Run anyway* if you trust the release you downloaded.

> **Privacy note:** your printer credentials are only used on `127.0.0.1` to talk to your A1 over your home network. They are kept in your browser's local storage and are never sent to any remote server.

### Option 3: Run from Source (macOS / Linux / Developers)

```bash
git clone https://github.com/rasid369/a1-plotter.git
cd a1-plotter
npm install
npm run dev
```

Open the URL shown in the terminal (default port **3467**). Direct LAN Print is available in `npm run dev`.

See [Verification status](#verification-status) for what has been tested on real hardware. Try a dry run with the pen lifted first.

To run the checks that CI runs, use `npm run lint`, `npx tsc --noEmit` and `npm test`. See [CONTRIBUTING.md](CONTRIBUTING.md) for the full development guide.

## Verification status

This project is built and tested by one maintainer with one printer, so here is exactly what has been checked on real hardware and what has not.

| Area | Status |
| --- | --- |
| Direct LAN print (FTPS upload + MQTT start) to a real Bambu Lab A1 | **Verified** on a real printer |
| G-code generation, `.gcode.3mf` packaging, geometry, optimizer, parsers | Covered by the automated test suite (`npm test`) |
| Opening an exported `.gcode.3mf` in Bambu Studio | **Verified** |
| Printing an exported file from the microSD card | **Verified** |

Tested with:

| Component | Version |
| --- | --- |
| Bambu Lab A1 firmware | 01.09.00.00 |
| Bambu Studio | v2.9.2.62 |
| Windows | Windows 11 26H2 |

If you test on a different firmware or OS setup, please [open an issue](https://github.com/rasid369/a1-plotter/issues) and tell us your firmware and Bambu Studio versions and whether it worked.

## Printer Setup: Nozzle Setting

The exported files are made for a **0.2 mm** nozzle profile. Before printing, set the nozzle on the printer to match:

1. On the A1 touchscreen, open **Settings**, then **Maintenance**, then **Nozzle**.
2. Choose **Stainless 0.2mm**.

This is required for any way of printing (LAN, SD card, or Bambu Studio), not only Direct LAN print.

## Direct LAN Print: Printer Setup

Before using **Direct print (LAN)**, set up the A1 on its touchscreen:

1. Make sure the printer is on the same network as your computer and note its **IP address** (shown in the printer's network settings).
2. Open **Settings**, then **LAN Only Mode**, and turn **LAN Only Mode ON**. The **access code** is shown on the same screen.
3. In the same settings area, turn **Developer Mode ON**. Without it, newer firmware rejects unsigned MQTT commands with the warning *"MQTT command verification failed"*, so the file may upload but the print will not start.
4. The **serial number** is shown in the printer's device information and on the label on the printer.

Notes:

* The printer accepts only a few simultaneous LAN connections. Close Bambu Studio, Bambu Handy, and other LAN tools (for example PhoneBox) before connecting, or you may see `connack timeout`.
* **Raw G-code (send only)** uploads the file to the printer's storage and does **not** start printing. Pick the file on the printer screen and press **Print** yourself.
* Bed leveling and timelapse are always sent as **off**. Bed leveling is controlled from the **Machine** tab.
* **Lift the pen before every print.** With the default start G-code the printer does a 1-point bed calibration while homing, and the pen tip must not touch the bed. Mount the pen when the printer pauses (`M400 U1`).

## Pen Height (Z) Calibration Guide

The pen height is set per machine in the **Machine** tab (**Pen down Z** and **Pen up Z**) and can be overridden per pen. Calibrate it once for each pen, and again after you change pens or the paper thickness.

Use **Z calibration** to hold the pen at a set height and see where its tip sits:

1. Open the **Machine** tab and click **Z calibration**.
2. Set **Z height to hold** (default `0`), the **hold time**, and the **X / Y** position (default: bed center), then download the **.gcode.3mf**.
3. Put paper on the bed, **lift the pen**, and print the file. The printer homes, moves to the chosen spot, lowers slowly to the chosen Z, and **holds it there with a timed dwell**. This file has no pause, so the head does not go to the poop chute the way a manual pause does.
4. While it holds, check whether the pen tip just touches the paper. Adjust **Pen down Z** in the **Machine** tab by the difference you see.
5. **Cancel the print** on the printer to finish. The end G-code lifts the pen.

Tips:

* Each pen can override the draw speed in the Machine tab, for example a faster Stabilo and a slower Posca in the same job.
* Default speeds follow the A1 Plotter Module profile: draw **100 mm/s**, travel **500 mm/s**, Z **30 mm/s**. The fields stop at the A1 firmware limits (X/Y 500 mm/s, Z 30 mm/s). Spring-loaded Stabilo-style pens can draw at 300 to 400 mm/s; Posca pens need 30 to 40 mm/s.
* **Nozzle to pen offset.** The pen sits in front of the nozzle (default 32 mm, set globally in the Machine tab and optionally per pen in the Machine tab). With the toggle on (Machine tab, default on) the canvas shows the pen position while the G-code and the Bambu Studio preview show the nozzle position, shifted +Y by that distance. The red hatched strip at the top of the canvas (the distance plus a 1 mm safety margin at the plate edge) cannot be reached by the pen.
* **Pen up Z** only needs to clear the paper (default `5` mm). A larger value is slower.
* For small differences between pens, set a per-pen **Z pressure** instead of changing the machine-wide **Pen down Z**.
* Before a long print, run a **dry run** (pen stays up) to check the toolpath.

## Credits & Acknowledgments

* **3D-Printable Pen Holder:** [A1 Plotter Module](https://makerworld.com/en/models/2433877-a1-plotter-module) by `@TeQiller` on MakerWorld (external community design; subject to its original MakerWorld license).
* **Fonts:** Single-stroke Hershey vector fonts and bundled Open Font License (OFL) typefaces.
* **Trademarks:** A1 Plotter is an independent project, not affiliated with or endorsed by Bambu Lab. Bambu Lab, Bambu Studio and A1 are trademarks of their respective owners.

## License

[MIT](LICENSE). Third-party fonts and the pen holder model keep their own licenses.
