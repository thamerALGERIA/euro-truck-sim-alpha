# Atlas Haul — Alpha 0.1 (European Truck Simulator for Android)

**Atlas Haul** is the foundational alpha build of a realistic 3D European cab-over truck simulator packaged as an **offline, hardware-accelerated Android APK**.

## Core Alpha Architecture

| Subsystem | Module | Highlights |
| --- | --- | --- |
| **120 Hz Vehicle Physics** | `src/engine/physics/TruckPhysics.ts` | Deterministic fixed-timestep rigidbody & articulated heavy-vehicle simulation decoupled from rendering |
| **Drivetrain & 12-Speed Gearbox** | `src/engine/physics/Drivetrain.ts` | 12.8L turbo-diesel (`2500 Nm`), torque curve plateau, turbo spool lag, `R2 / R1 / N / 1..12` AMT/manual shifting, fuel & thermal model |
| **Air Brakes & Retarder** | `src/engine/physics/AirBrakes.ts` | Dual-circuit air pressure tanks (`0–10 bar`), low-air cockpit buzzer, ABS modulation, spring parking brake, 3-stage retarder |
| **Chassis & Air-Cab Suspension** | `src/engine/physics/Suspension.ts` | 4-corner wheel spring/damper travel, longitudinal dive/squat, corner body roll, independent European air-suspended cab mount |
| **5th-Wheel Articulated Trailer** | `src/engine/physics/TruckPhysics.ts` + `TrailerBuilder.ts` | Separate trailer rigidbody, kingpin constraint, jackknife warning/bumper stops, couple/uncouple toggle, animated landing gear, custom Atlas Cargo livery |
| **Walkable Driver Character** | `src/engine/driver/DriverCharacter.ts` | Hinged cab door open/close transition, 1st/3rd person walking around truck, footprint collision, footsteps, on-foot 5th-wheel coupling |
| **Cockpit & Live Mirrors** | `src/engine/vehicle/CabInteriorBuilder.ts` + `MirrorSystem.ts` | LHD European cab interior, animated wheel (±450°), live canvas TFT cluster, sleek wipers, real-time `WebGLRenderTarget` optical side mirrors |
| **Open Proving Ground** | `src/engine/world/WorldLayout.ts` + `WorldBuilder.ts` | Single-source-of-truth terrain & road network: 4-lane highway loop, 9.5% hill climb, speed bumps & moguls, slalom handling pad, logistics depot bays, day/night sky dome & streetlamps |
| **Procedural Web Audio** | `src/engine/audio/SoundEngine.ts` | Synthesized inline-6 diesel, turbo whistle, retarder growl, air hiss, shift clunk, turn relay, dual-tone European air horn, reverse beep, coupling slam, footsteps |
| **Native Android APK Shell** | `android/` + `scripts/build-apk-local.sh` | Pure Android SDK (`minSdk 24`, `targetSdk 35`), **zero external dependencies**, 100% offline virtual HTTPS asset loader, immersive landscape mode, native haptics & gravity tilt steering |

## Commands

```bash
npm install
npm test                    # Run Vitest physics suite
npm run build               # Type-check & build dist/
npm run sync:android        # Copy dist/ into android/app/src/main/assets/www/
bash scripts/build-apk-local.sh   # Compile, align & sign AtlasHaul-Alpha-debug.apk
```

## Controls (Touch & Keyboard)

- **Touch / Mobile**: Steering wheel (or buttons / phone tilt in Settings), proportional Gas & Brake pedals, Gear `+`/`−`, `AUTO`/`MAN`, Engine, Park (`P`), Lights, Indicators, Hazard, Wipers, Retarder, Horn, Couple/Detach, Exit/Enter Cab, virtual joystick on foot.
- **Keyboard (testing)**: `WASD` / Arrows, `Space`/`P` parking brake, `I` engine, `M` auto/man, `[`/`]` shift, `C` camera, `E` exit/enter cab, `T` couple/detach trailer, `L` lights, `Q`/`Z`/`X` indicators/hazard, `V` wipers, `R` retarder, `H` horn.

## Next Roadmap Steps

1. Multi-truck garage (4x2, 6x2, 6x4 chassis + American conventional frame).
2. Job/economy contract system, GPS route spline navigation, and AI traffic vehicles.
3. Rain/particle shaders, volumetric fog, tire skid marks, and persistent save profiles.
4. Release keystore signing & Play Store App Bundle (`AAB`) pipeline.
