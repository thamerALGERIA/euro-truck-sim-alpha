"""
Blender 4.0 procedural high-detail 3D asset pipeline for Atlas Haul (Godot 4.8).
Builds smooth-beveled, contoured, multi-part, PBR-material .glb models with zero ugly raw boxes.

Coordinate mapping when Blender exports glTF with export_yup=True:
  Blender (+X, -Y, +Z)  --->  Godot (+X LEFT, +Z FORWARD, +Y UP)
"""
import bpy
import bmesh
import math
from mathutils import Vector, Matrix, Euler
from pathlib import Path

ROOT = Path('/home/antigravity/thamerALGERIA/euro-truck-sim-alpha')
OUT_DIR = ROOT / 'assets' / 'models'
TEX_DIR = ROOT / 'assets' / 'textures'
OUT_DIR.mkdir(parents=True, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color=(0.8, 0.8, 0.8, 1.0), metallic=0.0, roughness=0.5,
             emission=None, emission_strength=0.0, alpha=1.0,
             image_path=None, normal_path=None, rough_path=None, clearcoat=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = color
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    if 'Coat Weight' in bsdf.inputs:
        bsdf.inputs['Coat Weight'].default_value = clearcoat
    if 'Coat Roughness' in bsdf.inputs:
        bsdf.inputs['Coat Roughness'].default_value = 0.08
    if alpha < 1.0:
        bsdf.inputs['Alpha'].default_value = alpha
        mat.blend_method = 'BLEND' if hasattr(mat, 'blend_method') else 'HASHED'
    if emission is not None and 'Emission Color' in bsdf.inputs:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1.0)
        bsdf.inputs['Emission Strength'].default_value = emission_strength

    if image_path and Path(image_path).exists():
        img = bpy.data.images.load(str(image_path), check_existing=True)
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])

    if normal_path and Path(normal_path).exists():
        nimg = bpy.data.images.load(str(normal_path), check_existing=True)
        nimg.colorspace_settings.name = 'Non-Color'
        ntex = nt.nodes.new('ShaderNodeTexImage')
        ntex.image = nimg
        nmap = nt.nodes.new('ShaderNodeNormalMap')
        nmap.inputs['Strength'].default_value = 0.85
        nt.links.new(ntex.outputs['Color'], nmap.inputs['Color'])
        nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])

    if rough_path and Path(rough_path).exists():
        rimg = bpy.data.images.load(str(rough_path), check_existing=True)
        rimg.colorspace_settings.name = 'Non-Color'
        rtex = nt.nodes.new('ShaderNodeTexImage')
        rtex.image = rimg
        nt.links.new(rtex.outputs['Color'], bsdf.inputs['Roughness'])

    return mat


def add_beveled_box(name, size, loc, mat, bevel=0.05, segments=3, rot=(0, 0, 0), smooth=True):
    sx, sy, sz = size
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = min(bevel, min(sx, sy, sz) * 0.42)
        mod.segments = segments
        mod.limit_method = 'ANGLE'
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if smooth:
        bpy.ops.object.shade_smooth()
        for p in obj.data.polygons:
            p.use_smooth = True
    obj.data.materials.append(mat)
    return obj


def add_cyl(name, radius, depth, loc, mat, verts=24, rot=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if bevel > 0:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.shade_smooth()
    obj.data.materials.append(mat)
    return obj


def add_uv_plane(name, width, height, loc, rot, mat):
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (width, height, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    return obj


def add_spiral_hose(name, start, end, radius, turns, coil_r, mat):
    curve_data = bpy.data.curves.new(name + '_c', type='CURVE')
    curve_data.dimensions = '3D'
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = 4
    spline = curve_data.splines.new('POLY')
    steps = turns * 10
    spline.points.add(steps)
    s = Vector(start)
    e = Vector(end)
    for i in range(steps + 1):
        t = i / steps
        pos = s.lerp(e, t)
        ang = t * turns * math.tau
        sag = -math.sin(t * math.pi) * 0.42
        pos.x += math.cos(ang) * coil_r * math.sin(t * math.pi)
        pos.z += sag + math.sin(ang) * coil_r * 0.65 * math.sin(t * math.pi)
        spline.points[i].co = (pos.x, pos.y, pos.z, 1.0)
    obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target='MESH')
    obj = bpy.context.active_object
    obj.name = name
    return obj


def export_glb(filename):
    path = OUT_DIR / filename
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
    )
    print(f'EXPORTED {path.name} ({path.stat().st_size // 1024} KB)')


# ---------------------------------------------------------------------------
# 1. HEAVY TRUCK WHEELS (Lathe-revolved tire profile + Alcoa deep-dish rim!)
# ---------------------------------------------------------------------------
def build_wheel(dual=False, filename='wheel_front.glb'):
    clear_scene()
    tire_mat = make_mat('TireRubber', (0.06, 0.065, 0.072, 1.0), metallic=0.0, roughness=0.88,
                        image_path=TEX_DIR / 'tire_tread.jpg')
    rim_mat = make_mat('AlcoaChrome', (0.86, 0.89, 0.92, 1.0), metallic=0.95, roughness=0.14)
    hub_mat = make_mat('AxleSteel', (0.14, 0.16, 0.19, 1.0), metallic=0.65, roughness=0.45)

    R = 0.525
    widths = [-0.18, 0.18] if dual else [0.0]
    w_single = 0.30 if dual else 0.35

    for idx, ox in enumerate(widths):
        # Revolve rounded realistic tire cross-section around X axis
        bm = bmesh.new()
        hw = w_single * 0.5
        profile = [
            (ox - hw * 0.72, 0.30),
            (ox - hw * 0.98, 0.36),
            (ox - hw * 1.02, 0.45),
            (ox - hw * 0.94, 0.51),
            (ox - hw * 0.78, R),
            (ox + hw * 0.78, R),
            (ox + hw * 0.94, 0.51),
            (ox + hw * 1.02, 0.45),
            (ox + hw * 0.98, 0.36),
            (ox + hw * 0.72, 0.30),
        ]
        segs = 32
        rings = []
        for si in range(segs):
            ang = (si / segs) * math.tau
            ca, sa = math.cos(ang), math.sin(ang)
            ring = [bm.verts.new((px, pr * ca, pr * sa)) for px, pr in profile]
            rings.append(ring)
        for si in range(segs):
            r0 = rings[si]
            r1 = rings[(si + 1) % segs]
            for pi in range(len(profile)):
                pn = (pi + 1) % len(profile)
                f = bm.faces.new((r0[pi], r1[pi], r1[pn], r0[pn]))
                f.smooth = True
        mesh = bpy.data.meshes.new(f'Tire_{idx}')
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(f'Tire_{idx}', mesh)
        bpy.context.collection.objects.link(obj)
        obj.data.materials.append(tire_mat)

        # Deep-dish Alcoa polished aluminum rim
        add_cyl(f'RimOuter_{idx}', 0.312, w_single * 0.9, (ox, 0, 0), rim_mat, verts=28, rot=(0, math.pi / 2, 0), bevel=0.015)
        add_cyl(f'RimDish_{idx}', 0.255, w_single * 0.98, (ox, 0, 0), hub_mat, verts=24, rot=(0, math.pi / 2, 0))

    # Central chrome axle hub + 10 lug nuts on both faces so both L/R sides look crisp!
    span = 0.64 if dual else 0.37
    add_cyl('HubCap', 0.145, span, (0, 0, 0), rim_mat, verts=20, rot=(0, math.pi / 2, 0), bevel=0.015)
    add_cyl('HubCore', 0.088, span + 0.04, (0, 0, 0), hub_mat, verts=16, rot=(0, math.pi / 2, 0))
    for i in range(10):
        ang = (i / 10) * math.tau
        ny, nz = math.cos(ang) * 0.195, math.sin(ang) * 0.195
        add_cyl(f'Lug_{i}', 0.017, span + 0.01, (0, ny, nz), rim_mat, verts=6, rot=(0, math.pi / 2, 0))

    export_glb(filename)


# ---------------------------------------------------------------------------
# 2. EUROPEAN CAB-OVER TRACTOR (Scania S / Volvo FH Aero inspired!)
# ---------------------------------------------------------------------------
def build_truck_tractor():
    clear_scene()
    paint = make_mat('CabMetallicBlue', (0.045, 0.23, 0.48, 1.0), metallic=0.68, roughness=0.22, clearcoat=1.0)
    trim = make_mat('AeroTrimDark', (0.08, 0.095, 0.115, 1.0), metallic=0.18, roughness=0.52)
    chassis = make_mat('ChassisSteel', (0.11, 0.125, 0.145, 1.0), metallic=0.45, roughness=0.62)
    chrome = make_mat('PolishedChrome', (0.92, 0.94, 0.96, 1.0), metallic=0.96, roughness=0.11)
    amber = make_mat('AmberAccent', (0.96, 0.56, 0.04, 1.0), metallic=0.2, roughness=0.28, emission=(0.96, 0.52, 0.02), emission_strength=0.6)
    glass = make_mat('TintedGlass', (0.28, 0.44, 0.62, 1.0), metallic=0.25, roughness=0.05, alpha=0.34)
    drl = make_mat('LED_DRL', (1.0, 0.98, 0.92, 1.0), emission=(1.0, 0.95, 0.85), emission_strength=2.8)
    headlamp = make_mat('ProjectorLens', (0.95, 0.98, 1.0, 1.0), emission=(1.0, 0.96, 0.86), emission_strength=2.2)
    brake = make_mat('BrakeRed', (0.75, 0.04, 0.04, 1.0), emission=(0.95, 0.08, 0.06), emission_strength=1.4)
    dash_mat = make_mat('CabDashSoft', (0.12, 0.14, 0.17, 1.0), roughness=0.68)
    leather = make_mat('CabLeather', (0.16, 0.18, 0.22, 1.0), roughness=0.48)
    fabric = make_mat('CabFabric', (0.18, 0.22, 0.27, 1.0), roughness=0.92)
    plate_mat = make_mat('PlateEU', image_path=TEX_DIR / 'plate_eu.jpg', roughness=0.38)
    hose_red = make_mat('HoseRed', (0.76, 0.09, 0.09, 1.0), roughness=0.55)
    hose_yel = make_mat('HoseYellow', (0.92, 0.72, 0.06, 1.0), roughness=0.55)
    hose_blk = make_mat('HoseBlack', (0.07, 0.07, 0.08, 1.0), roughness=0.65)
    al_deck = make_mat('DiamondPlate', (0.48, 0.52, 0.56, 1.0), metallic=0.82, roughness=0.38)

    # Note: Blender -Y is Godot +Z (FRONT), Blender +X is Godot +X (LEFT/Driver), Blender +Z is Godot +Y (UP)

    # --- Heavy Twin C-Channel Chassis Frame ---
    for sx in [-0.46, 0.46]:
        add_beveled_box(f'Rail_{sx}', (0.14, 6.25, 0.30), (sx, 0.32, 0.92), chassis, bevel=0.025, segments=2)
    for sy in [-2.2, -1.2, 0.5, 1.9, 2.85]:
        add_beveled_box(f'Cross_{sy}', (1.06, 0.18, 0.22), (0, sy, 0.90), chassis, bevel=0.02)

    # Diamond-plate catwalk behind cab
    add_beveled_box('Catwalk', (2.10, 1.65, 0.06), (0, 0.55, 1.11), al_deck, bevel=0.015)

    # Sculpted Aero Side Skirts + Chrome Fuel Tanks (left & right)
    for sx in [-1.06, 1.06]:
        add_beveled_box(f'FuelTank_{sx}', (0.56, 1.56, 0.58), (sx * 0.92, 0.46, 0.78), chrome, bevel=0.08, segments=3)
        add_beveled_box(f'SideSkirt_{sx}', (0.14, 1.82, 0.62), (sx * 1.12, 0.46, 0.74), paint, bevel=0.04, segments=3)
        add_beveled_box(f'SkirtStep_{sx}', (0.20, 0.42, 0.07), (sx * 1.14, -0.02, 0.68), chrome, bevel=0.015)

    # Dual Air Brake Reservoir Cylinders inside chassis
    add_cyl('AirTankL', 0.14, 0.75, (0.62, 1.15, 0.70), chassis, verts=16, rot=(math.pi / 2, 0, 0))
    add_cyl('AirTankR', 0.14, 0.75, (-0.62, 1.15, 0.70), chassis, verts=16, rot=(math.pi / 2, 0, 0))

    # Rear Curved Wheel Arch Fenders over Dual Drive Axle (at Blender y=+1.925)
    for sx in [-1.04, 1.04]:
        add_beveled_box(f'FenderTop_{sx}', (0.76, 1.38, 0.10), (sx, 1.925, 1.18), trim, bevel=0.04, segments=3)
        add_beveled_box(f'FenderFront_{sx}', (0.76, 0.14, 0.64), (sx, 1.24, 0.86), trim, bevel=0.04, segments=2, rot=(-0.22, 0, 0))
        add_beveled_box(f'FenderRear_{sx}', (0.76, 0.14, 0.66), (sx, 2.61, 0.86), trim, bevel=0.04, segments=2, rot=(0.22, 0, 0))
        add_beveled_box(f'Mudflap_{sx}', (0.70, 0.03, 0.48), (sx, 2.68, 0.36), hose_blk, bevel=0.01)

    # Heavy Articulated 5th-Wheel Saddle Plate (Blender y = +1.35 -> Godot z = -1.35!)
    add_beveled_box('FifthBase', (0.98, 0.88, 0.14), (0, 1.35, 1.13), chassis, bevel=0.025)
    add_cyl('FifthPlate', 0.47, 0.09, (0, 1.35, 1.25), al_deck, verts=28, bevel=0.02)
    add_beveled_box('FifthHandle', (0.48, 0.04, 0.04), (0.58, 1.35, 1.20), chrome, bevel=0.01)

    # Rear Taillight Bar
    add_beveled_box('RearBumperBar', (2.34, 0.18, 0.24), (0, 3.28, 0.82), trim, bevel=0.04)
    for sx in [-0.92, 0.92]:
        add_beveled_box(f'RearBrake_{sx}', (0.36, 0.06, 0.13), (sx, 3.37, 0.82), brake, bevel=0.015)

    # Coiled Red / Yellow / Black Air & Electrical Spiral Hoses behind cab!
    add_spiral_hose('AirHoseRed', (0.32, 0.05, 1.82), (0.18, 1.10, 1.48), 0.022, 6, 0.065, hose_red)
    add_spiral_hose('AirHoseYel', (0.05, 0.05, 1.82), (0.0, 1.10, 1.48), 0.022, 6, 0.065, hose_yel)
    add_spiral_hose('AirHoseBlk', (-0.22, 0.05, 1.82), (-0.18, 1.10, 1.48), 0.022, 6, 0.065, hose_blk)

    # Vertical Brushed Chrome Exhaust Stack behind right cab side
    add_cyl('ExhaustStack', 0.078, 2.85, (-1.08, 0.05, 2.42), chrome, verts=18, bevel=0.01)
    add_cyl('ExhaustTip', 0.088, 0.34, (-1.08, 0.12, 3.92), chrome, verts=18, rot=(0.28, 0, 0))

    # --- Sculpted Aerodynamic European Cab Shell (front at Blender y = -2.35) ---
    # Lower sculpted bumper + chin spoiler + recessed air intake
    add_beveled_box('FrontBumper', (2.52, 0.44, 0.62), (0, -2.26, 0.72), trim, bevel=0.11, segments=4)
    add_beveled_box('BumperPaintCheek', (2.54, 0.40, 0.30), (0, -2.24, 1.06), paint, bevel=0.09, segments=4)
    add_beveled_box('BumperIntake', (1.42, 0.12, 0.24), (0, -2.47, 0.54), hose_blk, bevel=0.03)
    add_uv_plane('FrontPlate', 0.56, 0.14, (0, -2.49, 0.74), (math.pi / 2, 0, 0), plate_mat)

    # LED Projector Headlamps + Crisp DRL Boomerangs + Fog Lights
    for sx in [-0.94, 0.94]:
        add_beveled_box(f'HeadlampPocket_{sx}', (0.44, 0.14, 0.24), (sx, -2.42, 0.94), hose_blk, bevel=0.03)
        add_beveled_box(f'HeadlampLens_{sx}', (0.36, 0.08, 0.16), (sx, -2.47, 0.96), headlamp, bevel=0.025)
        add_beveled_box(f'DRL_{sx}', (0.42, 0.07, 0.04), (sx, -2.47, 0.85), drl, bevel=0.015)
        add_cyl(f'FogLamp_{sx}', 0.068, 0.08, (sx * 0.96, -2.46, 0.56), drl, verts=16, rot=(math.pi / 2, 0, 0))
        add_beveled_box(f'FrontInd_{sx}', (0.10, 0.10, 0.20), (sx * 1.24, -2.38, 0.96), amber, bevel=0.02)

    # Sculpted Front Wheel Arch Steps
    for sx in [-1.18, 1.18]:
        add_beveled_box(f'FrontArch_{sx}', (0.36, 1.28, 0.12), (sx, -1.925, 1.16), trim, bevel=0.04)
        add_beveled_box(f'StepLow_{sx}', (0.26, 0.76, 0.06), (sx * 0.98, -1.48, 0.58), chrome, bevel=0.015)
        add_beveled_box(f'StepMid_{sx}', (0.26, 0.76, 0.06), (sx * 0.98, -1.48, 0.92), chrome, bevel=0.015)

    # Cab Body Core Shells (hollow interior with open LEFT door & wide panoramic windshield!)
    add_beveled_box('CabFloor', (2.46, 2.08, 0.16), (0, -1.16, 1.54), trim, bevel=0.03)
    add_beveled_box('CabRearWall', (2.48, 0.18, 2.04), (0, -0.16, 2.50), paint, bevel=0.06, segments=3)
    add_beveled_box('CabFrontLower', (2.48, 0.28, 1.10), (0, -2.14, 1.72), paint, bevel=0.08, segments=4)

    # Signature European V-Chevron Chrome Grille!
    add_beveled_box('GrilleRecess', (1.66, 0.12, 1.14), (0, -2.26, 1.56), hose_blk, bevel=0.04)
    for gi in range(6):
        w = 1.56 - gi * 0.12
        z = 2.06 - gi * 0.19
        mat_g = chrome if gi % 2 == 0 else trim
        add_beveled_box(f'GrilleRib_{gi}', (w, 0.09, 0.065), (0, -2.31, z), mat_g, bevel=0.02, segments=2)
    add_beveled_box('BrandEmblem', (0.52, 0.08, 0.13), (0, -2.33, 2.10), amber, bevel=0.025)

    # Right Cab Wall (-X side solid + glass)
    add_beveled_box('RightLowerWall', (0.16, 2.08, 0.92), (-1.18, -1.16, 1.90), paint, bevel=0.05)
    add_beveled_box('RightRearPanel', (0.16, 0.80, 1.12), (-1.18, -0.48, 2.86), paint, bevel=0.05)
    add_beveled_box('RightWindowGlass', (0.04, 1.16, 0.86), (-1.21, -1.46, 2.74), glass, bevel=0.005)

    # Left Rear Sleeper Panel behind door (+X side)
    add_beveled_box('LeftRearPanel', (0.16, 0.80, 2.02), (1.18, -0.48, 2.48), paint, bevel=0.05)

    # Sculpted A-Pillars & Side Aero Wind Deflectors
    for sx in [-1.17, 1.17]:
        add_beveled_box(f'APillar_{sx}', (0.14, 0.18, 1.14), (sx, -2.10, 2.78), paint, bevel=0.04, rot=(0.11, 0, 0))
        add_beveled_box(f'RearFairing_{sx}', (0.09, 0.56, 2.48), (sx * 1.05, 0.06, 2.66), paint, bevel=0.03)

    # Wide Panoramic Raked Windshield Glass
    add_beveled_box('Windshield', (2.22, 0.03, 1.00), (0, -2.14, 2.77), glass, bevel=0.005, rot=(0.11, 0, 0))

    # High-Roof Sleeper Crown + Tapered Aero Spoiler Fairing!
    add_beveled_box('CabRoof', (2.48, 2.08, 0.48), (0, -1.10, 3.48), paint, bevel=0.14, segments=4)
    add_beveled_box('CabHighCrown', (2.34, 1.72, 0.36), (0, -0.96, 3.80), paint, bevel=0.14, segments=4)
    add_beveled_box('RoofSpoiler', (2.38, 0.72, 0.24), (0, -0.35, 3.98), paint, bevel=0.08, rot=(-0.22, 0, 0))

    # Rounded External Sun Visor + Chrome Roof Light Bar + Twin Tapered Air Horns!
    add_beveled_box('SunVisor', (2.46, 0.34, 0.22), (0, -2.26, 3.36), trim, bevel=0.07, rot=(-0.28, 0, 0))
    add_cyl('RoofLightbar', 0.032, 1.92, (0, -1.62, 3.96), chrome, verts=16, rot=(0, math.pi / 2, 0))
    for mx in [-0.74, -0.25, 0.25, 0.74]:
        add_beveled_box(f'RoofBeacon_{mx}', (0.18, 0.12, 0.09), (mx, -1.66, 3.99), amber, bevel=0.025)
    for hx in [-1.02, 1.02]:
        add_cyl(f'AirHorn_{hx}', 0.06, 0.68, (hx, -1.58, 3.84), chrome, verts=16, rot=(math.pi / 2, 0, 0), bevel=0.01)

    # Sculpted Two-Arm European Aero Side Mirrors (outer housing only — live SubViewport mirror planes added in Godot!)
    for sx in [-1, 1]:
        add_beveled_box(f'MirrorArmTop_{sx}', (0.34, 0.07, 0.065), (sx * 1.35, -1.99, 2.94), trim, bevel=0.02)
        add_beveled_box(f'MirrorArmBot_{sx}', (0.34, 0.07, 0.065), (sx * 1.35, -1.99, 2.52), trim, bevel=0.02)
        add_beveled_box(f'MirrorShell_{sx}', (0.29, 0.13, 0.56), (sx * 1.50, -2.02, 2.74), trim, bevel=0.045, segments=3, rot=(0, 0, sx * 0.16))
        # Amber side turn indicator on outer edge
        add_beveled_box(f'MirrorInd_{sx}', (0.04, 0.06, 0.24), (sx * 1.64, -2.02, 2.74), amber, bevel=0.01)

    # Sleek Horizontal Windshield Wipers parked cleanly along bottom edge
    for wx in [0.85, -0.18]:
        add_beveled_box(f'WiperArm_{wx}', (0.48, 0.03, 0.024), (wx - 0.24, -2.22, 2.31), hose_blk, bevel=0.005)
        add_beveled_box(f'WiperBlade_{wx}', (0.68, 0.025, 0.022), (wx - 0.54, -2.23, 2.32), hose_blk, bevel=0.005)

    # --- Sculpted LHD European Cockpit Interior ---
    # Curved dashboard wrap
    add_beveled_box('DashBase', (2.34, 0.58, 0.52), (0, -1.86, 1.98), dash_mat, bevel=0.08, segments=3)
    add_beveled_box('DashBinnacle', (0.76, 0.30, 0.29), (0.58, -1.82, 2.34), dash_mat, bevel=0.07, segments=3)
    add_beveled_box('DashTrimStrip', (2.28, 0.04, 0.035), (0, -1.56, 2.15), chrome, bevel=0.01)

    # Molded AC louver vents
    for vx in [1.02, 0.12, -0.52, -0.98]:
        add_beveled_box(f'ACVent_{vx}', (0.14, 0.04, 0.09), (vx, -1.56, 2.10), hose_blk, bevel=0.015)

    # Center console + shifter + red parking brake pull valve
    add_beveled_box('CenterConsole', (0.34, 0.68, 0.44), (0.08, -1.38, 1.86), dash_mat, bevel=0.05)
    add_beveled_box('ParkValve', (0.06, 0.06, 0.08), (0.02, -1.44, 2.12), brake, bevel=0.015)
    add_cyl('ShifterStick', 0.016, 0.26, (0.20, -1.36, 2.08), chrome, verts=10)
    add_cyl('ShifterKnob', 0.044, 0.07, (0.20, -1.36, 2.22), leather, verts=14, bevel=0.015)

    # Steering column + left indicator stalk + right retarder/wiper stalk
    add_cyl('SteerCol', 0.062, 0.44, (0.58, -1.56, 2.18), trim, verts=14, rot=(math.pi / 2 - 0.52, 0, 0))
    add_cyl('StalkLeft', 0.012, 0.19, (0.76, -1.46, 2.26), hose_blk, verts=8, rot=(0, math.pi / 2, 0.12))
    add_cyl('StalkRight', 0.012, 0.19, (0.40, -1.46, 2.26), hose_blk, verts=8, rot=(0, math.pi / 2, -0.12))

    # Quilted Air-Ride Driver & Passenger Seats with Side Bolsters
    for sx in [0.58, -0.58]:
        add_beveled_box(f'SeatBase_{sx}', (0.48, 0.50, 0.24), (sx, -1.00, 1.72), trim, bevel=0.03)
        add_beveled_box(f'SeatCushion_{sx}', (0.54, 0.54, 0.14), (sx, -1.00, 1.90), leather, bevel=0.05)
        add_beveled_box(f'SeatBack_{sx}', (0.52, 0.15, 0.72), (sx, -0.78, 2.28), fabric, bevel=0.05, rot=(0.12, 0, 0))
        add_beveled_box(f'SeatHead_{sx}', (0.28, 0.12, 0.22), (sx, -0.72, 2.74), leather, bevel=0.04)

    # Rear Sleeper Bunk & Overhead Shelf
    add_beveled_box('SleeperBunk', (2.26, 0.68, 0.22), (0, -0.44, 1.90), fabric, bevel=0.06)
    add_beveled_box('BunkPillow', (0.58, 0.42, 0.12), (0.78, -0.44, 2.05), make_mat('Pillow', (0.85, 0.87, 0.90, 1.0), roughness=0.95), bevel=0.05)
    add_beveled_box('OverheadShelf', (2.26, 0.36, 0.18), (0, -1.84, 3.24), dash_mat, bevel=0.05)

    export_glb('truck_tractor.glb')


# ---------------------------------------------------------------------------
# 3. HINGED LEFT DRIVER DOOR (origin at front A-pillar hinge!)
# ---------------------------------------------------------------------------
def build_truck_door():
    clear_scene()
    paint = make_mat('CabMetallicBlue', (0.045, 0.23, 0.48, 1.0), metallic=0.68, roughness=0.22, clearcoat=1.0)
    amber = make_mat('AmberAccent', (0.96, 0.56, 0.04, 1.0), metallic=0.2, roughness=0.28)
    trim = make_mat('AeroTrimDark', (0.08, 0.095, 0.115, 1.0), roughness=0.52)
    chrome = make_mat('PolishedChrome', (0.92, 0.94, 0.96, 1.0), metallic=0.96, roughness=0.11)
    glass = make_mat('TintedGlass', (0.28, 0.44, 0.62, 1.0), metallic=0.25, roughness=0.05, alpha=0.34)

    # Door spans toward +Y (rearward in Godot -Z) from hinge at (0,0,0)
    add_beveled_box('DoorLower', (0.12, 1.18, 0.92), (0, 0.59, 0.46), paint, bevel=0.04, segments=3)
    add_beveled_box('DoorStripe', (0.132, 1.12, 0.09), (0, 0.58, 0.72), amber, bevel=0.015)
    add_beveled_box('DoorFrameTop', (0.10, 1.18, 0.10), (0, 0.59, 1.72), paint, bevel=0.03)
    add_beveled_box('DoorFrameRear', (0.10, 0.12, 0.88), (0, 1.12, 1.28), paint, bevel=0.03)
    add_beveled_box('DoorGlass', (0.03, 1.02, 0.80), (0.02, 0.55, 1.28), glass, bevel=0.004)
    add_beveled_box('DoorHandle', (0.06, 0.20, 0.06), (0.075, 0.94, 0.68), chrome, bevel=0.015)
    add_beveled_box('DoorArmrest', (0.09, 0.64, 0.09), (-0.08, 0.56, 0.88), trim, bevel=0.02)

    export_glb('truck_door_l.glb')


# ---------------------------------------------------------------------------
# 4. SCULPTED LEATHER STEERING WHEEL (origin at hub!)
# ---------------------------------------------------------------------------
def build_steering_wheel():
    clear_scene()
    leather = make_mat('WheelLeather', (0.09, 0.10, 0.12, 1.0), roughness=0.45)
    chrome = make_mat('BrushedAlu', (0.78, 0.82, 0.86, 1.0), metallic=0.88, roughness=0.22)
    amber = make_mat('BadgeAmber', (0.96, 0.58, 0.05, 1.0), metallic=0.35, roughness=0.3)

    bpy.ops.mesh.primitive_torus_add(major_radius=0.245, minor_radius=0.025, major_segments=36, minor_segments=16)
    rim = bpy.context.active_object
    rim.name = 'WheelRim'
    bpy.ops.object.shade_smooth()
    rim.data.materials.append(leather)

    add_cyl('WheelHub', 0.082, 0.06, (0, 0, 0), leather, verts=22, bevel=0.015)
    add_cyl('WheelEmblem', 0.034, 0.066, (0, 0, 0), amber, verts=16)
    for ang in [-math.pi / 2, -0.22, math.pi + 0.22]:
        add_beveled_box(f'Spoke_{ang:.2f}', (0.044, 0.21, 0.024),
                        (math.cos(ang) * 0.12, math.sin(ang) * 0.12, 0),
                        chrome, bevel=0.008, rot=(0, 0, ang + math.pi / 2))

    export_glb('steering_wheel.glb')


# ---------------------------------------------------------------------------
# 5. 13.6m ATLAS CARGO CURTAIN-SIDER SEMI-TRAILER
# ---------------------------------------------------------------------------
def build_trailer():
    clear_scene()
    side_mat = make_mat('TrailerSide', image_path=TEX_DIR / 'trailer_side_albedo.jpg', roughness=0.38, metallic=0.14)
    rear_mat = make_mat('TrailerRear', image_path=TEX_DIR / 'trailer_rear_albedo.jpg', roughness=0.40, metallic=0.18)
    roof_mat = make_mat('TrailerRoof', (0.90, 0.92, 0.94, 1.0), roughness=0.52, metallic=0.12)
    frame_mat = make_mat('TrailerFrame', (0.12, 0.14, 0.17, 1.0), metallic=0.55, roughness=0.58)
    chrome = make_mat('TrailerAlu', (0.82, 0.85, 0.88, 1.0), metallic=0.88, roughness=0.22)
    amber = make_mat('MarkerAmber', (0.96, 0.62, 0.05, 1.0), emission=(0.96, 0.62, 0.05), emission_strength=1.5)
    brake = make_mat('TrailerBrake', (0.8, 0.05, 0.05, 1.0), emission=(0.95, 0.08, 0.06), emission_strength=1.6)
    tire_blk = make_mat('Mudflap', (0.07, 0.07, 0.08, 1.0), roughness=0.85)

    L, W, H = 13.6, 2.55, 2.66
    body_z = 1.38 + H * 0.5

    # Core structural body + UV-mapped side & rear panels
    add_beveled_box('TrailerCore', (W - 0.02, L - 0.02, H), (0, 0, body_z), roof_mat, bevel=0.05, segments=2)
    # Beveled brushed aluminum corner posts & cant rails
    for sx in [-W / 2, W / 2]:
        add_beveled_box(f'CantTop_{sx}', (0.09, L + 0.02, 0.11), (sx, 0, 1.38 + H), chrome, bevel=0.02)
        add_beveled_box(f'CantBot_{sx}', (0.09, L + 0.02, 0.12), (sx, 0, 1.38), chrome, bevel=0.02)
        for sy in [-L / 2, L / 2]:
            add_beveled_box(f'CornerPost_{sx}_{sy}', (0.11, 0.11, H + 0.06), (sx, sy, body_z), chrome, bevel=0.025)

    # Textured Curtain Sides (Left +X and Right -X)
    add_uv_plane('SideLeft', L, H, (W / 2 + 0.008, 0, body_z), (math.pi / 2, 0, math.pi / 2), side_mat)
    add_uv_plane('SideRight', L, H, (-W / 2 - 0.008, 0, body_z), (math.pi / 2, 0, -math.pi / 2), side_mat)
    # Textured Rear Doors (at Blender +Y -> Godot -Z)
    add_uv_plane('RearDoors', W, H, (0, L / 2 + 0.008, body_z), (math.pi / 2, 0, math.pi), rear_mat)

    # Front Reefer / Aero Nose Unit on Bulkhead (Blender -Y)
    add_beveled_box('FrontReefer', (1.76, 0.42, 1.56), (0, -L / 2 - 0.18, 2.75), roof_mat, bevel=0.11, segments=3)
    add_beveled_box('ReeferVent', (1.28, 0.08, 0.72), (0, -L / 2 - 0.40, 2.95), frame_mat, bevel=0.03)

    # Twin I-beam underframe & kingpin
    for fx in [-0.62, 0.62]:
        add_beveled_box(f'Beam_{fx}', (0.16, L - 0.5, 0.26), (fx, 0, 1.24), frame_mat, bevel=0.02)
    kp_y = -(L * 0.5 - 1.65)
    add_cyl('Kingpin', 0.085, 0.24, (0, kp_y, 1.18), chrome, verts=16)

    # Cyclist underrun protection bars + amber side markers
    for sx in [-1.22, 1.22]:
        for rz in [0.56, 0.78]:
            add_beveled_box(f'Guard_{sx}_{rz}', (0.05, 4.9, 0.08), (sx, -0.2, rz), chrome, bevel=0.01)
        for my in [-5.2, -1.8, 1.6, 4.8]:
            add_beveled_box(f'SideLamp_{sx}_{my}', (0.05, 0.14, 0.065), (sx * 1.05, my, 1.32), amber, bevel=0.01)

    # Curved tandem axle fenders & mudflaps
    axle_y = kp_y + 7.75
    for sx in [-1.06, 1.06]:
        add_beveled_box(f'TandemFender_{sx}', (0.58, 2.65, 0.10), (sx, axle_y, 1.16), frame_mat, bevel=0.04)
        add_beveled_box(f'TrailerFlap_{sx}', (0.54, 0.03, 0.52), (sx, axle_y + 1.35, 0.36), tire_blk, bevel=0.01)

    # Rear underrun bumper & taillights
    add_beveled_box('RearUnderrun', (2.42, 0.18, 0.18), (0, L / 2 - 0.05, 0.66), chrome, bevel=0.03)
    for sx in [-0.92, 0.92]:
        add_beveled_box(f'TrBrake_{sx}', (0.36, 0.06, 0.12), (sx, L / 2 + 0.05, 0.68), brake, bevel=0.015)

    export_glb('atlas_trailer.glb')


def build_landing_gear():
    clear_scene()
    frame_mat = make_mat('GearSteel', (0.12, 0.14, 0.17, 1.0), metallic=0.58, roughness=0.54)
    for lx in [-0.72, 0.72]:
        add_beveled_box(f'Leg_{lx}', (0.14, 0.14, 1.12), (lx, 0, -0.56), frame_mat, bevel=0.02)
        add_beveled_box(f'Foot_{lx}', (0.34, 0.38, 0.08), (lx, 0, -1.12), frame_mat, bevel=0.02)
    add_beveled_box('Cross', (1.56, 0.09, 0.10), (0, 0, -0.26), frame_mat, bevel=0.015)
    export_glb('trailer_landing_gear.glb')


# ---------------------------------------------------------------------------
# 6. ARTICULATED EUROPEAN DRIVER CHARACTER (named limb nodes!)
# ---------------------------------------------------------------------------
def build_driver():
    clear_scene()
    skin = make_mat('Skin', (0.85, 0.66, 0.52, 1.0), roughness=0.72)
    jacket = make_mat('JacketNavy', (0.09, 0.19, 0.34, 1.0), roughness=0.82)
    vest = make_mat('HiVisVest', (0.76, 0.94, 0.22, 1.0), roughness=0.55)
    stripe = make_mat('ReflectiveBand', (0.92, 0.94, 0.96, 1.0), metallic=0.65, roughness=0.25)
    pants = make_mat('CargoPants', (0.14, 0.17, 0.22, 1.0), roughness=0.90)
    boots = make_mat('WorkBoots', (0.08, 0.075, 0.07, 1.0), roughness=0.75)

    add_beveled_box('Torso', (0.44, 0.26, 0.56), (0, 0, 1.24), jacket, bevel=0.07, segments=3)
    add_beveled_box('SafetyVest', (0.46, 0.28, 0.42), (0, 0, 1.20), vest, bevel=0.06, segments=2)
    add_beveled_box('VestStripe', (0.47, 0.29, 0.06), (0, 0, 1.09), stripe, bevel=0.01)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=14, radius=0.145, location=(0, 0, 1.69))
    head = bpy.context.active_object
    head.name = 'Head'
    bpy.ops.object.shade_smooth()
    head.data.materials.append(skin)
    add_cyl('Cap', 0.155, 0.09, (0, 0, 1.78), jacket, verts=18, bevel=0.02)
    add_beveled_box('CapVisor', (0.18, 0.14, 0.025), (0, -0.14, 1.74), jacket, bevel=0.01)

    # Separated pivot-ready limbs (named clearly for GDScript walk animation!)
    for side, sx in [('L', 0.29), ('R', -0.29)]:
        arm = add_beveled_box(f'Arm{side}', (0.12, 0.12, 0.52), (sx, 0, 1.24), jacket, bevel=0.04)
        arm.location = (sx, 0, 1.24)
        # Shift mesh origin up to shoulder (z=1.46)
        arm.data.transform(Matrix.Translation((0, 0, -0.22)))
        arm.location = (sx, 0, 1.46)

    for side, sx in [('L', 0.12), ('R', -0.12)]:
        leg = add_beveled_box(f'Leg{side}', (0.16, 0.17, 0.80), (sx, 0, 0.50), pants, bevel=0.045)
        leg.data.transform(Matrix.Translation((0, 0, -0.40)))
        leg.location = (sx, 0, 0.90)
        boot = add_beveled_box(f'Boot{side}', (0.17, 0.27, 0.14), (0, -0.04, -0.82), boots, bevel=0.04)
        boot.parent = leg

    export_glb('driver_character.glb')


# ---------------------------------------------------------------------------
# 7. NATURAL LAYERED TREES, GUARDRAIL, STREET LAMP, DEPOT, CONTAINER
# ---------------------------------------------------------------------------
def build_tree_pine():
    clear_scene()
    bark = make_mat('PineBark', (0.28, 0.18, 0.12, 1.0), roughness=0.95)
    leaf1 = make_mat('PineLeafDark', (0.11, 0.24, 0.12, 1.0), roughness=0.88)
    leaf2 = make_mat('PineLeafLight', (0.16, 0.31, 0.15, 1.0), roughness=0.86)

    add_cyl('Trunk', 0.26, 4.2, (0, 0, 2.1), bark, verts=10)
    tiers = [(2.6, 2.5, 2.6, leaf1), (4.4, 2.05, 2.3, leaf2), (6.0, 1.55, 2.1, leaf1), (7.5, 1.0, 1.8, leaf2)]
    for i, (z, r, h, m) in enumerate(tiers):
        bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=r, radius2=0.18, depth=h, location=(0, 0, z))
        c = bpy.context.active_object
        c.name = f'Tier_{i}'
        # Slight organic wobble
        for v in c.data.vertices:
            if v.co.z < 0:
                ang = math.atan2(v.co.y, v.co.x)
                v.co.x *= 0.88 + 0.22 * math.sin(ang * 5 + i)
                v.co.y *= 0.88 + 0.22 * math.cos(ang * 4 - i)
                v.co.z -= 0.18 * math.sin(ang * 3 + i)
        bpy.ops.object.shade_smooth()
        c.data.materials.append(m)
    export_glb('tree_pine.glb')


def build_tree_oak():
    clear_scene()
    bark = make_mat('OakBark', (0.29, 0.21, 0.14, 1.0), roughness=0.95)
    leaf = make_mat('OakFoliage', (0.18, 0.34, 0.13, 1.0), roughness=0.88)
    add_cyl('Trunk', 0.34, 3.6, (0, 0, 1.8), bark, verts=10)
    for b_idx, (ang, tilt) in enumerate([(0, 0.45), (2.1, 0.5), (4.2, 0.42)]):
        add_cyl(f'Branch_{b_idx}', 0.14, 2.2, (math.cos(ang) * 0.65, math.sin(ang) * 0.65, 3.6),
                bark, verts=8, rot=(math.sin(ang) * tilt, -math.cos(ang) * tilt, 0))
    clusters = [(0, 0, 5.2, 1.9), (1.3, 0.6, 4.6, 1.45), (-1.2, 0.8, 4.7, 1.5),
                (0.2, -1.35, 4.6, 1.45), (-0.8, -0.9, 5.6, 1.25), (1.0, -0.5, 5.7, 1.2)]
    for i, (x, y, z, r) in enumerate(clusters):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r, location=(x, y, z))
        sp = bpy.context.active_object
        sp.name = f'Crown_{i}'
        for v in sp.data.vertices:
            v.co *= 0.86 + 0.22 * math.sin(v.co.x * 2.1 + v.co.z * 1.7 + i)
        bpy.ops.object.shade_smooth()
        sp.data.materials.append(leaf)
    export_glb('tree_oak.glb')


def build_guardrail():
    clear_scene()
    galv = make_mat('GalvanizedSteel', (0.64, 0.67, 0.70, 1.0), metallic=0.82, roughness=0.38)
    post_mat = make_mat('PostSteel', (0.38, 0.41, 0.44, 1.0), metallic=0.72, roughness=0.52)
    amber = make_mat('GuardReflector', (0.96, 0.58, 0.04, 1.0), emission=(0.96, 0.58, 0.04), emission_strength=0.9)
    # 6m modular W-beam rail running along Blender Y (Godot Z)
    add_beveled_box('BeamTop', (0.06, 6.0, 0.14), (0, 0, 0.76), galv, bevel=0.015)
    add_beveled_box('BeamMid', (0.03, 6.0, 0.08), (-0.025, 0, 0.66), galv, bevel=0.01)
    add_beveled_box('BeamBot', (0.06, 6.0, 0.14), (0, 0, 0.56), galv, bevel=0.015)
    for py in [-2.0, 0.0, 2.0]:
        add_beveled_box(f'Post_{py}', (0.09, 0.09, 0.92), (-0.09, py, 0.44), post_mat, bevel=0.01)
    add_beveled_box('Reflector', (0.03, 0.10, 0.08), (0.04, 0, 0.85), amber, bevel=0.008)
    export_glb('guardrail.glb')


def build_street_lamp():
    clear_scene()
    pole = make_mat('LampPole', (0.42, 0.45, 0.49, 1.0), metallic=0.78, roughness=0.38)
    bulb = make_mat('LampLED', (1.0, 0.92, 0.74, 1.0), emission=(1.0, 0.86, 0.60), emission_strength=2.4)
    add_cyl('PostBase', 0.18, 0.6, (0, 0, 0.3), pole, verts=12)
    add_cyl('PostMain', 0.11, 8.8, (0, 0, 4.7), pole, verts=12)
    add_beveled_box('Arm', (0.11, 2.5, 0.12), (0, -1.25, 9.05), pole, bevel=0.025, rot=(0.08, 0, 0))
    add_beveled_box('Head', (0.44, 0.92, 0.14), (0, -2.42, 9.15), pole, bevel=0.04)
    add_beveled_box('Diffuser', (0.34, 0.74, 0.04), (0, -2.42, 9.07), bulb, bevel=0.01)
    export_glb('street_lamp.glb')


def build_warehouse():
    clear_scene()
    wall = make_mat('MetalWall', image_path=TEX_DIR / 'metal_wall_albedo.jpg',
                    normal_path=TEX_DIR / 'metal_wall_normal.jpg',
                    rough_path=TEX_DIR / 'metal_wall_rough.jpg', metallic=0.32, roughness=0.58)
    navy = make_mat('CorpNavy', (0.08, 0.16, 0.26, 1.0), metallic=0.25, roughness=0.48)
    amber = make_mat('CorpAmber', (0.95, 0.58, 0.05, 1.0), roughness=0.42)
    door = make_mat('Shutter', (0.28, 0.32, 0.36, 1.0), metallic=0.55, roughness=0.45)
    rubber = make_mat('DockRubber', (0.06, 0.065, 0.07, 1.0), roughness=0.92)
    beacon = make_mat('DockGreen', (0.12, 0.92, 0.36, 1.0), emission=(0.12, 0.95, 0.36), emission_strength=2.2)

    add_beveled_box('MainHall', (24.0, 84.0, 11.4), (0, 0, 5.7), wall, bevel=0.14)
    add_beveled_box('FasciaNavy', (24.4, 84.4, 2.2), (0, 0, 10.6), navy, bevel=0.08)
    add_beveled_box('FasciaAmber', (24.5, 84.5, 0.38), (0, 0, 9.35), amber, bevel=0.04)

    # 3 Loading bay doors facing East (+X in Godot/Blender!)
    for by in [-22.0, 0.0, 22.0]:
        add_beveled_box(f'Canopy_{by}', (4.2, 6.2, 0.28), (13.9, by, 5.35), navy, bevel=0.05)
        add_beveled_box(f'DockSeal_{by}', (0.75, 4.1, 4.4), (12.25, by, 3.0), rubber, bevel=0.08)
        add_beveled_box(f'Shutter_{by}', (0.18, 3.5, 3.9), (12.12, by, 3.0), door, bevel=0.02)
        add_beveled_box(f'DockLip_{by}', (1.35, 4.5, 1.25), (12.6, by, 0.62), rubber, bevel=0.06)
        add_beveled_box(f'DockLight_{by}', (0.28, 0.28, 0.28), (12.45, by, 5.85), beacon, bevel=0.06)

    export_glb('warehouse_depot.glb')


def build_container():
    clear_scene()
    steel = make_mat('ContainerBase', (0.68, 0.14, 0.12, 1.0), metallic=0.35, roughness=0.58)
    frame = make_mat('ContainerFrame', (0.45, 0.10, 0.09, 1.0), metallic=0.45, roughness=0.52)
    add_beveled_box('BoxBody', (2.44, 12.0, 2.59), (0, 0, 1.295), steel, bevel=0.05)
    for sx in [-1.22, 1.22]:
        for sy in [-6.0, 6.0]:
            add_beveled_box(f'Corner_{sx}_{sy}', (0.18, 0.18, 2.62), (sx, sy, 1.31), frame, bevel=0.02)
    for ri in range(-22, 23, 2):
        add_beveled_box(f'RibL_{ri}', (0.04, 0.24, 2.25), (1.23, ri * 0.25, 1.30), steel, bevel=0.01)
        add_beveled_box(f'RibR_{ri}', (0.04, 0.24, 2.25), (-1.23, ri * 0.25, 1.30), steel, bevel=0.01)
    export_glb('shipping_container.glb')


if __name__ == '__main__':
    build_wheel(dual=False, filename='wheel_front.glb')
    build_wheel(dual=True, filename='wheel_rear.glb')
    build_truck_tractor()
    build_truck_door()
    build_steering_wheel()
    build_trailer()
    build_landing_gear()
    build_driver()
    build_tree_pine()
    build_tree_oak()
    build_guardrail()
    build_street_lamp()
    build_warehouse()
    build_container()
    print('ALL BLENDER 4.0 PBR GLB ASSETS EXPORTED!')
