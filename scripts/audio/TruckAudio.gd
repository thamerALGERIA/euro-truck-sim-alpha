class_name TruckAudio
extends Node

## Real-time procedural AudioStreamGenerator synthesizer for European inline-6 turbo-diesel,
## turbo whine, exhaust retarder, air brake release hiss, gear shift clunk, turn signal relay,
## dual-tone air horn, reverse warning beeper, coupling slam, and footsteps.

var muted: bool = false
var _player: AudioStreamPlayer
var _playback: AudioStreamGeneratorPlayback
var _sample_rate: float = 22050.0

var _p1: float = 0.0
var _p2: float = 0.0
var _pt: float = 0.0
var _pr: float = 0.0
var _ph1: float = 0.0
var _ph2: float = 0.0
var _lp_state: float = 0.0

# One-shot envelopes
var _hiss_env: float = 0.0
var _clunk_env: float = 0.0
var _beep_env: float = 0.0
var _beep_freq: float = 980.0
var _step_env: float = 0.0
var _rev_accum: float = 0.0
var _last_blink: bool = false

func _ready() -> void:
	var gen := AudioStreamGenerator.new()
	gen.mix_rate = _sample_rate
	gen.buffer_length = 0.08
	_player = AudioStreamPlayer.new()
	_player.stream = gen
	_player.volume_db = -6.0
	add_child(_player)
	_player.play()
	_playback = _player.get_stream_playback() as AudioStreamGeneratorPlayback

func play_air_hiss(strength: float = 0.65) -> void:
	_hiss_env = clampf(strength, 0.2, 1.0)

func play_shift_clunk() -> void:
	_clunk_env = 1.0
	_hiss_env = maxf(_hiss_env, 0.35)

func play_coupling(coupled: bool) -> void:
	_clunk_env = 1.0
	_hiss_env = 0.9 if coupled else 0.7

func play_footstep() -> void:
	_step_env = 0.65

func update_and_fill(delta: float, truck: TruckController, in_cab: bool) -> void:
	if _playback == null or muted:
		return
	var blink := (Time.get_ticks_msec() / 380) % 2 == 0
	if (truck.ind_left or truck.ind_right or truck.hazard) and blink != _last_blink:
		_beep_env = 0.35
		_beep_freq = 980.0 if blink else 720.0
	_last_blink = blink

	if truck.engine_running and truck.gear_index < 0:
		_rev_accum += delta
		if _rev_accum >= 0.85:
			_rev_accum = 0.0
			_beep_env = 0.5
			_beep_freq = 1040.0
	else:
		_rev_accum = 0.5

	var avail := _playback.get_frames_available()
	if avail <= 0:
		return

	var rpm_n := clampf((truck.rpm - 500.0) / 1700.0, 0.0, 1.0)
	var load_n := clampf(truck.torque_nm / 2500.0, 0.0, 1.0)
	var muffle := 0.55 if in_cab else 1.0
	var base_hz := 28.0 + rpm_n * 66.0
	var turbo_hz := 780.0 + truck.turbo_boost_bar * 760.0
	var eng_gain := (0.20 + load_n * 0.16) * (0.68 if in_cab else 1.0) if truck.engine_running else 0.0
	var turbo_gain := clampf(truck.turbo_boost_bar / 2.2, 0.0, 1.0) * 0.05 * muffle if truck.engine_running else 0.0
	var ret_gain := truck.retarder_stage * 0.07 * muffle if (truck.engine_running and truck.retarder_stage > 0 and truck.get_speed_kmh() > 8.0) else 0.0
	var horn_gain := 0.24 if truck.input_horn else 0.0
	var lp_alpha := clampf(0.06 + (rpm_n * 0.14 + load_n * 0.10) * muffle, 0.04, 0.45)

	for i in range(avail):
		_p1 = fmod(_p1 + base_hz / _sample_rate, 1.0)
		_p2 = fmod(_p2 + (base_hz * 1.5) / _sample_rate, 1.0)
		_pt = fmod(_pt + turbo_hz / _sample_rate, 1.0)
		_pr = fmod(_pr + (58.0 + rpm_n * 44.0) / _sample_rate, 1.0)
		_ph1 = fmod(_ph1 + 185.0 / _sample_rate, 1.0)
		_ph2 = fmod(_ph2 + 233.0 / _sample_rate, 1.0)

		var diesel := ((_p1 * 2.0 - 1.0) * 0.6 + sin(_p2 * TAU) * 0.4) * eng_gain
		_lp_state += (diesel - _lp_state) * lp_alpha
		var sample := _lp_state
		sample += sin(_pt * TAU) * turbo_gain
		sample += (_pr * 2.0 - 1.0) * ret_gain
		sample += ((_ph1 * 2.0 - 1.0) + (_ph2 * 2.0 - 1.0)) * 0.5 * horn_gain

		if _hiss_env > 0.002:
			sample += (randf() * 2.0 - 1.0) * _hiss_env * 0.22
			_hiss_env *= 0.99975
		if _clunk_env > 0.002:
			sample += sin(float(i) * 0.04) * _clunk_env * 0.32
			_clunk_env *= 0.9985
		if _beep_env > 0.002:
			sample += sin(float(i) * _beep_freq * TAU / _sample_rate) * _beep_env * 0.14
			_beep_env *= 0.999
		if _step_env > 0.002:
			sample += (randf() * 2.0 - 1.0) * _step_env * 0.16
			_step_env *= 0.998

		sample = clampf(sample, -0.9, 0.9)
		_playback.push_frame(Vector2(sample, sample))
