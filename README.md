# Simply Magic Area Card by [@pinkfish](https://www.github.com/pinkfish)

A Lovelace custom card for displaying and controlling areas managed by [Simply Magic Areas](https://www.github.com/pinkfish/hass-simply-magic-areas).

## Features
- **Dual-Sensor State & Lighting Profile Badges**:
  - Displays the area's primary presence state (`clear`, `occupied`, `extended`, `manual`) from `sensor.simply_magic_areas_state_<area_slug>`.
  - Displays a secondary badge for the active lighting profile (`sleep`, `bright`, `accented`) from `sensor.simply_magic_areas_lighting_profile_<area_slug>` (or `lighting_profile` state attribute).
  - Displays a red warning badge when `ignored_stuck_sensors` is non-empty on `sensor.simply_magic_areas_state_<area_slug>` (e.g. a Z-Wave PIR sensor with a depleted battery, stale `last_seen`, or stuck `on` state).
- **Entity Registry & Slug Resolution + Meta-Area Support**:
  - Automatically resolves Simply Magic Areas entities via the Home Assistant Entity/Device Registry and area name slugs, including Meta-Areas (`Interior`, `Exterior`, `Bedrooms`, `Global`).
- **System Control, Sleep Mode & Exterior Stay-On Controls**:
  - Top-right control menu shows whether the area is in `Auto`, `Manual (on/off)` (when an occupancy-held manual override is active), `Always On`, or `Always Off`.
  - When the area exposes a top-level **Sleep Mode** switch (`switch.simply_magic_areas_sleep_mode_<area>`) or **Exterior Override Until Sleep** switch (`switch.simply_magic_areas_exterior_sleep_override_<area>`), quick toggle buttons and menu actions are automatically surfaced on the card.
- **Actuator & Sensor Summary**:
  - Displays area temperature, humidity, and illuminance averages (preferring Simply Magic Areas aggregate sensors when available), active motion/occupancy/presence/moisture alerts, and one-tap light/fan group toggles.
