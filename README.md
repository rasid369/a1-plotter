# A1 Plotter

[![CI](https://github.com/rasid369/a1-plotter/actions/workflows/ci.yml/badge.svg)](https://github.com/rasid369/a1-plotter/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Live Demo](https://img.shields.io/badge/Web_App-a1--plotter.r45id.net-2ea44f)](https://a1-plotter.r45id.net/)
[![Release](https://img.shields.io/github/v/release/rasid369/a1-plotter?label=Windows_.exe)](https://github.com/rasid369/a1-plotter/releases/latest)

A browser-based vector, CAD, and generative pen plotter studio built specifically for the **Bambu Lab A1**. Create or import multi-pen artwork, preview realistic ink blending over your paper stock, optimize toolpaths, and export ready-to-print `.gcode.3mf` files for Bambu Studio — or print directly to your A1 over your local network using the Windows desktop app.

* 🌐 **Web App (No Install):** [https://a1-plotter.r45id.net/](https://a1-plotter.r45id.net/)
* 💻 **Windows Desktop App (Direct LAN Print):** [Download the latest installer (`.exe`) from Releases](https://github.com/rasid369/a1-plotter/releases/latest)
* 🖨️ **3D-Printable Pen Holder:** [A1 Plotter Module on MakerWorld](https://makerworld.com/en/models/2433877-a1-plotter-module) *(community model by `@TeQiller`, the one used with this app; other A1 pen holders work too, just set your nozzle-to-pen offset in Machine settings)*

![A1 Plotter Precision Studio editor with multi-pen Twisting squares on A5 paper and Realistic Ink Preview](docs/images/editor.png)

---

## Key Features

* **Start fast & Visual Project Library:** an empty bed offers quick-start shortcuts (**Try an example**, **Write text**, **Import file**, **Browse templates**), 7 starter templates, and a searchable, sortable **3-column visual thumbnail gallery** in IndexedDB showing real paper colors, pen swatches, paper size chips, and cut layers.
* **SVG, CAD DXF, STL & Image Import:** import multi-layer **SVG** and **CAD DXF** files (with a prompt to keep as one layer or split into separate pen layers), **STL** 3D models, and raster images (`JPG`, `PNG`, `WebP`, and Apple `.HEIC`/`.HEIF` with automatic conversion).
* **42 Live-Parametric Generators & Cut Shapes:** 6 tool categories (**Math curves**, **Patterns and structures**, **Sheets and image tools**, **Generative**, **3D Studio**, and **Cut Shapes**) whose parameters stay live-editable right from the Object inspector after placement.
* **Image Tracing & Multi-Pen Color Separation:** 13 trace presets in a Web Worker — including **Illustration**, **Clean edges**, **Photo (hatching)**, **Spiral portrait**, **Squiggle**, **Stipple TSP** (Voronoi + continuous TSP path), **Topographic contours**, **Flow field**, **CMYK color**, and **Pen color match** with 1-click layer splitting.
* **Community Pen Presets & Realistic Ink Preview:** configure up to 8 pens with curated presets (**Stabilo Point 88**, **Sakura Micron 03/05**, **Posca PC-1M/3M**, **Pilot G2**, **Sharpie Fine**, **Drag Knife**), per-pen speed, Z pressure, and tip size. Toggle **Ink preview** on the canvas for true-millimeter stroke widths and optical `multiply` ink blending over custom paper colors.
* **vpype-Style Path Optimization & Cleanup:** Web Worker path ordering (**Optimize path order**), **2-Opt path refinement**, **Reloop closed seams**, **1-click Clip to paper margin**, and **Auto occlusion** (`vpype-occult` hidden-line removal behind closed shapes or open strokes/text).
* **Separate Draw & Cut Workflows:** mark any object as a **Cut layer** (rendered dashed orange on the canvas) to export dedicated drag-knife cut jobs with custom cut Z-height, speed, and passes — without pen-change pauses.
* **Two Font Families, Handwriting Realism & CSV Mail Merge:** 22 single-stroke Hershey fonts plus 13 bundled OFL outline fonts (and custom `.ttf` / `.otf` / `.woff` uploads), natural handwriting jitter, and batch **CSV Mail Merge** from `{{placeholder}}` templates.
* **Bed Photo Overlay & Bambu Lab A1 Calibration:** upload a photo of your real bed (including `.HEIC`/`.HEIF`) and perspective-warp it top-down via **Automatic bed alignment** (with bed markers) or manual 4-corner alignment to register artwork on pre-printed cards or envelopes; configure signed **X / Y nozzle-to-pen offsets** (front/behind and right/left, with 4-sided red unreachable zones on the canvas), optional **Bed leveling** with a **Custom probe point**, **Dynamic pen up Z**, dry run, and a **Z calibration** test file.
* **Photo from phone:** click **Photo from phone** on the tool rail, scan the QR code, then take a photo or select one from the phone gallery. After the photo arrives, choose **Use as bed photo** or **Import to canvas**. The hosted site uses `https://relay.a1-plotter.r45id.net`. A local `git clone` run detects this computer's LAN IP so a phone on the same Wi-Fi can upload. The relay keeps the file only until this computer downloads it, or until the 10-minute session expires.
* **AR preview:** click **AR preview** on the tool rail and scan the QR code to see your design over the live phone camera, anchored to the bed corner markers.
* **Native `.gcode.3mf`, Accurate A1 Time Estimates & Direct LAN Print:** package `.gcode.3mf` (with compact top-aligned thumbnails that stay clear of the A1 touchscreen HUD), raw `.gcode` with physics-based A1 acceleration/cornering time estimates and dynamic `M73` countdowns, clean `.svg`, or separate per-pen files directly in the browser — or send jobs straight to your A1 over local Wi-Fi (FTPS + MQTT) in the Windows desktop app.
* **Multilingual Precision Studio UI:** clean 4-tab inspector (`Object`, `Advanced`, `Machine`, `Output`) with collapsible cards, drag-to-scrub numeric controls, `?` tooltips, multi-object group scaling, and built-in language switching (**English** & **Bahasa Indonesia**).

---

## Interface Highlights

| Path Optimization, Split Export & Live Simulation | Community Pen Presets & Paper Setup |
| :---: | :---: |
| ![Output tab showing 2-Opt path refinement, Reloop closed seams, per-pen split exports, and live pen path simulation](docs/images/output.png) | ![Machine tab showing custom paper colors, bed photo upload, and community pen presets](docs/images/machine.png) |

![Project Library showing starter templates and the 3-column searchable visual thumbnail gallery](docs/images/library.png)

<details>
<summary>Full feature list</summary>

- **Multi-object canvas:** SVG, DXF, STL, images, text, freehand strokes, polylines, and parametric shapes on one 256 × 256 mm bed, with a layers panel (show/hide, lock, rename, reorder, delete), pan/zoom, group scale & rotate handles (Shift snaps), marquee selection, edge/margin/center snapping (Alt disables snapping), and **Realistic Ink Preview**.
- **Pure TypeScript CAD DXF importer:** parses `HEADER` (`$INSUNITS` conversion for mm/cm/m/in/ft), `TABLES` (`LAYER` ACI & true-color hex mapping), `BLOCKS`/`INSERT` (offset, scale, rotation), and `ENTITIES` (`LINE`, `LWPOLYLINE` with bulge arcs & closed flags, `POLYLINE`/`VERTEX`/`SEQEND`, `CIRCLE`, `ARC`, `ELLIPSE`, and `SPLINE`) while preserving Y-up CAD orientation.
- **Single-stroke & outline text:** 22 Hershey fonts (Cyrillic, Greek, symbols, math, astrology, meteorology, music), 13 bundled OFL fonts + custom font uploads (saved in IndexedDB and embedded in `.a1plot.json`), letter/line spacing, alignment, multi-line point/box text with word wrap, **circular** layout, layout **along another path**, and **handwriting realism** jitter.
- **Image trace (Web Worker):** 13 presets (`Illustration`, `Clean edges`, `Ink / line art`, `Logo`, `Pencil sketch`, `Photo (hatching)`, `Spiral portrait`, `Squiggle`, `Stipple TSP`, `Topographic contours`, `Flow field`, `CMYK color`, `Pen color match`). Source images stay in IndexedDB for non-destructive re-tracing.
- **Paper & Bed Photo Overlay:** A4/A5/A6/business card/square/custom presets, orientation, margins, paper stock color swatches, **Fit to paper**, **Fill page**, **Clip to paper margin**, and preview-only 4-corner perspective **Bed photo** alignment (supports JPG/PNG/WebP/HEIC). **Automatic bed alignment** detects the corner markers of the Bambu Lab A1 bed brackets (at least 3 of 4) and places the corners for you to check before applying; photos without markers use manual placement. Use **Calibrate** in the same dialog to match the photo of a plotted drawing to the drawing on the canvas; the X/Y shift and rotation are saved in the browser and reused for later photos.
- **Object thickness:** for thick objects such as a book or box, enter the height of the drawing surface above the plate (0–80 mm) in the bed photo dialog or the AR preview dialog. The bed photo stays aligned to the plate. The canvas drawing preview and the AR overlay follow the object surface. **Measure from 2 photos** estimates it when you mark the same point on the object in two photos taken from different angles. The second photo can come from a file or from your phone via **Photo from phone**. The value is saved with the project and does not change the G-code. Photos aligned before this change need to be uploaded and applied again so the camera is stored.
- **Photo from phone:** tool-rail QR pairing through `https://relay.a1-plotter.r45id.net` on the hosted site, or through a local relay with an auto-detected LAN IP when running from source. The phone opens a capture page, uploads one photo, and the desktop asks whether to use it as the bed photo or import it to the canvas.
- **AR preview:** view-only live overlay on the phone for the 256 × 256 mm bed. The editor sends one transparent PNG of the design, with the saved bed calibration applied, through the hosted HTTPS relay (also when running from source). The phone then tracks the bed corner markers on the device; keep at least 3 of 4 in view. Overlay opacity and object thickness are adjustable on the phone.
- **Multi-pen & Cut layers:** up to 8 pens with 8 community presets, per-pen color, Z pressure (supports negative values), draw speed, tip size, signed X/Y nozzle offset, pass count, pen-change pauses (`M400 U1`), separate per-pen file export, and dedicated **Cut layer** export.
- **Path optimization, simulation & A1 time estimation:** nearest-neighbor ordering with direction reversal (offloaded to a Web Worker above 400 paths), **2-Opt path refinement**, **Reloop closed seams**, an animated **simulation** with scrubber, 1x/4x/16x playback, travel-move overlay, resume-from-path export, and a physics-based A1 time estimate (trapezoidal acceleration, 2-pass lookahead cornering, Z-hop, retract, and homing) synced with dynamic `M73` progress and `.gcode.3mf` metadata.
- **Shape operations, arrays & modifiers:** **Pattern fill** (parallel lines, grid, spiral, hexagon, auto angle, zigzag), **Offset path**, **Auto occlusion** (halo gap + optional text/open-stroke occlusion), **Boolean** ops (union, subtract, intersect, exclude), **Arrays and modifiers** (linear, radial, spiral, mirror, dash, Bow, Bulge, Swirl, Ripple), **Mask**, and **Advanced modifiers** (Line Edit, Hatch, Underlay/Overlay, Morph/Loft, Anamorph, Shatter, Droop, pen palette, object distribution, saved elements).
- **42 live-parametric generators:**
  - *Math curves:* Spirograph, Lissajous, Rose, Superformula, Harmonograph, Guilloche, Moire, Loom, Coil, Tally.
  - *Patterns & structures:* QR Code, Pattern Maker, Surface Grid, Terrain, Recursion (L-system).
  - *Sheets & image tools:* Calendar, Dial, Drafting Sheet, Plot Frame, Stipple, Emboss.
  - *Generative:* Growth, Turing, Crystal, Marbling, Spin Art, Fern, Circuit, Attractor, Meander, Wake, Deflection, Bloom, Pebbles.
  - *3D Studio:* Shape Studio 3D, Volume, Solid, Relief, Extrusion, Rendered Solid, 3D Letters.
  - *Cut Shapes:* Gift tag, Coaster, Business card, Sticker badge, and customizable cut frames.
- **Batch Mail Merge (CSV):** import CSV rows, map `{{placeholder}}` fields onto any text template, preview rows, and batch-export `.gcode.3mf` or multi-page files.
- **Calibration patterns:** 10 mm grid, X/Y rulers, size boxes, 5-point pen height test, and timed-dwell **Z calibration**.

Only the Bambu Lab A1 (256 × 256 mm) is supported; there are no other printer presets.

</details>

---

## How to Use

### Option 1: Web App

Best for designing anywhere and sending plots through Bambu Studio:

1. Open [https://a1-plotter.r45id.net/](https://a1-plotter.r45id.net/).
2. Create or import your design (SVG, DXF, STL, or image) and set up your paper and pens (presets, Z-offset, tip size) in the **Machine** tab.
3. Review travel stats or enable **2-Opt path refinement** / **Reloop closed seams** in the **Output** tab, then click **.gcode.3mf** in the top bar.
4. Drag the downloaded file into **Bambu Studio** (or choose *File → Open Project*), check the Preview tab, and click **Print Plate**.

### Option 2: Windows Standalone App (`.exe`, Direct LAN Print)

Browsers cannot open direct FTPS (port 990) and MQTT (port 8883) connections to devices on your local network, so Direct LAN Print needs a local bridge. No Node.js installation is needed:

1. Download `A1-Plotter-Setup-<version>.exe` from the [Releases](https://github.com/rasid369/a1-plotter/releases/latest) page. Optionally verify it against `SHA256SUMS.txt` (`Get-FileHash .\A1-Plotter-Setup-<version>.exe`).
2. Run the installer and follow the wizard. It installs for your user account (no administrator rights needed) and adds **A1 Plotter** and **Stop A1 Plotter** to the Start Menu, with an optional Desktop shortcut.
3. Start **A1 Plotter**. It runs a local server at `http://127.0.0.1:3467` in the background (no console window), opens your browser, and shows an icon in the system tray (it may be under the `^` overflow arrow). **Left-click** the icon to open the app; **right-click** it for **Open A1 Plotter** and **Exit**. **Exit** stops the server and removes the icon. If it is already running, starting it again only opens the browser. **Stop A1 Plotter** in the Start Menu does the same as **Exit**. Uninstall it from *Windows Settings → Apps*.
4. Prepare the printer as described in [Direct LAN Print: Printer Setup](#direct-lan-print-printer-setup).
5. Click **LAN** in the top bar (next to **G-code**) to open the **Direct print (LAN)** dialog, and enter your printer's **IP address**, **access code**, and **serial number**.
6. Choose **.gcode.3mf (send and print)** and click **Send and print**, or choose **Raw G-code (send only)** to only upload the file and start it yourself from the printer screen.

> **Windows SmartScreen:** the `.exe` is not code-signed, so Windows may warn you the first time. Choose *More info*, then *Run anyway* if you trust the release you downloaded.

> **Privacy note:** your printer credentials are only used on `127.0.0.1` to talk to your A1 over your home network. They are kept in your browser's local storage and are never sent to any remote server.

> **Photo from phone:** photos travel through `https://relay.a1-plotter.r45id.net` only as a short-lived mailbox. The relay deletes a photo after this computer downloads it, and drops unused sessions after 10 minutes.

> **AR preview:** one image of the design is held in the relay's memory until the phone downloads it, or for at most 10 minutes. Camera video never leaves the phone.

### Option 3: Run from Source (macOS / Linux / Developers)

Requires **Node.js 22+**:

```bash
git clone https://github.com/rasid369/a1-plotter.git
cd a1-plotter
npm install
npm run dev
```

Open `http://127.0.0.1:3467` (default port **3467**). Direct LAN Print is available in `npm run dev`.

`npm run dev` and `npm start` also start a local photo relay on port **3470**. The relay detects this computer's LAN IPv4 and puts that address in the QR code, so a phone on the same Wi-Fi can open the capture page. Allow Node.js through the firewall if Windows asks. Hosted GitHub Pages still uses `https://relay.a1-plotter.r45id.net`. AR preview always uses the hosted relay because phone browsers only allow the camera over HTTPS.

See [Verification status](#verification-status) for what has been tested on real hardware. Try a dry run with the pen lifted first.

To run the checks that CI runs, use `npm run lint`, `npx tsc --noEmit`, and `npm test`. To contribute a new UI translation, copy `src/lib/i18n/locales/id.ts` to a new locale file and register it in `src/lib/i18n/locales/index.ts`.

## Verification status

This project is built and tested by one maintainer with one printer, so here is exactly what has been checked on real hardware and what has not.

| Area | Status |
| --- | --- |
| Direct LAN print (FTPS upload + MQTT start) to a real Bambu Lab A1 | **Verified** on a real printer |
| G-code generation, `.gcode.3mf` packaging, geometry, optimizer (incl. 2-Opt & Reloop), SVG/DXF/STL parsers | Covered by the automated test suite (`npm test`) |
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
* Bed leveling and timelapse are always sent as **off** in the MQTT trigger. Bed leveling is controlled from the **Machine** tab.
* **Lift or remove the pen before every print.** With the default start G-code the printer does a 1-point bed touch while homing (or probes at your **Custom probe point** if enabled), and the pen tip must not touch the bed. Mount the pen when the printer pauses (`M400 U1`).

## Pen Height (Z) Calibration Guide

The pen height is set per machine in the **Machine** tab (**Pen down Z** and **Pen up Z**) and can be overridden per pen (**Z down (pressure)**). Both accept negative values: `0` is the default, negative Z moves closer to the bed (down), and `-10` is the bed surface where the nozzle touches the bed. After homing or probing, start G-code raises Z to 30 mm and sets `G92 Z24.9` so pen height stays calibrated. After you resume from the pen-mount pause, the head stays at that height while it travels to the first path and only lowers there.

Use **Z calibration** to hold the pen at a set height and see where its tip sits:

1. Open the **Machine** tab and click **Z calibration**.
2. Set **Z height to hold** (default `0`), the **hold time**, and the **X / Y** position (default: bed center), then download the **.gcode.3mf**.
3. Put paper on the bed, **lift the pen**, and print the file. The printer homes, moves to the chosen spot, lowers slowly to the chosen Z, and **holds it there with a timed dwell**. This file has no pause, so the head does not go to the poop chute the way a manual pause does.
4. While it holds, check whether the pen tip just touches the paper. Adjust **Pen down Z** in the **Machine** tab by the difference you see.
5. **Cancel the print** on the printer to finish. The end G-code lifts the pen.

Tips:

* **Community pen presets & per-pen speeds:** pick a preset in the **Machine** tab (or customize manually) to mix fast and slow pens in the same job. Default speeds follow the A1 Plotter Module profile: draw **100 mm/s**, travel **500 mm/s**, Z **30 mm/s** (clamped to A1 firmware limits: X/Y 500 mm/s, Z 30 mm/s). Spring-loaded Stabilo-style pens can draw fast; Posca pens work best around 30–40 mm/s.
* **Custom probe point:** if your paper or stock doesn't cover the default bed center, enable **Custom probe point** under **Machine → Bed leveling** and pick a clear point on the canvas (nozzle coordinates, without nozzle-to-pen offset). Remove the pen during probing.
* **Nozzle to pen offset (signed X & Y):** set where your pen holder sits relative to the nozzle — globally or per pen in the **Machine** tab (default `X = 0 mm`, `Y = 32 mm`, range `-100` to `+100 mm`):
  * **Y offset:** `+Y` = pen in **front** of the nozzle (red hatched zone at the **back/top**), `-Y` = pen **behind** the nozzle (red hatched zone at the **front/bottom**).
  * **X offset:** `+X` = pen to the **right** of the nozzle (red hatched zone on the **left**), `-X` = pen to the **left** of the nozzle (red hatched zone on the **right**).
  * With the toggle on (default on), the canvas shows the pen position while G-code and Bambu Studio preview shift to the nozzle position (`x - offsetX`, `y + offsetY`). Any red hatched edge strip (including corners when both X and Y are non-zero) cannot be reached by the pen.
* **Pen up Z** only needs to clear the paper (default `5` mm). Enable **Dynamic pen up Z** for shorter hops between nearby paths.
* For small differences between pens, set a per-pen **Z down (pressure)** instead of changing the machine-wide **Pen down Z**.
* Before a long print, run a **Motion test (dry run)** (pen stays up) or preview the path with **Simulate pen path**.

## Credits & Acknowledgments

* **3D-Printable Pen Holder:** [A1 Plotter Module](https://makerworld.com/en/models/2433877-a1-plotter-module) by `@TeQiller` on MakerWorld (external community design; subject to its original MakerWorld license).
* **Fonts:** Single-stroke Hershey vector fonts and bundled Open Font License (OFL) typefaces.
* **Trademarks:** A1 Plotter is an independent project, not affiliated with or endorsed by Bambu Lab. Bambu Lab, Bambu Studio and A1 are trademarks of their respective owners.

## License

[MIT](LICENSE). Third-party fonts and the pen holder model keep their own licenses.
