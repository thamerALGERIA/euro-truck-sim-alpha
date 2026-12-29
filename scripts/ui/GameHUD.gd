class_name GameHUD
extends Control

## Bilingual (Arabic / English) native Godot 4 mobile-landscape HUD with live minimap,
## virtual steering wheel, touch buttons, accelerometer tilt mode, multi-touch pedals,
## compact action switches, on-foot joystick, and collapsible settings drawer.

signal start_drive_pressed
signal cam_pressed
signal exit_enter_pressed
signal driver_view_pressed
signal couple_pressed
signal engine_pressed
signal park_pressed
signal auto_toggle_pressed
signal shift_up_pressed
signal shift_down_pressed
signal lights_pressed
signal ind_pressed(side: String)
signal wipers_pressed
signal retarder_pressed
signal reset_pressed
signal settings_changed(key: String, value: Variant)

var lang: String = "ar"
var control_mode: String = "wheel" # wheel | buttons | tilt
var gas_val: float = 0.0
var brake_val: float = 0.0
var steer_val: float = 0.0
var horn_pressed: bool = false
var joy_vec: Vector2 = Vector2.ZERO
var sprint_pressed: bool = false

var _title_panel: Control
var _drive_panel: Control
var _foot_panel: Control
var _settings_panel: Control
var _toast_lbl: Label
var _toast_timer: float = 0.0

var _speed_lbl: Label
var _gear_lbl: Label
var _auto_btn: Button
var _rpm_bar: ProgressBar
var _air_bar: ProgressBar
var _fuel_bar: ProgressBar
var _temp_lbl: Label
var _zone_lbl: Label
var _warn_lbl: Label
var _cam_btn: Button
var _park_btn: Button
var _engine_btn: Button
var _lights_btn: Button
var _ret_btn: Button
var _couple_btn: Button
var _foot_enter_btn: Button
var _foot_couple_btn: Button
var _minimap: Control

var _wheel_ctrl: Control
var _wheel_angle: float = 0.0
var _wheel_dragging: bool = false
var _wheel_prev_ang: float = 0.0
var _steer_btn_val: float = 0.0
var _truck_ref: TruckController
var _trailer_ref: TrailerController
var _settings_open: bool = false

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_ui()

func _style_box(bg: Color, radius: int = 12, border: Color = Color(0.58, 0.64, 0.72, 0.28)) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.set_corner_radius_all(radius)
	sb.set_border_width_all(1)
	sb.border_color = border
	sb.content_margin_left = 12
	sb.content_margin_right = 12
	sb.content_margin_top = 8
	sb.content_margin_bottom = 8
	return sb

func _mk_btn(txt: String, bg: Color = Color(0.05, 0.08, 0.12, 0.82), min_sz: Vector2 = Vector2.ZERO) -> Button:
	var b := Button.new()
	b.text = txt
	b.custom_minimum_size = min_sz
	b.add_theme_stylebox_override("normal", _style_box(bg))
	b.add_theme_stylebox_override("hover", _style_box(bg.lightened(0.12)))
	b.add_theme_stylebox_override("pressed", _style_box(Color(0.96, 0.62, 0.04, 0.85)))
	b.add_theme_font_size_override("font_size", 13)
	b.add_theme_color_override("font_color", Color(0.96, 0.97, 0.99))
	return b

func _build_ui() -> void:
	for c in get_children():
		c.queue_free()

	# --- TITLE OVERLAY (hero truck framed cleanly on LEFT, glass card on RIGHT!) ---
	_title_panel = Control.new()
	_title_panel.anchor_right = 1.0
	_title_panel.anchor_bottom = 1.0
	_title_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE

	var t_card := PanelContainer.new()
	t_card.anchor_left = 0.56
	t_card.anchor_right = 0.96
	t_card.anchor_top = 0.25
	t_card.anchor_bottom = 0.75
	t_card.add_theme_stylebox_override("panel", _style_box(Color(0.04, 0.07, 0.12, 0.84), 18, Color(0.96, 0.62, 0.04, 0.35)))

	var t_box := VBoxContainer.new()
	t_box.alignment = BoxContainer.ALIGNMENT_CENTER
	t_box.add_theme_constant_override("separation", 14)

	var badge := Label.new()
	badge.text = "ALPHA 0.2 · GODOT 4.8 + BLENDER PBR"
	badge.add_theme_font_size_override("font_size", 12)
	badge.add_theme_color_override("font_color", Color(0.99, 0.76, 0.18))
	t_box.add_child(badge)

	var h1 := Label.new()
	h1.text = "ATLAS HAUL"
	h1.add_theme_font_size_override("font_size", 50)
	h1.add_theme_color_override("font_color", Color.WHITE)
	t_box.add_child(h1)

	var sub := Label.new()
	sub.text = "محاكي الشاحنات الأوروبية الاحترافي\nفيزياء Godot 4.8 + مجسمات Blender 4.0 + خامات PBR" if lang == "ar" else "European Truck Simulator\nGodot 4.8 Physics + Blender 4.0 + Poly Haven PBR"
	sub.add_theme_font_size_override("font_size", 15)
	sub.add_theme_color_override("font_color", Color(0.84, 0.88, 0.94))
	sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	t_box.add_child(sub)

	var btn_row := HBoxContainer.new()
	btn_row.add_theme_constant_override("separation", 12)
	var play_btn := _mk_btn("انطلق الآن" if lang == "ar" else "DRIVE NOW", Color(0.96, 0.62, 0.04, 0.98), Vector2(165, 50))
	play_btn.add_theme_color_override("font_color", Color(0.05, 0.07, 0.10))
	play_btn.pressed.connect(func(): start_drive_pressed.emit())
	var sbtn := _mk_btn("الإعدادات" if lang == "ar" else "Settings", Color(0.11, 0.15, 0.22, 0.92), Vector2(125, 50))
	sbtn.pressed.connect(func(): toggle_settings())
	btn_row.add_child(play_btn); btn_row.add_child(sbtn)
	t_box.add_child(btn_row)
	t_card.add_child(t_box)
	_title_panel.add_child(t_card)
	add_child(_title_panel)

	# --- DRIVING HUD ---
	_drive_panel = Control.new()
	_drive_panel.anchor_right = 1.0
	_drive_panel.anchor_bottom = 1.0
	_drive_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_drive_panel.visible = false

	# Top Left Minimap
	var mm_panel := PanelContainer.new()
	mm_panel.position = Vector2(14, 12)
	mm_panel.add_theme_stylebox_override("panel", _style_box(Color(0.04, 0.06, 0.10, 0.78)))
	var mm_v := VBoxContainer.new()
	_minimap = Control.new()
	_minimap.custom_minimum_size = Vector2(106, 106)
	_minimap.draw.connect(_draw_minimap)
	_zone_lbl = Label.new()
	_zone_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_zone_lbl.add_theme_font_size_override("font_size", 11)
	mm_v.add_child(_minimap); mm_v.add_child(_zone_lbl)
	mm_panel.add_child(mm_v)
	_drive_panel.add_child(mm_panel)

	# Top Center Cluster Pill
	var cl := PanelContainer.new()
	cl.anchor_left = 0.5; cl.anchor_right = 0.5
	cl.offset_left = -132; cl.offset_right = 132; cl.offset_top = 12; cl.offset_bottom = 94
	cl.add_theme_stylebox_override("panel", _style_box(Color(0.04, 0.06, 0.10, 0.86), 14))
	var cl_v := VBoxContainer.new()
	cl_v.add_theme_constant_override("separation", 4)
	var main_r := HBoxContainer.new()
	main_r.alignment = BoxContainer.ALIGNMENT_CENTER
	main_r.add_theme_constant_override("separation", 12)
	_speed_lbl = Label.new(); _speed_lbl.text = "0 km/h"
	_speed_lbl.add_theme_font_size_override("font_size", 26)
	_gear_lbl = Label.new(); _gear_lbl.text = "1"
	_gear_lbl.add_theme_font_size_override("font_size", 26)
	_gear_lbl.add_theme_color_override("font_color", Color(0.99, 0.76, 0.18))
	_auto_btn = _mk_btn("AUTO", Color(0.12, 0.16, 0.23), Vector2(56, 28))
	_auto_btn.pressed.connect(func(): auto_toggle_pressed.emit())
	main_r.add_child(_speed_lbl); main_r.add_child(_gear_lbl); main_r.add_child(_auto_btn)
	cl_v.add_child(main_r)

	_rpm_bar = ProgressBar.new(); _rpm_bar.max_value = 2200; _rpm_bar.show_percentage = false; _rpm_bar.custom_minimum_size = Vector2(220, 6)
	cl_v.add_child(_rpm_bar)
	var m_row := HBoxContainer.new()
	m_row.add_theme_constant_override("separation", 10)
	_air_bar = ProgressBar.new(); _air_bar.max_value = 10; _air_bar.show_percentage = false; _air_bar.custom_minimum_size = Vector2(72, 6)
	_fuel_bar = ProgressBar.new(); _fuel_bar.max_value = 100; _fuel_bar.show_percentage = false; _fuel_bar.custom_minimum_size = Vector2(72, 6)
	_temp_lbl = Label.new(); _temp_lbl.text = "86°C"; _temp_lbl.add_theme_font_size_override("font_size", 10)
	m_row.add_child(_air_bar); m_row.add_child(_fuel_bar); m_row.add_child(_temp_lbl)
	cl_v.add_child(m_row)
	cl.add_child(cl_v)
	_drive_panel.add_child(cl)

	# Warning Banner
	_warn_lbl = Label.new()
	_warn_lbl.anchor_left = 0.5; _warn_lbl.anchor_right = 0.5
	_warn_lbl.offset_left = -140; _warn_lbl.offset_right = 140; _warn_lbl.offset_top = 102
	_warn_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_warn_lbl.add_theme_color_override("font_color", Color(1.0, 0.35, 0.35))
	_warn_lbl.visible = false
	_drive_panel.add_child(_warn_lbl)

	# Top Right Controls
	var tr := HBoxContainer.new()
	tr.anchor_left = 1.0; tr.anchor_right = 1.0
	tr.offset_left = -280; tr.offset_right = -14; tr.offset_top = 12
	tr.alignment = BoxContainer.ALIGNMENT_END
	tr.add_theme_constant_override("separation", 6)
	_cam_btn = _mk_btn("CAM", Color(0.05, 0.08, 0.12, 0.78), Vector2(82, 38))
	_cam_btn.pressed.connect(func(): cam_pressed.emit())
	var exit_btn := _mk_btn("نزول" if lang == "ar" else "EXIT", Color(0.96, 0.62, 0.04, 0.35), Vector2(74, 38))
	exit_btn.pressed.connect(func(): exit_enter_pressed.emit())
	var set_btn := _mk_btn("⚙", Color(0.05, 0.08, 0.12, 0.78), Vector2(42, 38))
	set_btn.pressed.connect(func(): toggle_settings())
	tr.add_child(_cam_btn); tr.add_child(exit_btn); tr.add_child(set_btn)
	_drive_panel.add_child(tr)

	# Bottom Left Steering Wheel
	_wheel_ctrl = Control.new()
	_wheel_ctrl.anchor_top = 1.0; _wheel_ctrl.anchor_bottom = 1.0
	_wheel_ctrl.offset_left = 20; _wheel_ctrl.offset_top = -152; _wheel_ctrl.offset_right = 152; _wheel_ctrl.offset_bottom = -20
	_wheel_ctrl.pivot_offset = Vector2(66, 66)
	_wheel_ctrl.draw.connect(_draw_wheel_widget)
	_wheel_ctrl.gui_input.connect(_on_wheel_input)
	_drive_panel.add_child(_wheel_ctrl)

	# Bottom Center Switches
	var sw_box := VBoxContainer.new()
	sw_box.anchor_left = 0.5; sw_box.anchor_right = 0.5; sw_box.anchor_top = 1.0; sw_box.anchor_bottom = 1.0
	sw_box.offset_left = -210; sw_box.offset_right = 210; sw_box.offset_top = -84; sw_box.offset_bottom = -12
	sw_box.add_theme_constant_override("separation", 5)
	var r1 := HBoxContainer.new(); r1.alignment = BoxContainer.ALIGNMENT_CENTER; r1.add_theme_constant_override("separation", 5)
	var b_il := _mk_btn("◀"); b_il.pressed.connect(func(): ind_pressed.emit("left"))
	var b_hz := _mk_btn("⚠"); b_hz.pressed.connect(func(): ind_pressed.emit("hazard"))
	var b_ir := _mk_btn("▶"); b_ir.pressed.connect(func(): ind_pressed.emit("right"))
	_lights_btn = _mk_btn("أضواء" if lang == "ar" else "LOW")
	_lights_btn.pressed.connect(func(): lights_pressed.emit())
	var b_wp := _mk_btn("مساحات" if lang == "ar" else "WIP")
	b_wp.pressed.connect(func(): wipers_pressed.emit())
	for b in [b_il, b_hz, b_ir, _lights_btn, b_wp]: r1.add_child(b)

	var r2 := HBoxContainer.new(); r2.alignment = BoxContainer.ALIGNMENT_CENTER; r2.add_theme_constant_override("separation", 5)
	_engine_btn = _mk_btn("إيقاف" if lang == "ar" else "STOP", Color(0.10, 0.42, 0.22, 0.85))
	_engine_btn.pressed.connect(func(): engine_pressed.emit())
	_park_btn = _mk_btn("يد" if lang == "ar" else "PARK", Color(0.68, 0.14, 0.14, 0.88))
	_park_btn.pressed.connect(func(): park_pressed.emit())
	_ret_btn = _mk_btn("RET 0")
	_ret_btn.pressed.connect(func(): retarder_pressed.emit())
	_couple_btn = _mk_btn("فصل" if lang == "ar" else "DETACH")
	_couple_btn.pressed.connect(func(): couple_pressed.emit())
	var b_hn := _mk_btn("بوق" if lang == "ar" else "HORN")
	b_hn.button_down.connect(func(): horn_pressed = true)
	b_hn.button_up.connect(func(): horn_pressed = false)
	for b in [_engine_btn, _park_btn, _ret_btn, _couple_btn, b_hn]: r2.add_child(b)
	sw_box.add_child(r1); sw_box.add_child(r2)
	_drive_panel.add_child(sw_box)

	# Bottom Right Pedals + Gear +/-
	var pd := HBoxContainer.new()
	pd.anchor_left = 1.0; pd.anchor_right = 1.0; pd.anchor_top = 1.0; pd.anchor_bottom = 1.0
	pd.offset_left = -210; pd.offset_right = -14; pd.offset_top = -130; pd.offset_bottom = -14
	pd.alignment = BoxContainer.ALIGNMENT_END
	pd.add_theme_constant_override("separation", 8)
	var sh := VBoxContainer.new()
	sh.add_theme_constant_override("separation", 6)
	var sh_up := _mk_btn("+", Color(0.05, 0.08, 0.12, 0.82), Vector2(44, 52)); sh_up.pressed.connect(func(): shift_up_pressed.emit())
	var sh_dn := _mk_btn("−", Color(0.05, 0.08, 0.12, 0.82), Vector2(44, 52)); sh_dn.pressed.connect(func(): shift_down_pressed.emit())
	sh.add_child(sh_up); sh.add_child(sh_dn)
	var brk := _mk_btn("BRK", Color(0.35, 0.10, 0.10, 0.9), Vector2(62, 86))
	brk.button_down.connect(func(): brake_val = 1.0); brk.button_up.connect(func(): brake_val = 0.0)
	var gas := _mk_btn("GAS", Color(0.08, 0.34, 0.16, 0.92), Vector2(64, 114))
	gas.button_down.connect(func(): gas_val = 1.0); gas.button_up.connect(func(): gas_val = 0.0)
	pd.add_child(sh); pd.add_child(brk); pd.add_child(gas)
	_drive_panel.add_child(pd)
	add_child(_drive_panel)

	# --- ON-FOOT DRIVER HUD ---
	_foot_panel = Control.new()
	_foot_panel.anchor_right = 1.0
	_foot_panel.anchor_bottom = 1.0
	_foot_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_foot_panel.visible = false
	var fv := _mk_btn("1P / 3P", Color(0.05, 0.08, 0.12, 0.82), Vector2(88, 38))
	fv.anchor_left = 1.0; fv.anchor_right = 1.0; fv.offset_left = -104; fv.offset_right = -14; fv.offset_top = 12
	fv.pressed.connect(func(): driver_view_pressed.emit())
	_foot_panel.add_child(fv)

	var fb := HBoxContainer.new()
	fb.anchor_left = 1.0; fb.anchor_right = 1.0; fb.anchor_top = 1.0; fb.anchor_bottom = 1.0
	fb.offset_left = -360; fb.offset_right = -16; fb.offset_top = -74; fb.offset_bottom = -16
	fb.alignment = BoxContainer.ALIGNMENT_END
	fb.add_theme_constant_override("separation", 8)
	_foot_couple_btn = _mk_btn("ربط / فصل" if lang == "ar" else "COUPLE", Color(0.08, 0.30, 0.45, 0.9), Vector2(120, 48))
	_foot_couple_btn.pressed.connect(func(): couple_pressed.emit())
	_foot_enter_btn = _mk_btn("دخول المقصورة" if lang == "ar" else "ENTER CAB", Color(0.96, 0.62, 0.04, 0.96), Vector2(138, 48))
	_foot_enter_btn.add_theme_color_override("font_color", Color(0.04, 0.06, 0.10))
	_foot_enter_btn.pressed.connect(func(): exit_enter_pressed.emit())
	var run_b := _mk_btn("RUN", Color(0.08, 0.11, 0.16, 0.85), Vector2(68, 48))
	run_b.button_down.connect(func(): sprint_pressed = true); run_b.button_up.connect(func(): sprint_pressed = false)
	fb.add_child(_foot_couple_btn); fb.add_child(_foot_enter_btn); fb.add_child(run_b)
	_foot_panel.add_child(fb)
	add_child(_foot_panel)

	# --- SETTINGS DRAWER ---
	_settings_panel = PanelContainer.new()
	_settings_panel.anchor_left = 0.5; _settings_panel.anchor_right = 0.5; _settings_panel.anchor_top = 0.5; _settings_panel.anchor_bottom = 0.5
	_settings_panel.offset_left = -210; _settings_panel.offset_right = 210; _settings_panel.offset_top = -170; _settings_panel.offset_bottom = 170
	_settings_panel.add_theme_stylebox_override("panel", _style_box(Color(0.06, 0.09, 0.14, 0.96), 16))
	_settings_panel.visible = false
	var sv := VBoxContainer.new(); sv.add_theme_constant_override("separation", 10)
	var shdr := HBoxContainer.new()
	var stitle := Label.new(); stitle.text = "الإعدادات" if lang == "ar" else "Settings"; stitle.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var sclose := _mk_btn("✕", Color(0.2, 0.24, 0.3)); sclose.pressed.connect(func(): toggle_settings())
	shdr.add_child(stitle); shdr.add_child(sclose); sv.add_child(shdr)

	var l_row := HBoxContainer.new(); l_row.add_theme_constant_override("separation", 8)
	var l_ar := _mk_btn("العربية"); l_ar.pressed.connect(func(): lang = "ar"; settings_changed.emit("lang", "ar"); _build_ui())
	var l_en := _mk_btn("English"); l_en.pressed.connect(func(): lang = "en"; settings_changed.emit("lang", "en"); _build_ui())
	l_row.add_child(l_ar); l_row.add_child(l_en); sv.add_child(l_row)

	var t_lbl := Label.new(); t_lbl.text = "وقت اليوم (0-24)" if lang == "ar" else "Time of Day (0-24)"
	var t_sl := HSlider.new(); t_sl.min_value = 0.0; t_sl.max_value = 24.0; t_sl.step = 0.25; t_sl.value = 16.5
	t_sl.value_changed.connect(func(v): settings_changed.emit("time", v))
	sv.add_child(t_lbl); sv.add_child(t_sl)

	var w_row := HBoxContainer.new(); w_row.add_theme_constant_override("separation", 8)
	var w_dry := _mk_btn("طريق جاف" if lang == "ar" else "Dry Road"); w_dry.pressed.connect(func(): settings_changed.emit("wet", false))
	var w_wet := _mk_btn("طريق مبتل" if lang == "ar" else "Wet Road"); w_wet.pressed.connect(func(): settings_changed.emit("wet", true))
	w_row.add_child(w_dry); w_row.add_child(w_wet); sv.add_child(w_row)

	var c_row := HBoxContainer.new(); c_row.add_theme_constant_override("separation", 8)
	var c_whl := _mk_btn("عجلة" if lang == "ar" else "Wheel"); c_whl.pressed.connect(func(): control_mode = "wheel"; settings_changed.emit("ctrl", "wheel"))
	var c_tlt := _mk_btn("إمالة" if lang == "ar" else "Tilt"); c_tlt.pressed.connect(func(): control_mode = "tilt"; settings_changed.emit("ctrl", "tilt"))
	c_row.add_child(c_whl); c_row.add_child(c_tlt); sv.add_child(c_row)

	var rst := _mk_btn("إعادة الشاحنة" if lang == "ar" else "Reset Truck", Color(0.65, 0.16, 0.16))
	rst.pressed.connect(func(): reset_pressed.emit(); toggle_settings())
	sv.add_child(rst)
	_settings_panel.add_child(sv)
	add_child(_settings_panel)

	# Toast
	_toast_lbl = Label.new()
	_toast_lbl.anchor_left = 0.5; _toast_lbl.anchor_right = 0.5; _toast_lbl.offset_left = -180; _toast_lbl.offset_right = 180; _toast_lbl.offset_top = 122
	_toast_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_toast_lbl.visible = false
	add_child(_toast_lbl)

func toggle_settings() -> void:
	_settings_open = not _settings_open
	_settings_panel.visible = _settings_open

func show_toast(msg: String) -> void:
	_toast_lbl.text = msg
	_toast_lbl.visible = true
	_toast_timer = 2.6

func _draw_wheel_widget() -> void:
	var c := _wheel_ctrl.size * 0.5
	_wheel_ctrl.draw_arc(c, 52.0, 0.0, TAU, 36, Color(0.08, 0.11, 0.16, 0.90), 14.0, true)
	_wheel_ctrl.draw_arc(c, 52.0, 0.0, TAU, 36, Color(0.55, 0.62, 0.72, 0.40), 2.0, true)
	_wheel_ctrl.draw_line(c + Vector2(-46, 0), c + Vector2(46, 0), Color(0.20, 0.25, 0.34), 12.0)
	_wheel_ctrl.draw_line(c, c + Vector2(0, 46), Color(0.20, 0.25, 0.34), 12.0)
	_wheel_ctrl.draw_circle(c, 19.0, Color(0.11, 0.14, 0.20))
	_wheel_ctrl.draw_arc(c, 19.0, 0.0, TAU, 20, Color(0.96, 0.62, 0.04), 2.5, true)

func _on_wheel_input(ev: InputEvent) -> void:
	if ev is InputEventScreenTouch or ev is InputEventMouseButton:
		if ev.pressed:
			_wheel_dragging = true
			var d: Vector2 = ev.position - _wheel_ctrl.size * 0.5
			_wheel_prev_ang = d.angle()
		else:
			_wheel_dragging = false
	elif (ev is InputEventScreenDrag or ev is InputEventMouseMotion) and _wheel_dragging:
		var d: Vector2 = ev.position - _wheel_ctrl.size * 0.5
		var a := d.angle()
		var delta := wrapf(a - _wheel_prev_ang, -PI, PI)
		_wheel_prev_ang = a
		_wheel_angle = clampf(_wheel_angle + delta, -2.35, 2.35)
		steer_val = _wheel_angle / 2.35
		_wheel_ctrl.rotation = _wheel_angle

func _draw_minimap() -> void:
	if _truck_ref == null: return
	var w := _minimap.size.x
	var h := _minimap.size.y
	_minimap.draw_rect(Rect2(0, 0, w, h), Color(0.04, 0.07, 0.11, 0.92))
	var sc := w / 860.0
	var mp := func(wx: float, wz: float) -> Vector2:
		return Vector2(w * 0.5 + wx * sc, h * 0.5 - wz * sc)
	_minimap.draw_rect(Rect2(mp.call(-190, 370), Vector2(380 * sc, 740 * sc)), Color(0.42, 0.48, 0.56), false, 3.0)
	_minimap.draw_rect(Rect2(mp.call(-158, 78), Vector2(24 * sc, 84 * sc)), Color(0.22, 0.74, 0.97))
	if _trailer_ref != null:
		_minimap.draw_circle(mp.call(_trailer_ref.global_position.x, _trailer_ref.global_position.z), 3.0, Color.WHITE if _trailer_ref.coupled else Color.ORANGE)
	_minimap.draw_circle(mp.call(_truck_ref.global_position.x, _truck_ref.global_position.z), 4.0, Color(0.96, 0.62, 0.04))

func update_hud(delta: float, mode: String, cam_name: String, truck: TruckController, trailer: TrailerController, can_enter: bool, can_couple_foot: bool) -> void:
	_truck_ref = truck
	_trailer_ref = trailer
	if _toast_timer > 0.0:
		_toast_timer -= delta
		if _toast_timer <= 0.0: _toast_lbl.visible = false

	_title_panel.visible = (mode == "title")
	_drive_panel.visible = (mode == "driving")
	_foot_panel.visible = (mode == "on_foot")

	if not _wheel_dragging:
		_wheel_angle *= exp(-4.2 * delta)
		if control_mode == "wheel":
			steer_val = _wheel_angle / 2.35
		_wheel_ctrl.rotation = _wheel_angle

	if mode == "driving":
		_speed_lbl.text = "%d km/h" % int(round(truck.get_speed_kmh()))
		_gear_lbl.text = truck.get_gear_label()
		_auto_btn.text = "AUTO" if truck.auto_transmission else "MAN"
		_rpm_bar.value = truck.rpm
		_air_bar.value = truck.air_pressure_bar
		_fuel_bar.value = (truck.fuel_liters / truck.fuel_capacity) * 100.0
		_temp_lbl.text = "%d°C" % int(round(truck.coolant_temp_c))
		_cam_btn.text = cam_name
		_park_btn.modulate = Color(1.0, 0.45, 0.45) if truck.parking_brake else Color(1, 1, 1)
		_lights_btn.text = "OFF" if truck.headlights_level == 0 else ("LOW" if truck.headlights_level == 1 else "HIGH")
		_ret_btn.text = "RET %d" % truck.retarder_stage
		_couple_btn.text = ("فصل" if lang == "ar" else "DETACH") if trailer.coupled else ("ربط" if lang == "ar" else "COUPLE")
		_zone_lbl.text = WorldGenerator.get_zone_key(truck.global_position.x, truck.global_position.z).to_upper()
		if trailer.is_jackknifing:
			_warn_lbl.text = "تحذير التفاف خطير!" if lang == "ar" else "JACKKNIFE WARNING!"
			_warn_lbl.visible = true
		elif truck.get_low_air_warning():
			_warn_lbl.text = "ضغط الهواء منخفض!" if lang == "ar" else "LOW AIR PRESSURE!"
			_warn_lbl.visible = true
		else:
			_warn_lbl.visible = false
		_minimap.queue_redraw()
	elif mode == "on_foot":
		_foot_enter_btn.visible = can_enter
		_foot_couple_btn.visible = can_couple_foot
