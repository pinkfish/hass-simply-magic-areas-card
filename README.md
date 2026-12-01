# Simply Magic Area Card by [@pinkfish](https://www.github.com/pinkfish)

A Lovelace custom card for displaying and controlling areas managed by [Simply Magic Areas](https://www.github.com/pinkfish/hass-simply-magic-areas).

## Features
- **Dual-Sensor State & Lighting Profile Badges**:
  - Displays the area's primary presence state (`clear`, `occupied`, `extended`, `manual`) from `sensor.simply_magic_areas_state_<area_slug>`.
  - Displays a secondary badge for the active lighting profile (`sleep`, `bright`, `accented`) from `sensor.simply_magic_areas_lighting_profile_<area_slug>` (or `lighting_profile` state attribute).
  - Displays a red warning badge when `unhealthy_devices` or `ignored_stuck_sensors` is non-empty on `sensor.simply_magic_areas_state_<area_slug>` (e.g. a missing/dead Z-Wave node, depleted battery, unavailable light, or stuck `on` motion sensor), and surfaces `state_reason` and `profile_reason` in badge tooltips.
- **Entity Registry & Slug Resolution + Meta-Area Support**:
  - Automatically resolves Simply Magic Areas entities via the Home Assistant Entity/Device Registry and area name slugs, including Meta-Areas (`Interior`, `Exterior`, `Bedrooms`, `Global`).
- **System Control, Sleep Mode & Exterior Stay-On Controls**:
  - Top-right control menu shows whether the area is in `Auto`, `Manual (on/off)` (when an occupancy-held manual override is active), `Always On`, or `Always Off`.
  - When the area exposes a top-level **Sleep Mode** switch (`switch.simply_magic_areas_sleep_mode_<area>`) or **Exterior Override Until Sleep** switch (`switch.simply_magic_areas_exterior_sleep_override_<area>`), quick toggle buttons and menu actions are automatically surfaced on the card.
- **Actuator & Sensor Summary**:
  - Displays area temperature, humidity, and illuminance averages (preferring Simply Magic Areas aggregate sensors when available), active motion/occupancy/presence/moisture alerts, and one-tap light/fan group toggles.
- **Automatic Camera Video Background (Google Nest & BlueIris)**:
  - Automatically displays a live/auto video background for any area with a known camera (`show_camera` defaults to `true`, opt out with `show_camera: false`).
  - Supports both area-assigned streaming cameras (such as **Google Nest** cameras, defaulting to `camera_view: live`) and unassigned **BlueIris** cameras/groups (auto-matched by area name/slug/aliases while skipping offline BlueIris feeds where `Is Online: false`, defaulting to `camera_view: auto`).
  - Optional `camera_entity` and `camera_view` overrides are available in both YAML and the visual card editor.
