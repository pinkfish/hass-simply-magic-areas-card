/* eslint-disable @typescript-eslint/no-explicit-any */
import { LitElement, html, TemplateResult, css } from 'lit';
import { HomeAssistant, fireEvent, LovelaceCardEditor } from 'custom-card-helpers';

import { SimplyMagicCardConfig } from './internal/types';
import { customElement, property, state } from 'lit/decorators.js';

@customElement('simply-magic-area-card-editor')
export class SimplyMagicAreaCardEditor extends LitElement implements LovelaceCardEditor {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config?: SimplyMagicCardConfig;

  @state() private _helpers?: any;

  private _initialized = false;

  public setConfig(config: SimplyMagicCardConfig): void {
    this._config = config;

    this.loadCardHelpers();
  }

  protected shouldUpdate(): boolean {
    if (!this._initialized) {
      this._initialize();
    }

    return true;
  }

  get _area(): string {
    return this._config?.area || '';
  }

  get _show_camera(): boolean {
    return this._config?.show_camera !== false;
  }

  get _camera_entity(): string {
    return this._config?.camera_entity || '';
  }

  get _camera_view(): string {
    return this._config?.camera_view || 'auto';
  }

  protected render(): TemplateResult | void {
    if (!this.hass || !this._helpers) {
      return html``;
    }

    return html`
      <div class="editor-container">
        <ha-area-picker
          .curValue=${this._area}
          no-add
          .hass=${this.hass}
          .value=${this._area}
          .configValue=${'area'}
          label="Area to display"
          @value-changed=${this._valueChanged}
        >
        </ha-area-picker>
        <ha-formfield label="Show camera video background when available">
          <ha-switch
            .checked=${this._show_camera}
            .configValue=${'show_camera'}
            @change=${this._valueChanged}
          ></ha-switch>
        </ha-formfield>
        ${this._show_camera
          ? html`
              <ha-entity-picker
                .hass=${this.hass}
                .value=${this._camera_entity}
                .includeDomains=${['camera']}
                .configValue=${'camera_entity'}
                label="Camera entity override (optional — auto-detects Nest & BlueIris)"
                allow-custom-entity
                @value-changed=${this._valueChanged}
              ></ha-entity-picker>
              <ha-select
                label="Camera view mode"
                .value=${this._camera_view}
                .configValue=${'camera_view'}
                @selected=${this._valueChanged}
                @closed=${(ev: Event) => ev.stopPropagation()}
              >
                <mwc-list-item value="auto">Auto (Live for Nest, Proxy/Stream for BlueIris)</mwc-list-item>
                <mwc-list-item value="live">Live Stream</mwc-list-item>
              </ha-select>
            `
          : ''}
      </div>
    `;
  }

  private _initialize(): void {
    if (this.hass === undefined) return;
    if (this._config === undefined) return;
    if (this._helpers === undefined) return;
    this._initialized = true;
  }

  private async loadCardHelpers(): Promise<void> {
    this._helpers = await (window as any).loadCardHelpers();
  }

  private _valueChanged(ev): void {
    if (!this._config || !this.hass) {
      return;
    }
    const target = ev.target;
    const newValue =
      target.checked !== undefined
        ? target.checked
        : ev.detail?.value !== undefined
          ? ev.detail.value
          : target.value;
    if (this[`_${target.configValue}`] === newValue) {
      return;
    }
    if (target.configValue) {
      if (newValue === '' || newValue === undefined) {
        const tmpConfig = { ...this._config };
        delete tmpConfig[target.configValue];
        this._config = tmpConfig;
      } else {
        this._config = {
          ...this._config,
          [target.configValue]: newValue,
        };
      }
    }
    fireEvent(this, 'config-changed', { config: this._config });
  }

  static get styles() {
    return [
      css`
        .editor-container {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        ha-select,
        mwc-select {
          margin-bottom: 16px;
          display: block;
        }
      `,
    ];
  }
}
