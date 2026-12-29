class_name TruckController
extends VehicleBody3D

## Realistic European 4x2 Cab-Over Tractor built on Godot 4 VehicleBody3D + VehicleWheel3D.
## Combines native raycast suspension & tire friction with a custom 12.8L turbo-diesel torque
## curve, 12-speed AMT/manual gearbox, dual-circuit air brakes, retarder & air-suspended cab.

signal gear_shifted(from_label: String, to_label: String)
signal engine_toggled(running: bool)
signal air_released(strength: float)
signal park_toggled(engaged: bool)
signal bump_felt(intensity: float)

const IDLE_RPM := 600.0
const REDLINE_RPM := 2200.0
const PEAK_TORQUE_NM := 2500.0
const FINAL_DRIVE := 2.85
const WHEEL_RADIUS := 0.525
const MAX_STEER_RAD := 0.62

const FORWARD_RATIOS: Array[float] = [
	11.73, 9.21, 7.09, 5.57, 4.35, 3.41, 2.70, 2.12, 1.63, 1.28, 1.00, 0.78
]

# State
var engine_running: bool = true
var rpm: float = IDLE_RPM
var torque_nm: float = 0.0
var turbo_boost_bar: float = 0.0
var gear_index: int = 1 # -2=R2, -1=R1, 0=N, 1..12
var auto_transmission: bool = true
var shift_timer: float = 0.0
var shift_cooldown: float = 0.0

var fuel_liters: float = 680.0
var fuel_capacity: float = 800.0
var coolant_temp_c: float = 86.0
var odometer_km: float = 0.0

# Air brakes & retarder
var air_pressure_bar: float = 9.0
var parking_brake: bool = true
var retarder_stage: int = 0
var abs_active: bool = false
var _was_braking_hard: bool = false

# Lighting state
var headlights_level: int = 1 # 0 off, 1 low, 2 high
var ind_left: bool = false
var ind_right: bool = false
var hazard: bool = false
var wipers_on: bool = false

# Inputs (set by GameManager each frame)
var input_throttle: float = 0.0
var input_brake: float = 0.0
var input_steer: float = 0.0
var input_horn: bool = false

# Dynamic cab air-spring oscillator
var cab_pitch: float = 0.0
var _cab_pitch_vel: float = 0.0
var cab_roll: float = 0.0
var _cab_roll_vel: float = 0.0
var cab_bounce_y: float = 0.0
var _cab_bounce_vel: float = 0.0
var _prev_speed: float = 0.0
var _prev_yaw_rate: float = 0.0
var _steer_smooth: float = 0.0

# Visual node refs (assigned in scene setup)
var cab_mount: Node3D
var door_pivot: Node3D
var steering_wheel_node: Node3D
var spot_l: SpotLight3D
var spot_r: SpotLight3D
var dome_light: OmniLight3D
var wheel_fl: VehicleWheel3D
var wheel_fr: VehicleWheel3D
var wheel_rl: VehicleWheel3D
var wheel_rr: VehicleWheel3D
var fifth_wheel_anchor: Marker3D
var dashboard_hud: DashboardHUD
var door_open_frac: float = 0.0
var surface_grip_scale: float = 1.0
var is_night: bool = false

func _ready() -> void:
	mass = 7850.0
	center_of_mass_mode = RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
	center_of_mass = Vector3(0.0, 0.95, 0.25)
	linear_damp = 0.08
	angular_damp = 0.35

func get_gear_label(idx: int = gear_index) -> String:
	if idx == 0: return "N"
	if idx == -1: return "R1"
	if idx == -2: return "R2"
	return str(idx)

func get_gear_ratio(idx: int = gear_index) -> float:
	if idx == 0: return 0.0
	if idx == -1: return -10.78
	if idx == -2: return -8.46
	return FORWARD_RATIOS[clampi(idx - 1, 0, FORWARD_RATIOS.size() - 1)]

func get_speed_ms() -> float:
	return linear_velocity.dot(global_transform.basis.z)

func get_speed_kmh() -> float:
	return absf(get_speed_ms()) * 3.6

func get_low_air_warning() -> bool:
	return air_pressure_bar < 5.5

func toggle_engine() -> void:
	if engine_running:
		engine_running = false
		torque_nm = 0.0
		turbo_boost_bar = 0.0
		engine_toggled.emit(false)
	elif fuel_liters > 0.1:
		engine_running = true
		rpm = IDLE_RPM + 130.0
		engine_toggled.emit(true)

func toggle_parking_brake() -> void:
	parking_brake = not parking_brake
	park_toggled.emit(parking_brake)
	air_released.emit(0.85 if parking_brake else 0.65)

func set_parking_brake(engaged: bool) -> void:
	if parking_brake == engaged: return
	parking_brake = engaged
	park_toggled.emit(engaged)
	air_released.emit(0.7)

func cycle_retarder() -> int:
	retarder_stage = (retarder_stage + 1) % 4
	return retarder_stage

func shift_to(target: int) -> bool:
	var clamped := clampi(target, -2, 12)
	if clamped == gear_index: return false
	var old_lbl := get_gear_label()
	gear_index = clamped
	shift_timer = 0.22
	shift_cooldown = 0.50
	gear_shifted.emit(old_lbl, get_gear_label())
	return true

func shift_up() -> bool:
	return shift_to(gear_index + 1)

func shift_down() -> bool:
	return shift_to(gear_index - 1)

static func evaluate_torque_curve(r: float) -> float:
	r = clampf(r, 500.0, 2300.0)
	if r < 900.0:
		return PEAK_TORQUE_NM * (0.58 + 0.34 * clampf((r - 500.0) / 400.0, 0.0, 1.0))
	if r <= 1450.0:
		return PEAK_TORQUE_NM * (0.94 + 0.06 * sin(((r - 900.0) / 550.0) * PI))
	if r <= 1900.0:
		return PEAK_TORQUE_NM * (0.98 - 0.18 * ((r - 1450.0) / 450.0))
	return PEAK_TORQUE_NM * maxf(0.15, 0.80 - 0.62 * ((r - 1900.0) / 300.0))

func _physics_process(delta: float) -> void:
	if shift_timer > 0.0: shift_timer = maxf(0.0, shift_timer - delta)
	if shift_cooldown > 0.0: shift_cooldown = maxf(0.0, shift_cooldown - delta)

	var fwd_speed := get_speed_ms()
	var abs_speed := absf(fwd_speed)
	odometer_km += (abs_speed * delta) / 1000.0

	# Speed-sensitive steering (note: in Godot VehicleBody3D, positive steering turns LEFT)
	var steer_scale := clampf(1.0 - (abs_speed - 7.0) * 0.02, 0.35, 1.0)
	var target_steer := -clampf(input_steer, -1.0, 1.0) * MAX_STEER_RAD * steer_scale
	_steer_smooth = lerpf(_steer_smooth, target_steer, 1.0 - exp(-9.0 * delta))
	steering = _steer_smooth

	# Apply tire friction scaling for wet/dry road
	var base_slip := 2.9 * surface_grip_scale
	for w in [wheel_fl, wheel_fr, wheel_rl, wheel_rr]:
		if w != null:
			w.wheel_friction_slip = base_slip

	# Auto AMT transmission logic
	var eff_throttle := input_throttle if (engine_running and not parking_brake) else 0.0
	if auto_transmission and engine_running and shift_cooldown <= 0.0:
		if abs_speed < 0.75 and input_brake > 0.35 and input_throttle < 0.05 and not parking_brake:
			if gear_index >= 0: shift_to(-1)
		elif abs_speed < 0.9 and input_throttle > 0.15 and gear_index < 0:
			shift_to(1)
		elif gear_index > 0:
			var up_rpm := 1650.0 + eff_throttle * 220.0
			var dn_rpm := 1020.0 + (150.0 if eff_throttle > 0.75 else 0.0)
			if rpm > up_rpm and gear_index < 12 and eff_throttle > 0.05:
				shift_to(gear_index + 1)
			elif rpm < dn_rpm and gear_index > 1 and fwd_speed > 0.6:
				shift_to(gear_index - 1)

	# Drivetrain RPM, torque & turbo spool
	var ratio := get_gear_ratio()
	var wheel_rpm := (fwd_speed / (TAU * WHEEL_RADIUS)) * 60.0
	var coupled_rpm := wheel_rpm * ratio * FINAL_DRIVE

	var brake_as_rev := auto_transmission and gear_index < 0 and input_throttle < 0.05
	var service_brake_in := 0.0 if brake_as_rev else input_brake
	var drive_cmd := input_brake if brake_as_rev else eff_throttle
	if parking_brake:
		drive_cmd = 0.0

	var force_total := 0.0
	if engine_running and fuel_liters > 0.0:
		var in_gear := gear_index != 0 and shift_timer <= 0.0
		var rpm_tgt := (IDLE_RPM + input_throttle * 1250.0) if ratio == 0.0 else maxf(IDLE_RPM + (260.0 if drive_cmd > 0.05 else 0.0), coupled_rpm)
		rpm = clampf(lerpf(rpm, rpm_tgt, 1.0 - exp(-(11.0 if in_gear else 5.0) * delta)), IDLE_RPM * 0.85, REDLINE_RPM + 80.0)
		var load_tgt := drive_cmd * (0.45 + 0.55 * clampf(rpm / 1500.0, 0.0, 1.0)) if in_gear else 0.0
		turbo_boost_bar = lerpf(turbo_boost_bar, load_tgt * 2.15, 1.0 - exp(-(2.8 if load_tgt > turbo_boost_bar else 4.2) * delta))
		var gov := clampf(1.0 - (rpm - REDLINE_RPM) / 100.0, 0.0, 1.0) if rpm > REDLINE_RPM else 1.0
		torque_nm = evaluate_torque_curve(rpm) * drive_cmd * (0.74 + 0.26 * (turbo_boost_bar / 2.15)) * gov if in_gear else 0.0

		# Soft speed limiter (~92 km/h)
		if fwd_speed > 25.6 and gear_index > 0:
			torque_nm *= 0.05

		if in_gear and ratio != 0.0:
			# Godot VehicleBody3D engine_force is scaled force per driven axle wheel pair
			force_total = clampf((torque_nm * ratio * FINAL_DRIVE * 0.86) / WHEEL_RADIUS, -55000.0, 68000.0)
			if drive_cmd < 0.05 and absf(coupled_rpm) > 950.0:
				force_total = -signf(fwd_speed) * 4500.0

		var burn_lph := 2.6 + (torque_nm / PEAK_TORQUE_NM) * (rpm / 1600.0) * 58.0
		fuel_liters = maxf(0.0, fuel_liters - (burn_lph / 3600.0) * delta)
		coolant_temp_c = lerpf(coolant_temp_c, 85.0 + (torque_nm / PEAK_TORQUE_NM) * 13.0, delta * 0.08)
	else:
		rpm = lerpf(rpm, 0.0, 1.0 - exp(-4.0 * delta))
		torque_nm = 0.0
		turbo_boost_bar = lerpf(turbo_boost_bar, 0.0, 1.0 - exp(-4.0 * delta))
		coolant_temp_c = lerpf(coolant_temp_c, 38.0, delta * 0.015)

	engine_force = force_total

	# Dual-circuit air brake pressure model
	if engine_running and air_pressure_bar < 10.0:
		air_pressure_bar = minf(10.0, air_pressure_bar + (0.08 + clampf(rpm / 1600.0, 0.0, 1.4) * 0.24) * delta)
	if service_brake_in > 0.22:
		_was_braking_hard = true
		air_pressure_bar = maxf(2.0, air_pressure_bar - 0.14 * service_brake_in * delta)
	elif _was_braking_hard and service_brake_in < 0.08:
		_was_braking_hard = false
		air_released.emit(0.55)

	var air_scale := clampf((air_pressure_bar - 1.5) / 5.0, 0.25, 1.0)
	var ret_force := retarder_stage * 220.0 * clampf((abs_speed - 1.5) / 6.0, 0.0, 1.0)
	var park_force := 2600.0 if (parking_brake or air_pressure_bar < 2.6) else 0.0
	var srv_force := service_brake_in * 1950.0 * air_scale
	abs_active = srv_force > 1550.0 * surface_grip_scale and abs_speed > 2.5
	brake = srv_force + ret_force + park_force

	# Independent European air-suspended cab mount oscillation
	var long_g := clampf((fwd_speed - _prev_speed) / maxf(delta * 9.81, 0.001), -1.2, 1.2)
	var lat_g := clampf((fwd_speed * angular_velocity.y) / 9.81, -1.0, 1.0)
	_prev_speed = fwd_speed
	_prev_yaw_rate = angular_velocity.y

	var tgt_p := clampf(long_g * 0.055, -0.045, 0.045)
	var tgt_r := clampf(-lat_g * 0.065, -0.055, 0.055)
	_cab_pitch_vel += ((tgt_p - cab_pitch) * 18.0 - _cab_pitch_vel * 4.5) * delta
	cab_pitch += _cab_pitch_vel * delta
	_cab_roll_vel += ((tgt_r - cab_roll) * 18.0 - _cab_roll_vel * 4.5) * delta
	cab_roll += _cab_roll_vel * delta
	_cab_bounce_vel += (-cab_bounce_y * 26.0 - _cab_bounce_vel * 5.2) * delta
	cab_bounce_y = clampf(cab_bounce_y + _cab_bounce_vel * delta, -0.08, 0.08)

	_update_visuals(delta)

func _update_visuals(delta: float) -> void:
	if cab_mount != null:
		cab_mount.position.y = cab_bounce_y
		cab_mount.rotation.x = cab_pitch
		cab_mount.rotation.z = cab_roll
	if door_pivot != null:
		# Open +X front-hinged door outward toward +X
		door_pivot.rotation.y = -door_open_frac * 1.28
	if steering_wheel_node != null:
		steering_wheel_node.rotation.z = -_steer_smooth * 9.5
	if spot_l != null and spot_r != null:
		var energy := 0.0 if headlights_level == 0 else (7.5 if headlights_level == 1 else 15.0)
		var rng := 75.0 if headlights_level == 1 else 145.0
		spot_l.light_energy = energy
		spot_r.light_energy = energy
		spot_l.spot_range = rng
		spot_r.spot_range = rng
	if dome_light != null:
		dome_light.light_energy = 1.8 if (is_night and headlights_level > 0) else 0.45
	if dashboard_hud != null:
		dashboard_hud.update_telemetry(self, delta)
