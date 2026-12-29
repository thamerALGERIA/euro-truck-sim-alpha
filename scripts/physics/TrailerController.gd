class_name TrailerController
extends VehicleBody3D

## Physical 13.6m European Curtain-Sider semi-trailer coupled to the tractor's 5th wheel
## via a real Godot Generic6DOFJoint3D constraint. Supports coupling/uncoupling, animated
## landing gear legs, dynamic cargo weight, and jackknife angle warning.

signal coupling_changed(coupled: bool)
signal jackknife_warning(active: bool)

const EMPTY_MASS := 7200.0
const CARGO_MASS := 14500.0
const JACKKNIFE_WARN_RAD := 1.05 # ~60 deg

var coupled: bool = true
var cargo_loaded: bool = true
var landing_gear_frac: float = 0.0 # 0=up, 1=down
var articulation_rad: float = 0.0
var is_jackknifing: bool = false
var _prev_jk: bool = false

var joint: Generic6DOFJoint3D
var landing_gear_node: Node3D
var kingpin_marker: Marker3D
var landing_gear_collider: CollisionShape3D
var tractor_ref: TruckController

func _ready() -> void:
	apply_cargo_mass(cargo_loaded)
	center_of_mass_mode = RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
	center_of_mass = Vector3(0.0, 1.85, -1.0)
	linear_damp = 0.08
	angular_damp = 0.45

func apply_cargo_mass(loaded: bool) -> void:
	cargo_loaded = loaded
	mass = EMPTY_MASS + (CARGO_MASS if loaded else 0.0)

func attach_to_tractor(tractor: TruckController, world_root: Node3D) -> void:
	tractor_ref = tractor
	if joint != null and is_instance_valid(joint):
		joint.queue_free()

	# Align kingpin cleanly over the 5th wheel saddle
	joint = Generic6DOFJoint3D.new()
	joint.name = "FifthWheelJoint"
	world_root.add_child(joint)
	joint.global_position = tractor.fifth_wheel_anchor.global_position
	joint.node_a = tractor.get_path()
	joint.node_b = get_path()

	# Lock X/Y/Z linear translation at kingpin; allow realistic pitch/roll flex & ±84° yaw articulation!
	joint.set_flag_x(Generic6DOFJoint3D.FLAG_ENABLE_LINEAR_LIMIT, true)
	joint.set_flag_y(Generic6DOFJoint3D.FLAG_ENABLE_LINEAR_LIMIT, true)
	joint.set_flag_z(Generic6DOFJoint3D.FLAG_ENABLE_LINEAR_LIMIT, true)
	joint.set_param_x(Generic6DOFJoint3D.PARAM_LINEAR_LOWER_LIMIT, 0.0)
	joint.set_param_x(Generic6DOFJoint3D.PARAM_LINEAR_UPPER_LIMIT, 0.0)
	joint.set_param_y(Generic6DOFJoint3D.PARAM_LINEAR_LOWER_LIMIT, 0.0)
	joint.set_param_y(Generic6DOFJoint3D.PARAM_LINEAR_UPPER_LIMIT, 0.0)
	joint.set_param_z(Generic6DOFJoint3D.PARAM_LINEAR_LOWER_LIMIT, 0.0)
	joint.set_param_z(Generic6DOFJoint3D.PARAM_LINEAR_UPPER_LIMIT, 0.0)

	# Angular limits: small road pitch/roll flex + ±84° steering articulation
	joint.set_flag_x(Generic6DOFJoint3D.FLAG_ENABLE_ANGULAR_LIMIT, true)
	joint.set_param_x(Generic6DOFJoint3D.PARAM_ANGULAR_LOWER_LIMIT, deg_to_rad(-18.0))
	joint.set_param_x(Generic6DOFJoint3D.PARAM_ANGULAR_UPPER_LIMIT, deg_to_rad(18.0))
	joint.set_flag_z(Generic6DOFJoint3D.FLAG_ENABLE_ANGULAR_LIMIT, true)
	joint.set_param_z(Generic6DOFJoint3D.PARAM_ANGULAR_LOWER_LIMIT, deg_to_rad(-14.0))
	joint.set_param_z(Generic6DOFJoint3D.PARAM_ANGULAR_UPPER_LIMIT, deg_to_rad(14.0))
	joint.set_flag_y(Generic6DOFJoint3D.FLAG_ENABLE_ANGULAR_LIMIT, true)
	joint.set_param_y(Generic6DOFJoint3D.PARAM_ANGULAR_LOWER_LIMIT, deg_to_rad(-84.0))
	joint.set_param_y(Generic6DOFJoint3D.PARAM_ANGULAR_UPPER_LIMIT, deg_to_rad(84.0))

	coupled = true
	if landing_gear_collider != null:
		landing_gear_collider.disabled = true
	coupling_changed.emit(true)

func detach() -> void:
	if not coupled: return
	if joint != null and is_instance_valid(joint):
		joint.queue_free()
		joint = null
	coupled = false
	if landing_gear_collider != null:
		landing_gear_collider.disabled = false
	coupling_changed.emit(false)

func can_couple_with(tractor: TruckController) -> bool:
	if coupled or tractor == null or kingpin_marker == null or tractor.fifth_wheel_anchor == null:
		return false
	var dist := tractor.fifth_wheel_anchor.global_position.distance_to(kingpin_marker.global_position)
	var yaw_diff := absf(wrapf(tractor.rotation.y - rotation.y, -PI, PI))
	return dist <= 2.1 and rad_to_deg(yaw_diff) <= 55.0 and tractor.get_speed_kmh() < 12.0

func _physics_process(delta: float) -> void:
	# Animate landing gear up when coupled, down when detached
	var target_gear := 0.0 if coupled else 1.0
	landing_gear_frac = move_toward(landing_gear_frac, target_gear, 0.9 * delta)
	if landing_gear_node != null:
		landing_gear_node.position.y = lerpf(1.75, 1.15, landing_gear_frac)
		landing_gear_node.scale.y = lerpf(0.42, 1.0, landing_gear_frac)

	# Trailer parking brake engages automatically when detached
	brake = 0.0 if coupled else 3200.0

	if coupled and tractor_ref != null:
		articulation_rad = wrapf(tractor_ref.rotation.y - rotation.y, -PI, PI)
		is_jackknifing = absf(articulation_rad) > JACKKNIFE_WARN_RAD
	else:
		articulation_rad = 0.0
		is_jackknifing = false

	if is_jackknifing != _prev_jk:
		_prev_jk = is_jackknifing
		jackknife_warning.emit(is_jackknifing)
