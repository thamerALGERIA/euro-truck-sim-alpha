class_name WorldGenerator
extends Node3D

## Builds the entire PBR proving ground from a single-source-of-truth heightfield
## using real Poly Haven CC0 textures + HDRI sky dome + Blender 4.0 GLB props.

const WORLD_HALF := 700.0
const LOOP_HALF_WIDTH := 190.0
const LOOP_STRAIGHT_HALF_Z := 180.0
const LOOP_CORNER_RADIUS := 190.0
const ROAD_HALF_WIDTH := 8.5

var sun_light: DirectionalLight3D
var world_env: WorldEnvironment
var sky_mat: PanoramaSkyMaterial
var lamp_lights: Array[OmniLight3D] = []
var dock_bays: Array[Dictionary] = [
	{"id": "bay-1", "pos": Vector3(-124.0, 0.0, 14.0)},
	{"id": "bay-2", "pos": Vector3(-124.0, 0.0, 36.0)},
	{"id": "bay-3", "pos": Vector3(-124.0, 0.0, 58.0)},
]

static func _smoothstep(e0: float, e1: float, x: float) -> float:
	var t := clampf((x - e0) / (e1 - e0), 0.0, 1.0)
	return t * t * (3.0 - 2.0 * t)

static func dist_to_highway(x: float, z: float) -> float:
	if absf(z) <= LOOP_STRAIGHT_HALF_Z:
		return absf(absf(x) - LOOP_HALF_WIDTH)
	var cz := clampf(z, -LOOP_STRAIGHT_HALF_Z, LOOP_STRAIGHT_HALF_Z)
	return absf(Vector2(x, z - cz).length() - LOOP_CORNER_RADIUS)

static func is_on_depot(x: float, z: float) -> bool:
	return x >= -162.0 and x <= -58.0 and z >= -98.0 and z <= 108.0

static func is_on_bump_lane(x: float, z: float) -> bool:
	return x >= -28.0 and x <= -8.0 and z >= -75.0 and z <= 90.0

static func is_on_slalom(x: float, z: float) -> bool:
	return x >= 44.0 and x <= 122.0 and z >= -112.0 and z <= 78.0

static func is_on_connector(x: float, z: float) -> bool:
	if x >= -199.0 and x <= -155.0 and ((z >= -78.0 and z <= -54.0) or (z >= 62.0 and z <= 86.0)):
		return true
	if z >= -90.0 and z <= -66.0 and x >= -185.0 and x <= 185.0:
		return true
	if z >= 82.0 and z <= 106.0 and x >= -185.0 and x <= 185.0:
		return true
	return false

static func get_height_at(x: float, z: float) -> float:
	# East Highway 9.5% Hill Climb
	var hill_lat := 1.0 - _smoothstep(18.0, 86.0, absf(x - LOOP_HALF_WIDTH))
	var hill := hill_lat * exp(-(z * z) / (2.0 * 76.0 * 76.0)) * 16.5

	# Suspension bump gauntlet
	var bump := 0.0
	if x >= -27.5 and x <= -8.5 and z >= -62.0 and z <= 78.0:
		if z >= -58.0 and z <= -12.0:
			for i in range(6):
				var bz := -52.0 + i * 7.5
				var d := absf(z - bz)
				if d < 1.4:
					bump = maxf(bump, 0.16 * pow(cos((d / 1.4) * (PI * 0.5)), 2.0))
		if z >= -4.0 and z <= 38.0:
			var wave := sin((z + 4.0) * 0.42)
			var left_s := _smoothstep(-21.0, -24.5, x) * _smoothstep(-27.5, -25.5, x)
			var right_s := _smoothstep(-15.0, -11.5, x) * _smoothstep(-8.5, -10.5, x)
			var fade := _smoothstep(-4.0, 2.0, z) * _smoothstep(38.0, 32.0, z)
			bump = maxf(bump, fade * (left_s * maxf(0.0, wave) + right_s * maxf(0.0, -wave)) * 0.24)
		if z >= 44.0 and z <= 72.0:
			var fade2 := _smoothstep(44.0, 48.0, z) * _smoothstep(72.0, 68.0, z)
			bump = maxf(bump, fade2 * (0.045 + 0.045 * sin((z - 44.0) * 2.1)))

	# Scenic alpine outer mountain ridges
	var r := Vector2(x, z).length()
	var edge := _smoothstep(415.0, 670.0, r)
	var mtn := 0.0
	if edge > 0.0:
		var n := 0.78 + 0.48 * sin(x * 0.009 + 0.5) * cos(z * 0.008 - 0.3) + 0.35 * sin(x * 0.02 - z * 0.017)
		mtn = edge * maxf(0.0, n) * 68.0

	# Gentle meadow undulation away from pads
	var ripple := 0.0
	var hd := dist_to_highway(x, z)
	if hd > ROAD_HALF_WIDTH + 6.0 and not is_on_depot(x, z) and not is_on_slalom(x, z) and not is_on_bump_lane(x, z) and not is_on_connector(x, z):
		var f := _smoothstep(ROAD_HALF_WIDTH + 6.0, ROAD_HALF_WIDTH + 30.0, hd)
		ripple = f * (sin(x * 0.026) * cos(z * 0.024) * 1.15 + 0.25)

	return hill + bump + mtn + ripple

static func get_zone_key(x: float, z: float) -> String:
	if is_on_depot(x, z): return "depot"
	if is_on_bump_lane(x, z): return "bumps"
	if is_on_slalom(x, z): return "slalom"
	if absf(x - LOOP_HALF_WIDTH) < 28.0 and absf(z) < 155.0: return "hill"
	return "highway"

func build_all() -> void:
	_setup_environment()
	_build_terrain()
	_build_highway_loop()
	_build_pads_and_connectors()
	_build_depot_and_props()
	_build_guardrails_and_lamps()
	_build_forest()

func _load_tex(path: String) -> Texture2D:
	if ResourceLoader.exists(path):
		return load(path) as Texture2D
	return null

func _make_pbr_mat(albedo_p: String, normal_p: String, rough_p: String, uv_scale: Vector3, tint: Color = Color.WHITE, rough_val: float = 0.85) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = tint
	m.albedo_texture = _load_tex(albedo_p)
	var nt := _load_tex(normal_p)
	if nt != null:
		m.normal_enabled = true
		m.normal_texture = nt
		m.normal_scale = 0.85
	var rt := _load_tex(rough_p)
	if rt != null:
		m.roughness_texture = rt
	m.roughness = rough_val
	m.uv1_scale = uv_scale
	m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	return m

func _setup_environment() -> void:
	world_env = WorldEnvironment.new()
	var env := Environment.new()
	var sky := Sky.new()
	sky_mat = PanoramaSkyMaterial.new()
	var hdr := _load_tex("res://assets/hdri/sky_day_1k.hdr")
	if hdr != null:
		sky_mat.panorama = hdr
	sky.sky_material = sky_mat
	env.sky = sky
	env.background_mode = Environment.BG_SKY
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.28
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 0.72
	env.glow_enabled = true
	env.glow_intensity = 0.35
	env.glow_bloom = 0.04
	env.glow_hdr_threshold = 1.9
	env.fog_enabled = true
	env.fog_light_color = Color(0.62, 0.74, 0.88)
	env.fog_density = 0.0009
	env.fog_sky_affect = 0.14
	world_env.environment = env
	add_child(world_env)

	sun_light = DirectionalLight3D.new()
	sun_light.shadow_enabled = true
	sun_light.shadow_bias = 0.04
	sun_light.shadow_normal_bias = 1.4
	sun_light.directional_shadow_max_distance = 190.0
	sun_light.light_color = Color(1.0, 0.92, 0.80)
	sun_light.light_energy = 0.92
	sun_light.rotation_degrees = Vector3(-34.0, 42.0, 0.0)
	add_child(sun_light)

func _build_terrain() -> void:
	var res := 112
	var step := (WORLD_HALF * 2.0) / float(res)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)

	for gz in range(res + 1):
		for gx in range(res + 1):
			var wx := -WORLD_HALF + gx * step
			var wz := -WORLD_HALF + gz * step
			var wy := get_height_at(wx, wz)
			var u := float(gx) / float(res)
			var v := float(gz) / float(res)
			st.set_uv(Vector2(u, v))
			st.add_vertex(Vector3(wx, wy, wz))

	for gz in range(res):
		for gx in range(res):
			var i0 := gz * (res + 1) + gx
			var i1 := i0 + 1
			var i2 := i0 + res + 1
			var i3 := i2 + 1
			st.add_index(i0); st.add_index(i1); st.add_index(i2)
			st.add_index(i1); st.add_index(i3); st.add_index(i2)

	st.generate_normals()
	var mesh := st.commit()
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	var grass_mat := _make_pbr_mat(
		"res://assets/textures/grass_albedo.jpg",
		"res://assets/textures/grass_normal.jpg",
		"res://assets/textures/grass_rough.jpg",
		Vector3(48.0, 48.0, 1.0),
		Color(0.32, 0.46, 0.24),
		1.0
	)
	grass_mat.metallic_specular = 0.04
	grass_mat.specular_mode = BaseMaterial3D.SPECULAR_DISABLED
	mi.material_override = grass_mat
	add_child(mi)

	var body := StaticBody3D.new()
	var col := CollisionShape3D.new()
	col.shape = mesh.create_trimesh_shape()
	body.add_child(col)
	add_child(body)

func _build_highway_loop() -> void:
	var pts: Array[Dictionary] = []
	var s := 0.0
	var add_pt := func(x: float, z: float, nx: float, nz: float):
		if pts.size() > 0:
			var p: Dictionary = pts[pts.size() - 1]
			s += Vector2(x - p.x, z - p.z).length()
		pts.append({"x": x, "z": z, "nx": nx, "nz": nz, "s": s})

	for i in range(49):
		add_pt.call(-LOOP_HALF_WIDTH, lerpf(-LOOP_STRAIGHT_HALF_Z, LOOP_STRAIGHT_HALF_Z, i / 48.0), -1.0, 0.0)
	for i in range(1, 49):
		var a := lerpf(PI, 0.0, i / 48.0)
		add_pt.call(cos(a) * LOOP_CORNER_RADIUS, LOOP_STRAIGHT_HALF_Z + sin(a) * LOOP_CORNER_RADIUS, cos(a), sin(a))
	for i in range(1, 73):
		add_pt.call(LOOP_HALF_WIDTH, lerpf(LOOP_STRAIGHT_HALF_Z, -LOOP_STRAIGHT_HALF_Z, i / 72.0), 1.0, 0.0)
	for i in range(1, 49):
		var a := lerpf(0.0, -PI, i / 48.0)
		add_pt.call(cos(a) * LOOP_CORNER_RADIUS, -LOOP_STRAIGHT_HALF_Z + sin(a) * LOOP_CORNER_RADIUS, cos(a), sin(a))

	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in range(pts.size()):
		var p: Dictionary = pts[i]
		var lx: float = p.x - p.nx * ROAD_HALF_WIDTH
		var lz: float = p.z - p.nz * ROAD_HALF_WIDTH
		var rx: float = p.x + p.nx * ROAD_HALF_WIDTH
		var rz: float = p.z + p.nz * ROAD_HALF_WIDTH
		var v: float = p.s / 18.0
		st.set_uv(Vector2(0.0, v))
		st.add_vertex(Vector3(lx, get_height_at(lx, lz) + 0.08, lz))
		st.set_uv(Vector2(1.0, v))
		st.add_vertex(Vector3(rx, get_height_at(rx, rz) + 0.08, rz))
	for i in range(pts.size() - 1):
		var b := i * 2
		st.add_index(b); st.add_index(b + 2); st.add_index(b + 1)
		st.add_index(b + 1); st.add_index(b + 2); st.add_index(b + 3)

	st.generate_normals()
	var mi := MeshInstance3D.new()
	mi.mesh = st.commit()
	mi.material_override = _make_pbr_mat(
		"res://assets/textures/highway_albedo.jpg",
		"res://assets/textures/asphalt_normal.jpg",
		"res://assets/textures/asphalt_rough.jpg",
		Vector3(1.0, 1.0, 1.0),
		Color.WHITE,
		0.84
	)
	add_child(mi)

func _add_conforming_rect(x0: float, x1: float, z0: float, z1: float, sx: int, sz: int, y_off: float, mat: Material, add_col: bool = false) -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for gz in range(sz + 1):
		for gx in range(sx + 1):
			var wx := lerpf(x0, x1, float(gx) / float(sx))
			var wz := lerpf(z0, z1, float(gz) / float(sz))
			var wy := get_height_at(wx, wz) + y_off
			st.set_uv(Vector2(float(gx) / float(sx), float(gz) / float(sz)))
			st.add_vertex(Vector3(wx, wy, wz))
	for gz in range(sz):
		for gx in range(sx):
			var i0 := gz * (sx + 1) + gx
			var i1 := i0 + 1
			var i2 := i0 + sx + 1
			var i3 := i2 + 1
			st.add_index(i0); st.add_index(i1); st.add_index(i2)
			st.add_index(i1); st.add_index(i3); st.add_index(i2)
	st.generate_normals()
	var mesh := st.commit()
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = mat
	add_child(mi)
	if add_col:
		var body := StaticBody3D.new()
		var col := CollisionShape3D.new()
		col.shape = mesh.create_trimesh_shape()
		body.add_child(col)
		add_child(body)

func _build_pads_and_connectors() -> void:
	var conc_mat := _make_pbr_mat(
		"res://assets/textures/depot_concrete_albedo.jpg",
		"res://assets/textures/concrete_normal.jpg",
		"res://assets/textures/concrete_rough.jpg",
		Vector3(10.0, 18.0, 1.0),
		Color.WHITE,
		0.86
	)
	var asph_mat := _make_pbr_mat(
		"res://assets/textures/asphalt_albedo.jpg",
		"res://assets/textures/asphalt_normal.jpg",
		"res://assets/textures/asphalt_rough.jpg",
		Vector3(8.0, 8.0, 1.0),
		Color(0.86, 0.88, 0.90),
		0.85
	)
	_add_conforming_rect(-162, -58, -98, 108, 10, 14, 0.06, conc_mat, true)
	_add_conforming_rect(-199, -155, -78, -54, 4, 2, 0.05, asph_mat)
	_add_conforming_rect(-199, -155, 62, 86, 4, 2, 0.05, asph_mat)
	_add_conforming_rect(-185, 185, -90, -66, 20, 2, 0.04, asph_mat)
	_add_conforming_rect(-185, 185, 82, 106, 20, 2, 0.04, asph_mat)
	_add_conforming_rect(-28, -8, -75, 90, 16, 120, 0.08, asph_mat, true)
	_add_conforming_rect(44, 122, -112, 78, 8, 12, 0.05, asph_mat)

	# Yellow painted loading bay outlines
	var line_mat := StandardMaterial3D.new()
	line_mat.albedo_color = Color(0.98, 0.78, 0.12)
	line_mat.roughness = 0.6
	for bay in dock_bays:
		var p: Vector3 = bay.pos
		for oz in [-2.2, 2.2]:
			var l := MeshInstance3D.new()
			var bm := BoxMesh.new()
			bm.size = Vector3(17.5, 0.04, 0.18)
			l.mesh = bm
			l.material_override = line_mat
			l.position = Vector3(p.x, get_height_at(p.x, p.z + oz) + 0.09, p.z + oz)
			add_child(l)

func _spawn_glb(path: String, pos: Vector3, yaw: float = 0.0, scale_v: Vector3 = Vector3.ONE) -> Node3D:
	var scene := load(path) as PackedScene
	if scene == null:
		return null
	var inst := scene.instantiate() as Node3D
	inst.position = pos
	inst.rotation.y = yaw
	inst.scale = scale_v
	add_child(inst)
	return inst

func _build_depot_and_props() -> void:
	# Main corrugated steel warehouse with loading canopies & rubber dock seals
	var wh := _spawn_glb("res://assets/models/warehouse_depot.glb", Vector3(-146.0, 0.0, 36.0))
	if wh != null:
		var body := StaticBody3D.new()
		var col := CollisionShape3D.new()
		var box := BoxShape3D.new()
		box.size = Vector3(24.0, 11.4, 84.0)
		col.shape = box
		col.position = Vector3(-146.0, 5.7, 36.0)
		body.add_child(col)
		add_child(body)

	# Shipping containers with varied fleet colors
	var spots := [
		[Vector3(-148, 0, -42), 0.0, Color(0.68, 0.14, 0.12)],
		[Vector3(-148, 0, -56), 0.0, Color(0.08, 0.42, 0.42)],
		[Vector3(-148, 0, -70), 0.0, Color(0.11, 0.28, 0.56)],
		[Vector3(-82, 0, 86), PI * 0.5, Color(0.76, 0.34, 0.08)],
		[Vector3(-108, 0, 86), PI * 0.5, Color(0.15, 0.38, 0.22)],
	]
	for sp in spots:
		var c := _spawn_glb("res://assets/models/shipping_container.glb", sp[0], sp[1])
		if c != null:
			var p: Vector3 = sp[0]
			c.position.y = get_height_at(p.x, p.z)
			_tint_node(c, sp[2])

	# Slalom cones
	var cone_mat := StandardMaterial3D.new()
	cone_mat.albedo_color = Color(0.98, 0.42, 0.08)
	cone_mat.roughness = 0.5
	for i in range(8):
		var cz := -98.0 + i * 24.0
		var cx := 82.0 + (-3.5 if i % 2 == 0 else 3.5)
		var cm := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.top_radius = 0.05; cyl.bottom_radius = 0.26; cyl.height = 0.8
		cm.mesh = cyl
		cm.material_override = cone_mat
		cm.position = Vector3(cx, get_height_at(cx, cz) + 0.42, cz)
		add_child(cm)

	# Highway Gantry Signs
	_add_sign_gantry(-102.0, 72.0, PI, "res://assets/textures/sign_highway.jpg")
	_add_sign_gantry(-18.0, -69.0, PI, "res://assets/textures/sign_bumps.jpg")
	_add_sign_gantry(190.0, -145.0, 0.0, "res://assets/textures/sign_hill.jpg")
	_add_sign_gantry(82.0, -108.0, 0.0, "res://assets/textures/sign_slalom.jpg")

func _tint_node(node: Node, color: Color) -> void:
	if node is MeshInstance3D and node.name == "BoxBody":
		var m := StandardMaterial3D.new()
		m.albedo_color = color
		m.roughness = 0.58
		m.metallic = 0.35
		node.material_override = m
	for ch in node.get_children():
		_tint_node(ch, color)

func _add_sign_gantry(x: float, z: float, yaw: float, tex_path: String) -> void:
	var sy := get_height_at(x, z)
	var root := Node3D.new()
	root.position = Vector3(x, sy, z)
	root.rotation.y = yaw
	var pole_mat := StandardMaterial3D.new()
	pole_mat.albedo_color = Color(0.42, 0.46, 0.50)
	pole_mat.metallic = 0.78
	pole_mat.roughness = 0.36
	for px in [-3.4, 3.4]:
		var pm := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.top_radius = 0.14; cyl.bottom_radius = 0.16; cyl.height = 6.2
		pm.mesh = cyl; pm.material_override = pole_mat
		pm.position = Vector3(px, 3.1, 0)
		root.add_child(pm)
	var back := MeshInstance3D.new()
	var back_bx := BoxMesh.new()
	back_bx.size = Vector3(7.4, 2.3, 0.16)
	back.mesh = back_bx
	back.material_override = pole_mat
	back.position = Vector3(0, 5.4, 0)
	root.add_child(back)

	var sm := StandardMaterial3D.new()
	sm.albedo_texture = _load_tex(tex_path)
	sm.roughness = 0.55
	for side in [-1.0, 1.0]:
		var face := MeshInstance3D.new()
		var pm := PlaneMesh.new()
		pm.size = Vector2(7.35, 2.25)
		pm.orientation = PlaneMesh.FACE_Z
		face.mesh = pm
		face.material_override = sm
		face.position = Vector3(0, 5.4, side * 0.095)
		if side < 0.0:
			face.rotation.y = PI
		root.add_child(face)
	add_child(root)

func _build_guardrails_and_lamps() -> void:
	# Line outer edge of highway curves and hill straightaway with real Blender W-beam guardrails
	for z in range(-168, 174, 12):
		_spawn_glb("res://assets/models/guardrail.glb", Vector3(-LOOP_HALF_WIDTH - 9.4, get_height_at(-LOOP_HALF_WIDTH - 9.4, z), z), 0.0)
		_spawn_glb("res://assets/models/guardrail.glb", Vector3(LOOP_HALF_WIDTH + 9.4, get_height_at(LOOP_HALF_WIDTH + 9.4, z), z), PI)

	# Street lamps around highway + depot
	var lamp_spots: Array[Array] = []
	for z in range(-160, 161, 40):
		lamp_spots.append([-LOOP_HALF_WIDTH - 10.6, float(z), -PI * 0.5])
		lamp_spots.append([LOOP_HALF_WIDTH + 10.6, float(z), PI * 0.5])
	for i in range(1, 10):
		var a := (float(i) / 10.0) * PI
		lamp_spots.append([cos(a) * (LOOP_CORNER_RADIUS + 10.6), LOOP_STRAIGHT_HALF_Z + sin(a) * (LOOP_CORNER_RADIUS + 10.6), atan2(-cos(a), -sin(a))])
		lamp_spots.append([cos(a) * (LOOP_CORNER_RADIUS + 10.6), -LOOP_STRAIGHT_HALF_Z - sin(a) * (LOOP_CORNER_RADIUS + 10.6), atan2(-cos(a), sin(a))])
	lamp_spots.append([-62.0, -48.0, PI * 0.5])
	lamp_spots.append([-62.0, 24.0, PI * 0.5])

	for i in range(lamp_spots.size()):
		var ls: Array = lamp_spots[i]
		var lx: float = ls[0]; var lz: float = ls[1]; var lyaw: float = ls[2]
		var ly := get_height_at(lx, lz)
		_spawn_glb("res://assets/models/street_lamp.glb", Vector3(lx, ly, lz), lyaw)
		if i % 4 == 0 or i >= lamp_spots.size() - 2:
			var ol := OmniLight3D.new()
			ol.light_color = Color(1.0, 0.80, 0.52)
			ol.omni_range = 42.0
			ol.light_energy = 0.0
			ol.position = Vector3(lx + sin(lyaw) * 2.3, ly + 8.6, lz + cos(lyaw) * 2.3)
			add_child(ol)
			lamp_lights.append(ol)

func _build_forest() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 2026
	for _i in range(190):
		var x := rng.randf_range(-420.0, 420.0)
		var z := rng.randf_range(-460.0, 460.0)
		if dist_to_highway(x, z) < ROAD_HALF_WIDTH + 14.0: continue
		if is_on_depot(x, z) or is_on_slalom(x, z) or is_on_bump_lane(x, z) or is_on_connector(x, z): continue
		if x > -172.0 and x < -48.0 and z > -108.0 and z < 118.0: continue
		if x > 34.0 and x < 132.0 and z > -120.0 and z < 88.0: continue
		if absf(x - LOOP_HALF_WIDTH) < 34.0 and absf(z) < 170.0: continue
		var sc := rng.randf_range(0.85, 1.65)
		var path := "res://assets/models/tree_pine.glb" if rng.randf() < 0.6 else "res://assets/models/tree_oak.glb"
		_spawn_glb(path, Vector3(x, get_height_at(x, z) - 0.15, z), rng.randf_range(0.0, TAU), Vector3.ONE * sc)

func update_day_night(time_hours: float, wet: bool) -> bool:
	var h := fposmod(time_hours, 24.0)
	var sun_ang := ((h - 6.0) / 12.5) * PI
	var elev := sin(sun_ang)
	var day_f := clampf((elev + 0.08) / 0.40, 0.0, 1.0)
	var dusk_f := clampf(1.0 - absf(elev - 0.05) / 0.25, 0.0, 1.0)
	var night_mix := 1.0 - day_f

	sun_light.rotation_degrees = Vector3(clampf(-rad_to_deg(asin(clampf(elev, -1.0, 1.0))), -80.0, -8.0), rad_to_deg(cos(sun_ang)) * 0.8 + 42.0, 0.0)
	sun_light.light_energy = lerpf(0.18, 0.96, day_f)
	sun_light.light_color = Color(1.0, 0.93, 0.82).lerp(Color(1.0, 0.54, 0.24), dusk_f * 0.72).lerp(Color(0.55, 0.68, 0.92), night_mix)

	var env := world_env.environment
	env.tonemap_exposure = lerpf(0.95, 0.70, day_f)
	env.background_energy_multiplier = lerpf(0.14, 0.54, day_f)
	env.ambient_light_energy = lerpf(0.18, 0.28, day_f)
	env.fog_density = (0.0020 if wet else 0.00085)
	env.fog_light_color = Color(0.62, 0.74, 0.88).lerp(Color(0.95, 0.52, 0.28), dusk_f * 0.6).lerp(Color(0.05, 0.08, 0.14), night_mix)

	var lamp_e := clampf((night_mix - 0.2) / 0.45, 0.0, 1.0) * 7.5
	for ol in lamp_lights:
		ol.light_energy = lamp_e

	return night_mix > 0.55
