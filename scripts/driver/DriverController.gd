class_name DriverController
extends CharacterBody3D

## Walkable 3D European truck driver with animated Blender limbs, collision, footsteps,
## 1st/3rd person camera support, and cab door / 5th-wheel interaction checks.

signal footstep_taken(surface: String)

const WALK_SPEED := 3.1
const SPRINT_SPEED := 5.8
const GRAVITY := 19.6

var move_input: Vector2 = Vector2.ZERO
var sprint_pressed: bool = false
var look_pitch: float = 0.0
var is_active: bool = false

var _walk_cycle: float = 0.0
var _step_accum: float = 0.0

var model_root: Node3D
var arm_l: Node3D
var arm_r: Node3D
var leg_l: Node3D
var leg_r: Node3D
var head_node: Node3D

func bind_model(model: Node3D) -> void:
	model_root = model
	arm_l = model.find_child("ArmL", true, false) as Node3D
	arm_r = model.find_child("ArmR", true, false) as Node3D
	leg_l = model.find_child("LegL", true, false) as Node3D
	leg_r = model.find_child("LegR", true, false) as Node3D
	head_node = model.find_child("Head", true, false) as Node3D

func place_at_cab_door(truck: TruckController) -> void:
	var local_offset := Vector3(2.45, 0.25, 1.35)
	global_position = truck.to_global(local_offset)
	rotation.y = truck.rotation.y # Face forward along truck flank so 3rd-person camera stays clear outside!
	look_pitch = 0.0
	velocity = Vector3.ZERO

func distance_to_door(truck: TruckController) -> float:
	var door_world := truck.to_global(Vector3(1.85, 0.5, 1.35))
	return global_position.distance_to(door_world)

func distance_to_fifth_wheel(truck: TruckController) -> float:
	if truck.fifth_wheel_anchor == null: return 999.0
	return global_position.distance_to(truck.fifth_wheel_anchor.global_position)

func _physics_process(delta: float) -> void:
	if not is_active:
		return
	if not is_on_floor():
		velocity.y -= GRAVITY * delta
	else:
		velocity.y = 0.0

	var fwd := global_transform.basis.z
	var right := -global_transform.basis.x
	var dir := (fwd * move_input.y + right * move_input.x)
	if dir.length() > 1.0:
		dir = dir.normalized()

	var spd := SPRINT_SPEED if sprint_pressed else WALK_SPEED
	velocity.x = dir.x * spd
	velocity.z = dir.z * spd
	move_and_slide()

	var moving := dir.length() > 0.12
	if moving:
		var freq := 11.5 if sprint_pressed else 7.2
		_walk_cycle += freq * delta
		_step_accum += freq * delta
		if _step_accum >= PI:
			_step_accum -= PI
			footstep_taken.emit("concrete")
		var swing := sin(_walk_cycle) * (0.62 if sprint_pressed else 0.42)
		if leg_l: leg_l.rotation.x = swing
		if leg_r: leg_r.rotation.x = -swing
		if arm_l: arm_l.rotation.x = -swing * 0.85
		if arm_r: arm_r.rotation.x = swing * 0.85
	else:
		for n in [leg_l, leg_r, arm_l, arm_r]:
			if n: n.rotation.x = lerpf(n.rotation.x, 0.0, 1.0 - exp(-10.0 * delta))
	if head_node:
		head_node.rotation.x = clampf(look_pitch, -0.5, 0.5)
