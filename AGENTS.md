# AGENTS.md — Agent Guidelines for Simply Magic Area Card

This file defines mandatory instructions for AI coding agents working in the `hass-simply-magic-areas-card` (`simply-magic-area-card`) repository.

---

## 1. Mandatory Bidirectional Synchronization with `hass-magic_areas` (Zero-Drift Rule)

**The Simply Magic Area Card (`hass-simply-magic-areas-card`) and the main Home Assistant integration (`../hass-magic_areas`, repository `pinkfish/hass-simply-magic-areas`) MUST be kept 100% in sync at all times.**

Before considering any task, feature, bugfix, or refactor complete, you **must** verify and synchronize both sides:
1. **Companion Integration (`../hass-magic_areas`)**:
   - Cross-check entity naming (`simply_magic_areas_<translation_key>_<area_slug>`), `translation_key` values (`state`, `lighting_profile`, `system_control`, `sleep_mode`, `exterior_sleep_override`, `light`, `fan`), device identifiers (`("simply_magic_areas", "simply_magic_areas_<area_id>")`, manufacturer `"Simply Magic Areas"`), `AreaState` (`clear`, `occupied`, `extended`, `manual`), `LightingProfile` (`standard`, `sleep`, `bright`, `accented`), and state attributes (`lighting_profile`, `manual_control`, `exterior_override_until_sleep`) against `../hass-magic_areas/custom_components/simply_magic_areas/const.py` and `../hass-magic_areas/SYSTEM_SPEC.md`.
   - If a card change requires or implies a new entity, attribute, or behavior in the integration, update `../hass-magic_areas` (including `SYSTEM_SPEC.md`, `docs/`, `tasks.md`, and unit tests) in lockstep.
2. **Card Code & Documentation (`hass-simply-magic-areas-card`)**:
   - Keep [`src/simply-magic-area-card.ts`](src/simply-magic-area-card.ts), [`src/internal/simply_magic.ts`](src/internal/simply_magic.ts), [`src/internal/types.ts`](src/internal/types.ts), [`src/editor.ts`](src/editor.ts), and [`README.md`](README.md) aligned with all mechanisms in `../hass-magic_areas`.

> **Invariant**: `hass-simply-magic-areas-card` and `../hass-magic_areas` must never drift out of sync.

---

## 2. Verification & Quality Gates

Run the linter and production bundle build before completing any change or creating a commit/release:

```bash
# 1. Lint TypeScript sources and build Rollup bundle (dist/simply-magic-area-card.js)
npm run build
```

When publishing a GitHub release for HACS, always attach `dist/simply-magic-area-card.js` as a release asset.
