/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  mdiAlert,
  mdiChevronDown,
  mdiClockOutline,
  mdiFan,
  mdiFanOff,
  mdiHeadCog,
  mdiHome,
  mdiHomeOff,
  mdiHomePlus,
  mdiLightbulbMultiple,
  mdiLightbulbMultipleOff,
  mdiMotionSensor,
  mdiRun,
  mdiSleep,
  mdiToggleSwitch,
  mdiToggleSwitchOff,
  mdiWaterAlert,
  mdiWeatherNight,
  mdiWeatherSunny,
} from '@mdi/js';
import { classMap } from 'lit/directives/class-map.js';
import { styleMap } from 'lit/directives/style-map.js';
import type { Connection, HassEntity, UnsubscribeFunc } from 'home-assistant-js-websocket';
import memoizeOne from 'memoize-one';
import { LitElement, html, TemplateResult, css, PropertyValues, CSSResultGroup, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import {
  HomeAssistant,
  computeDomain,
  LovelaceCardEditor,
  getLovelace,
  STATES_OFF,
  isNumericState,
  formatNumber,
  navigate,
  forwardHaptic,
  LovelaceCard,
  turnOnOffEntity,
} from 'custom-card-helpers';

import type {
  SimplyMagicCardConfig,
  EntityRegistryEntry,
  AreaRegistryEntry,
  DeviceRegistryEntry,
} from './internal/types';
import { CARD_VERSION } from './const';
import { localize } from './localize/localize';
import { SimplyMagicAreaCardEditor } from './editor';
import parseAspectRatio, { blankBeforeUnit, isUnavailableState } from './internal/util';
import { subscribeAreaRegistry } from './internal/area_registry';
import { subscribeDeviceRegistry } from './internal/device_registry';
import { subscribeEntityRegistry } from './internal/entity_registry';
import { SubscribeMixin } from './internal/subscribe_mixin';
import { SimplyMagicLightingProfiles, SimplyMagicStates } from './internal/simply_magic';

export const DEFAULT_ASPECT_RATIO = '16:9';

const LIGHT_DOMAIN = 'light';
const FAN_DOMAIN = 'fan';
const SWITCH_DOMAIN = 'switch';
const SIMPLY_MAGIC_AREA_MANUFACTURER = 'Simply Magic Areas';
const SIMPLY_MAGIC_DOMAIN = 'simply_magic_areas';
const MAGIC_DEVICE_ID_PREFIX = 'simply_magic_areas_';
const SENSOR_DOMAIN = 'sensor';

const SENSOR_DOMAINS = [SENSOR_DOMAIN];

const ALERT_DOMAINS = [SENSOR_DOMAIN, 'binary_sensor'];

const TOGGLE_DOMAINS = [LIGHT_DOMAIN, FAN_DOMAIN];

const OTHER_DOMAINS = ['camera'];

const SWITCH_DOMAINS = [SWITCH_DOMAIN];

const META_AREAS: Record<string, { name: string; icon: string }> = {
  interior: { name: 'Interior', icon: 'mdi:home-floor-1' },
  exterior: { name: 'Exterior', icon: 'mdi:tree' },
  bedrooms: { name: 'Bedrooms', icon: 'mdi:bed' },
  global: { name: 'Global', icon: 'mdi:home-circle' },
};

export const DEVICE_CLASSES = {
  sensor: ['temperature', 'humidity', 'illuminance'],
  binary_sensor: ['motion', 'occupancy', 'presence', 'moisture'],
};

const DOMAIN_ICONS: Record<string, Record<string, string>> = {
  light: { on: mdiLightbulbMultiple, off: mdiLightbulbMultipleOff },
  switch: { on: mdiToggleSwitch, off: mdiToggleSwitchOff },
  fan: { on: mdiFan, off: mdiFanOff },
  binary_sensor: {
    motion: mdiRun,
    occupancy: mdiMotionSensor,
    presence: mdiMotionSensor,
    moisture: mdiWaterAlert,
  },
};

const slugifyArea = (value: string | undefined | null): string => {
  if (!value) {
    return '';
  }
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
};

/* eslint no-console: 0 */
console.info(
  `%c  SIMPLY-MAGIC-AREA-CARD \n%c  ${localize('common.version')} ${CARD_VERSION}    `,
  'color: orange; font-weight: bold; background: black',
  'color: white; font-weight: bold; background: dimgray',
);

// This puts your card into the UI card picker dialog
(window as any).customCards = (window as any).customCards || [];
(window as any).customCards.push({
  type: 'simply-magic-area-card',
  name: 'Simply Magic Area Card',
  description: 'Card displaying information about the current magic area',
});

// The simply magic areas card.
@customElement('simply-magic-area-card')
export class SimplyMagicAreaCard extends SubscribeMixin(LitElement) implements LovelaceCard {
  public static async getConfigElement(): Promise<LovelaceCardEditor> {
    await import('./editor');
    return document.createElement('simply-magic-area-card-editor') as SimplyMagicAreaCardEditor;
  }

  public static getStubConfig(): Record<string, unknown> {
    return {};
  }

  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() private _config!: SimplyMagicCardConfig;

  @state() private _entities?: EntityRegistryEntry[];

  @state() private _devices?: DeviceRegistryEntry[];

  @state() private _areas?: AreaRegistryEntry[];

  private _deviceClasses: { [key: string]: string[] } = DEVICE_CLASSES;

  private _ratio: {
    w: number;
    h: number;
  } | null = null;

  private _entitiesByDomain = memoizeOne(
    (
      areaId: string,
      devicesInArea: Set<string>,
      simplyMagicDevicesInArea: Set<string>,
      registryEntities: EntityRegistryEntry[],
      deviceClasses: { [key: string]: string[] },
      states: HomeAssistant['states'],
    ) => {
      const entitiesInArea = registryEntities.filter(
        (entry) =>
          !entry.entity_category &&
          !entry.hidden_by &&
          (entry.area_id
            ? entry.area_id === areaId
            : (entry.device_id &&
                (devicesInArea.has(entry.device_id) || simplyMagicDevicesInArea.has(entry.device_id)))),
      );

      const entitiesByDomain: { [domain: string]: HassEntity[] } = {};
      const magicByDomain: { [domain: string]: HassEntity[] } = {};

      for (const entity of entitiesInArea) {
        const domain = computeDomain(entity.entity_id);
        if (
          !TOGGLE_DOMAINS.includes(domain) &&
          !SENSOR_DOMAINS.includes(domain) &&
          !ALERT_DOMAINS.includes(domain) &&
          !OTHER_DOMAINS.includes(domain) &&
          !SWITCH_DOMAINS.includes(domain)
        ) {
          continue;
        }
        const stateObj: HassEntity | undefined = states[entity.entity_id];

        if (!stateObj) {
          continue;
        }

        if (
          (SENSOR_DOMAINS.includes(domain) || ALERT_DOMAINS.includes(domain)) &&
          !deviceClasses[domain].includes(stateObj.attributes.device_class || '')
        ) {
          continue;
        }

        if (!(domain in entitiesByDomain)) {
          entitiesByDomain[domain] = [];
          magicByDomain[domain] = [];
        }
        entitiesByDomain[domain].push(stateObj);
        if (simplyMagicDevicesInArea.has(entity.device_id ?? '')) {
          magicByDomain[domain].push(stateObj);
        }
      }

      return { entitiesByDomain, magicByDomain };
    },
  );

  private _stateIcon(state?: string) {
    switch (state) {
      case SimplyMagicStates.Clear:
        return mdiHomeOff;
      case SimplyMagicStates.Extended:
        return mdiClockOutline;
      case SimplyMagicStates.Sleep:
        return mdiSleep;
      case SimplyMagicStates.Occupied:
        return mdiHome;
      case SimplyMagicStates.Bright:
        return mdiWeatherSunny;
      case SimplyMagicStates.Accent:
      case SimplyMagicStates.Accented:
        return mdiHomePlus;
      case SimplyMagicStates.Manual:
        return mdiHeadCog;
      default:
        return mdiAlert;
    }
  }

  private _profileIcon(profile?: string) {
    switch (profile) {
      case SimplyMagicLightingProfiles.Sleep:
        return mdiSleep;
      case SimplyMagicLightingProfiles.Bright:
        return mdiWeatherSunny;
      case SimplyMagicLightingProfiles.Accented:
      case SimplyMagicStates.Accent:
        return mdiHomePlus;
      case SimplyMagicLightingProfiles.Standard:
      default:
        return mdiHome;
    }
  }

  private _simplyMagicState(): string {
    return this.hass.states[this._simplyMagicStateEntity()]?.state ?? SimplyMagicStates.Clear;
  }

  private _simplyMagicLightingProfile(): string {
    const profileEntity = this._simplyMagicLightingProfileEntity();
    if (profileEntity && this.hass.states[profileEntity]?.state) {
      return this.hass.states[profileEntity].state;
    }
    const stateObj = this.hass.states[this._simplyMagicStateEntity()];
    if (stateObj?.attributes?.lighting_profile) {
      return String(stateObj.attributes.lighting_profile);
    }
    if (
      stateObj?.state &&
      [
        SimplyMagicStates.Sleep,
        SimplyMagicStates.Bright,
        SimplyMagicStates.Accent,
        SimplyMagicStates.Accented,
      ].includes(stateObj.state as SimplyMagicStates)
    ) {
      return stateObj.state;
    }
    return SimplyMagicLightingProfiles.Standard;
  }

  private _isOn(domain: string, deviceClass?: string): HassEntity | undefined {
    const entities = this._entitiesByDomain(
      this._config!.area ?? '',
      this._devicesInArea(this._config!.area, this._devices! ?? []),
      this._simplyMagicDevice(this._config!.area, this._devices! ?? []),
      this._entities ?? [],
      this._deviceClasses,
      this.hass.states,
    );
    if (!entities || !(domain in entities.entitiesByDomain)) {
      if (domain === LIGHT_DOMAIN) {
        const directLight = this.hass.states[this._simplyMagicLightEntity()];
        if (directLight && !isUnavailableState(directLight.state) && !STATES_OFF.includes(directLight.state)) {
          return directLight;
        }
      } else if (domain === FAN_DOMAIN) {
        const directFan = this.hass.states[this._simplyMagicFanEntity()];
        if (directFan && !isUnavailableState(directFan.state) && !STATES_OFF.includes(directFan.state)) {
          return directFan;
        }
      }
      return undefined;
    }
    const toCheck: HassEntity[] = [];
    // If we have a magic entity use that for the device type.
    const magicEntity = entities.magicByDomain[domain].filter(
      (entity) => !deviceClass || entity.attributes.device_class === deviceClass,
    );
    if (magicEntity.length > 0) {
      toCheck.push(...magicEntity);
    } else {
      toCheck.push(
        ...entities.entitiesByDomain[domain].filter(
          (entity) => !deviceClass || entity.attributes.device_class === deviceClass,
        ),
      );
    }
    return toCheck.find((entity) => !isUnavailableState(entity.state) && !STATES_OFF.includes(entity.state));
  }

  private _average(domain: string, deviceClass?: string): string | undefined {
    const entities = this._entitiesByDomain(
      this._config!.area ?? '',
      this._devicesInArea(this._config!.area, this._devices ?? []),
      this._simplyMagicDevice(this._config!.area, this._devices ?? []),
      this._entities ?? [],
      this._deviceClasses,
      this.hass.states,
    );
    if (!entities || !(domain in entities.entitiesByDomain)) {
      return undefined;
    }
    let uom: string | undefined;
    // If we have a magic entity use that for the device type.
    const toCheck = entities.magicByDomain[domain].filter(
      (entity) => !deviceClass || entity.attributes.device_class === deviceClass,
    );
    if (toCheck.length === 0) {
      toCheck.push(
        ...entities.entitiesByDomain[domain].filter(
          (entity) => !deviceClass || entity.attributes.device_class === deviceClass,
        ),
      );
    }

    const values = toCheck.filter((entity) => {
      if (!isNumericState(entity) || isNaN(Number(entity.state))) {
        return false;
      }
      if (!uom) {
        uom = entity.attributes.unit_of_measurement;
        return true;
      }
      return entity.attributes.unit_of_measurement === uom;
    });
    if (!values.length) {
      return undefined;
    }
    const sum = values.reduce((total, entity) => total + Number(entity.state), 0);
    return `${formatNumber(sum / values.length, this.hass!.locale, {
      maximumFractionDigits: 1,
    })}${uom ? blankBeforeUnit(uom, this.hass!.locale) : ''}${uom || ''}`;
  }

  private _area = memoizeOne(
    (areaId: string | undefined, areas: AreaRegistryEntry[], devices: DeviceRegistryEntry[]): AreaRegistryEntry | null => {
      if (!areaId) {
        return null;
      }
      const found = areas.find(
        (area) =>
          area.area_id === areaId ||
          slugifyArea(area.area_id) === slugifyArea(areaId) ||
          slugifyArea(area.name) === slugifyArea(areaId),
      );
      if (found) {
        return found;
      }
      const lowerId = slugifyArea(areaId);
      const magicDev = devices.find(
        (device) =>
          device.manufacturer === SIMPLY_MAGIC_AREA_MANUFACTURER &&
          (slugifyArea(device.area_id) === lowerId ||
            slugifyArea(device.name_by_user || device.name) === lowerId ||
            device.identifiers?.some(
              ([domain, ident]) =>
                domain === SIMPLY_MAGIC_DOMAIN &&
                (ident === `${MAGIC_DEVICE_ID_PREFIX}${areaId}` ||
                  slugifyArea(ident.replace(MAGIC_DEVICE_ID_PREFIX, '')) === lowerId),
            )),
      );
      if (magicDev || lowerId in META_AREAS) {
        const metaInfo = META_AREAS[lowerId];
        return {
          area_id: areaId,
          floor_id: null,
          name: magicDev?.name_by_user || magicDev?.name || metaInfo?.name || areaId,
          picture: null,
          icon: metaInfo?.icon || 'mdi:home-assistant',
          labels: [],
          aliases: [],
        };
      }
      return null;
    },
  );

  private _devicesInArea = memoizeOne((areaId: string | undefined, devices: DeviceRegistryEntry[]) => {
    const magicDevices = this._simplyMagicDevice(areaId, devices);
    const allIds = new Set<string>(magicDevices);
    if (areaId) {
      for (const device of devices) {
        if (device.area_id === areaId) {
          allIds.add(device.id);
        }
      }
    }
    return allIds;
  });

  private _simplyMagicDevice = memoizeOne((areaId: string | undefined, devices: DeviceRegistryEntry[]) => {
    if (!areaId) {
      return new Set<string>();
    }
    const lowerId = slugifyArea(areaId);
    const areaObj = (this._areas ?? []).find((a) => a.area_id === areaId);
    const areaSlug = slugifyArea(areaObj?.name || areaId);
    return new Set(
      devices
        .filter(
          (device) =>
            device.manufacturer === SIMPLY_MAGIC_AREA_MANUFACTURER &&
            (device.area_id === areaId ||
              slugifyArea(device.name_by_user || device.name) === areaSlug ||
              slugifyArea(device.name_by_user || device.name) === lowerId ||
              device.identifiers?.some(
                ([domain, ident]) =>
                  domain === SIMPLY_MAGIC_DOMAIN &&
                  (ident === `${MAGIC_DEVICE_ID_PREFIX}${areaId}` ||
                    slugifyArea(ident.replace(MAGIC_DEVICE_ID_PREFIX, '')) === areaSlug ||
                    slugifyArea(ident.replace(MAGIC_DEVICE_ID_PREFIX, '')) === lowerId),
              )),
        )
        .map((device) => device.id),
    );
  });

  private _resolveMagicEntityId(domain: string, translationKey: string): string {
    const area = this._area(this._config?.area, this._areas ?? [], this._devices ?? []);
    const areaId = area?.area_id || this._config?.area || '';
    const areaSlug = slugifyArea(area?.name || areaId);
    const magicDeviceIds = this._simplyMagicDevice(this._config?.area, this._devices ?? []);
    const uniqueSuffix = `${MAGIC_DEVICE_ID_PREFIX}${translationKey}_`;

    if (this._entities) {
      const byDevice = this._entities.find(
        (entry) =>
          computeDomain(entry.entity_id) === domain &&
          ((entry.device_id && magicDeviceIds.has(entry.device_id)) || entry.area_id === areaId) &&
          (entry.translation_key === translationKey ||
            entry.unique_id === `${uniqueSuffix}${areaSlug}` ||
            entry.unique_id === `${uniqueSuffix}${slugifyArea(areaId)}` ||
            entry.entity_id.startsWith(`${domain}.${uniqueSuffix}`)),
      );
      if (byDevice) {
        return byDevice.entity_id;
      }
    }

    const candidates = [
      `${domain}.${MAGIC_DEVICE_ID_PREFIX}${translationKey}_${areaSlug}`,
      `${domain}.${MAGIC_DEVICE_ID_PREFIX}${translationKey}_${slugifyArea(areaId)}`,
      `${domain}.${MAGIC_DEVICE_ID_PREFIX}${translationKey}_${areaId}`,
    ];
    for (const candidate of candidates) {
      if (this.hass?.states && candidate in this.hass.states) {
        return candidate;
      }
    }
    return candidates[0];
  }

  public getCardSize(): number {
    return 3;
  }

  public setConfig(config: SimplyMagicCardConfig): void {
    if (!config) {
      throw new Error(localize('common.invalid_configuration'));
    }

    if (config.test_gui) {
      getLovelace().setEditMode(true);
    }

    this._deviceClasses = { ...DEVICE_CLASSES };
    if (config.sensor_classes) {
      this._deviceClasses.sensor = config.sensor_classes;
    }
    if (config.alert_classes) {
      this._deviceClasses.binary_sensor = config.alert_classes;
    }

    this._config = {
      name: 'SimplyMagic',
      ...config,
    };
  }

  protected shouldUpdate(changedProps: PropertyValues): boolean {
    if (changedProps.has('_config') || !this._config) {
      return true;
    }

    if (changedProps.has('_devices') || changedProps.has('_areas') || changedProps.has('_entities')) {
      return true;
    }

    if (!changedProps.has('hass')) {
      return false;
    }

    const oldHass = changedProps.get('hass') as HomeAssistant | undefined;

    if (!oldHass || oldHass.themes !== this.hass!.themes || oldHass.locale !== this.hass!.locale) {
      return true;
    }

    const watchedEntityIds = [
      this._simplyMagicStateEntity(),
      this._simplyMagicLightingProfileEntity(),
      this._simplyMagicControlEntity(),
      this._simplyMagicSleepModeEntity(),
      this._simplyMagicExteriorSleepOverrideEntity(),
      this._simplyMagicLightEntity(),
      this._simplyMagicFanEntity(),
    ];
    for (const entityId of watchedEntityIds) {
      if (entityId && oldHass.states[entityId] !== this.hass.states[entityId]) {
        return true;
      }
    }

    if (!this._devices || !this._entities) {
      return true;
    }

    const entities = this._entitiesByDomain(
      this._config.area ?? '',
      this._devicesInArea(this._config.area, this._devices),
      this._simplyMagicDevice(this._config.area, this._devices),
      this._entities,
      this._deviceClasses,
      this.hass.states,
    );

    for (const domainEntities of Object.values(entities.entitiesByDomain)) {
      for (const stateObj of domainEntities) {
        if (oldHass.states[stateObj.entity_id] !== stateObj) {
          return true;
        }
      }
    }

    return false;
  }

  public willUpdate(changedProps: PropertyValues) {
    if (changedProps.has('_config') || this._ratio === null) {
      this._ratio = this._config?.aspect_ratio ? parseAspectRatio(this._config?.aspect_ratio) : null;

      if (this._ratio === null || this._ratio.w <= 0 || this._ratio.h <= 0) {
        this._ratio = parseAspectRatio(DEFAULT_ASPECT_RATIO);
      }
    }
  }

  public hassSubscribe(): UnsubscribeFunc[] {
    return [
      subscribeAreaRegistry(this.hass!.connection as any as Connection, (areas) => {
        this._areas = areas;
      }),
      subscribeDeviceRegistry(this.hass!.connection as any as Connection, (devices) => {
        this._devices = devices;
      }),
      subscribeEntityRegistry(this.hass!.connection as any as Connection, (entries) => {
        this._entities = entries;
      }),
    ];
  }

  private _isCameraOnline(stateObj: HassEntity | undefined): boolean {
    if (!stateObj || isUnavailableState(stateObj.state)) {
      return false;
    }
    if (stateObj.attributes['Is Online'] === false || stateObj.attributes['Issue'] === true) {
      return false;
    }
    return true;
  }

  private _isBlueIrisCamera(stateObj: HassEntity): boolean {
    const attrs = stateObj.attributes || {};
    if (attrs['still_image_url'] || attrs['stream_source'] || attrs['Group Cameras'] !== undefined) {
      return true;
    }
    const dev = this._devices?.find((d) =>
      this._entities?.some((e) => e.entity_id === stateObj.entity_id && e.device_id === d.id),
    );
    return (dev?.manufacturer || '').toLowerCase().includes('blueiris');
  }

  private _resolveCameraEntity(
    area: AreaRegistryEntry,
    entitiesByDomain: { entitiesByDomain: { [domain: string]: HassEntity[] } },
  ): HassEntity | undefined {
    // Allow explicit opt-out with show_camera: false
    if (this._config.show_camera === false) {
      return undefined;
    }

    // 1. Explicit camera_entity override in card config
    if (this._config.camera_entity) {
      const explicit = this.hass.states[this._config.camera_entity];
      if (explicit && !isUnavailableState(explicit.state)) {
        return explicit;
      }
    }

    // 1b. Cameras explicitly exposed on sensor.simply_magic_areas_state_<area> attributes.cameras
    const stateObj = this.hass.states[this._simplyMagicStateEntity()];
    const stateCameras: string[] = Array.isArray(stateObj?.attributes?.cameras) ? stateObj.attributes.cameras : [];
    for (const camId of stateCameras) {
      const camSt = this.hass.states[camId];
      if (this._isCameraOnline(camSt)) {
        return camSt;
      }
    }

    // 2. Cameras directly assigned to this Home Assistant area (e.g. Google Nest or assigned BlueIris)
    const areaCameras = entitiesByDomain.entitiesByDomain.camera ?? [];
    if (areaCameras.length > 0) {
      const online = areaCameras.find((cam) => this._isCameraOnline(cam));
      if (online) {
        return online;
      }
      const available = areaCameras.find((cam) => !isUnavailableState(cam.state));
      if (available) {
        return available;
      }
    }

    // 3. Auto-match unassigned cameras (such as BlueIris cameras/groups) by area name, slug, or aliases
    const allCameras = Object.values(this.hass.states).filter(
      (st) => st.entity_id.startsWith('camera.') && this._isCameraOnline(st),
    );
    if (allCameras.length === 0) {
      return undefined;
    }

    const areaKeys = new Set<string>(
      [slugifyArea(area.area_id), slugifyArea(area.name), slugifyArea(this._config.area)].filter(Boolean),
    );
    const normalizedArea = Array.from(areaKeys).join(' ');

    // Meta-areas (Exterior / Global) -> prefer BlueIris "+All cameras" group if present
    if (areaKeys.has('exterior') || areaKeys.has('global')) {
      const allCamGroup = allCameras.find((cam) => {
        const biId = String(cam.attributes.id || '').toLowerCase();
        const eid = cam.entity_id.toLowerCase();
        return biId === 'index' || (eid.includes('all_cameras') && !eid.includes('cycle'));
      });
      if (allCamGroup) {
        return allCamGroup;
      }
    }

    // Build candidate keyword aliases for this area
    const keywords: string[] = [];
    for (const k of areaKeys) {
      keywords.push(k);
      const stripped = k.replace(/^outside_/, '');
      if (stripped && stripped !== k) {
        keywords.push(stripped);
      }
    }
    if (normalizedArea.includes('back_patio') || normalizedArea.includes('backyard') || normalizedArea.includes('patio')) {
      keywords.push('backdoor', 'bdoor', 'back', 'path');
    }
    if (normalizedArea.includes('front_yard') || normalizedArea.includes('driveway')) {
      keywords.push('driveway', 'drive', 'entry', 'front');
    }
    if (normalizedArea.includes('porch')) {
      keywords.push('porch_camera', 'porch', 'deck');
    }
    if (normalizedArea.includes('entry') || normalizedArea.includes('foyer')) {
      keywords.push('entry', 'front_door');
    }

    let bestCam: HassEntity | undefined;
    let bestScore = 0;

    for (const cam of allCameras) {
      const eidLower = cam.entity_id.toLowerCase();
      const biName = slugifyArea(String(cam.attributes.name || ''));
      const biId = slugifyArea(String(cam.attributes.id || ''));
      const friendly = slugifyArea(String(cam.attributes.friendly_name || ''));
      const isCycle = eidLower.includes('cycle') || biId.startsWith('@');
      const isGroup = cam.attributes['Group Cameras'] !== undefined && cam.attributes['Group Cameras'] !== 'N/A';

      if (biId === 'index' || eidLower.includes('all_cameras')) {
        continue;
      }

      let score = 0;
      for (const kw of keywords) {
        if (!kw || kw.length < 3) {
          continue;
        }
        if (biName === kw || biId === kw) {
          score = Math.max(score, 100);
        } else if (biName.includes(kw) || eidLower.includes(`_${kw}`) || friendly.includes(kw)) {
          score = Math.max(score, 70);
        }
      }

      if (score > 0) {
        // Prefer individual live cameras over multi-cam groups and non-cycle over cycle
        if (!isGroup) {
          score += 10;
        }
        if (isCycle) {
          score -= 20;
        }
        if (score > bestScore) {
          bestScore = score;
          bestCam = cam;
        }
      }
    }

    return bestCam;
  }

  private _resolveCameraView(cameraObj: HassEntity | undefined): string {
    if (this._config.camera_view) {
      return this._config.camera_view;
    }
    if (!cameraObj) {
      return 'auto';
    }
    // BlueIris cameras typically expose supported_features: 0 and stream via camera_proxy/MJPEG -> 'auto'
    if (this._isBlueIrisCamera(cameraObj)) {
      return 'auto';
    }
    // Google Nest and other streaming cameras (CAMERA_SUPPORT_STREAM = 2 or state === 'streaming') -> 'live'
    const supportedFeatures = Number(cameraObj.attributes.supported_features ?? 0);
    if (cameraObj.state === 'streaming' || (supportedFeatures & 2) !== 0) {
      return 'live';
    }
    return 'auto';
  }

  protected render(): TemplateResult | void {
    const entitiesByDomain = this._entitiesByDomain(
      this._config.area ?? '',
      this._devicesInArea(this._config.area, this._devices ?? []),
      this._simplyMagicDevice(this._config.area, this._devices ?? []),
      this._entities ?? [],
      this._deviceClasses,
      this.hass.states,
    );
    const area = this._area(this._config.area, this._areas ?? [], this._devices ?? []);

    if (area === null) {
      return html`
        <hui-warning> ${this.hass.localize('ui.card.area.area_not_found')} ${this._config.area} </hui-warning>
      `;
    }

    const sensors: TemplateResult[] = [];
    SENSOR_DOMAINS.forEach((domain) => {
      if (!(domain in entitiesByDomain.entitiesByDomain)) {
        return;
      }
      this._deviceClasses[domain].forEach((deviceClass) => {
        const avg = this._average(domain, deviceClass);
        if (!avg) {
          return;
        }
        sensors.push(html`
          <div class="sensor">
            <ha-domain-icon .hass=${this.hass} .domain=${domain} .deviceClass=${deviceClass}></ha-domain-icon>
            ${avg}
          </div>
        `);
      });
    });

    const cameraEntityObj = this._resolveCameraEntity(area, entitiesByDomain);
    const cameraEntityId = cameraEntityObj?.entity_id;
    const cameraView = this._resolveCameraView(cameraEntityObj);

    const controlEntityId = this._simplyMagicControlEntity();
    const lightEntityId = this._simplyMagicLightEntity();
    const sleepEntityId = this._simplyMagicSleepModeEntity();
    const exteriorOverrideEntityId = this._simplyMagicExteriorSleepOverrideEntity();

    const controlState = this.hass.states[controlEntityId]?.state ?? 'off';
    const lightStateObj = this.hass.states[lightEntityId];
    const lightState = lightStateObj?.state ?? 'off';
    const manualControl = lightStateObj?.attributes?.manual_control === true;
    const sleepSwitchObj = sleepEntityId ? this.hass.states[sleepEntityId] : undefined;
    const exteriorOverrideObj = exteriorOverrideEntityId ? this.hass.states[exteriorOverrideEntityId] : undefined;

    const magicStateEntityId = this._simplyMagicStateEntity();
    const magicStateObj = this.hass.states[magicStateEntityId];
    const magicState = magicStateObj?.state ?? SimplyMagicStates.Clear;
    const lightingProfileEntityId = this._simplyMagicLightingProfileEntity();
    const lightingProfileObj = this.hass.states[lightingProfileEntityId];
    const lightingProfile = this._simplyMagicLightingProfile();
    const stateReason: string | undefined = magicStateObj?.attributes?.state_reason;
    const profileReason: string | undefined = lightingProfileObj?.attributes?.profile_reason;
    const ignoredStuckSensors: string[] = Array.isArray(magicStateObj?.attributes?.ignored_stuck_sensors)
      ? magicStateObj.attributes.ignored_stuck_sensors
      : [];
    const unhealthyDevices: string[] = Array.isArray(magicStateObj?.attributes?.unhealthy_devices)
      ? magicStateObj.attributes.unhealthy_devices
      : [];
    const healthWarnings: string[] = [...unhealthyDevices, ...ignoredStuckSensors];
    const showProfileBadge =
      lightingProfile &&
      lightingProfile !== SimplyMagicLightingProfiles.Standard &&
      lightingProfile !== magicState;

    const controlLabel =
      controlState !== 'on'
        ? lightState === 'on'
          ? 'Always On'
          : 'Always Off'
        : manualControl
          ? `Manual (${lightState})`
          : 'Auto';

    const imageClass = area.picture || cameraEntityId;
    return html`
      <ha-card
        class=${imageClass ? 'image' : ''}
        style=${styleMap({
          paddingBottom: imageClass ? '0' : `${((100 * this._ratio!.h) / this._ratio!.w).toFixed(2)}%`,
        })}
      >
        ${area.picture || cameraEntityId
          ? html`
              <hui-image
                .config=${this._config}
                .hass=${this.hass}
                .image=${cameraEntityId ? undefined : area.picture ? area.picture : undefined}
                .cameraImage=${cameraEntityId}
                .cameraView=${cameraView}
                .aspectRatio=${this._config.aspect_ratio || DEFAULT_ASPECT_RATIO}
              ></hui-image>
            `
          : area.icon
            ? html`
                <div class="icon-container">
                  <ha-icon icon=${area.icon}></ha-icon>
                </div>
              `
            : nothing}

        <div
          class="container ${classMap({
            navigate: this._config.navigation_path !== undefined,
          })}"
          @click=${this._handleNavigation}
        >
          <div class="top">
            <div class="alerts">
              ${ALERT_DOMAINS.map((domain) => {
                if (domain === SENSOR_DOMAIN) {
                  return html`
                    <ha-svg-icon
                      .path=${this._stateIcon(magicState)}
                      class="select state-${magicState}"
                      title=${`State: ${magicState}${stateReason ? ` (${stateReason})` : ''} | Profile: ${lightingProfile}${profileReason ? ` (${profileReason})` : ''}`}
                      state=${magicState}
                      entityId=${magicStateEntityId}
                    ></ha-svg-icon>
                    ${showProfileBadge
                      ? html`
                          <ha-svg-icon
                            .path=${this._profileIcon(lightingProfile)}
                            class="select profile-badge profile-${lightingProfile}"
                            title=${`Lighting Profile: ${lightingProfile}${profileReason ? ` (${profileReason})` : ''}`}
                            state=${lightingProfile}
                            entityId=${lightingProfileEntityId}
                          ></ha-svg-icon>
                        `
                      : nothing}
                    ${healthWarnings.length > 0
                      ? html`
                          <ha-svg-icon
                            .path=${mdiAlert}
                            class="select stuck-sensor-badge"
                            title=${`Device health warnings: ${healthWarnings.join(' | ')}`}
                            entityId=${magicStateEntityId}
                          ></ha-svg-icon>
                        `
                      : nothing}
                  `;
                }
                if (!(domain in entitiesByDomain.entitiesByDomain)) {
                  return nothing;
                }
                return this._deviceClasses[domain].map((deviceClass) => {
                  const entity = this._isOn(domain, deviceClass);
                  return entity
                    ? html`
                        <ha-state-icon
                          class="alert"
                          .hass=${this.hass}
                          .stateObj=${entity}
                          entityId=${entity ? entity.entity_id : 'off'}
                        ></ha-state-icon>
                      `
                    : nothing;
                });
              })}
            </div>
            <div class="controls">
              <ha-button-menu fixed @click=${(ev: Event) => ev.stopPropagation()}>
                <ha-button slot="trigger">
                  <div control=${controlState} lights=${lightState}>${controlLabel}</div>
                  <ha-svg-icon slot="trailingIcon" .path=${mdiChevronDown}></ha-svg-icon>
                </ha-button>
                <ha-list-item graphic="icon" @click=${this._handleChangeControl} .state=${'auto'}>
                  <ha-svg-icon .path=${mdiHeadCog} slot="graphic"></ha-svg-icon>
                  Auto
                </ha-list-item>
                <ha-list-item graphic="icon" @click=${this._handleChangeControl} .state=${'on'}>
                  <ha-svg-icon .path=${mdiLightbulbMultiple} slot="graphic"></ha-svg-icon>
                  Always On
                </ha-list-item>
                <ha-list-item graphic="icon" @click=${this._handleChangeControl} .state=${'off'}>
                  <ha-svg-icon .path=${mdiLightbulbMultipleOff} slot="graphic"></ha-svg-icon>
                  Always Off
                </ha-list-item>
                ${sleepSwitchObj
                  ? html`
                      <ha-list-item graphic="icon" @click=${this._handleChangeControl} .state=${'toggle_sleep'}>
                        <ha-svg-icon .path=${mdiSleep} slot="graphic"></ha-svg-icon>
                        ${sleepSwitchObj.state === 'on' ? 'Disable Sleep Mode' : 'Enable Sleep Mode'}
                      </ha-list-item>
                    `
                  : nothing}
                ${exteriorOverrideObj
                  ? html`
                      <ha-list-item
                        graphic="icon"
                        @click=${this._handleChangeControl}
                        .state=${'toggle_exterior_override'}
                      >
                        <ha-svg-icon .path=${mdiWeatherNight} slot="graphic"></ha-svg-icon>
                        ${exteriorOverrideObj.state === 'on'
                          ? 'Clear Stay-On Until Sleep'
                          : 'Keep On Until House Sleep'}
                      </ha-list-item>
                    `
                  : nothing}
              </ha-button-menu>
            </div>
          </div>
          <div class="bottom">
            <div>
              <div class="name">${area.name}</div>
              ${sensors.length ? html`<div class="sensors">${sensors}</div>` : ''}
            </div>
            <div class="buttons">
              ${sleepSwitchObj
                ? html`
                    <ha-icon-button
                      class=${sleepSwitchObj.state === 'on' ? 'on' : 'off'}
                      .path=${mdiSleep}
                      title=${sleepSwitchObj.state === 'on' ? 'Sleep Mode: On' : 'Sleep Mode: Off'}
                      entityId=${sleepSwitchObj.entity_id}
                      @click=${this._toggleSleepMode}
                    >
                    </ha-icon-button>
                  `
                : nothing}
              ${exteriorOverrideObj
                ? html`
                    <ha-icon-button
                      class=${exteriorOverrideObj.state === 'on' ? 'on' : 'off'}
                      .path=${mdiWeatherNight}
                      title=${exteriorOverrideObj.state === 'on'
                        ? 'Override Until Sleep: On'
                        : 'Override Until Sleep: Off'}
                      entityId=${exteriorOverrideObj.entity_id}
                      @click=${this._toggleExteriorOverride}
                    >
                    </ha-icon-button>
                  `
                : nothing}
              ${TOGGLE_DOMAINS.map((domain) => {
                const hasDomainEntity =
                  domain in entitiesByDomain.entitiesByDomain ||
                  (domain === LIGHT_DOMAIN && this.hass.states[this._simplyMagicLightEntity()] !== undefined) ||
                  (domain === FAN_DOMAIN && this.hass.states[this._simplyMagicFanEntity()] !== undefined);
                if (!hasDomainEntity) {
                  return '';
                }

                const on = this._isOn(domain);
                return html`
                  <ha-icon-button
                    class=${on ? 'on' : 'off'}
                    .path=${DOMAIN_ICONS[domain][on ? 'on' : 'off']}
                    .domain=${domain}
                    entityId=${on ? on.entity_id : 'off'}
                    @click=${this._toggle}
                  >
                  </ha-icon-button>
                `;
              })}
            </div>
          </div>
        </div>
      </ha-card>
    `;
  }

  private _handleChangeControl(ev: Event) {
    ev.stopPropagation();
    const state = (ev.currentTarget as any).state as string;
    if (state === 'toggle_sleep') {
      const sleepEntityId = this._simplyMagicSleepModeEntity();
      const sleepObj = this.hass.states[sleepEntityId];
      if (sleepObj) {
        turnOnOffEntity(this.hass, sleepEntityId, sleepObj.state !== 'on');
      }
      return;
    }
    if (state === 'toggle_exterior_override') {
      const overrideEntityId = this._simplyMagicExteriorSleepOverrideEntity();
      const overrideObj = this.hass.states[overrideEntityId];
      if (overrideObj) {
        turnOnOffEntity(this.hass, overrideEntityId, overrideObj.state !== 'on');
      }
      return;
    }

    let controlState = true;
    let lightState = true;
    switch (state) {
      case 'auto':
        controlState = true;
        lightState = true;
        break;
      case 'on':
        controlState = false;
        lightState = true;
        break;
      case 'off':
        controlState = false;
        lightState = false;
        break;
      default:
        return;
    }
    const controlEntityId = this._simplyMagicControlEntity();
    if (this.hass.states[controlEntityId]) {
      turnOnOffEntity(this.hass, controlEntityId, controlState);
    }
    if (!controlState) {
      const lightEntityId = this._simplyMagicLightEntity();
      if (this.hass.states[lightEntityId]) {
        turnOnOffEntity(this.hass, lightEntityId, lightState);
      } else if (this._config?.area) {
        this.hass.callService(LIGHT_DOMAIN, lightState ? 'turn_on' : 'turn_off', undefined, {
          area_id: this._config.area,
        });
      }
    }
  }

  private _simplyMagicControlEntity(): string {
    return this._resolveMagicEntityId(SWITCH_DOMAIN, 'system_control');
  }

  private _simplyMagicLightEntity(): string {
    return this._resolveMagicEntityId(LIGHT_DOMAIN, 'light');
  }

  private _simplyMagicFanEntity(): string {
    return this._resolveMagicEntityId(FAN_DOMAIN, 'fan');
  }

  private _simplyMagicStateEntity(): string {
    return this._resolveMagicEntityId(SENSOR_DOMAIN, 'state');
  }

  private _simplyMagicLightingProfileEntity(): string {
    return this._resolveMagicEntityId(SENSOR_DOMAIN, 'lighting_profile');
  }

  private _simplyMagicSleepModeEntity(): string {
    return this._resolveMagicEntityId(SWITCH_DOMAIN, 'sleep_mode');
  }

  private _simplyMagicExteriorSleepOverrideEntity(): string {
    return this._resolveMagicEntityId(SWITCH_DOMAIN, 'exterior_sleep_override');
  }

  private _handleNavigation() {
    if (this._config!.navigation_path) {
      navigate(this, this._config!.navigation_path);
    }
  }

  private _toggleSleepMode(ev: Event) {
    ev.stopPropagation();
    const sleepEntityId = this._simplyMagicSleepModeEntity();
    const sleepObj = this.hass.states[sleepEntityId];
    if (sleepObj) {
      turnOnOffEntity(this.hass, sleepEntityId, sleepObj.state !== 'on');
      forwardHaptic('light');
    }
  }

  private _toggleExteriorOverride(ev: Event) {
    ev.stopPropagation();
    const overrideEntityId = this._simplyMagicExteriorSleepOverrideEntity();
    const overrideObj = this.hass.states[overrideEntityId];
    if (overrideObj) {
      turnOnOffEntity(this.hass, overrideEntityId, overrideObj.state !== 'on');
      forwardHaptic('light');
    }
  }

  private _toggle(ev: Event) {
    ev.stopPropagation();
    const domain = (ev.currentTarget as any).domain as string;
    if (TOGGLE_DOMAINS.includes(domain)) {
      const isCurrentlyOn = Boolean(this._isOn(domain));
      const magicEntityId =
        domain === LIGHT_DOMAIN
          ? this._simplyMagicLightEntity()
          : domain === FAN_DOMAIN
            ? this._simplyMagicFanEntity()
            : '';
      if (magicEntityId && this.hass.states[magicEntityId]) {
        turnOnOffEntity(this.hass, magicEntityId, !isCurrentlyOn);
      } else {
        this.hass.callService(domain, isCurrentlyOn ? 'turn_off' : 'turn_on', undefined, {
          area_id: this._config!.area,
        });
      }
    }
    forwardHaptic('light');
  }

  static get styles(): CSSResultGroup {
    return css`
      ha-card {
        overflow: hidden;
        position: relative;
        background-size: cover;
      }

      hui-image {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      .container {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        position: absolute;
        top: 0;
        bottom: 0;
        left: 0;
        right: 0;
        background: linear-gradient(0, rgba(33, 33, 33, 0.9) 0%, rgba(33, 33, 33, 0) 45%);
      }

      ha-card:not(.image) .container::before {
        position: absolute;
        content: '';
        width: 100%;
        height: 100%;
        background-color: var(--sidebar-selected-icon-color);
        opacity: 0.12;
      }

      .icon-container {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .icon-container ha-icon {
        --mdc-icon-size: 60px;
        color: var(--sidebar-selected-icon-color);
      }

      .sensors {
        color: #e3e3e3;
        font-size: 16px;
        --mdc-icon-size: 24px;
        opacity: 0.6;
        margin-top: 8px;
      }

      .buttons {
        min-width: 100px;
        display: flex;
        justify-content: flex-end;
      }

      .sensor {
        white-space: nowrap;
        float: left;
        margin-right: 4px;
        margin-inline-end: 4px;
        margin-inline-start: initial;
      }

      .alerts {
        padding: 16px;
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .top {
        display: flex;
      }

      .controls {
        display: flex;
        flex-grow: 2;
        flex-direction: row;
        justify-content: flex-end;
      }

      .select {
        border-radius: 50%;
        background-color: green;
        padding: 8px;
        color: white;
      }

      .select.state-clear {
        background-color: #616161;
      }

      .select.state-occupied {
        background-color: #2e7d32;
      }

      .select.state-extended {
        background-color: #ef6c00;
      }

      .select.state-manual {
        background-color: #8e24aa;
      }

      .select.profile-sleep {
        background-color: #283593;
      }

      .select.profile-bright {
        background-color: #f9a825;
      }

      .select.profile-accented,
      .select.profile-accent {
        background-color: #00838f;
      }

      .select.stuck-sensor-badge {
        background-color: #c62828;
      }

      ha-state-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        position: relative;
      }

      .alerts ha-state-icon {
        background: var(--accent-color);
        color: var(--text-accent-color, var(--text-primary-color));
        padding: 8px;
        margin-right: 4px;
        margin-inline-end: 4px;
        margin-inline-start: initial;
        border-radius: 50%;
      }

      .name {
        color: white;
        font-size: 24px;
      }

      .bottom {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 16px;
      }

      .navigate {
        cursor: pointer;
      }

      ha-icon-button {
        color: white;
        background-color: var(--area-button-color, #727272b2);
        border-radius: 50%;
        margin-left: 8px;
        margin-inline-start: 8px;
        margin-inline-end: initial;
        --mdc-icon-button-size: 44px;
      }
      .on {
        color: var(--state-light-active-color);
      }
    `;
  }
}
