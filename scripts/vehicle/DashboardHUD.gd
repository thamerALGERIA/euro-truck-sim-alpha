class_name DashboardHUD
extends Control

## Live 512x256 digital European TFT instrument cluster drawn inside a SubViewport
## mapped directly onto the truck's 3D cockpit screen mesh.

var _speed_kmh: float = 0.0
var _rpm: float = 600.0
var _gear_lbl: String = "1"
var _is_auto: bool = true
var _air_bar: float = 9.0
var _fuel_pct: float = 0.85
var _temp_c: float = 86.0
var _odo_km: float = 0.0
var _boost_bar: float = 0.0
var _park: bool = true
var _low_beam: bool = true
var _hi_beam: bool = false
var _ind_l: bool = false
var _ind_r: bool = false
var _retarder: int = 0
var _abs: bool = false
var _engine_on: bool = true
var _refresh_acc: float = 0.0

func update_telemetry(t: TruckController, delta: float) -> void:
	_refresh_acc += delta
	if _refresh_acc < 0.05: # 20 Hz crisp gauge refresh
		return
	_refresh_acc = 0.0
	_speed_kmh = t.get_speed_kmh()
	_rpm = t.rpm
	_gear_lbl = t.get_gear_label()
	_is_auto = t.auto_transmission
	_air_bar = t.air_pressure_bar
	_fuel_pct = clampf(t.fuel_liters / t.fuel_capacity, 0.0, 1.0)
	_temp_c = t.coolant_temp_c
	_odo_km = t.odometer_km
	_boost_bar = t.turbo_boost_bar
	_park = t.parking_brake
	_low_beam = t.headlights_level >= 1
	_hi_beam = t.headlights_level == 2
	var blink := (Time.get_ticks_msec() / 380) % 2 == 0
	_ind_l = (t.ind_left or t.hazard) and blink
	_ind_r = (t.ind_right or t.hazard) and blink
	_retarder = t.retarder_stage
	_abs = t.abs_active
	_engine_on = t.engine_running
	queue_redraw()

func _draw() -> void:
	var w := size.x
	var h := size.y
	draw_rect(Rect2(0, 0, w, h), Color(0.028, 0.042, 0.065))

	if not _engine_on and not _low_beam:
		draw_string(ThemeDB.fallback_font, Vector2(w * 0.5 - 70, h * 0.5), "ATLAS EU-500", HORIZONTAL_ALIGNMENT_CENTER, -1, 24, Color(0.25, 0.33, 0.44))
		return

	# Left Speed Arc
	_draw_gauge(Vector2(114, 146), 80.0, clampf(_speed_kmh / 120.0, 0.0, 1.0), Color(0.22, 0.74, 0.97), str(int(round(_speed_kmh))), "km/h")
	# Right RPM Arc
	var rpm_col := Color(0.94, 0.27, 0.27) if _rpm > 1900.0 else Color(0.96, 0.62, 0.04)
	_draw_gauge(Vector2(398, 146), 80.0, clampf(_rpm / 2200.0, 0.0, 1.0), rpm_col, str(int(round(_rpm / 100.0))), "RPMx100")

	# Center TFT box
	draw_rect(Rect2(204, 42, 104, 174), Color(0.067, 0.094, 0.153))
	draw_rect(Rect2(204, 42, 104, 174), Color(0.24, 0.32, 0.42), false, 2.0)

	var gear_col := Color(0.96, 0.62, 0.04) if _gear_lbl.begins_with("R") else Color(0.97, 0.98, 0.99)
	draw_string(ThemeDB.fallback_font, Vector2(204, 104), _gear_lbl, HORIZONTAL_ALIGNMENT_CENTER, 104, 46, gear_col)
	draw_string(ThemeDB.fallback_font, Vector2(204, 128), "AUTO" if _is_auto else "MAN", HORIZONTAL_ALIGNMENT_CENTER, 104, 14, Color(0.58, 0.64, 0.72))

	_draw_bar(Rect2(214, 146, 84, 9), _air_bar / 10.0, Color(0.94, 0.27, 0.27) if _air_bar < 5.5 else Color(0.13, 0.83, 0.93))
	_draw_bar(Rect2(214, 170, 84, 9), _fuel_pct, Color(0.96, 0.62, 0.04))
	_draw_bar(Rect2(214, 194, 84, 9), clampf((_temp_c - 40.0) / 80.0, 0.0, 1.0), Color(0.29, 0.87, 0.50))

	# Top indicator arrows & lamps
	draw_string(ThemeDB.fallback_font, Vector2(198, 28), "<", HORIZONTAL_ALIGNMENT_CENTER, 28, 22, Color(0.13, 0.77, 0.37) if _ind_l else Color(0.15, 0.2, 0.28))
	draw_string(ThemeDB.fallback_font, Vector2(286, 28), ">", HORIZONTAL_ALIGNMENT_CENTER, 28, 22, Color(0.13, 0.77, 0.37) if _ind_r else Color(0.15, 0.2, 0.28))
	_draw_pill(Rect2(238, 12, 36, 20), "P" if _park else "", Color(0.94, 0.27, 0.27) if _park else Color(0.12, 0.16, 0.23))
	_draw_pill(Rect2(34, 16, 40, 20), "LOW", Color(0.13, 0.77, 0.37) if _low_beam else Color(0.12, 0.16, 0.23))
	_draw_pill(Rect2(82, 16, 36, 20), "HI", Color(0.23, 0.51, 0.96) if _hi_beam else Color(0.12, 0.16, 0.23))
	_draw_pill(Rect2(394, 16, 40, 20), "RET", Color(0.96, 0.62, 0.04) if _retarder > 0 else Color(0.12, 0.16, 0.23))
	_draw_pill(Rect2(442, 16, 40, 20), "ABS", Color(0.96, 0.62, 0.04) if _abs else Color(0.12, 0.16, 0.23))

	draw_string(ThemeDB.fallback_font, Vector2(0, 240), "ODO %.1f km   ·   TURBO %.1f bar   ·   %.0f C" % [_odo_km, _boost_bar, _temp_c], HORIZONTAL_ALIGNMENT_CENTER, w, 14, Color(0.60, 0.66, 0.74))

func _draw_gauge(c: Vector2, r: float, frac: float, col: Color, val: String, unit: String) -> void:
	var a0 := deg_to_rad(140.0)
	var sweep := deg_to_rad(260.0)
	draw_arc(c, r, a0, a0 + sweep, 40, Color(0.12, 0.16, 0.23), 11.0, true)
	draw_arc(c, r, a0, a0 + sweep * frac, 40, col, 11.0, true)
	var ang := a0 + sweep * frac
	draw_line(c, c + Vector2(cos(ang), sin(ang)) * (r - 12.0), Color.WHITE, 3.0, true)
	draw_string(ThemeDB.fallback_font, Vector2(c.x - 55, c.y + 8), val, HORIZONTAL_ALIGNMENT_CENTER, 110, 36, Color.WHITE)
	draw_string(ThemeDB.fallback_font, Vector2(c.x - 55, c.y + 32), unit, HORIZONTAL_ALIGNMENT_CENTER, 110, 12, Color(0.58, 0.64, 0.72))

func _draw_bar(rect: Rect2, frac: float, col: Color) -> void:
	draw_rect(rect, Color(0.12, 0.16, 0.23))
	draw_rect(Rect2(rect.position, Vector2(rect.size.x * clampf(frac, 0.0, 1.0), rect.size.y)), col)

func _draw_pill(rect: Rect2, txt: String, bg: Color) -> void:
	draw_rect(rect, bg)
	if txt != "":
		draw_string(ThemeDB.fallback_font, rect.position + Vector2(0, 15), txt, HORIZONTAL_ALIGNMENT_CENTER, rect.size.x, 12, Color(0.05, 0.07, 0.1))
