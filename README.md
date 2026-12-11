# Ambient (`szs_ambient`)

Ambient lighting for iDrive 7 (MGU), written for the X5 xDrive45e (G05). Every zone of the cabin can glow in any RGB
colour and have its own effect, for example the doors cycling between colours while the dash stays still. You can
keep one look all the time or have a separate look for every drive mode, plug-in hybrid modes included, and the
colour blends smoothly when the mode changes. Optionally every BMW driver profile gets its own colours. The menu
works with icons, so there is little to read.

![Look](docs/1-wyglad.png)

## What it does

- **Icon menu (since 0.2.0):** every choice is a tile with a picture, and a small cabin map shows what is lit and in
  which colour. The rail on the left has four views: LIGHT, SAVED, DRIVER and POWER.
- **The big switch at the top:** on the left **ONE LOOK** (always the same, whatever the drive mode), on the right
  **BY DRIVE MODE** (an EVERYDAY look plus a look of its own for Sport+, Sport, Hybrid, Electric and the others).
  The same switch is on the DRIVER page. With drive modes on, a tile for every mode appears: the house is EVERYDAY,
  a green dot marks the mode the car is in now, and a chain icon marks a mode without a look of its own (it shows
  the EVERYDAY look).
- **Where:** zone tiles with a map (WHOLE CABIN, DASH, FRONT DOORS, REAR DOORS, CONSOLE, FOOTWELL, ROOF / OTHER),
  then ALL, LINES or GLOW, and last the numbered single lights the car actually reported. A second tap on a light
  goes back to the whole zone. RESET takes a zone's, part's or light's own colour away. Lights are added on their own,
  as the car reports them (a panoramic roof, for example).
- **An effect for every zone:** SOLID, BREATHE (45–100 % brightness, about 20 s a breath, in steps that look even to
  the eye) or CYCLE, each with a speed (SLOW / MEDIUM / FAST). A zone without an effect of its own takes the whole
  cabin's. Breathing is smooth when the breathing lights share one colour; with several colours the car has to write
  every light on its own (each one only every ~12 s), and the breathing flickers.
- **POWER (accelerator):** set for every drive mode separately. Turn it on and pick a colour: as the car nears its
  full power, the lights move smoothly (about 1 s up, 2 s back) from your look to that colour. The power is the
  engine's (torque × revs) plus the e-motor's (the eDRIVE needle), against 290 kW; driving on electricity alone,
  against the e-motor's 83 kW. The colour starts at 20 % of the most (58 kW) and is whole from 70 % (203 kW). The
  accelerator pedal counts too, the same on electricity and with the engine: from 50 % pressed, whole at a
  kick-down (95 %); the light follows whichever is further on. The highest power and pedal are logged every 10 s
  (`power: max ... kW ... pedal max ... %`).
- **Colour:** 32 swatches (24 hues 15° apart, plus 8 whites and pastels), brightness on a 10-step bar between two
  suns, and the BMW COLOR tile, which hands the light back to the colour from BMW's own menu. In CYCLE a tap on a
  swatch adds it to the cycle (up to 8 colours, the same colour more than once is fine), a tap on a numbered chip
  takes it out.
- **Saved looks:** SAVE THIS LOOK stores the whole look being edited, USE puts it back (IN USE marks the look that is
  on now), the bin (two taps) deletes it. Up to 8 saved looks.
- **Drive modes** (`drive.js`): Sport+, Sport, Sport Individual, Hybrid, Electric and Adaptive (cars without the
  hybrid have Comfort and Eco Pro instead of Hybrid and Electric). A mode change blends into the new colour in 1.5 s.
- **Driver profiles:** on the DRIVER page (or in Settings) choose SAME FOR ALL or EACH DRIVER. A new profile starts
  as a copy of the shared colours; the Guest profile always uses the shared ones. Drivers are shown by their real
  BMW profile names.

An honest word on smoothness: the car takes about 3 light writes a second. When a whole bus shows one colour, that is
one write for all its lights (NAD 0), so the whole cabin changes about 1.5 times a second. An effect on only some
zones, or lights in different colours, needs a write per light, so each light changes much less often. Such effects
look best slow.

![One look](docs/3-staly.png) ![Driver](docs/4-profil.png)
![Saved](docs/5-zestawy.png) ![Cycle](docs/2-przenikanie.png)
![POWER](docs/7-power.png)

## Fixed drive-mode decoding (PHEV)

The car sends the mode in `FES.statusFESVehicleDynamicSwitchHMI.actualValueModeDrivingExperience` as a number or a
name. A plug-in hybrid has numbers of its own, so a table made for combustion cars gets the modes wrong: 15 is not
Sport Individual, and 17–21 are not Comfort or Eco. Here every value has its mode:

| number | name | mode |
|---|---|---|
| 1 / 15 | SPORT_DYNAMIC / PHEV_SPORT_STANDARD | Sport |
| 2 / 23 / 28 | SPORT_EXPERT / PHEV_SPORT_PLUS / BOOST | Sport+ |
| 3 / 16 | SPORT_INDIVIDUAL / PHEV_SPORT_INDIVIDUAL | Sport Individual |
| 4–6 | COMFORT* | Comfort |
| 7–9 | ECO_PRO* | Eco Pro |
| 10 | ADAPTIVE | Adaptive |
| 17–19 | PHEV_HYBRID_STANDARD / _ECO / _COMFORT | Hybrid |
| 20–21 | PHEV_ELECTRIC_STANDARD / _INDIVIDUAL | Electric |

A value that is not a mode (0, 22, 255, unknown) **does not change** the colour. Every new value from the car shows
once in the log (`driving mode: the car sends …`).

## How it drives the light

The colours go to the LED modules on the two LIN buses of the body controller (BDC, address 0x40) through the head
unit's diagnostics. `ambient_config` from cauliflowermossgrape/idrive7-apps (MIT) does it the same way and is tested
on cars; `lin.js`, `lights.js` and `scenes.js` come from there. The **gate** `gate.js` lets through only:

- reading the light modules (`22 DA5F` / `22 E3D1`),
- the controller's index and session (`22 F150` / `22 F186`),
- writing one module's colour (`2E DA5E` / `2E E3D1`, 7 bytes).

Everything else is refused before it reaches the car: sessions, resets, codings, routines and other writes. A still
colour holds for 60 s and is renewed; a moving one holds for 5 s. When a whole bus has one colour it goes in one write
to all its lights (NAD 0), so lights the controller does not list get it too. If the app stops, the modules go back
to the car's colour on their own within 254 s at most.

**Car locked and left** (`away.js`): `VehicleCondition` 1–3, or the head unit going to sleep with the ignition off.
The app then hands the light back to the car and writes nothing, so the body controller can sleep. When someone gets
in, the colour of the current mode comes back. A car that does not report its state counts as left after 15 minutes
without driving or using the app.

The BMW settings menu has only two switches: **Steruj oświetleniem** (control the lighting) and **Osobne kolory dla każdego profilu** (separate colours
for every profile).
The colours live in `looks.json` in the app's data folder (written atomically), not in menu lists, so the iDrive
knob does not get stuck.

## Important: uninstall Ambient Light (IterioDev)

When Ambient Light or its Comfort tool also drives the lights, the two programs take turns changing the colour.
Ambient detects this (`others.js`): it then writes nothing and shows a red bar. Before installing, turn off ambient
and the mode colours in Ambient Light, or uninstall it through the Store (Seats can stay if its ambient is off).

## Status

- In use on an X5 xDrive45e: the car reports 36 lights on two buses (`lights: N found` in the log), drive modes and
  driver profiles work, and the log line `ambient: …` says what was set.
- POWER's kW range was set from a drive's log (brisk driving 30-130 kW, a kick-down 180-200 kW). The eDRIVE needle
  stays under 10 % driving on electricity, so there the pedal does the work. The pedal's scale (0.025 % a bit) is
  still to be confirmed from the log (`power: the pedal sends ...`).
- The app does not look at whether ambient is on in BMW's menu: a colour written to the LED modules can light them
  even with ambient off there. Use the **Steruj oświetleniem** switch to turn the app off.
- The Bowers & Wilkins speaker and tweeter lights cannot be driven this way: they keep the colour from BMW's menu.

## Installation (through the MGU Store, when you are ready)

1. The repository on GitHub: `SzymonStach19/ambient-modes` (with `mgu-repo.json`).
2. Store → Settings → **Add source** → `SzymonStach19/ambient-modes` → install **Ambient**.

Needs `idrive7-renderd` and `mgu-inputgate`. Never kill apps or MainApp by hand (3 crashes in ~30 s wipe all apps).

## Tests (on a computer, no car needed)

```bash
node test/run.js
```

- `test/szs_ambient/main_flow.test.js` runs the whole app against a fake car: mode changes, profiles, screen buttons,
  POWER, switching off.
- `lights_flow.test.js` checks what reaches the LED modules.
- `drive.test.js` checks the full mode table.
- `gate.test.js` checks what the gate refuses.
- `manifest.test.js` keeps the settings under the 20-row limit.
- `pages.test.js` draws every page the way the car does (GPU renderer) and as the computer preview.

`node tools/preview.js` draws the screen previews (into `docs/`), and `node tools/make_icon.js apps/szs_ambient/icon.png`
the icon.

## Licences

App code and kit: MIT (`LICENSE`, `kit/LICENSE`). The files from `ambient_config` (MIT) are listed in
`apps/szs_ambient/NOTICE`. There is no IterioDev code here. Manrope font: SIL OFL 1.1.
