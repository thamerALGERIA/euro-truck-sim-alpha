# Atlas Haul — Godot 4.8 European Truck Simulator (Alpha 0.2)

**Atlas Haul** has been migrated from the initial WebView prototype (preserved on branch [`legacy-web-alpha`](https://github.com/thamerALGERIA/euro-truck-sim-alpha/tree/legacy-web-alpha)) to a **real native 3D game engine architecture: Godot 4.8 (Mobile PBR Renderer) + Blender 4.0 GLB assets + Poly Haven CC0 1K PBR textures & HDRI sky**.

## Stack & Assets

- **Engine**: **Godot 4.8** (`120 Hz` physics ticks, `VehicleBody3D` + `VehicleWheel3D` raycast suspension, `Generic6DOFJoint3D` articulated 5th-wheel coupling, `CharacterBody3D` walkable driver, `SubViewport` live optical side mirrors & TFT dashboard, ACES tone mapping, Glow/Bloom, Fog, PCF soft shadows).
- **3D Models (`assets/models/`)**: Generated cleanly via Blender 4.0 (`scripts/tools/generate_blender_assets.py`):
  - Sculpted, smooth-beveled European 4x2 Cab-Over tractor (`truck_tractor.glb`) with chrome V-grille, LED projector lamps, sun visor, air horns, side skirts, chrome fuel tanks, catwalk, exhaust stack, coiled red/yellow/black air hoses, and detailed LHD cockpit interior (AC vents, stalks, quilted air-ride seats, bunk).
  - Hinged left driver door (`truck_door_l.glb`), sculpted leather steering wheel (`steering_wheel.glb`), lathe-revolved heavy truck wheels with Alcoa rims (`wheel_front.glb`, `wheel_rear.glb`).
  - 13.6m Atlas Cargo curtain-sider semi-trailer (`atlas_trailer.glb`) with reefer nose unit, rear locking bars, cyclist guards, fenders, kingpin & landing gear (`trailer_landing_gear.glb`).
  - Articulated European truck driver (`driver_character.glb`) with high-vis reflective vest.
  - Natural layered pine & branching oak trees, galvanized W-beam highway guardrails, cobra-head street lamps, corrugated depot warehouse with canopies & rubber dock seals, and ISO 40ft containers.
- **PBR Textures & HDRI Sky (`assets/textures/`, `assets/hdri/`)**: Real **CC0 Public Domain** textures & partly-cloudy sky dome from **[Poly Haven](https://polyhaven.com/)** (`asphalt_02`, `brushed_concrete_03`, `aerial_grass_rock`, `corrugated_iron_02`, `kloofendal_48d_partly_cloudy_puresky_1k.hdr`), composited with crisp European lane markings, Atlas Cargo 2048×512 curtain livery, rear doors, EU plates, and highway gantry signs (`scripts/tools/generate_textures.py`).
- **Audio (`scripts/audio/TruckAudio.gd`)**: Native `AudioStreamGenerator` real-time synthesizer for inline-6 diesel, turbo whine, retarder growl, air brake hiss, shift clunk, turn signal relay, dual-tone air horn, reverse beep, coupling slam, and footsteps.
- **Android APK CI**: `.github/workflows/build-apk.yml` automatically downloads Godot 4.8 + Android export templates, runs headless physics tests, and exports a **native ARM64 Android `.apk`** (`AtlasHaul-Godot4-Alpha-APK`)!

## Swapping in Artist-Made Trucks (`.glb` Pipeline)

Because the tractor, door, wheels, trailer, and steering wheel are clean modular `.glb` scenes, any CC0 or Blender-exported Euro truck (Scania / Volvo / Actros / MAN) can be dropped into `assets/models/` with zero physics rewrite.

## Local Testing

```bash
# Headless physics verification
godot4 --headless --path . -s scripts/tools/verify_godot.gd

# Regenerate Blender 4.0 PBR GLB assets
python3 scripts/tools/generate_textures.py
blender --background --python scripts/tools/generate_blender_assets.py --python-exit-code 1
```
