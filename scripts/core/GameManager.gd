class_name GameManager
extends Node3D

## Root orchestrator assembling the Godot 4 PBR world, Blender 4.0 VehicleBody3D truck,
## live SubViewport optical side mirrors & TFT dashboard, Generic6DOFJoint3D articulated trailer,
## walkable CharacterBody3D driver, procedural audio, touch/keyboard input, and camera rig.

var world: WorldGenerator
var truck: TruckController
var trailer: TrailerController
var driver: DriverController
var audio: TruckAudio
var hud: GameHUD
var camera: Camera3D

var mode: String = "title" # title | driving | exiting | on_foot | entering
var cam_mode: String = "chase" # chase | interior | hood | topdown
var driver_cam_1p: bool = false
var time_of_day: float = 16.5 # Golden late-afternoon HDRI sunlight!
var wet_road: bool = false
var transition_t: float = 0.0
var title_orbit: float = 0.62
var orbit_yaw: float = 0.0
var orbit_pitch: float = 0.24
var cockpit_yaw: float = 0.0
var cockpit_pitch: float = -0.10

var _mirror_vp_l: SubViewport
var _mirror_vp_r: SubViewport
var _mirror_cam_l: Camera3D
var _mirror_cam_r: Camera3D
var _dragging_look: bool = false

func _ready() -> void:
	world = WorldGenerator.new()
	world.name = "World"
	add_child(world)
	world.build_all()

	audio = TruckAudio.new()
	audio.name = "Audio"
	add_child(audio)

	_build_truck()
	_build_trailer()
	_build_driver()

	camera = Camera3D.new()
	camera.name = "MainCamera"
	camera.fov = 52.0
	camera.far = 1400.0
	add_child(camera)

	var canvas := CanvasLayer.new()
	hud = GameHUD.new()
	canvas.add_child(hud)
	add_child(canvas)
	_connect_signals()

	# Initial physical 5th-wheel coupling
	call_deferred("_initial_couple")
	world.update_day_night(time_of_day, wet_road)

func _initial_couple() -> void:
	trailer.attach_to_tractor(truck, self)

func _build_wheel(parent: VehicleBody3D, wname: String, pos: Vector3, glb_path: String, steered: bool, traction: bool, is_trailer: bool = false) -> VehicleWheel3D:
	var w := VehicleWheel3D.new()
	w.name = wname
	w.position = pos
	w.use_as_steering = steered
	w.use_as_traction = traction
	w.wheel_radius = 0.525
	w.wheel_rest_length = 0.22
	w.suspension_travel = 0.28
	w.suspension_stiffness = 115.0 if is_trailer else 95.0
	w.suspension_max_force = 240000.0 if is_trailer else 180000.0
	w.damping_compression = 1.6
	w.damping_relaxation = 2.0
	w.wheel_friction_slip = 3.2
	w.wheel_roll_influence = 0.22

	var scene := load(glb_path) as PackedScene
	if scene != null:
		w.add_child(scene.instantiate())
	parent.add_child(w)
	return w

func _build_truck() -> void:
	truck = TruckController.new()
	truck.name = "Tractor"
	truck.position = Vector3(-102.0, WorldGenerator.get_height_at(-102.0, -24.0) + 0.18, -24.0)
	add_child(truck)

	# Physics chassis collision shape
	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(2.48, 2.8, 6.2)
	col.shape = box
	col.position = Vector3(0.0, 2.25, -0.3)
	truck.add_child(col)

	# 4 raycast suspension wheels with Blender sculpted tires & Alcoa deep-dish rims!
	truck.wheel_fl = _build_wheel(truck, "WheelFL", Vector3(1.04, 0.54, 1.925), "res://assets/models/wheel_front.glb", true, false)
	truck.wheel_fr = _build_wheel(truck, "WheelFR", Vector3(-1.04, 0.54, 1.925), "res://assets/models/wheel_front.glb", true, false)
	truck.wheel_rl = _build_wheel(truck, "WheelRL", Vector3(0.96, 0.54, -1.925), "res://assets/models/wheel_rear.glb", false, true)
	truck.wheel_rr = _build_wheel(truck, "WheelRR", Vector3(-0.96, 0.54, -1.925), "res://assets/models/wheel_rear.glb", false, true)

	# Independent air-suspended European cab mount holding Blender tractor GLB
	truck.cab_mount = Node3D.new()
	truck.cab_mount.name = "CabMount"
	truck.add_child(truck.cab_mount)

	var tractor_scene := load("res://assets/models/truck_tractor.glb") as PackedScene
	if tractor_scene != null:
		truck.cab_mount.add_child(tractor_scene.instantiate())

	# Hinged left driver door (+X side)
	truck.door_pivot = Node3D.new()
	truck.door_pivot.position = Vector3(1.22, 1.50, 2.04)
	var door_scene := load("res://assets/models/truck_door_l.glb") as PackedScene
	if door_scene != null:
		truck.door_pivot.add_child(door_scene.instantiate())
	truck.cab_mount.add_child(truck.door_pivot)

	# Sculpted rotating leather steering wheel (single spoke sits at 6 o'clock, leaving TFT cluster clear!)
	truck.steering_wheel_node = Node3D.new()
	truck.steering_wheel_node.position = Vector3(0.58, 2.22, 1.38)
	truck.steering_wheel_node.rotation.x = -0.52
	var sw_scene := load("res://assets/models/steering_wheel.glb") as PackedScene
	if sw_scene != null:
		truck.steering_wheel_node.add_child(sw_scene.instantiate())
	truck.cab_mount.add_child(truck.steering_wheel_node)

	# Live SubViewport digital TFT dashboard mounted in sculpted binnacle!
	var dash_vp := SubViewport.new()
	dash_vp.size = Vector2i(512, 256)
	dash_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	var dash_ctrl := DashboardHUD.new()
	dash_ctrl.size = Vector2(512, 256)
	dash_vp.add_child(dash_ctrl)
	add_child(dash_vp)
	truck.dashboard_hud = dash_ctrl

	var screen_mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(0.56, 0.24)
	pm.orientation = PlaneMesh.FACE_Z
	screen_mi.mesh = pm
	var screen_mat := StandardMaterial3D.new()
	screen_mat.albedo_texture = dash_vp.get_texture()
	screen_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	screen_mi.material_override = screen_mat
	screen_mi.position = Vector3(0.58, 2.34, 1.66)
	screen_mi.rotation.y = PI
	truck.cab_mount.add_child(screen_mi)

	# Live Optical Side Mirrors (SubViewport render targets placed cleanly outside shell back face!)
	_build_optical_mirror(true, Vector3(1.48, 2.74, 1.91), Vector3(1.64, 2.74, 1.88), Vector3(1.85, 2.15, -14.0), PI - 0.28)
	_build_optical_mirror(false, Vector3(-1.48, 2.74, 1.91), Vector3(-1.64, 2.74, 1.88), Vector3(-1.85, 2.15, -14.0), PI + 0.28)

	# 5th-Wheel coupling anchor
	truck.fifth_wheel_anchor = Marker3D.new()
	truck.fifth_wheel_anchor.position = Vector3(0.0, 1.28, -1.35)
	truck.add_child(truck.fifth_wheel_anchor)

	# Real SpotLight3D Projector Headlights + Cockpit Dome Light
	truck.spot_l = SpotLight3D.new()
	truck.spot_l.position = Vector3(0.94, 0.96, 2.52)
	truck.spot_l.rotation.y = PI
	truck.spot_l.spot_angle = 32.0
	truck.spot_l.light_color = Color(1.0, 0.95, 0.84)
	truck.cab_mount.add_child(truck.spot_l)

	truck.spot_r = SpotLight3D.new()
	truck.spot_r.position = Vector3(-0.94, 0.96, 2.52)
	truck.spot_r.rotation.y = PI
	truck.spot_r.spot_angle = 32.0
	truck.spot_r.light_color = Color(1.0, 0.95, 0.84)
	truck.cab_mount.add_child(truck.spot_r)

	truck.dome_light = OmniLight3D.new()
	truck.dome_light.position = Vector3(0.25, 3.05, 1.32)
	truck.dome_light.omni_range = 4.8
	truck.dome_light.light_color = Color(1.0, 0.90, 0.72)
	truck.cab_mount.add_child(truck.dome_light)

func _build_optical_mirror(is_left: bool, glass_pos: Vector3, cam_pos: Vector3, look_tgt: Vector3, glass_yaw: float) -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(192, 320)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	var mcam := Camera3D.new()
	mcam.fov = 44.0
	mcam.far = 900.0
	vp.add_child(mcam)
	add_child(vp)

	var glass := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(0.24, 0.44)
	pm.orientation = PlaneMesh.FACE_Z
	glass.mesh = pm
	var m := StandardMaterial3D.new()
	m.albedo_texture = vp.get_texture()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.uv1_scale = Vector3(-1.0, 1.0, 1.0) # Optical horizontal flip!
	m.uv1_offset = Vector3(1.0, 0.0, 0.0)
	glass.material_override = m
	glass.position = glass_pos
	glass.rotation.y = glass_yaw
	truck.cab_mount.add_child(glass)

	var anchor := Marker3D.new()
	anchor.position = cam_pos
	var tgt := Marker3D.new()
	tgt.position = look_tgt
	truck.cab_mount.add_child(anchor)
	truck.cab_mount.add_child(tgt)

	if is_left:
		_mirror_vp_l = vp; _mirror_cam_l = mcam
		mcam.set_meta("anchor", anchor); mcam.set_meta("tgt", tgt)
	else:
		_mirror_vp_r = vp; _mirror_cam_r = mcam
		mcam.set_meta("anchor", anchor); mcam.set_meta("tgt", tgt)

func _build_trailer() -> void:
	trailer = TrailerController.new()
	trailer.name = "AtlasTrailer"
	var kp_z := 13.6 * 0.5 - 1.65 # = 5.15m forward of trailer center
	var tr_z := -24.0 - 1.35 - kp_z
	trailer.position = Vector3(-102.0, WorldGenerator.get_height_at(-102.0, tr_z) + 0.18, tr_z)
	add_child(trailer)

	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(2.55, 2.66, 13.6)
	col.shape = box
	col.position = Vector3(0.0, 2.71, 0.0)
	trailer.add_child(col)

	trailer.landing_gear_collider = CollisionShape3D.new()
	var lg_box := BoxShape3D.new()
	lg_box.size = Vector3(1.7, 1.2, 0.5)
	trailer.landing_gear_collider.shape = lg_box
	trailer.landing_gear_collider.position = Vector3(0.0, 0.6, kp_z - 1.85)
	trailer.landing_gear_collider.disabled = true
	trailer.add_child(trailer.landing_gear_collider)

	trailer.kingpin_marker = Marker3D.new()
	trailer.kingpin_marker.position = Vector3(0.0, 1.28, kp_z)
	trailer.add_child(trailer.kingpin_marker)

	var tr_scene := load("res://assets/models/atlas_trailer.glb") as PackedScene
	if tr_scene != null:
		trailer.add_child(tr_scene.instantiate())

	trailer.landing_gear_node = Node3D.new()
	trailer.landing_gear_node.position = Vector3(0.0, 1.75, kp_z - 1.85)
	var lg_scene := load("res://assets/models/trailer_landing_gear.glb") as PackedScene
	if lg_scene != null:
		trailer.landing_gear_node.add_child(lg_scene.instantiate())
	trailer.add_child(trailer.landing_gear_node)

	var axle_base := kp_z - 7.75
	for az in [axle_base + 0.68, axle_base - 0.68]:
		_build_wheel(trailer, "TrWheelL_%s" % str(az), Vector3(1.04, 0.54, az), "res://assets/models/wheel_front.glb", false, false, true)
		_build_wheel(trailer, "TrWheelR_%s" % str(az), Vector3(-1.04, 0.54, az), "res://assets/models/wheel_front.glb", false, false, true)

func _build_driver() -> void:
	driver = DriverController.new()
	driver.name = "Driver"
	var cap_col := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.34; cap.height = 1.8
	cap_col.shape = cap
	cap_col.position = Vector3(0.0, 0.9, 0.0)
	driver.add_child(cap_col)
	var d_scene := load("res://assets/models/driver_character.glb") as PackedScene
	if d_scene != null:
		var inst := d_scene.instantiate() as Node3D
		driver.add_child(inst)
		driver.bind_model(inst)
	driver.visible = false
	add_child(driver)

func _connect_signals() -> void:
	truck.gear_shifted.connect(func(_f, _t):
		audio.play_shift_clunk()
		Input.vibrate_handheld(28)
	)
	truck.air_released.connect(func(s): audio.play_air_hiss(s))
	truck.park_toggled.connect(func(_e): Input.vibrate_handheld(22))
	truck.engine_toggled.connect(func(on):
		hud.show_toast("تم تشغيل محرك الديزل" if (on and hud.lang == "ar") else ("Engine Started" if on else "Engine Stopped"))
	)
	trailer.coupling_changed.connect(func(c):
		audio.play_coupling(c)
		Input.vibrate_handheld(75)
		hud.show_toast(("تم ربط المقطورة" if c else "تم فصل المقطورة") if hud.lang == "ar" else ("Trailer Coupled" if c else "Trailer Detached"))
	)
	driver.footstep_taken.connect(func(_s): audio.play_footstep())

	hud.start_drive_pressed.connect(func():
		mode = "driving"
		Input.vibrate_handheld(16)
	)
	hud.cam_pressed.connect(func(): _cycle_camera())
	hud.exit_enter_pressed.connect(func(): _toggle_exit_enter())
	hud.driver_view_pressed.connect(func(): driver_cam_1p = not driver_cam_1p)
	hud.couple_pressed.connect(func(): _toggle_coupling())
	hud.engine_pressed.connect(func(): truck.toggle_engine())
	hud.park_pressed.connect(func(): truck.toggle_parking_brake())
	hud.auto_toggle_pressed.connect(func(): truck.auto_transmission = not truck.auto_transmission)
	hud.shift_up_pressed.connect(func(): truck.shift_up())
	hud.shift_down_pressed.connect(func(): truck.shift_down())
	hud.lights_pressed.connect(func(): truck.headlights_level = (truck.headlights_level + 1) % 3)
	hud.ind_pressed.connect(func(side):
		if side == "hazard": truck.hazard = not truck.hazard
		elif side == "left": truck.ind_left = not truck.ind_left; truck.ind_right = false
		else: truck.ind_right = not truck.ind_right; truck.ind_left = false
	)
	hud.wipers_pressed.connect(func(): truck.wipers_on = not truck.wipers_on)
	hud.retarder_pressed.connect(func(): truck.cycle_retarder())
	hud.reset_pressed.connect(func(): _reset_all())
	hud.settings_changed.connect(func(k, v):
		if k == "time":
			time_of_day = float(v)
			truck.is_night = world.update_day_night(time_of_day, wet_road)
		elif k == "wet":
			wet_road = bool(v)
			truck.surface_grip_scale = 0.72 if wet_road else 1.0
			truck.is_night = world.update_day_night(time_of_day, wet_road)
	)

func _cycle_camera() -> void:
	var list := ["chase", "interior", "hood", "topdown"]
	var i := list.find(cam_mode)
	cam_mode = list[(i + 1) % list.size()]
	camera.fov = 68.0 if cam_mode == "interior" else 56.0

func _toggle_coupling() -> void:
	if trailer.coupled:
		if truck.get_speed_kmh() < 8.0:
			trailer.detach()
	elif trailer.can_couple_with(truck):
		trailer.attach_to_tractor(truck, self)

func _toggle_exit_enter() -> void:
	if mode == "driving":
		if truck.get_speed_kmh() > 3.5:
			hud.show_toast("أوقف الشاحنة أولاً" if hud.lang == "ar" else "Stop truck first!")
			return
		truck.set_parking_brake(true)
		driver.place_at_cab_door(truck)
		driver.visible = true
		driver.is_active = false
		transition_t = 0.0
		mode = "exiting"
	elif mode == "on_foot" and driver.distance_to_door(truck) <= 4.5:
		driver.is_active = false
		transition_t = 0.0
		mode = "entering"

func _reset_all() -> void:
	trailer.detach()
	truck.linear_velocity = Vector3.ZERO
	truck.angular_velocity = Vector3.ZERO
	truck.global_transform = Transform3D(Basis.IDENTITY, Vector3(-102.0, 0.28, -24.0))
	trailer.linear_velocity = Vector3.ZERO
	trailer.angular_velocity = Vector3.ZERO
	var kp_z := 13.6 * 0.5 - 1.65
	trailer.global_transform = Transform3D(Basis.IDENTITY, Vector3(-102.0, 0.28, -24.0 - 1.35 - kp_z))
	truck.set_parking_brake(true)
	call_deferred("_initial_couple")
	mode = "driving"
	driver.visible = false
	driver.is_active = false

func _unhandled_input(ev: InputEvent) -> void:
	if ev is InputEventKey and ev.pressed and not ev.echo:
		match ev.keycode:
			KEY_C: _cycle_camera()
			KEY_E: _toggle_exit_enter()
			KEY_T: _toggle_coupling()
			KEY_L: truck.headlights_level = (truck.headlights_level + 1) % 3
			KEY_SPACE, KEY_P: truck.toggle_parking_brake()
			KEY_I: truck.toggle_engine()
			KEY_M: truck.auto_transmission = not truck.auto_transmission
			KEY_R: truck.cycle_retarder()
	elif ev is InputEventScreenTouch:
		_dragging_look = ev.pressed
	elif ev is InputEventScreenDrag and _dragging_look:
		if mode == "driving":
			if cam_mode == "interior":
				cockpit_yaw = clampf(cockpit_yaw - ev.relative.x * 0.005, -1.6, 1.6)
				cockpit_pitch = clampf(cockpit_pitch - ev.relative.y * 0.004, -0.5, 0.45)
			else:
				orbit_yaw -= ev.relative.x * 0.005
				orbit_pitch = clampf(orbit_pitch + ev.relative.y * 0.004, 0.08, 0.9)
		elif mode == "on_foot":
			driver.rotation.y -= ev.relative.x * 0.005
			driver.look_pitch = clampf(driver.look_pitch + ev.relative.y * 0.004, -0.7, 0.6)

func _process(delta: float) -> void:
	# Merge touch + keyboard inputs cleanly
	var kb_gas := 1.0 if (Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_UP)) else 0.0
	var kb_brk := 1.0 if (Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN)) else 0.0
	var kb_str := (1.0 if (Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT)) else 0.0) - (1.0 if (Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_LEFT)) else 0.0)

	if mode == "driving":
		truck.input_throttle = maxf(hud.gas_val, kb_gas)
		truck.input_brake = maxf(hud.brake_val, kb_brk)
		truck.input_horn = hud.horn_pressed or Input.is_key_pressed(KEY_H)
		if kb_str != 0.0:
			truck.input_steer = kb_str
		elif hud.control_mode == "tilt":
			var acc := Input.get_accelerometer()
			truck.input_steer = clampf(-acc.y / 6.5, -1.0, 1.0)
		else:
			truck.input_steer = hud.steer_val
	else:
		truck.input_throttle = 0.0
		truck.input_brake = 0.0
		truck.input_steer = 0.0
		truck.input_horn = false

	if mode == "on_foot":
		driver.move_input = Vector2(kb_str, kb_gas - kb_brk)
		driver.sprint_pressed = hud.sprint_pressed or Input.is_key_pressed(KEY_SHIFT)

	# Door open/close transitions
	if mode == "exiting":
		transition_t = minf(1.0, transition_t + delta * 1.15)
		truck.door_open_frac = minf(1.0, transition_t * 2.2) if transition_t < 0.7 else maxf(0.0, 1.0 - (transition_t - 0.7) * 3.3)
		if transition_t >= 1.0:
			mode = "on_foot"; driver.is_active = true; truck.door_open_frac = 0.0
	elif mode == "entering":
		transition_t = minf(1.0, transition_t + delta * 1.25)
		truck.door_open_frac = minf(1.0, transition_t * 2.2) if transition_t < 0.6 else maxf(0.0, 1.0 - (transition_t - 0.6) * 2.5)
		if transition_t >= 1.0:
			mode = "driving"; driver.visible = false; truck.door_open_frac = 0.0

	_update_camera(delta)
	_sync_mirrors()
	audio.update_and_fill(delta, truck, mode == "driving" and cam_mode == "interior")
	hud.update_hud(delta, mode, cam_mode.to_upper(), truck, trailer,
		mode == "on_foot" and driver.distance_to_door(truck) <= 4.5,
		mode == "on_foot" and driver.distance_to_fifth_wheel(truck) <= 4.5 and (trailer.coupled or trailer.can_couple_with(truck)))

func _sync_mirrors() -> void:
	var active := (mode == "driving" and cam_mode == "interior")
	_mirror_vp_l.render_target_update_mode = SubViewport.UPDATE_ALWAYS if active else SubViewport.UPDATE_DISABLED
	_mirror_vp_r.render_target_update_mode = SubViewport.UPDATE_ALWAYS if active else SubViewport.UPDATE_DISABLED
	if not active:
		return
	for mcam in [_mirror_cam_l, _mirror_cam_r]:
		var anchor := mcam.get_meta("anchor") as Marker3D
		var tgt := mcam.get_meta("tgt") as Marker3D
		mcam.global_position = anchor.global_position
		mcam.look_at(tgt.global_position, truck.cab_mount.global_transform.basis.y)

func _update_camera(delta: float) -> void:
	if mode == "title":
		title_orbit += delta * 0.12
		var ang := 0.64 + sin(title_orbit * 0.45) * 0.16
		var center := truck.global_position + Vector3(0.0, 2.0, -2.0)
		camera.global_position = center + Vector3(sin(ang) * 16.5, 3.2, cos(ang) * 16.5)
		camera.look_at(center + Vector3(5.0, 0.1, -1.0), Vector3.UP)
		camera.fov = 48.0
		return

	if mode == "driving":
		if cam_mode != "interior":
			camera.fov = 56.0
		if cam_mode == "interior":
			camera.fov = 72.0
			camera.global_position = truck.cab_mount.to_global(Vector3(0.58, 2.72, 0.92))
			var dir := Vector3(sin(cockpit_yaw) * cos(cockpit_pitch), sin(cockpit_pitch), cos(cockpit_yaw) * cos(cockpit_pitch))
			camera.look_at(truck.cab_mount.to_global(Vector3(0.58, 2.72, 0.92) + dir * 12.0), truck.cab_mount.global_transform.basis.y)
		elif cam_mode == "hood":
			camera.global_position = truck.cab_mount.to_global(Vector3(0.0, 2.26, 2.65))
			camera.look_at(truck.cab_mount.to_global(Vector3(0.0, 1.75, 28.0)), Vector3.UP)
		elif cam_mode == "topdown":
			var mid := (truck.global_position + trailer.global_position) * 0.5
			camera.global_position = mid + Vector3(-sin(truck.rotation.y) * 5.0, 28.0, -cos(truck.rotation.y) * 5.0)
			camera.look_at(mid, Vector3.UP)
		else:
			if truck.get_speed_kmh() > 8.0:
				orbit_yaw = lerpf(orbit_yaw, 0.0, 1.0 - exp(-0.8 * delta))
			var yaw := truck.rotation.y + orbit_yaw
			var dist := 20.5 if trailer.coupled else 12.5
			var desired := truck.global_position + Vector3(-sin(yaw) * cos(orbit_pitch) * dist, 3.0 + sin(orbit_pitch) * dist, -cos(yaw) * cos(orbit_pitch) * dist)
			camera.global_position = camera.global_position.lerp(desired, 1.0 - exp(-8.0 * delta))
			camera.look_at(truck.global_position + Vector3(sin(truck.rotation.y) * 2.5, 2.3, cos(truck.rotation.y) * 2.5), Vector3.UP)
	elif mode == "exiting" or mode == "entering":
		var k := transition_t if mode == "exiting" else (1.0 - transition_t)
		var seat := truck.cab_mount.to_global(Vector3(0.58, 2.71, 0.90))
		var out_p := truck.to_global(Vector3(4.5, 2.2, 0.8))
		camera.global_position = seat.lerp(out_p, k)
		camera.look_at(truck.to_global(Vector3(1.2, 1.8, 1.4)), Vector3.UP)
	else:
		if driver_cam_1p:
			camera.global_position = driver.global_position + Vector3(0.0, 1.66, 0.0)
			var look_d := Vector3(sin(driver.rotation.y) * cos(driver.look_pitch), -sin(driver.look_pitch), cos(driver.rotation.y) * cos(driver.look_pitch))
			camera.look_at(camera.global_position + look_d * 10.0, Vector3.UP)
		else:
			var behind := driver.global_position + Vector3(-sin(driver.rotation.y) * 4.5, 2.2, -cos(driver.rotation.y) * 4.5)
			camera.global_position = camera.global_position.lerp(behind, 1.0 - exp(-10.0 * delta))
			camera.look_at(driver.global_position + Vector3(0.0, 1.45, 0.0), Vector3.UP)
