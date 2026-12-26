import { STRINGS } from '../core/i18n';
import { clamp, radToDeg } from '../core/math';
import type {
  CameraMode,
  ControlMode,
  DriverCameraMode,
  GameSettings,
  LightingState,
  PlayerMode,
  QualityTier,
  TruckTelemetry,
  WeatherMode,
} from '../core/types';
import type { InputManager } from '../input/InputManager';
import {
  DEPOT_WAREHOUSE,
  DOCK_BAYS,
  LOOP_CORNER_RADIUS,
  LOOP_HALF_WIDTH,
  LOOP_STRAIGHT_HALF_Z,
  getZoneKey,
} from '../world/WorldLayout';

export interface HudCallbacks {
  onStartDrive(): void;
  onOpenSettings(): void;
  onCycleCamera(): void;
  onToggleExitEnter(): void;
  onToggleDriverView(): void;
  onToggleCoupling(): void;
  onToggleEngine(): void;
  onToggleParking(): void;
  onToggleTransmission(): void;
  onShiftUp(): void;
  onShiftDown(): void;
  onToggleLights(): void;
  onToggleIndicator(side: 'left' | 'right' | 'hazard'): void;
  onToggleWipers(): void;
  onCycleRetarder(): void;
  onToggleMute(): void;
  onResetTruck(): void;
  onUpdateSettings(partial: Partial<GameSettings>): void;
  onLookDrag(dx: number, dy: number): void;
}

export class HudOverlay {
  private root: HTMLElement;
  private cb: HudCallbacks;
  private input: InputManager;
  private settingsOpen = false;
  private lastLang: string = '';

  // Cached DOM nodes
  private titleEl!: HTMLElement;
  private driveHudEl!: HTMLElement;
  private footHudEl!: HTMLElement;
  private settingsEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private toastTimer = 0;

  private speedValEl!: HTMLElement;
  private gearValEl!: HTMLElement;
  private rpmBarEl!: HTMLElement;
  private airBarEl!: HTMLElement;
  private fuelBarEl!: HTMLElement;
  private tempValEl!: HTMLElement;
  private zoneLabelEl!: HTMLElement;
  private warnBannerEl!: HTMLElement;
  private parkBtn!: HTMLButtonElement;
  private engineBtn!: HTMLButtonElement;
  private lightsBtn!: HTMLButtonElement;
  private retBtn!: HTMLButtonElement;
  private autoBtn!: HTMLButtonElement;
  private coupleBtn!: HTMLButtonElement;
  private indLBtn!: HTMLButtonElement;
  private indRBtn!: HTMLButtonElement;
  private hazBtn!: HTMLButtonElement;
  private wiperBtn!: HTMLButtonElement;
  private steerContainer!: HTMLElement;
  private wheelImg!: HTMLElement;
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private footEnterBtn!: HTMLButtonElement;
  private footCoupleBtn!: HTMLButtonElement;
  private camBtn!: HTMLButtonElement;
  private lookZone!: HTMLElement;

  // Steering wheel drag state
  private wheelDragging = false;
  private wheelPointerId = -1;
  private wheelAngle = 0;
  private wheelCenterX = 0;
  private wheelCenterY = 0;
  private wheelPrevAng = 0;

  // Look drag state
  private lookPointerId = -1;
  private lookPrevX = 0;
  private lookPrevY = 0;

  // Joystick drag state
  private joyPointerId = -1;
  private joyKnob!: HTMLElement;
  private windowListenersBound = false;

  constructor(root: HTMLElement, input: InputManager, cb: HudCallbacks) {
    this.root = root;
    this.input = input;
    this.cb = cb;
    this.renderSkeleton('ar');
  }

  private renderSkeleton(lang: 'ar' | 'en'): void {
    this.lastLang = lang;
    const s = STRINGS[lang];
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

    this.root.innerHTML = `
      <div id="touch-look-zone" class="look-zone"></div>

      <!-- TITLE OVERLAY -->
      <section id="title-overlay" class="title-overlay">
        <div class="title-card">
          <div class="title-badge">${s.alphaBadge} · EU 500</div>
          <h1 class="title-heading">${s.title}</h1>
          <p class="title-sub">${s.subtitle}</p>
          <div class="title-actions">
            <button id="btn-start-drive" class="btn-primary">${s.play}</button>
            <button id="btn-title-settings" class="btn-ghost">${s.settings}</button>
          </div>
        </div>
      </section>

      <!-- DRIVING HUD -->
      <section id="drive-hud" class="hud hidden">
        <!-- Top Row -->
        <div class="hud-top">
          <div class="minimap-wrap">
            <canvas id="minimap-canvas" width="124" height="124"></canvas>
            <div id="zone-label" class="zone-label">${s.zoneDepot}</div>
          </div>

          <div class="cluster-pill">
            <div class="cluster-main">
              <div class="speed-block">
                <span id="hud-speed" class="speed-num">0</span>
                <span class="speed-unit">${s.speedUnit}</span>
              </div>
              <div class="divider-v"></div>
              <div class="gear-block">
                <span id="hud-gear" class="gear-val">1</span>
                <button id="btn-auto-toggle" class="micro-pill">${s.modeAuto}</button>
              </div>
            </div>
            <div class="rpm-track"><div id="hud-rpm-bar" class="rpm-fill"></div></div>
            <div class="micro-meters">
              <span>${s.air} <i class="meter-track"><b id="hud-air-bar"></b></i></span>
              <span>${s.fuel} <i class="meter-track"><b id="hud-fuel-bar" class="fuel-fill"></b></i></span>
              <span id="hud-temp">86°C</span>
            </div>
          </div>

          <div class="top-actions">
            <button id="btn-cam" class="hud-chip">🎥 ${s.camChase}</button>
            <button id="btn-exit-cab" class="hud-chip accent">🚶 ${s.exitCab}</button>
            <button id="btn-settings" class="hud-chip icon-only" aria-label="${s.settings}">⚙</button>
          </div>
        </div>

        <div id="warn-banner" class="warn-banner hidden"></div>

        <!-- Bottom Action Dock -->
        <div class="hud-bottom">
          <div id="steer-container" class="steer-container"></div>

          <div class="center-switches">
            <div class="switch-row">
              <button id="btn-ind-l" class="sw-btn">◀</button>
              <button id="btn-hazard" class="sw-btn">⚠</button>
              <button id="btn-ind-r" class="sw-btn">▶</button>
              <button id="btn-lights" class="sw-btn">${s.lights}</button>
              <button id="btn-wipers" class="sw-btn">${s.wipers}</button>
            </div>
            <div class="switch-row">
              <button id="btn-engine" class="sw-btn on">${s.engineStop}</button>
              <button id="btn-park" class="sw-btn park-on">${s.parkBrake}</button>
              <button id="btn-retarder" class="sw-btn">${s.retarder} 0</button>
              <button id="btn-couple" class="sw-btn">${s.uncouple}</button>
              <button id="btn-horn" class="sw-btn">${s.horn}</button>
            </div>
          </div>

          <div class="pedals-cluster">
            <div class="shift-stack">
              <button id="btn-shift-up" class="shift-btn">+</button>
              <button id="btn-shift-down" class="shift-btn">−</button>
            </div>
            <button id="btn-brake" class="pedal pedal-brake" aria-label="Brake"><span>BRK</span></button>
            <button id="btn-gas" class="pedal pedal-gas" aria-label="Throttle"><span>GAS</span></button>
          </div>
        </div>
      </section>

      <!-- ON-FOOT DRIVER HUD -->
      <section id="foot-hud" class="hud hidden">
        <div class="hud-top">
          <div class="foot-hint">${s.walkHint}</div>
          <div class="top-actions">
            <button id="btn-foot-view" class="hud-chip">👁 ${s.view3p}</button>
            <button id="btn-foot-settings" class="hud-chip icon-only">⚙</button>
          </div>
        </div>
        <div class="hud-bottom">
          <div id="joystick-pad" class="joystick-pad">
            <div id="joystick-knob" class="joystick-knob"></div>
          </div>
          <div class="foot-actions">
            <button id="btn-foot-couple" class="btn-secondary hidden">${s.couplePrompt}</button>
            <button id="btn-foot-enter" class="btn-primary hidden">${s.enterPrompt}</button>
            <button id="btn-sprint" class="hud-chip sprint-btn">RUN</button>
          </div>
        </div>
      </section>

      <!-- SETTINGS DRAWER -->
      <div id="settings-drawer" class="settings-drawer hidden"></div>

      <!-- TOAST -->
      <div id="hud-toast" class="hud-toast hidden"></div>
    `;

    this.titleEl = this.root.querySelector('#title-overlay')!;
    this.driveHudEl = this.root.querySelector('#drive-hud')!;
    this.footHudEl = this.root.querySelector('#foot-hud')!;
    this.settingsEl = this.root.querySelector('#settings-drawer')!;
    this.toastEl = this.root.querySelector('#hud-toast')!;
    this.lookZone = this.root.querySelector('#touch-look-zone')!;

    this.speedValEl = this.root.querySelector('#hud-speed')!;
    this.gearValEl = this.root.querySelector('#hud-gear')!;
    this.rpmBarEl = this.root.querySelector('#hud-rpm-bar')!;
    this.airBarEl = this.root.querySelector('#hud-air-bar')!;
    this.fuelBarEl = this.root.querySelector('#hud-fuel-bar')!;
    this.tempValEl = this.root.querySelector('#hud-temp')!;
    this.zoneLabelEl = this.root.querySelector('#zone-label')!;
    this.warnBannerEl = this.root.querySelector('#warn-banner')!;
    this.parkBtn = this.root.querySelector('#btn-park')!;
    this.engineBtn = this.root.querySelector('#btn-engine')!;
    this.lightsBtn = this.root.querySelector('#btn-lights')!;
    this.retBtn = this.root.querySelector('#btn-retarder')!;
    this.autoBtn = this.root.querySelector('#btn-auto-toggle')!;
    this.coupleBtn = this.root.querySelector('#btn-couple')!;
    this.indLBtn = this.root.querySelector('#btn-ind-l')!;
    this.indRBtn = this.root.querySelector('#btn-ind-r')!;
    this.hazBtn = this.root.querySelector('#btn-hazard')!;
    this.wiperBtn = this.root.querySelector('#btn-wipers')!;
    this.steerContainer = this.root.querySelector('#steer-container')!;
    this.camBtn = this.root.querySelector('#btn-cam')!;
    this.footEnterBtn = this.root.querySelector('#btn-foot-enter')!;
    this.footCoupleBtn = this.root.querySelector('#btn-foot-couple')!;
    this.joyKnob = this.root.querySelector('#joystick-knob')!;

    this.minimapCanvas = this.root.querySelector('#minimap-canvas')!;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;

    this.bindCoreEvents();
    this.rebuildSteeringWidget(this.input.controlMode);
  }

  private bindCoreEvents(): void {
    const bindClick = (sel: string, fn: () => void): void => {
      this.root.querySelector(sel)?.addEventListener('click', (e) => {
        e.stopPropagation();
        fn();
      });
    };

    bindClick('#btn-start-drive', () => this.cb.onStartDrive());
    bindClick('#btn-title-settings', () => this.toggleSettings());
    bindClick('#btn-settings', () => this.toggleSettings());
    bindClick('#btn-foot-settings', () => this.toggleSettings());
    bindClick('#btn-cam', () => this.cb.onCycleCamera());
    bindClick('#btn-exit-cab', () => this.cb.onToggleExitEnter());
    bindClick('#btn-foot-enter', () => this.cb.onToggleExitEnter());
    bindClick('#btn-foot-view', () => this.cb.onToggleDriverView());
    bindClick('#btn-foot-couple', () => this.cb.onToggleCoupling());
    bindClick('#btn-couple', () => this.cb.onToggleCoupling());
    bindClick('#btn-engine', () => this.cb.onToggleEngine());
    bindClick('#btn-park', () => this.cb.onToggleParking());
    bindClick('#btn-auto-toggle', () => this.cb.onToggleTransmission());
    bindClick('#btn-shift-up', () => this.cb.onShiftUp());
    bindClick('#btn-shift-down', () => this.cb.onShiftDown());
    bindClick('#btn-lights', () => this.cb.onToggleLights());
    bindClick('#btn-ind-l', () => this.cb.onToggleIndicator('left'));
    bindClick('#btn-ind-r', () => this.cb.onToggleIndicator('right'));
    bindClick('#btn-hazard', () => this.cb.onToggleIndicator('hazard'));
    bindClick('#btn-wipers', () => this.cb.onToggleWipers());
    bindClick('#btn-retarder', () => this.cb.onCycleRetarder());

    // Multi-touch proportional hold buttons: Gas, Brake, Horn, Sprint
    this.bindHoldButton('#btn-gas', (on) => this.input.setTouchThrottle(on ? 1 : 0));
    this.bindHoldButton('#btn-brake', (on) => this.input.setTouchBrake(on ? 1 : 0));
    this.bindHoldButton('#btn-horn', (on) => this.input.setTouchHorn(on));
    this.bindHoldButton('#btn-sprint', (on) => this.input.setSprint(on));

    // Free camera look drag anywhere on canvas zone
    this.lookZone.addEventListener('pointerdown', (e) => {
      this.lookPointerId = e.pointerId;
      this.lookPrevX = e.clientX;
      this.lookPrevY = e.clientY;
    });

    if (!this.windowListenersBound) {
      this.windowListenersBound = true;
      window.addEventListener('pointermove', (e) => {
        if (e.pointerId === this.lookPointerId) {
          const dx = e.clientX - this.lookPrevX;
          const dy = e.clientY - this.lookPrevY;
          this.lookPrevX = e.clientX;
          this.lookPrevY = e.clientY;
          this.cb.onLookDrag(dx, dy);
        }
        if (e.pointerId === this.wheelPointerId && this.wheelDragging) {
          const ang = Math.atan2(e.clientY - this.wheelCenterY, e.clientX - this.wheelCenterX);
          let delta = ang - this.wheelPrevAng;
          if (delta > Math.PI) delta -= Math.PI * 2;
          if (delta < -Math.PI) delta += Math.PI * 2;
          this.wheelPrevAng = ang;
          this.wheelAngle = clamp(this.wheelAngle + delta, -2.35, 2.35);
          this.input.setWheelSteer(this.wheelAngle / 2.35);
          if (this.wheelImg) {
            this.wheelImg.style.transform = `rotate(${radToDeg(this.wheelAngle)}deg)`;
          }
        }
      });
      window.addEventListener('pointerup', (e) => {
        if (e.pointerId === this.lookPointerId) this.lookPointerId = -1;
        if (e.pointerId === this.wheelPointerId) {
          this.wheelDragging = false;
          this.wheelPointerId = -1;
        }
      });
      window.addEventListener('pointercancel', (e) => {
        if (e.pointerId === this.lookPointerId) this.lookPointerId = -1;
        if (e.pointerId === this.wheelPointerId) {
          this.wheelDragging = false;
          this.wheelPointerId = -1;
        }
      });
    }

    // Virtual joystick for walking as the driver
    const joyPad = this.root.querySelector('#joystick-pad') as HTMLElement;
    joyPad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.joyPointerId = e.pointerId;
      joyPad.setPointerCapture(e.pointerId);
      this.updateJoystick(joyPad, e.clientX, e.clientY);
    });
    joyPad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.updateJoystick(joyPad, e.clientX, e.clientY);
    });
    const resetJoy = (e: PointerEvent): void => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = -1;
      this.joyKnob.style.transform = 'translate(0px, 0px)';
      this.input.setJoystick(0, 0);
    };
    joyPad.addEventListener('pointerup', resetJoy);
    joyPad.addEventListener('pointercancel', resetJoy);
  }

  private updateJoystick(pad: HTMLElement, clientX: number, clientY: number): void {
    const r = pad.getBoundingClientRect();
    const maxR = r.width * 0.36;
    const dx = clientX - (r.left + r.width / 2);
    const dy = clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    const clampedD = Math.min(d, maxR);
    const nx = d > 0.001 ? dx / d : 0;
    const ny = d > 0.001 ? dy / d : 0;
    this.joyKnob.style.transform = `translate(${nx * clampedD}px, ${ny * clampedD}px)`;
    this.input.setJoystick((nx * clampedD) / maxR, -(ny * clampedD) / maxR);
  }

  private bindHoldButton(sel: string, cb: (pressed: boolean) => void): void {
    const el = this.root.querySelector(sel) as HTMLElement | null;
    if (!el) return;
    const down = (e: PointerEvent): void => {
      e.preventDefault();
      e.stopPropagation();
      el.classList.add('pressed');
      el.setPointerCapture(e.pointerId);
      cb(true);
    };
    const up = (e: PointerEvent): void => {
      e.stopPropagation();
      el.classList.remove('pressed');
      cb(false);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  rebuildSteeringWidget(mode: ControlMode): void {
    if (mode === 'wheel') {
      this.steerContainer.innerHTML = `
        <div id="touch-wheel" class="touch-wheel" aria-label="Steering Wheel">
          <div class="wheel-ring">
            <div class="wheel-spoke spoke-v"></div>
            <div class="wheel-spoke spoke-h"></div>
            <div class="wheel-hub">A</div>
          </div>
        </div>
      `;
      this.wheelImg = this.steerContainer.querySelector('#touch-wheel')!;
      this.wheelImg.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const rect = this.wheelImg.getBoundingClientRect();
        this.wheelCenterX = rect.left + rect.width / 2;
        this.wheelCenterY = rect.top + rect.height / 2;
        this.wheelPrevAng = Math.atan2(e.clientY - this.wheelCenterY, e.clientX - this.wheelCenterX);
        this.wheelDragging = true;
        this.wheelPointerId = e.pointerId;
      });
    } else if (mode === 'tilt') {
      this.steerContainer.innerHTML = `<div class="tilt-badge">📱 ${STRINGS[this.lastLang as 'ar' | 'en'].ctrlTilt}</div>`;
    } else {
      this.steerContainer.innerHTML = `
        <div class="steer-btns">
          <button id="btn-steer-left" class="steer-btn">◀</button>
          <button id="btn-steer-right" class="steer-btn">▶</button>
        </div>
      `;
      this.bindHoldButton('#btn-steer-left', (on) => this.input.setTouchSteerButton(on ? -1 : 0));
      this.bindHoldButton('#btn-steer-right', (on) => this.input.setTouchSteerButton(on ? 1 : 0));
    }
  }

  showToast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('hidden');
    this.toastTimer = 2.6;
  }

  toggleSettings(force?: boolean): void {
    this.settingsOpen = force ?? !this.settingsOpen;
    this.settingsEl.classList.toggle('hidden', !this.settingsOpen);
    if (this.settingsOpen) this.cb.onOpenSettings();
  }

  renderSettings(settings: GameSettings): void {
    if (!this.settingsOpen) return;
    const s = STRINGS[settings.language];
    this.settingsEl.innerHTML = `
      <div class="settings-panel">
        <div class="settings-head">
          <h2>${s.settings}</h2>
          <button id="set-close" class="hud-chip">${s.close}</button>
        </div>
        <div class="set-row">
          <label>${s.language}</label>
          <div class="seg">
            <button data-lang="ar" class="${settings.language === 'ar' ? 'active' : ''}">العربية</button>
            <button data-lang="en" class="${settings.language === 'en' ? 'active' : ''}">EN</button>
          </div>
        </div>
        <div class="set-row">
          <label>${s.controls}</label>
          <div class="seg">
            <button data-ctrl="buttons" class="${settings.controlMode === 'buttons' ? 'active' : ''}">${s.ctrlButtons}</button>
            <button data-ctrl="wheel" class="${settings.controlMode === 'wheel' ? 'active' : ''}">${s.ctrlWheel}</button>
            <button data-ctrl="tilt" class="${settings.controlMode === 'tilt' ? 'active' : ''}">${s.ctrlTilt}</button>
          </div>
        </div>
        <div class="set-row">
          <label>${s.timeOfDay} (${Math.floor(settings.timeOfDay)}:00)</label>
          <input id="set-time" type="range" min="0" max="24" step="0.25" value="${settings.timeOfDay}" />
        </div>
        <div class="set-row">
          <label>${s.autoTime}</label>
          <button id="set-autotime" class="hud-chip ${settings.autoTimeCycle ? 'accent' : ''}">${settings.autoTimeCycle ? 'ON' : 'OFF'}</button>
        </div>
        <div class="set-row">
          <label>${s.weather}</label>
          <div class="seg">
            <button data-weather="clear" class="${settings.weather === 'clear' ? 'active' : ''}">${s.weatherClear}</button>
            <button data-weather="wet" class="${settings.weather === 'wet' ? 'active' : ''}">${s.weatherWet}</button>
          </div>
        </div>
        <div class="set-row">
          <label>${s.cargo}</label>
          <div class="seg">
            <button data-cargo="1" class="${settings.cargoLoaded ? 'active' : ''}">${s.cargoLoaded}</button>
            <button data-cargo="0" class="${!settings.cargoLoaded ? 'active' : ''}">${s.cargoEmpty}</button>
          </div>
        </div>
        <div class="set-row">
          <label>${s.quality}</label>
          <div class="seg">
            <button data-qual="low" class="${settings.quality === 'low' ? 'active' : ''}">${s.qualLow}</button>
            <button data-qual="medium" class="${settings.quality === 'medium' ? 'active' : ''}">${s.qualMed}</button>
            <button data-qual="high" class="${settings.quality === 'high' ? 'active' : ''}">${s.qualHigh}</button>
          </div>
        </div>
        <div class="set-row">
          <button id="set-mute" class="hud-chip">${settings.muted ? s.audioOff : s.audioOn}</button>
          <button id="set-reset" class="hud-chip danger">${s.resetTruck}</button>
        </div>
      </div>
    `;

    this.settingsEl.querySelector('#set-close')?.addEventListener('click', () => this.toggleSettings(false));
    this.settingsEl.querySelectorAll('[data-lang]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const lang = (btn as HTMLElement).dataset.lang as 'ar' | 'en';
        this.cb.onUpdateSettings({ language: lang });
      }),
    );
    this.settingsEl.querySelectorAll('[data-ctrl]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const controlMode = (btn as HTMLElement).dataset.ctrl as ControlMode;
        this.cb.onUpdateSettings({ controlMode });
      }),
    );
    this.settingsEl.querySelectorAll('[data-weather]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const weather = (btn as HTMLElement).dataset.weather as WeatherMode;
        this.cb.onUpdateSettings({ weather });
      }),
    );
    this.settingsEl.querySelectorAll('[data-cargo]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const cargoLoaded = (btn as HTMLElement).dataset.cargo === '1';
        this.cb.onUpdateSettings({ cargoLoaded });
      }),
    );
    this.settingsEl.querySelectorAll('[data-qual]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const quality = (btn as HTMLElement).dataset.qual as QualityTier;
        this.cb.onUpdateSettings({ quality });
      }),
    );
    this.settingsEl.querySelector('#set-time')?.addEventListener('input', (e) => {
      const val = parseFloat((e.target as HTMLInputElement).value);
      this.cb.onUpdateSettings({ timeOfDay: val, autoTimeCycle: false });
    });
    this.settingsEl.querySelector('#set-autotime')?.addEventListener('click', () => {
      this.cb.onUpdateSettings({ autoTimeCycle: !settings.autoTimeCycle });
    });
    this.settingsEl.querySelector('#set-mute')?.addEventListener('click', () => this.cb.onToggleMute());
    this.settingsEl.querySelector('#set-reset')?.addEventListener('click', () => {
      this.cb.onResetTruck();
      this.toggleSettings(false);
    });
  }

  update(
    dt: number,
    playerMode: PlayerMode,
    camMode: CameraMode,
    driverCam: DriverCameraMode,
    settings: GameSettings,
    t: TruckTelemetry,
    lights: LightingState,
    canEnterDoor: boolean,
    canCoupleOnFoot: boolean,
    nowMs: number,
  ): void {
    if (this.lastLang !== settings.language) {
      this.renderSkeleton(settings.language);
      if (this.settingsOpen) this.renderSettings(settings);
    }
    const s = STRINGS[settings.language];

    // Toast countdown
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.classList.add('hidden');
    }

    this.titleEl.classList.toggle('hidden', playerMode !== 'title');
    this.driveHudEl.classList.toggle('hidden', playerMode !== 'driving');
    this.footHudEl.classList.toggle('hidden', playerMode !== 'on_foot');

    // Auto-center steering wheel gently when released
    if (!this.wheelDragging && this.input.controlMode === 'wheel' && this.wheelImg) {
      const centerRate = 3.2 + clamp(t.speedKmh / 40, 0, 2.5);
      this.wheelAngle *= Math.exp(-centerRate * dt);
      if (Math.abs(this.wheelAngle) < 0.01) this.wheelAngle = 0;
      this.input.setWheelSteer(this.wheelAngle / 2.35);
      this.wheelImg.style.transform = `rotate(${radToDeg(this.wheelAngle)}deg)`;
    }

    if (playerMode === 'driving') {
      this.speedValEl.textContent = String(Math.round(t.speedKmh));
      this.gearValEl.textContent = t.gearLabel;
      this.gearValEl.classList.toggle('reverse', t.gearIndex < 0);
      this.autoBtn.textContent = t.transmissionMode === 'auto' ? s.modeAuto : s.modeManual;
      this.rpmBarEl.style.width = `${clamp((t.rpm / t.redlineRpm) * 100, 0, 100)}%`;
      this.rpmBarEl.style.background = t.rpm > 1900 ? '#ef4444' : '#f59e0b';
      this.airBarEl.style.width = `${clamp((t.airPressureBar / 10) * 100, 0, 100)}%`;
      this.airBarEl.style.background = t.lowAirWarning ? '#ef4444' : '#22d3ee';
      this.fuelBarEl.style.width = `${clamp((t.fuelLiters / t.fuelCapacityL) * 100, 0, 100)}%`;
      this.tempValEl.textContent = `${Math.round(t.coolantTempC)}°C`;

      const camNames: Record<CameraMode, string> = {
        chase: s.camChase,
        interior: s.camInterior,
        hood: s.camHood,
        topdown: s.camTopdown,
      };
      this.camBtn.textContent = `🎥 ${camNames[camMode]}`;

      this.parkBtn.classList.toggle('park-on', t.parkingBrake);
      this.engineBtn.classList.toggle('on', t.engineRunning);
      this.engineBtn.textContent = t.engineRunning ? s.engineStop : s.engineStart;
      this.lightsBtn.textContent =
        lights.headlights === 0 ? s.lightsOff : lights.headlights === 1 ? s.lightsLow : s.lightsHigh;
      this.lightsBtn.classList.toggle('active', lights.headlights > 0);
      this.retBtn.textContent = `${s.retarder} ${t.retarderStage}`;
      this.retBtn.classList.toggle('active', t.retarderStage > 0);
      this.wiperBtn.classList.toggle('active', lights.wipers);

      const blink = Math.floor(nowMs / 380) % 2 === 0;
      this.indLBtn.classList.toggle('ind-on', (lights.indicatorLeft || lights.hazard) && blink);
      this.indRBtn.classList.toggle('ind-on', (lights.indicatorRight || lights.hazard) && blink);
      this.hazBtn.classList.toggle('active', lights.hazard);

      this.coupleBtn.textContent = t.trailerCoupled ? s.uncouple : s.couple;
      this.coupleBtn.classList.toggle('couple-ready', t.canCouple);

      // Warning banner
      if (t.jackknifeWarning) {
        this.warnBannerEl.textContent = `${s.jackknifeWarn} (${Math.round(Math.abs(radToDeg(t.articulationRad)))}°)`;
        this.warnBannerEl.classList.remove('hidden');
      } else if (t.lowAirWarning) {
        this.warnBannerEl.textContent = `${s.lowAirWarn} (${t.airPressureBar.toFixed(1)} bar)`;
        this.warnBannerEl.classList.remove('hidden');
      } else {
        this.warnBannerEl.classList.add('hidden');
      }

      // Named zone label
      const zKey = getZoneKey(t.x, t.z);
      const zMap = {
        depot: s.zoneDepot,
        highway: s.zoneHighway,
        hill: s.zoneHill,
        bumps: s.zoneBumps,
        slalom: s.zoneSlalom,
      };
      this.zoneLabelEl.textContent = zMap[zKey];

      this.drawMinimap(t);
    } else if (playerMode === 'on_foot') {
      const fv = this.root.querySelector('#btn-foot-view') as HTMLElement;
      if (fv) fv.textContent = `👁 ${driverCam === 'first_person' ? s.view1p : s.view3p}`;
      this.footEnterBtn.classList.toggle('hidden', !canEnterDoor);
      this.footCoupleBtn.classList.toggle('hidden', !canCoupleOnFoot);
    }
  }

  private drawMinimap(t: TruckTelemetry): void {
    const ctx = this.minimapCtx;
    const w = 124;
    const h = 124;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(11, 18, 28, 0.85)';
    ctx.fillRect(0, 0, w, h);

    // Map world (-420..+420) -> (0..124)
    const scale = w / 860;
    const mx = (wx: number): number => w / 2 + wx * scale;
    const mz = (wz: number): number => h / 2 - wz * scale;

    // Highway loop stroke
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(
      mx(-LOOP_HALF_WIDTH),
      mz(LOOP_STRAIGHT_HALF_Z + LOOP_CORNER_RADIUS),
      LOOP_HALF_WIDTH * 2 * scale,
      (LOOP_STRAIGHT_HALF_Z * 2 + LOOP_CORNER_RADIUS * 2) * scale,
      LOOP_CORNER_RADIUS * scale,
    );
    ctx.stroke();

    // Depot warehouse & dock bays
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(
      mx(DEPOT_WAREHOUSE.x - DEPOT_WAREHOUSE.width / 2),
      mz(DEPOT_WAREHOUSE.z + DEPOT_WAREHOUSE.length / 2),
      DEPOT_WAREHOUSE.width * scale,
      DEPOT_WAREHOUSE.length * scale,
    );
    ctx.fillStyle = '#22c55e';
    for (const bay of DOCK_BAYS) {
      ctx.fillRect(mx(bay.x) - 1.5, mz(bay.z) - 1.5, 3, 3);
    }

    // Bump lane marker
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(mx(-28), mz(90), 20 * scale, 165 * scale);

    // Trailer indicator
    ctx.save();
    ctx.translate(mx(t.trailerX), mz(t.trailerZ));
    ctx.rotate(t.trailerYaw);
    ctx.fillStyle = t.trailerCoupled ? '#e2e8f0' : '#f97316';
    ctx.fillRect(-2.2, -5.5, 4.4, 11);
    ctx.restore();

    // Tractor directional arrow
    ctx.save();
    ctx.translate(mx(t.x), mz(t.z));
    ctx.rotate(t.yaw);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(3.5, 4);
    ctx.lineTo(-3.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
