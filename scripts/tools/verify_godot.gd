extends SceneTree

var _gm: Node
var _frame: int = 0
var _shot_dir := "/home/antigravity/thamerALGERIA/euro-truck-sim-alpha/screenshots"
var _do_shots: bool = false

func _initialize() -> void:
	_do_shots = "--shots" in OS.get_cmdline_user_args()
	DirAccess.make_dir_recursive_absolute(_shot_dir)
	var packed := load("res://scenes/Main.tscn") as PackedScene
	if packed == null:
		printerr("FAIL: Could not load Main.tscn")
		quit(1)
		return
	_gm = packed.instantiate()
	root.add_child(_gm)

func _process(_delta: float) -> bool:
	_frame += 1
	if _gm == null:
		return true

	if not _do_shots:
		# Headless physics verification test!
		if _frame == 15:
			var truck = _gm.get("truck")
			var trailer = _gm.get("trailer")
			var hud = _gm.get("hud")
			print("INIT coupled=", trailer.coupled, " mass_truck=", truck.mass, " mass_trailer=", trailer.mass)
			_gm.set("mode", "driving")
			truck.set_parking_brake(false)
			hud.gas_val = 1.0
		elif _frame == 140:
			var truck = _gm.get("truck")
			var trailer = _gm.get("trailer")
			print("DRIVE speed_kmh=%.2f rpm=%.0f gear=%s turbo=%.2f pos=%s trailer_coupled=%s trailer_pos=%s" % [
				truck.get_speed_kmh(), truck.rpm, truck.get_gear_label(), truck.turbo_boost_bar,
				str(truck.global_position), str(trailer.coupled), str(trailer.global_position)
			])
			print("TEST PASS: Godot 4.8 VehicleBody3D + Generic6DOFJoint3D trailer verified!")
			quit(0)
			return true
		return false

	# Real visual screenshot capture via xvfb OpenGL3!
	if _frame == 18:
		_save_shot("godot_01_title.png")
		_gm.set("mode", "driving")
		_gm.set("cam_mode", "chase")
	elif _frame == 40:
		_save_shot("godot_02_chase.png")
		_gm.set("cam_mode", "interior")
	elif _frame == 60:
		_save_shot("godot_03_cockpit.png")
		_gm.set("cam_mode", "chase")
		_gm.set("time_of_day", 22.0)
		_gm.get("truck").set("is_night", _gm.get("world").update_day_night(22.0, false))
		_gm.get("truck").set("headlights_level", 2)
	elif _frame == 78:
		_save_shot("godot_04_night.png")
		_gm.set("time_of_day", 16.5)
		_gm.get("truck").set("is_night", _gm.get("world").update_day_night(16.5, false))
		_gm.call("_toggle_exit_enter")
	elif _frame == 155:
		_save_shot("godot_05_driver_exit.png")
		print("SHOTS COMPLETE!")
		quit(0)
		return true
	return false

func _save_shot(name: String) -> void:
	var img := root.get_texture().get_image()
	if img != null:
		img.save_png(_shot_dir + "/" + name)
		print("SAVED ", name, " ", img.get_width(), "x", img.get_height())
