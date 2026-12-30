import bpy
import json
import math
import os
import random
import sys
from mathutils import Vector, Matrix, Euler, Quaternion

if bpy.app.version < (3, 0, 0):
    raise RuntimeError("Blender 3.0 or newer is required for the cinematic AgX renderer.")

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if len(args) != 1:
    raise RuntimeError("Expected one scene config path")
with open(args[0], "r", encoding="utf-8") as handle:
    cfg = json.load(handle)

# Start from a deterministic empty scene.
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
fps = int(cfg["fps"])
frames = max(2, int(math.ceil(float(cfg["durationSeconds"]) * fps)))
scene.frame_start = 0
scene.frame_end = frames - 1
scene.render.fps = fps
scene.render.resolution_x = int(cfg["width"])
scene.render.resolution_y = int(cfg["height"])
scene.render.resolution_percentage = 100
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
# Stable Cycles sampling prevents frame-to-frame noise flicker and makes
# rerenders reproducible for a given scene seed.
scene.cycles.seed = max(0, min(2147483647, int(cfg.get("seed", 17))))
if hasattr(scene.cycles, "use_animated_seed"):
    scene.cycles.use_animated_seed = False
render_quality = cfg.get("renderFx", {}).get("renderQuality", {}) if isinstance(cfg.get("renderFx", {}).get("renderQuality", {}), dict) else {}
scene.cycles.samples = max(12, min(128, int(render_quality.get("samples", 32))))
scene.cycles.use_denoising = bool(render_quality.get("denoise", True))
# Feed albedo and normal guides to OpenImageDenoise when the installed Blender
# version supports the pass selector.
if hasattr(scene.cycles, "denoising_input_passes"):
    try:
        denoising_passes = {item.identifier for item in scene.cycles.bl_rna.properties["denoising_input_passes"].enum_items}
        if "RGB_ALBEDO_NORMAL" in denoising_passes:
            scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    except (AttributeError, KeyError, TypeError):
        pass
# Prefer OpenImageDenoise where available; retain Blender's version default
# rather than failing on builds whose Cycles RNA exposes a different enum.
if hasattr(scene.cycles, "denoiser"):
    try:
        denoisers = {item.identifier for item in scene.cycles.bl_rna.properties["denoiser"].enum_items}
        if "OPENIMAGEDENOISE" in denoisers:
            scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except (AttributeError, KeyError, TypeError):
        pass
if hasattr(scene.cycles, "use_adaptive_sampling"):
    scene.cycles.use_adaptive_sampling = bool(render_quality.get("adaptiveSampling", True))
if hasattr(scene.cycles, "adaptive_threshold"):
    scene.cycles.adaptive_threshold = max(0.005, min(0.1, float(render_quality.get("noiseThreshold", 0.02))))
# Bounded path-tracing depth keeps stylized scenes clean and predictable on CPU.
for setting_name, setting_value in (("max_bounces", 8), ("diffuse_bounces", 3),
                                    ("glossy_bounces", 4), ("transmission_bounces", 4),
                                    ("transparent_max_bounces", 8)):
    if hasattr(scene.cycles, setting_name):
        setattr(scene.cycles, setting_name, setting_value)
if hasattr(scene.cycles, "use_light_tree"):
    scene.cycles.use_light_tree = True
scene.render.threads_mode = "FIXED"
scene.render.threads = max(1, min(4, os.cpu_count() or 2))
# Keep animation frames reproducible and avoid rebuilding static scene data
# for every frame. Preserve the bounded scene seed configured above; forcing
# zero here silently discarded per-render seeds and made distinct renders share
# the same Cycles sampling pattern. Animated seed stays disabled to avoid flicker.
if hasattr(scene.cycles, "use_animated_seed"):
    scene.cycles.use_animated_seed = False
scene.render.use_persistent_data = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.compression = 15
scene.render.film_transparent = False
scene.render.filepath = os.path.join(cfg["outputDir"], "frame-")
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "Medium High Contrast"
scene.view_settings.exposure = 0
scene.view_settings.gamma = 1
scene.camera = None
scene.world.color = (0.10, 0.10, 0.10)


def configure_world_and_render():
    render_fx = cfg.get("renderFx", {}) if isinstance(cfg.get("renderFx", {}), dict) else {}
    grade = render_fx.get("colorGrade", {}) if isinstance(render_fx.get("colorGrade", {}), dict) else {}
    try:
        valid_transforms = {item.identifier for item in scene.view_settings.bl_rna.properties["view_transform"].enum_items}
    except (AttributeError, KeyError, TypeError):
        valid_transforms = set()
    if "AgX" in valid_transforms:
        scene.view_settings.view_transform = "AgX"
    elif "Filmic" in valid_transforms:
        # Debian's packaged Blender may be older than 4.0; Filmic keeps the
        # renderer functional there instead of failing on an unknown AgX ID.
        scene.view_settings.view_transform = "Filmic"
    else:
        scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = max(-3.0, min(3.0, float(grade.get("exposure", 0.0))))
    scene.view_settings.gamma = max(0.8, min(1.2, float(grade.get("gamma", 1.0))))
    requested_look = str(grade.get("look", "AgX - Medium High Contrast"))
    try:
        valid_looks = {item.identifier for item in scene.view_settings.bl_rna.properties["look"].enum_items}
        if requested_look in valid_looks:
            scene.view_settings.look = requested_look
        elif "Medium High Contrast" in valid_looks:
            scene.view_settings.look = "Medium High Contrast"
    except (AttributeError, KeyError, TypeError):
        pass
    scene.render.use_motion_blur = bool(render_fx.get("motionBlur", True))
    if hasattr(scene.render, "motion_blur_shutter"):
        scene.render.motion_blur_shutter = max(0.0, min(1.0, float(render_fx.get("motionBlurShutter", 0.35))))
    scene.cycles.use_preview_denoising = True
    world = scene.world
    world.use_nodes = True
    world_nodes = world.node_tree.nodes
    world_nodes.clear()
    background = world_nodes.new("ShaderNodeBackground")
    background.inputs["Color"].default_value = (*rgb(colors["background"]), 1.0)
    hdri_strength = max(0.0, min(5.0, float(render_fx.get("hdriStrength", 0.8))))
    background.inputs["Strength"].default_value = 0.35
    hdri_path = render_fx.get("hdriPath")
    if not hdri_path and render_fx.get("useHdri", True):
        hdri_path = os.environ.get("BLENDER_HDRI_PATH")
    if render_fx.get("useHdri", True) and not hdri_path:
        print("Blender world warning: HDRI is enabled but no mounted HDRI path was supplied; using procedural world background.", file=sys.stderr)
    if isinstance(hdri_path, str) and hdri_path:
        resolved_hdri_path = os.path.realpath(hdri_path)
        if is_allowed_asset_path(resolved_hdri_path, max_bytes=128 * 1024 * 1024):
            try:
                # Keep the HDRI's scene-linear color interpretation separate from
                # Non-Color texture-map datablocks, even if paths are reused.
                environment_image = bpy.data.images.load(resolved_hdri_path, check_existing=False)
                hdri_width, hdri_height = (int(environment_image.size[0]), int(environment_image.size[1]))
                if hdri_width < 16 or hdri_height < 8:
                    raise ValueError("HDRI image dimensions are too small for environment lighting")
                if hdri_width > 32768 or hdri_height > 16384 or hdri_width * hdri_height > 134217728:
                    raise ValueError("HDRI decoded dimensions exceed the 32K / 128-megapixel safety limit")
                environment = world_nodes.new("ShaderNodeTexEnvironment")
                environment.image = environment_image
                texture_coordinates = world_nodes.new("ShaderNodeTexCoord")
                hdri_mapping = world_nodes.new("ShaderNodeMapping")
                hdri_mapping.inputs["Rotation"].default_value[2] = math.radians(
                    max(-360.0, min(360.0, float(render_fx.get("hdriRotation", 0.0))))
                )
                world.node_tree.links.new(texture_coordinates.outputs["Generated"], hdri_mapping.inputs["Vector"])
                world.node_tree.links.new(hdri_mapping.outputs["Vector"], environment.inputs["Vector"])
                background.inputs["Strength"].default_value = hdri_strength
                world.node_tree.links.new(environment.outputs["Color"], background.inputs["Color"])
            except (RuntimeError, OSError, ValueError) as error:
                print("Blender world warning: unable to load HDRI " + resolved_hdri_path + ": " + str(error) + "; using procedural world background.", file=sys.stderr)
        else:
            print("Blender world warning: HDRI path is outside BLENDER_ASSET_ROOTS or does not exist: " + resolved_hdri_path + "; using procedural world background.", file=sys.stderr)
    output = world_nodes.new("ShaderNodeOutputWorld")
    world.node_tree.links.new(background.outputs["Background"], output.inputs["Surface"])

def add_volumetric_atmosphere():
    render_fx = cfg.get("renderFx", {}) if isinstance(cfg.get("renderFx", {}), dict) else {}
    density = max(0.0, min(0.08, float(render_fx.get("volumetricDensity", 0.0))))
    if density <= 0:
        return
    bpy.ops.mesh.primitive_cube_add(size=2, location=(0, 0, 4))
    fog = bpy.context.object
    fog.name = "Cinematic volumetric atmosphere"
    fog.scale = (18, 18, 8)
    volume = bpy.data.materials.new("Atmospheric volume")
    volume.use_nodes = True
    nodes = volume.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    principled = nodes.new("ShaderNodeVolumePrincipled")
    principled.inputs["Density"].default_value = density
    principled.inputs["Color"].default_value = (0.72, 0.82, 1.0, 1.0)
    anisotropy = max(-0.8, min(0.8, float(render_fx.get("volumetricAnisotropy", 0.25))))
    if "Anisotropy" in principled.inputs:
        principled.inputs["Anisotropy"].default_value = anisotropy
    emission = max(0.0, min(2.0, float(render_fx.get("volumetricEmission", 0.0))))
    if "Emission Strength" in principled.inputs:
        principled.inputs["Emission Strength"].default_value = emission
    volume.node_tree.links.new(principled.outputs["Volume"], output.inputs["Volume"])
    fog.data.materials.append(volume)

def rgb(hex_color):
    value = hex_color.lstrip("#")
    return tuple(int(value[i:i+2], 16) / 255.0 for i in (0, 2, 4))

def material(name, color, roughness=0.72, metallic=0.0, texture_scale=32.0, bump_strength=0.10):
    detail = cfg.get("renderFx", {}).get("materialDetail", {})
    if not isinstance(detail, dict):
        detail = {}
    texture_scale *= max(0.25, min(3.0, float(detail.get("scale", 1.0))))
    bump_strength *= max(0.0, min(2.0, float(detail.get("normalStrength", 1.0))))
    roughness_variation = max(0.0, min(0.5, float(detail.get("roughnessVariation", 0.18))))
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb(color), 1.0)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgb(color), 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    # Procedural micro-surface detail keeps the renderer self-contained: no
    # downloaded textures, paid assets, or external image-generation service.
    noise = nodes.new("ShaderNodeTexNoise")
    noise.name = name + " procedural microtexture"
    noise.inputs["Scale"].default_value = max(2.0, min(180.0, texture_scale))
    noise.inputs["Detail"].default_value = 3.0
    noise.inputs["Roughness"].default_value = 0.68
    bump = nodes.new("ShaderNodeBump")
    bump.name = name + " subtle surface relief"
    bump.inputs["Strength"].default_value = max(0.0, min(0.35, bump_strength))
    bump.inputs["Distance"].default_value = 0.018
    links.new(noise.outputs["Fac"], bump.inputs["Height"])
    # Procedural tangent-space normal map is layered under the height bump.
    normal_noise = nodes.new("ShaderNodeTexNoise")
    normal_noise.name = name + " procedural normal map source"
    normal_noise.inputs["Scale"].default_value = max(2.0, min(160.0, texture_scale * 1.15))
    normal_map = nodes.new("ShaderNodeNormalMap")
    normal_map.name = name + " procedural normal map"
    normal_map.inputs["Strength"].default_value = max(0.05, min(0.65, bump_strength * 2.0))
    links.new(normal_noise.outputs["Color"], normal_map.inputs["Color"])
    links.new(normal_map.outputs["Normal"], bump.inputs["Normal"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    # A second noise signal drives roughness variation instead of a flat scalar.
    rough_noise = nodes.new("ShaderNodeTexNoise")
    rough_noise.name = name + " roughness variation"
    rough_noise.inputs["Scale"].default_value = max(2.0, min(120.0, texture_scale * 0.55))
    rough_ramp = nodes.new("ShaderNodeMapRange")
    rough_ramp.inputs["From Min"].default_value = 0.0
    rough_ramp.inputs["From Max"].default_value = 1.0
    rough_ramp.inputs["To Min"].default_value = max(0.08, roughness * (1.0 - roughness_variation))
    rough_ramp.inputs["To Max"].default_value = min(1.0, roughness * (1.0 + roughness_variation))
    links.new(rough_noise.outputs["Fac"], rough_ramp.inputs["Value"])
    links.new(rough_ramp.outputs["Result"], bsdf.inputs["Roughness"])
    # Optional user-supplied texture maps are loaded only from mounted/local paths.
    # Cache images across materials and fail clearly on corrupt or unsupported files.
    def load_non_color_image(texture_path, label):
        if not isinstance(texture_path, str) or not texture_path.strip():
            return None
        resolved_path = os.path.realpath(texture_path)
        if not is_allowed_asset_path(resolved_path):
            print("Blender material warning: " + label + " map is outside BLENDER_ASSET_ROOTS or does not exist; using procedural fallback: " + resolved_path, file=sys.stderr)
            return None
        image = None
        try:
            image = bpy.data.images.load(resolved_path, check_existing=True)
            width, height = (int(image.size[0]), int(image.size[1]))
            # Bound decoded dimensions as well as compressed file size: a tiny
            # highly-compressed image can otherwise expand into a huge allocation.
            if width < 1 or height < 1 or width > 16384 or height > 16384 or width * height > 67108864:
                raise ValueError("decoded texture dimensions exceed the 16K / 64-megapixel safety limit")
            image.colorspace_settings.name = "Non-Color"
            return image
        except (RuntimeError, OSError, ValueError) as error:
            # A rejected image may already have been decoded into Blender's
            # datablocks. Remove it only when no material/node owns it.
            if image is not None and image.users == 0:
                bpy.data.images.remove(image)
            print("Blender material warning: unable to load " + label + " map " + resolved_path + ": " + str(error), file=sys.stderr)
            return None

    normal_image = load_non_color_image(detail.get("normalMapPath"), "normal")
    if normal_image is not None:
        texture_coordinates = nodes.new("ShaderNodeTexCoord")
        texture_coordinates.name = name + " texture coordinates"
        normal_tex = nodes.new("ShaderNodeTexImage")
        normal_tex.name = name + " tangent-space normal texture"
        normal_tex.image = normal_image
        normal_tex.interpolation = "Linear"
        links.new(texture_coordinates.outputs["UV"], normal_tex.inputs["Vector"])
        tangent_normal = nodes.new("ShaderNodeNormalMap")
        tangent_normal.name = name + " tangent-space normal decoder"
        tangent_normal.inputs["Strength"].default_value = max(0.0, min(2.0, float(detail.get("normalMapStrength", 1.0))))
        links.new(normal_tex.outputs["Color"], tangent_normal.inputs["Color"])
        # Layer the bitmap tangent-space normal into the bump chain; the bump
        # output is the single final normal connection to Principled BSDF.
        links.new(tangent_normal.outputs["Normal"], bump.inputs["Normal"])

    roughness_image = load_non_color_image(detail.get("roughnessMapPath"), "roughness")
    if roughness_image is not None:
        roughness_tex = nodes.new("ShaderNodeTexImage")
        roughness_tex.name = name + " bitmap roughness texture"
        roughness_tex.image = roughness_image
        roughness_tex.interpolation = "Linear"
        if normal_image is None:
            texture_coordinates = nodes.new("ShaderNodeTexCoord")
            texture_coordinates.name = name + " texture coordinates"
        links.new(texture_coordinates.outputs["UV"], roughness_tex.inputs["Vector"])
        roughness_bw = nodes.new("ShaderNodeRGBToBW")
        links.new(roughness_tex.outputs["Color"], roughness_bw.inputs["Color"])
        links.new(roughness_bw.outputs["Val"], bsdf.inputs["Roughness"])
    # Cycles AO contributes a restrained contact-darkening mask to base color.
    if hasattr(bpy.app, "version") and bpy.app.version >= (3, 0, 0):
        ao_settings = cfg.get("renderFx", {}).get("ambientOcclusion", {})
        ao = nodes.new("ShaderNodeAmbientOcclusion")
        ao.inputs["Distance"].default_value = max(0.02, min(2.0, float(ao_settings.get("distance", 0.35))))
        ao_mix = nodes.new("ShaderNodeMixRGB")
        ao_mix.blend_type = "MULTIPLY"
        ao_mix.inputs[0].default_value = max(0.0, min(0.65, float(ao_settings.get("strength", 0.18))))
        ao_mix.inputs[1].default_value = (*rgb(color), 1.0)
        links.new(ao.outputs["AO"], ao_mix.inputs[2])
        links.new(ao_mix.outputs["Color"], bsdf.inputs["Base Color"])
    return mat

def is_allowed_asset_path(candidate_path, max_bytes=64 * 1024 * 1024):
    """Allow bounded Blender image assets only from explicitly mounted roots."""
    if not isinstance(candidate_path, str) or not candidate_path.strip():
        return False
    resolved = os.path.realpath(candidate_path)
    configured_roots = os.environ.get("BLENDER_ASSET_ROOTS", "/data")
    roots = [os.path.realpath(item.strip()) for item in configured_roots.split(os.pathsep) if item.strip()]
    inside_allowed_root = False
    for root_path in roots:
        try:
            if os.path.commonpath((resolved, root_path)) == root_path:
                inside_allowed_root = True
                break
        except ValueError:
            continue
    if not inside_allowed_root:
        return False
    if os.path.splitext(resolved)[1].lower() not in {".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff", ".exr", ".hdr", ".bmp"}:
        return False
    try:
        file_size = os.path.getsize(resolved)
        return os.path.isfile(resolved) and 0 < file_size <= max_bytes
    except OSError:
        return False

colors = cfg["colors"]
skin = material("Skin", colors["skin"])
hair = material("Hair", colors["hair"], 0.9)
clothes = material("Clothing", colors["clothes"])
accent = material("Accent", colors["accent"], 0.45)
eye_mat = material("Eyes", colors["eyes"], 0.28)
white = material("Eye whites", "#ffffff", 0.28)
ground_mat = material("Ground", "#7fb36b")
bg_mat = material("Background", colors["background"])
dark = material("Shoe sole", "#34323a")

def uv(name, location, scale, mat, segments=24, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.shade_smooth()
    obj.data.materials.append(mat)
    return obj

def cylinder_between(name, a, b, radius, mat, vertices=16):
    start, end = Vector(a), Vector(b)
    delta = end - start
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=delta.length, location=(start+end)/2)
    obj = bpy.context.object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = delta.to_track_quat("Z", "Y")
    obj.data.materials.append(mat)
    bevel = obj.modifiers.new("Soft bevel", "BEVEL")
    bevel.width = radius * 0.28
    bevel.segments = 2
    obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    return obj

def blink_envelope(frame, fps, offset=0):
    """Smooth deterministic eyelid close/hold/open envelope (1=open, 0.08=closed)."""
    period = max(18, int(fps * 3))
    phase = (int(frame) + int(offset)) % period
    def smooth(value):
        value = max(0.0, min(1.0, value))
        return value * value * (3.0 - 2.0 * value)
    if phase < 2:
        return 1.0 - 0.92 * smooth(phase / 2.0)
    if phase < 3:
        return 0.08
    if phase < 6:
        return 0.08 + 0.92 * smooth((phase - 3.0) / 3.0)
    return 1.0

def micro_saccade(time_seconds, actor_seed):
    """Small deterministic gaze jumps with smooth settle; avoids perfectly sinusoidal eye drift."""
    cycle = 1.7
    phase = (float(time_seconds) + (int(actor_seed) % 11) * 0.137) % cycle
    centers = (0.22, 0.83, 1.31)
    weights = (0.72, -0.48, 0.36)
    pulse = 0.0
    for center, weight in zip(centers, weights):
        distance = min(abs(phase - center), cycle - abs(phase - center))
        pulse += weight * math.exp(-((distance / 0.075) ** 2))
    return max(-1.0, min(1.0, pulse))

def key(obj, frame, location=None, rotation=None, scale=None):
    if location is not None:
        obj.location = location
        obj.keyframe_insert(data_path="location", frame=frame)
    if rotation is not None:
        obj.rotation_euler = rotation
        obj.keyframe_insert(data_path="rotation_euler", frame=frame)
    if scale is not None:
        obj.scale = scale
        obj.keyframe_insert(data_path="scale", frame=frame)

VISEME_MOUTH_SHAPES = {
    "A": (0.18, 0.14), "B": (0.15, 0.10), "C": (0.16, 0.08),
    "D": (0.18, 0.11), "E": (0.13, 0.06), "F": (0.12, 0.045),
    "G": (0.16, 0.07), "H": (0.11, 0.04), "X": (0.12, 0.025)
}

def mouth_scale_for_viseme(cue):
    width, height = VISEME_MOUTH_SHAPES.get(cue, VISEME_MOUTH_SHAPES["X"])
    return (width, 0.045, height)

HAND_POSE_CURLS = {
    "open": [0.02, 0.02, 0.02, 0.02, 0.04],
    "fist": [0.92, 0.90, 0.88, 0.86, 0.78],
    "point": [0.78, 0.0, 0.78, 0.78, 0.62],
    "grip": [0.76, 0.74, 0.72, 0.70, 0.58],
    "pinch": [0.58, 0.08, 0.08, 0.08, 0.46],
    "wave": [0.04, 0.04, 0.04, 0.04, 0.06]
}
EXPRESSION_BROW_ANGLES = {
    "neutral": (0, 0), "happy": (0, 2), "sad": (7, -3),
    "angry": (-5, 4), "surprised": (-3, 0), "thinking": (2, -4)
}

def solve_two_bone_arm(side, target_x, target_z, shoulder_width=1.0, arm_length=1.0, pole_x=None, pole_z=None):
    """Return local shoulder/elbow rotations; an optional pole point selects elbow bend direction."""
    shoulder_x = side * 0.60 * shoulder_width
    shoulder_z = 2.62
    elbow_x = side * 0.98 * arm_length
    elbow_z = 2.05
    wrist_x = side * 1.05 * arm_length
    wrist_z = 1.55
    upper_length = max(0.05, math.hypot(elbow_x - shoulder_x, elbow_z - shoulder_z))
    lower_length = max(0.05, math.hypot(wrist_x - elbow_x, wrist_z - elbow_z))
    dx, dz = target_x - shoulder_x, target_z - shoulder_z
    distance = math.hypot(dx, dz)
    distance = max(abs(upper_length - lower_length) + 0.001,
                   min(upper_length + lower_length - 0.001, distance))
    target_angle = math.atan2(dx, -dz)
    rest_angle = math.atan2(elbow_x - shoulder_x, shoulder_z - elbow_z)
    cosine = max(-1.0, min(1.0, (upper_length**2 + lower_length**2 - distance**2) /
                           (2.0 * upper_length * lower_length)))
    bend = math.pi - math.acos(cosine)
    bend_side = 1 if side > 0 else -1
    if pole_x is not None and pole_z is not None:
        # Signed 2D cross product chooses which side of the shoulder-to-target
        # line the elbow occupies; a collinear pole keeps the rig's default.
        pole_cross = dx * (float(pole_z) - target_z) - dz * (float(pole_x) - target_x)
        if abs(pole_cross) > 1e-5:
            bend_side = 1 if pole_cross > 0 else -1
    return target_angle - rest_angle, bend * bend_side

def solve_two_bone_leg(side, target_y, target_z, hip_width=1.0, leg_length=1.0, pole_y=None, pole_z=None):
    """Solve a sagittal two-bone leg target and return hip/knee rotations in radians."""
    hip_y, hip_z = 0.0, 1.40
    knee_y, knee_z = -0.01, 0.78 * leg_length
    ankle_y, ankle_z = -0.02, 0.20 * leg_length
    upper = max(0.05, math.hypot(knee_y - hip_y, knee_z - hip_z))
    lower = max(0.05, math.hypot(ankle_y - knee_y, ankle_z - knee_z))
    dy, dz = target_y - hip_y, target_z - hip_z
    distance = max(abs(upper - lower) + 0.001, min(upper + lower - 0.001, math.hypot(dy, dz)))
    target_angle = math.atan2(dy, -dz)
    rest_angle = math.atan2(knee_y - hip_y, hip_z - knee_z)
    cosine = max(-1.0, min(1.0, (upper*upper + lower*lower - distance*distance) / (2.0*upper*lower)))
    bend = math.pi - math.acos(cosine)
    bend_side = -1 if side > 0 else 1
    if pole_y is not None and pole_z is not None:
        pole_cross = dy * (float(pole_z) - target_z) - dz * (float(pole_y) - target_y)
        if abs(pole_cross) > 1e-5:
            bend_side = 1 if pole_cross > 0 else -1
    return target_angle - rest_angle, bend * bend_side


def motion_blend_curve(value, curve="smoothstep"):
    value = max(0.0, min(1.0, float(value)))
    if curve == "smootherstep":
        return value * value * value * (value * (value * 6.0 - 15.0) + 10.0)
    return value * value * (3.0 - 2.0 * value)


def hand_cue_weight(cue, time_seconds):
    blend = float(cue.get("blendSeconds", 0.18))
    if blend <= 0:
        return 1.0
    incoming = max(0.0, min(1.0, (time_seconds - cue["startSeconds"]) / blend))
    outgoing = max(0.0, min(1.0, (cue["endSeconds"] - time_seconds) / blend))
    weight = min(incoming, outgoing)
    return motion_blend_curve(weight, cue.get("blendCurve", "smoothstep"))

# Ground mesh supports optional deterministic procedural terrain deformation.
render_fx = cfg.get("renderFx", {}) if isinstance(cfg.get("renderFx", {}), dict) else {}
terrain = render_fx.get("terrain", {}) if isinstance(render_fx.get("terrain", {}), dict) else {}
bpy.ops.mesh.primitive_grid_add(x_subdivisions=96 if terrain.get("enabled") else 2, y_subdivisions=96 if terrain.get("enabled") else 2, size=200, location=(0, 0, 0))
ground = bpy.context.object
ground.name = "Ground"
ground.data.materials.append(ground_mat)
if terrain.get("enabled"):
    terrain_texture = bpy.data.textures.new("Procedural terrain relief", type="CLOUDS")
    terrain_texture.noise_scale = max(0.15, min(8.0, float(terrain.get("scale", 2.4))))
    # Multi-octave cloud noise adds smaller ridges and gullies instead of a
    # single broad displacement. Keep the detail bounded for CPU render cost.
    if hasattr(terrain_texture, "noise_depth"):
        terrain_texture.noise_depth = max(0, min(6, int(terrain.get("detail", 4))))
    if hasattr(terrain_texture, "noise_type"):
        terrain_texture.noise_type = "HARD" if terrain.get("ridged", True) else "SOFT"
    displacement = ground.modifiers.new("Procedural terrain deformation", "DISPLACE")
    displacement.texture = terrain_texture
    displacement.texture_coords = "LOCAL"
    displacement.strength = max(0.0, min(1.5, float(terrain.get("strength", 0.18))))
    displacement.mid_level = 0.5
    smooth = ground.modifiers.new("Terrain smoothing", "SMOOTH")
    smooth.factor = 0.45
configure_world_and_render()
add_volumetric_atmosphere()

# Main character uses separate, smoothly shaded forms so actions remain readable.
root = bpy.data.objects.new("Character root", None)
scene.collection.objects.link(root)
torso = uv("Torso", (0, 0, 2.05), (0.62, 0.38, 0.88), clothes)
torso.parent = root
belt = uv("Belt", (0, -0.015, 1.63), (0.59, 0.39, 0.13), accent)
belt.parent = root
neck = uv("Neck", (0, 0, 2.92), (0.22, 0.22, 0.28), skin)
neck.parent = root
head = uv("Head", (0, 0, 3.55), (0.72, 0.62, 0.78), skin, 32, 24)
head.parent = root
hair_cap = uv("Hair cap", (0, 0.02, 4.05), (0.75, 0.64, 0.36), hair, 32, 16)
hair_cap.parent = root
# Fringe and ears.
eye_parts = []
pupil_parts = []
brow_parts = []
head_parts = []
fringe = uv("Hair fringe", (-0.18, -0.52, 3.96), (0.40, 0.18, 0.24), hair)
fringe.parent = root
head_parts.extend([head, hair_cap, fringe])
for side in (-1, 1):
    ear = uv("Ear", (side*0.70, -0.015, 3.55), (0.18, 0.16, 0.28), skin)
    ear.parent = root
    head_parts.append(ear)
    eye_white = uv("Eye white", (side*0.27, -0.575, 3.66), (0.14, 0.075, 0.18), white)
    eye_white.parent = root
    eye_parts.append(eye_white)
    head_parts.append(eye_white)
    pupil = uv("Pupil", (side*0.27, -0.642, 3.65), (0.064, 0.04, 0.095), eye_mat)
    pupil.parent = root
    eye_parts.append(pupil)
    pupil_parts.append(pupil)
    head_parts.append(pupil)
    brow = cylinder_between("Eyebrow", (side*0.12, -0.60, 3.90), (side*0.43, -0.58, 3.91), 0.045, hair)
    brow.parent = root
    brow_parts.append((brow, side))
    head_parts.append(brow)
mouth = uv("Mouth", (0, -0.595, 3.34), (0.16, 0.045, 0.055), eye_mat)
mouth.parent = root
head_parts.append(mouth)

# Articulated pivots preserve elbow, wrist, knee and ankle motion.
def make_pivot(name, location, parent):
    pivot = bpy.data.objects.new(name, None)
    scene.collection.objects.link(pivot)
    pivot.empty_display_type = "SPHERE"
    pivot.empty_display_size = 0.045
    pivot.location = location
    pivot.parent = parent
    return pivot

def parent_keep_world(obj, parent):
    world = obj.matrix_world.copy()
    obj.parent = parent
    obj.matrix_world = world

# Reusable rig profiles alter proportions without changing animation contracts.
rig_profile = cfg.get("rigProfile", {})
head_scale = float(rig_profile.get("headScale", 1.0))
torso_scale = float(rig_profile.get("torsoScale", 1.0))
shoulder_width = float(rig_profile.get("shoulderWidth", 1.0))
arm_length = float(rig_profile.get("armLength", 1.0))
leg_length = float(rig_profile.get("legLength", 1.0))
hand_scale = float(rig_profile.get("handScale", 1.0))
head_pivot = make_pivot("Head pivot", (0, 0, 3.55), root)
for part in head_parts:
    parent_keep_world(part, head_pivot)
pupil_base_locations = {pupil: pupil.location.copy() for pupil in pupil_parts}
head_pivot.scale = (head_scale, head_scale, head_scale)
torso.scale = tuple(value * torso_scale for value in torso.scale)

# Arms: shoulder, elbow and wrist pivots; each hand has independent fingers.
shoulders = {}
for side, label in [(-1, "L"), (1, "R")]:
    shoulder = Vector((side*0.60*shoulder_width, 0, 2.62))
    elbow = Vector((side*0.98*arm_length, -0.02, 2.05))
    wrist = Vector((side*1.05*arm_length, -0.04, 1.55))
    shoulder_pivot = make_pivot("Shoulder pivot " + label, shoulder, root)
    elbow_pivot = make_pivot("Elbow pivot " + label, elbow - shoulder, shoulder_pivot)
    wrist_pivot = make_pivot("Wrist pivot " + label, wrist - elbow, elbow_pivot)
    upper = cylinder_between("Upper arm " + label, shoulder, elbow, 0.19, clothes)
    lower = cylinder_between("Forearm " + label, elbow, wrist, 0.145, skin)
    palm = uv("Palm " + label, (side*1.05, -0.05, 1.43), (0.20, 0.13, 0.22), skin)
    fingers = []
    finger_tips = []
    finger_bases = []
    for index in range(4):
        x = side * (0.91 + index*0.095)
        base = Vector((x, -0.08, 1.38))
        tip = Vector((x + side*0.012, -0.09, 1.18 + (index%2)*0.06))
        middle = base.lerp(tip, 0.58)
        pivot = make_pivot("Finger base " + label + str(index), base - wrist, wrist_pivot)
        distal_pivot = make_pivot("Finger distal pivot " + label + str(index), middle - base, pivot)
        proximal_segment = cylinder_between("Finger proximal " + label + str(index), base, middle, 0.045, skin, 10)
        distal_segment = cylinder_between("Finger distal " + label + str(index), middle, tip, 0.036, skin, 10)
        parent_keep_world(proximal_segment, pivot)
        parent_keep_world(distal_segment, distal_pivot)
        fingers.append(pivot)
        finger_tips.append(distal_pivot)
        finger_bases.extend((proximal_segment, distal_segment))
    thumb_base = (side*0.90, -0.08, 1.46)
    thumb_tip = (side*0.78, -0.10, 1.34)
    thumb_pivot = make_pivot("Thumb base " + label, Vector(thumb_base) - wrist, wrist_pivot)
    thumb = cylinder_between("Thumb " + label, thumb_base, thumb_tip, 0.055, skin, 10)
    parent_keep_world(thumb, thumb_pivot)
    parent_keep_world(upper, shoulder_pivot)
    parent_keep_world(lower, elbow_pivot)
    parent_keep_world(palm, wrist_pivot)
    palm.scale = tuple(value * hand_scale for value in palm.scale)
    for digit_pivot in fingers + [thumb_pivot]:
        digit_pivot.scale = (hand_scale, hand_scale, hand_scale)
    # A dedicated palm-centre anchor keeps prop origins out of the wrist joint.
    # It inherits wrist rotation while giving all grip offsets a stable hand-space origin.
    grip_anchor = make_pivot("Palm grip anchor " + label, (0, -0.01, -0.12), wrist_pivot)
    shoulders[label] = {
        "shoulder": shoulder_pivot, "elbow": elbow_pivot, "wrist": wrist_pivot, "gripAnchor": grip_anchor,
        "upper": upper, "lower": lower, "palm": palm, "fingers": fingers,
        "fingerTips": finger_tips, "fingerSegments": finger_bases, "thumb": thumb, "thumbPivot": thumb_pivot
    }

# Legs: hip, knee and ankle pivots allow actual gait and planted-foot poses.
legs = {}
for side, label in [(-1, "L"), (1, "R")]:
    hip = Vector((side*0.28*shoulder_width, 0, 1.40))
    knee = Vector((side*0.30*shoulder_width, -0.01, 0.78*leg_length))
    ankle = Vector((side*0.32*shoulder_width, -0.02, 0.20*leg_length))
    hip_pivot = make_pivot("Hip pivot " + label, hip, root)
    knee_pivot = make_pivot("Knee pivot " + label, knee - hip, hip_pivot)
    ankle_pivot = make_pivot("Ankle pivot " + label, ankle - knee, knee_pivot)
    upper = cylinder_between("Thigh " + label, hip, knee, 0.24, clothes)
    lower = cylinder_between("Shin " + label, knee, ankle, 0.16, skin)
    shoe = uv("Shoe " + label, (side*0.32, -0.16, 0.13), (0.25, 0.40, 0.14), dark)
    parent_keep_world(upper, hip_pivot)
    parent_keep_world(lower, knee_pivot)
    parent_keep_world(shoe, ankle_pivot)
    legs[label] = {"hip": hip_pivot, "knee": knee_pivot, "ankle": ankle_pivot, "upper": upper, "lower": lower, "shoe": shoe}

# Three-point lighting presets with tunable key/fill/rim balance and color temperature.
look_preset = cfg.get("lookPreset", "cinematic")
lighting_profiles = {
    "cinematic": {"key": 1.0, "fill": 0.82, "rim": 1.35, "key_size": 5.0, "key_color": (1.0, 0.93, 0.84)},
    "warm": {"key": 1.12, "fill": 0.88, "rim": 1.05, "key_size": 5.8, "key_color": (1.0, 0.78, 0.56)},
    "night": {"key": 0.72, "fill": 0.55, "rim": 1.25, "key_size": 4.0, "key_color": (0.58, 0.72, 1.0)},
    "magic": {"key": 1.12, "fill": 0.92, "rim": 1.55, "key_size": 4.2, "key_color": (0.72, 0.78, 1.0)},
    "studio": {"key": 1.0, "fill": 1.25, "rim": 0.9, "key_size": 7.0, "key_color": (1.0, 1.0, 1.0)},
    "dramatic": {"key": 1.35, "fill": 0.38, "rim": 1.7, "key_size": 3.0, "key_color": (1.0, 0.86, 0.72)},
    "softbox": {"key": 0.92, "fill": 1.38, "rim": 0.72, "key_size": 8.0, "key_color": (1.0, 0.97, 0.91)},
    "golden-hour": {"key": 1.32, "fill": 0.62, "rim": 1.42, "key_size": 5.5, "key_color": (1.0, 0.68, 0.38)}
}
lighting = lighting_profiles.get(look_preset, lighting_profiles["cinematic"])
bpy.ops.object.light_add(type="AREA", location=(4, -6, 8))
key_light = bpy.context.object
key_light.data.energy = 1150 * lighting["key"]
key_light.data.color = lighting["key_color"]
key_light.data.shape = "DISK"
shadow_size = max(0.25, min(3.0, float(render_fx.get("softShadowScale", 1.0))))
key_light.data.size = lighting["key_size"] * shadow_size
key_light.data.use_shadow = True
key_light.rotation_euler = (math.radians(25), 0, math.radians(28))
bpy.ops.object.light_add(type="AREA", location=(-5, -2, 5))
fill = bpy.context.object
fill.data.energy = 650 * lighting["fill"]
fill.data.color = (0.72, 0.82, 1.0) if look_preset in ("night", "magic") else (1.0, 0.92, 0.82)
fill.data.size = (4.0 if look_preset != "softbox" else 6.5) * shadow_size
fill.data.use_shadow = True
fill.rotation_euler = (math.radians(18), 0, math.radians(-48))
bpy.ops.object.light_add(type="AREA", location=(0, 4, 6))
rim = bpy.context.object
rim.data.energy = 900 * lighting["rim"]
rim.data.color = (1.0, 0.72, 0.42) if look_preset in ("warm", "golden-hour") else (0.72, 0.82, 1.0)
rim.data.size = (3.0 if look_preset in ("dramatic", "magic") else 4.0) * shadow_size
rim.data.use_shadow = True
rim.rotation_euler = (math.radians(35), 0, math.pi)
bpy.ops.object.camera_add(location=(6.8, -12.5, 5.2))
camera = bpy.context.object
camera.data.type = "ORTHO"
camera_spec = cfg.get("cameraSpec", {})
base_ortho = 8.2 / float(camera_spec.get("zoom", 1.0))
camera.data.ortho_scale = base_ortho
target = Vector((float(camera_spec.get("offsetX", 0)) / 240.0, 0, 2.2 - float(camera_spec.get("offsetY", 0)) / 240.0))
camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = camera

# Soft environment accents: stylized trees / rocks / stars, kept behind the actor.
environment = cfg.get("environment", "meadow")
if environment in ("meadow", "forest", "mountain"):
    for i, x in enumerate((-4.8, -3.8, 3.8, 4.8)):
        trunk = cylinder_between("Distant tree trunk", (x, 2.5, 0), (x, 2.5, 1.6), 0.13, hair, 12)
        canopy = uv("Distant tree canopy", (x, 2.5, 2.0), (0.75, 0.65, 0.9), ground_mat)
elif environment == "space":
    for i in range(18):
        x = -5 + (i*1.71)%10
        z = 1 + (i*0.83)%5
        uv("Star", (x, 2.8, z), (0.035, 0.035, 0.035), white, 8, 6)

# Deterministic lightweight particle accents; keep the face and action silhouette clear.
particle_effect = cfg.get("particleEffect", "none")
if particle_effect != "none":
    random.seed(int(cfg.get("seed", 17)))
    particle_settings = render_fx.get("particles", {}) if isinstance(render_fx.get("particles", {}), dict) else {}
    particle_count = max(4, min(100, int(particle_settings.get("count", 28 if particle_effect in ("magic", "sparkles") else 18))))
    particle_speed = max(0.1, min(4.0, float(particle_settings.get("speed", 1.0))))
    particle_wind = max(-2.0, min(2.0, float(particle_settings.get("wind", 0.08))))
    particle_drag = max(0.0, min(3.0, float(particle_settings.get("drag", 0.35))))
    particle_restitution = max(0.0, min(0.9, float(particle_settings.get("restitution", 0.28))))
    for particle_index in range(particle_count):
        x = random.uniform(-4.2, 4.2)
        y = random.uniform(0.5, 2.2)
        z = random.uniform(0.5, 5.4)
        radius = random.uniform(0.025, 0.075) if particle_effect != "rain" else 0.025
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=radius, location=(x, y, z))
        particle = bpy.context.object
        particle.name = "FX " + particle_effect + " " + str(particle_index)
        particle.data.materials.append(accent if particle_effect in ("magic", "sparkles") else white)
        start = random.randint(0, max(0, frames - 2))
        end = min(frames - 1, start + random.randint(max(2, fps // 2), max(3, fps * 2)))
        particle.location = (x, y, z)
        particle.keyframe_insert(data_path="location", frame=start)
        # Deterministic ballistic particle simulation with gravity and wind.
        vx = random.uniform(-0.35, 0.35) * particle_speed
        vz = (random.uniform(-0.55, -0.2) if particle_effect == "rain" else random.uniform(-0.08, 0.28)) * particle_speed
        gravity = (-1.6 if particle_effect == "rain" else -0.12) * particle_speed
        wind = particle_wind if particle_effect in ("dust", "rain") else particle_wind * 0.25
        position_x, position_z = x, z
        velocity_x, velocity_z = vx, vz
        particle.location = (position_x, y, position_z)
        for frame in range(start + 1, end + 1):
            dt = 1.0 / float(fps)
            # Semi-implicit Euler with exponential drag is stable across frame rates.
            velocity_x = (velocity_x + wind * dt) * math.exp(-particle_drag * dt)
            velocity_z = (velocity_z + gravity * dt) * math.exp(-particle_drag * dt)
            position_x += velocity_x * dt
            position_z += velocity_z * dt
            if position_z < radius + 0.02:
                position_z = radius + 0.02
                if velocity_z < 0:
                    velocity_z = -velocity_z * particle_restitution
                velocity_x *= max(0.0, 1.0 - particle_drag * dt * 0.5)
                if abs(velocity_z) < 0.035:
                    velocity_z = 0.0
                    velocity_x *= 0.82
            particle.location = (position_x, y, position_z)
            particle.keyframe_insert(data_path="location", frame=frame)
        particle.scale = (0.0, 0.0, 0.0)
        particle.keyframe_insert(data_path="scale", frame=max(0, start - 1))
        particle.scale = (1.0, 1.0, 1.0)
        particle.keyframe_insert(data_path="scale", frame=start)
        particle.scale = (0.0, 0.0, 0.0)
        particle.keyframe_insert(data_path="scale", frame=end)

# Optional four-wheel spring-damper suspension demonstration rig.
suspension = render_fx.get("suspension", {}) if isinstance(render_fx.get("suspension", {}), dict) else {}
if suspension.get("enabled"):
    stiffness = max(4.0, min(80.0, float(suspension.get("stiffness", 28.0))))
    damping = max(0.2, min(18.0, float(suspension.get("damping", 6.5))))
    wheel_base = max(1.2, min(4.0, float(suspension.get("wheelBase", 2.2))))
    track_width = max(0.8, min(2.5, float(suspension.get("trackWidth", 1.35))))
    bpy.ops.mesh.primitive_cube_add(size=1, location=(3.8, 0.2, 0.78))
    chassis = bpy.context.object
    chassis.name = "Suspension test vehicle chassis"
    chassis.scale = (wheel_base * 0.72, track_width * 0.48, 0.22)
    chassis.data.materials.append(clothes)
    wheel_objects = []
    for axle in (-1, 1):
        for side in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.34, depth=0.18,
                location=(3.8 + axle * wheel_base * 0.5, 0.2 + side * track_width * 0.5, 0.38))
            wheel = bpy.context.object
            wheel.name = "Suspension wheel " + str(axle) + " " + str(side)
            wheel.rotation_euler[0] = math.pi / 2
            wheel.data.materials.append(dark)
            wheel_objects.append((wheel, axle, side))
    # Integrate a bounded quarter-car spring-damper response against a repeatable road input.
    dt = 1.0 / float(fps)
    wheel_travel = max(0.04, min(0.35, float(suspension.get("travel", 0.18))))
    corner_states = {(axle, side): {"displacement": 0.0, "velocity": 0.0}
                     for _, axle, side in wheel_objects}
    base_chassis_z = 0.78
    # Four fixed substeps reduce spring integration error at low frame rates.
    # Hard-stop contacts remove only outward velocity, preventing stored energy
    # from accumulating while a corner is clamped at its travel limit.
    suspension_substeps = 4
    sub_dt = dt / suspension_substeps
    for frame in range(frames):
        time_value = frame * dt
        corner_offsets = {}
        for axle in (-1, 1):
            for side in (-1, 1):
                state = corner_states[(axle, side)]
                phase = time_value * 5.2 + axle * 0.63 + side * 0.47
                road = 0.045 * math.sin(phase) + 0.025 * math.sin(time_value * 9.1 + axle * 0.8 - side * 0.55)
                for _ in range(suspension_substeps):
                    acceleration = stiffness * (road - state["displacement"]) - damping * state["velocity"]
                    state["velocity"] += acceleration * sub_dt
                    state["displacement"] += state["velocity"] * sub_dt
                    if state["displacement"] > wheel_travel:
                        state["displacement"] = wheel_travel
                        state["velocity"] = min(0.0, state["velocity"])
                    elif state["displacement"] < -wheel_travel:
                        state["displacement"] = -wheel_travel
                        state["velocity"] = max(0.0, state["velocity"])
                corner_offsets[(axle, side)] = state["displacement"]
        average = sum(corner_offsets.values()) / 4.0
        front = (corner_offsets[(1, -1)] + corner_offsets[(1, 1)]) * 0.5
        rear = (corner_offsets[(-1, -1)] + corner_offsets[(-1, 1)]) * 0.5
        left = (corner_offsets[(-1, -1)] + corner_offsets[(1, -1)]) * 0.5
        right = (corner_offsets[(-1, 1)] + corner_offsets[(1, 1)]) * 0.5
        chassis.location.z = base_chassis_z + average
        chassis.rotation_euler[1] = max(-0.12, min(0.12, (rear - front) / wheel_base))
        chassis.rotation_euler[0] = max(-0.12, min(0.12, (right - left) / track_width))
        chassis.keyframe_insert(data_path="location", frame=frame)
        chassis.keyframe_insert(data_path="rotation_euler", frame=frame)
        for wheel, axle, side in wheel_objects:
            wheel.location.z = 0.38 + corner_offsets[(axle, side)] * 0.72
            wheel.keyframe_insert(data_path="location", frame=frame)
            # Spin around the wheel axle (local Y after the cylinder's X=90° mount);
            # front axle also receives a small deterministic steering oscillation.
            wheel.rotation_euler[1] = time_value * 3.5
            wheel.rotation_euler[2] = math.sin(time_value * 1.7 + side * 0.35) * 0.08 if axle == 1 else 0.0
            wheel.keyframe_insert(data_path="rotation_euler", frame=frame)

# Reusable prop objects are animated on a deterministic contact timeline.
prop_objects = {}
prop_radii = {}
prop_interactions = {}
actor_transforms = {"lead": (0.0, 1.0)}
for actor_cfg in cfg.get("actors", []):
    actor_transforms[actor_cfg["id"]] = (float(actor_cfg.get("positionX", 0)), float(actor_cfg.get("scale", 0.78)))

def hand_world_position(actor_id, hand):
    actor_x, actor_scale = actor_transforms.get(actor_id, (0.0, 1.0))
    side = -1.0 if hand == "left" else 1.0
    return Vector((actor_x + side * 1.05 * actor_scale, -0.36, 1.55 * actor_scale))

for interaction in sorted(cfg.get("propInteractions", []), key=lambda item: (item["startSeconds"], item["endSeconds"])):
    prop_id = interaction["propId"]
    actor_id = interaction.get("actorId", "lead")
    hand = interaction.get("hand", "right")
    hand_position = hand_world_position(actor_id, hand)
    if prop_id not in prop_objects:
        prop_type = interaction["propType"]
        location = tuple(hand_position)
        if prop_type == "ball":
            bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=0.22, location=location)
        elif prop_type == "box":
            bpy.ops.mesh.primitive_cube_add(size=0.34, location=location)
        elif prop_type == "book":
            bpy.ops.mesh.primitive_cube_add(size=0.34, location=location)
            bpy.context.object.scale = (0.72, 0.12, 1.0)
        elif prop_type == "cup":
            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.12, depth=0.28, location=location)
        elif prop_type == "flower":
            bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.16, location=location)
        elif prop_type == "wand":
            bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.035, depth=0.62, location=location)
        else:
            bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.18, location=location)
        prop = bpy.context.object
        prop.name = "Prop " + prop_id
        prop.data.materials.append(accent)
        prop_objects[prop_id] = prop
        prop_radii[prop_id] = {"ball": 0.22, "box": 0.24, "book": 0.20, "cup": 0.14, "flower": 0.18, "wand": 0.08, "generic": 0.18}.get(prop_type, 0.18)
        prop_interactions[prop_id] = []
    prop = prop_objects[prop_id]
    prop_interactions[prop_id].append(interaction)
    start_frame = max(0, min(frames - 1, int(round(interaction["startSeconds"] * fps))))
    end_frame = max(start_frame + 1, min(frames - 1, int(round(interaction["endSeconds"] * fps))))
    if interaction["state"] in ("approach", "reach", "touch"):
        side = -1.0 if hand == "left" else 1.0
        prop.location = hand_position + Vector((side * 0.30, 0, -0.18))
        prop.keyframe_insert(data_path="location", frame=start_frame)
        prop.location = hand_position + Vector((side * 0.08, 0, 0))
        prop.keyframe_insert(data_path="location", frame=end_frame)
    elif interaction["state"] == "grip":
        prop.location = hand_position
        prop.keyframe_insert(data_path="location", frame=start_frame)

def camera_path_sample(cue, time_seconds):
    """Sample a camera path with Catmull-Rom continuity through authored waypoints."""
    duration = max(0.001, cue["endSeconds"] - cue["startSeconds"])
    progress = max(0.0, min(1.0, (time_seconds - cue["startSeconds"]) / duration))
    points = cue["waypoints"]
    scaled = progress * (len(points) - 1)
    index = min(len(points) - 2, int(scaled))
    local = scaled - index
    # Keep Catmull-Rom's native parameterization. Applying smoothstep to every
    # segment forces velocity to zero at each waypoint and creates visible
    # stop-start camera motion despite the spline's positional continuity.
    p0 = points[max(0, index - 1)]
    p1 = points[index]
    p2 = points[index + 1]
    p3 = points[min(len(points) - 1, index + 2)]
    result = {}
    for key in ("x", "y", "z", "targetX", "targetY", "targetZ", "zoom"):
        a, b, c, d = (float(point[key]) for point in (p0, p1, p2, p3))
        value = 0.5 * ((2.0 * b) + (-a + c) * local +
                       (2.0*a - 5.0*b + 4.0*c - d) * local**2 +
                       (-a + 3.0*b - 3.0*c + d) * local**3)
        result[key] = max(0.65, min(1.6, value)) if key == "zoom" else value
    return result

# Animate character root, arms, hands and legs. Frames are deterministic.
base_action = cfg["action"]
motion_cues = cfg.get("motionCues", [])
motion_profile = cfg.get("motionProfile", {})
for frame in range(0, frames):
    t = frame / fps
    active_cue = next((cue for cue in motion_cues if cue["startSeconds"] <= t < cue["endSeconds"]), None)
    action = active_cue["name"] if active_cue else base_action
    intensity = float(active_cue.get("intensity", 1.0)) if active_cue else float(motion_profile.get("intensity", 1.0))
    speed = float(active_cue.get("speed", 1.0)) if active_cue else float(motion_profile.get("speed", 1.0))
    # Ease each timed clip from/to the neutral pose. This prevents abrupt
    # pose snaps at cue boundaries while keeping the timeline deterministic.
    blend_weight = 1.0
    if active_cue:
        blend_seconds = float(active_cue.get("blendSeconds", 0.22))
        if blend_seconds > 0:
            blend_in = max(0.0, min(1.0, (t - active_cue["startSeconds"]) / blend_seconds))
            blend_out = max(0.0, min(1.0, (active_cue["endSeconds"] - t) / blend_seconds))
            blend_weight = min(blend_in, blend_out)
            blend_weight = motion_blend_curve(blend_weight, active_cue.get("blendCurve", "smoothstep"))
    intensity *= blend_weight
    phase = t * (2 * math.pi) * speed
    gait = math.sin(phase * (3.2 if action == "run" else 1.8))
    bob = 0.035 * math.sin(phase * 2)
    root.location = (0, 0, bob)
    root.rotation_euler = (0, 0, 0)
    if action == "turn":
        root.rotation_euler.z = math.sin(phase * 0.5) * 0.65
    if action == "jump":
        root.location.z += max(0, math.sin(phase * 1.5)) * 0.85
    if action == "dance":
        root.rotation_euler.y = math.sin(phase) * 0.10
        root.rotation_euler.z = math.sin(phase * 0.7) * 0.25
    if action == "sit":
        root.location.z -= 0.32
    root.location.z *= blend_weight
    root.rotation_euler.x *= blend_weight
    root.rotation_euler.y *= blend_weight
    root.rotation_euler.z *= blend_weight
    key(root, frame, location=root.location.copy(), rotation=root.rotation_euler.copy())
    # Small head nods and attentive tilts add secondary acting without
    # overpowering the primary body motion or facial expression cues.
    lead_nod = math.radians(1.8) * math.sin(phase * 2.2) if action == "talk" else math.radians(0.65) * math.sin(phase * 0.8)
    lead_tilt = math.radians(-2.0 if action == "wave" else 0.0)
    head_pivot.rotation_euler = (lead_nod, 0, lead_tilt)
    head_pivot.keyframe_insert(data_path="rotation_euler", frame=frame)
    for label, sign in (("L", -1), ("R", 1)):
        arm = shoulders[label]
        upper_rot = [0, 0, 0]
        elbow_rot = [0, 0, 0]
        wrist_rot = [0, 0, 0]
        if action == "wave" and label == "R":
            upper_rot = [math.radians(-18), math.radians(-12), math.radians(-82)]
            elbow_rot = [math.radians(-18), 0, math.radians(-12)]
            wrist_rot = [0, 0, math.radians(24*math.sin(phase*3))]
        elif action == "point" and label == "R":
            upper_rot = [0, math.radians(-5), math.radians(-58)]
            elbow_rot = [math.radians(8), 0, math.radians(12)]
        elif action == "jump":
            upper_rot = [math.radians(-10), 0, math.radians(-52 if label == "R" else 52)]
            elbow_rot = [math.radians(-12), 0, 0]
        elif action == "dance":
            upper_rot = [math.radians(8*math.sin(phase)), 0, math.radians((-48 if label == "R" else 48) + 18*math.sin(phase*2))]
            elbow_rot = [math.radians(12*math.sin(phase*2)), 0, 0]
        elif action == "talk":
            upper_rot = [0, 0, math.radians((-10 if label == "R" else 10) + 6*math.sin(phase*3))]
            elbow_rot = [math.radians(5*math.sin(phase*3)), 0, 0]
        elif action in ("walk", "run"):
            upper_rot = [0, 0, math.radians(22*gait*sign*intensity)]
            elbow_rot = [math.radians(10 + 9*abs(gait)), 0, 0]
        upper_rot = [value * blend_weight for value in upper_rot]
        elbow_rot = [value * blend_weight for value in elbow_rot]
        wrist_rot = [value * blend_weight for value in wrist_rot]
        arm_target = next((cue for cue in cfg.get("armTargets", []) if cue["actorId"] == "lead" and cue["hand"] == ("left" if label == "L" else "right") and cue["startSeconds"] <= t < cue["endSeconds"]), None)
        if arm_target:
            ik_shoulder, ik_elbow = solve_two_bone_arm(sign, arm_target["targetX"], arm_target["targetZ"], shoulder_width, arm_length, arm_target.get("poleX"), arm_target.get("poleZ"))
            ik_weight = hand_cue_weight(arm_target, t)
            upper_rot[1] = upper_rot[1] * (1.0 - ik_weight) + ik_shoulder * ik_weight
            elbow_rot[1] = elbow_rot[1] * (1.0 - ik_weight) + ik_elbow * ik_weight
        key(arm["shoulder"], frame, rotation=upper_rot)
        key(arm["elbow"], frame, rotation=elbow_rot)
        key(arm["wrist"], frame, rotation=wrist_rot)
        hand_name = "left" if label == "L" else "right"
        hand_cue = next((cue for cue in cfg.get("handCues", []) if cue["actorId"] == "lead" and cue["hand"] == hand_name and cue["startSeconds"] <= t < cue["endSeconds"]), None)
        hand_weight = hand_cue_weight(hand_cue, t) if hand_cue else 0.0
        hand_values = hand_cue.get("fingerCurls", HAND_POSE_CURLS[hand_cue["pose"]]) if hand_cue else None
        for finger_index, finger_pivot in enumerate(arm["fingers"]):
            # Rotate each digit from its MCP/base joint, not around the segment midpoint.
            if action == "point" and label == "R":
                curl = 0.0 if finger_index == 1 else 0.72
            elif action in ("wave", "talk"):
                curl = 0.16 + 0.10*math.sin(phase*2 + finger_index)
            else:
                curl = 0.10 + 0.06*math.sin(phase*2 + finger_index)
            if hand_cue:
                curl = curl * (1.0 - hand_weight) + float(hand_values[finger_index]) * hand_weight
            # A subtle fan gives each digit independent lateral spacing at its MCP joint.
            finger_spread = (finger_index - 1.5) * 0.045 * sign * (float(hand_cue.get("fingerSpread", 1.0)) if hand_cue else 1.0)
            key(finger_pivot, frame, rotation=[curl * 0.62 * blend_weight, finger_spread * blend_weight, 0])
            distal_pivot = arm["fingerTips"][finger_index]
            key(distal_pivot, frame, rotation=[curl * 0.78 * blend_weight, 0, 0])
        thumb_curl = 0.34 if action == "point" and label == "R" else 0.12 + 0.05*math.sin(phase*2)
        if hand_cue:
            thumb_curl = thumb_curl * (1.0 - hand_weight) + float(hand_values[4]) * hand_weight
        thumb_opposition = math.radians(sign * (18 + 9 * min(1.0, thumb_curl)))
        key(arm["thumbPivot"], frame, rotation=[thumb_curl * blend_weight, 0, thumb_opposition * blend_weight])
        leg = legs[label]
        if action in ("walk", "run"):
            key(leg["hip"], frame, rotation=[math.radians(30*gait*sign*intensity), 0, 0])
            key(leg["knee"], frame, rotation=[math.radians(max(0, -gait*sign)*35*blend_weight), 0, 0])
            key(leg["ankle"], frame, rotation=[math.radians(8*gait*sign*blend_weight), 0, 0])
        elif action == "dance":
            key(leg["hip"], frame, rotation=[math.radians(12*math.sin(phase*2+sign)), 0, 0])
            key(leg["knee"], frame, rotation=[math.radians(10*max(0, math.sin(phase*2+sign))), 0, 0])
        elif action == "jump":
            key(leg["hip"], frame, rotation=[math.radians(12*math.sin(phase*1.5)), 0, 0])
            key(leg["knee"], frame, rotation=[math.radians(18*max(0, math.sin(phase*1.5))), 0, 0])
        elif action == "sit":
            key(leg["hip"], frame, rotation=[math.radians(72), 0, 0])
            key(leg["knee"], frame, rotation=[math.radians(-82), 0, 0])
        leg_target = next((cue for cue in cfg.get("legTargets", []) if cue["actorId"] == "lead" and cue["leg"] == ("left" if label == "L" else "right") and cue["startSeconds"] <= t < cue["endSeconds"]), None)
        if leg_target:
            ik_hip, ik_knee = solve_two_bone_leg(sign, leg_target["targetY"], leg_target["targetZ"], shoulder_width, leg_length, leg_target.get("poleY"), leg_target.get("poleZ"))
            ik_weight = hand_cue_weight(leg_target, t)
            base_hip = leg["hip"].rotation_euler.x
            base_knee = leg["knee"].rotation_euler.x
            solved_hip = base_hip * (1.0 - ik_weight) + ik_hip * ik_weight
            solved_knee = base_knee * (1.0 - ik_weight) + ik_knee * ik_weight
            key(leg["hip"], frame, rotation=[solved_hip, 0, 0])
            key(leg["knee"], frame, rotation=[solved_knee, 0, 0])
            base_ankle = leg["ankle"].rotation_euler.x
            key(leg["ankle"], frame, rotation=[base_ankle * (1.0 - ik_weight) - (ik_hip + ik_knee * 0.45) * ik_weight, 0, 0])
    # Camera choreography remains subtle and deterministic, never obscuring the acting.
    movement = cfg.get("cameraMovement", "automatic")
    progress = frame / max(1, frames - 1)
    camera_target = Vector((float(camera_spec.get("offsetX", 0)) / 240.0, 0, 2.2 - float(camera_spec.get("offsetY", 0)) / 240.0))
    if movement == "slow-pan":
        camera_target.x += (progress - 0.5) * 0.55
    elif movement == "tracking":
        camera_target.x += math.sin(phase * 0.5) * 0.18
    base_camera_location = Vector((6.8, -12.5, 5.2)) + (camera_target - Vector((0, 0, 2.2)))
    camera_location = base_camera_location.copy()
    zoom_factor = 1.0 - (0.055 * progress if movement in ("push-in", "automatic") else 0.0)
    camera_cue = next((cue for cue in cfg.get("cameraCues", []) if cue["startSeconds"] <= t < cue["endSeconds"]), None)
    if camera_cue:
        blend_seconds = float(camera_cue.get("blendSeconds", 0.25))
        camera_weight = 1.0
        if blend_seconds > 0:
            blend_in = max(0.0, min(1.0, (t - camera_cue["startSeconds"]) / blend_seconds))
            blend_out = max(0.0, min(1.0, (camera_cue["endSeconds"] - t) / blend_seconds))
            camera_weight = min(blend_in, blend_out)
            camera_weight = camera_weight * camera_weight * (3.0 - 2.0 * camera_weight)
        shot_target = camera_target.copy()
        target_actor_id = camera_cue.get("targetActorId", "")
        if target_actor_id:
            target_x = 0.0 if target_actor_id == "lead" else next((float(actor.get("positionX", 0)) for actor in cfg.get("actors", []) if actor.get("id") == target_actor_id), 0.0)
            shot_target.x += target_x * 0.55
        shot = camera_cue["shot"]
        shot_zoom = {"wide": 0.88, "medium": 1.0, "close-up": 1.42, "over-shoulder": 1.18, "orbit": 1.08, "tracking": 1.12}.get(shot, 1.0)
        shot_location = base_camera_location.copy()
        if shot == "over-shoulder":
            shot_location = shot_target + Vector((4.8, -10.8, 4.2))
            shot_target.x += 0.24
        elif shot == "orbit":
            cue_progress = max(0.0, min(1.0, (t - camera_cue["startSeconds"]) / max(0.001, camera_cue["endSeconds"] - camera_cue["startSeconds"])))
            orbit_progress = cue_progress * cue_progress * (3.0 - 2.0 * cue_progress)
            angle = (orbit_progress - 0.5) * 0.62
            shot_location = shot_target + Vector((6.8 * math.cos(angle), -12.5 * math.cos(angle) + 12.5 * math.sin(angle), 5.2))
        elif shot == "tracking":
            shot_location.x += math.sin((t - camera_cue["startSeconds"]) * 1.6) * 0.32
        elif shot == "close-up":
            shot_location.z += 0.35
        camera_target = camera_target.lerp(shot_target, camera_weight)
        camera_location = base_camera_location.lerp(shot_location, camera_weight)
        zoom_factor *= 1.0 + (shot_zoom - 1.0) * camera_weight
    camera_path = next((cue for cue in cfg.get("cameraPathCues", []) if cue["startSeconds"] <= t < cue["endSeconds"]), None)
    if camera_path:
        path_blend = float(camera_path.get("blendSeconds", 0.3))
        path_weight = 1.0
        if path_blend > 0:
            path_weight = min(max(0.0, (t - camera_path["startSeconds"]) / path_blend),
                              max(0.0, (camera_path["endSeconds"] - t) / path_blend))
            path_weight = path_weight * path_weight * (3.0 - 2.0 * path_weight)
        path_pose = camera_path_sample(camera_path, t)
        path_location = Vector((path_pose["x"], path_pose["y"], path_pose["z"]))
        path_target = Vector((path_pose["targetX"], path_pose["targetY"], path_pose["targetZ"]))
        camera_location = camera_location.lerp(path_location, path_weight)
        camera_target = camera_target.lerp(path_target, path_weight)
        zoom_factor *= 1.0 + (path_pose["zoom"] - 1.0) * path_weight
    camera.location = camera_location
    camera.rotation_euler = (camera_target - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.ortho_scale = base_ortho * zoom_factor
    camera.keyframe_insert(data_path="location", frame=frame)
    camera.keyframe_insert(data_path="rotation_euler", frame=frame)
    camera.data.keyframe_insert(data_path="ortho_scale", frame=frame)
    # Expression micro-motion: subtle blink pulses and mouth movement.
    blink = blink_envelope(frame, fps)
    # Expression-specific eyelid tension adds a second facial channel beyond brows and mouth.
    eye_tension_profiles = {"happy": 0.91, "sad": 0.88, "surprised": 1.12, "angry": 0.76, "thinking": 0.86, "neutral": 1.0}
    base_eye_tension = eye_tension_profiles.get(expression, 1.0)
    target_eye_tension = eye_tension_profiles.get(frame_expression, 1.0)
    eye_tension = base_eye_tension + (target_eye_tension - base_eye_tension) * expression_weight
    for obj in eye_parts:
        base_eye_height = 0.18 if obj.name.startswith("Eye white") else 0.095
        obj.scale.z = base_eye_height * blink * eye_tension
        obj.keyframe_insert(data_path="scale", frame=frame)
    # Small deterministic gaze shifts add life without noisy, frame-random motion.
    speaking_cast_member = next((
        actor for actor in cfg.get("actors", [])
        if actor.get("dialogue")
        and float(actor.get("dialogueStartSeconds", 0)) <= t
        < float(actor.get("dialogueStartSeconds", 0)) + float(actor.get("dialogueDurationSeconds", 0))
    ), None)
    speaker_x = float(speaking_cast_member.get("positionX", 0)) if speaking_cast_member else 0.0
    gaze_target = cfg.get("leadGazeTarget", "speaker")
    if gaze_target not in ("speaker", "camera"):
        speaker_x = next((float(actor.get("positionX", 0)) for actor in cfg.get("actors", []) if actor.get("id") == gaze_target), 0.0)
    elif gaze_target == "camera":
        speaker_x = 0.0
    lead_gaze_x = max(-0.035, min(0.035, speaker_x * 0.018)) + 0.012 * math.sin(t * 1.7)
    if action == "wave" and not speaking_cast_member:
        lead_gaze_x += 0.018
    lead_gaze_y = 0.008 * math.sin(t * 0.9)
    for pupil in pupil_parts:
        base_location = pupil_base_locations[pupil]
        pupil.location = base_location + Vector((lead_gaze_x, lead_gaze_y, 0))
        pupil.keyframe_insert(data_path="location", frame=frame)
    # Brows provide a readable secondary expression channel. Keep motion small
    # so the stylized face stays clean at short-form video resolutions.
    expression = cfg.get("expression", "happy")
    frame_expression = expression
    expression_weight = 0.0
    expression_cue = next((cue for cue in cfg.get("expressionCues", []) if cue["startSeconds"] <= t < cue["endSeconds"]), None)
    if expression_cue:
        frame_expression = expression_cue["expression"]
        expression_weight = hand_cue_weight(expression_cue, t)
    base_brow = EXPRESSION_BROW_ANGLES.get(expression, EXPRESSION_BROW_ANGLES["neutral"])
    target_brow = EXPRESSION_BROW_ANGLES.get(frame_expression, EXPRESSION_BROW_ANGLES["neutral"])
    for brow, side in brow_parts:
        brow_x = base_brow[0] + (target_brow[0] - base_brow[0]) * expression_weight
        brow_z = base_brow[1] + (target_brow[1] - base_brow[1]) * expression_weight
        brow.rotation_euler.x = math.radians(brow_x)
        brow.rotation_euler.z = math.radians(side * brow_z)
        brow.keyframe_insert(data_path="rotation_euler", frame=frame)
    viseme = next((cue for cue in cfg.get("mouthCues", []) if cue["start"] <= t < cue["end"]), None)
    if viseme:
        mouth.scale = mouth_scale_for_viseme(viseme["shape"])
    elif action == "talk":
        mouth.scale = (0.16, 0.045, 0.055 + 0.035*abs(math.sin(phase*5)))
    elif frame_expression == "surprised":
        mouth.scale = (0.18, 0.045, 0.11)
    elif frame_expression == "angry":
        mouth.scale = (0.16, 0.045, 0.045)
    else:
        mouth.scale = (0.16, 0.045, 0.055)
    mouth.keyframe_insert(data_path="scale", frame=frame)

# Resolve stable hand targets for the lead and each independently animated cast member.
hand_targets = {"lead": {"left": shoulders["L"]["gripAnchor"], "right": shoulders["R"]["gripAnchor"]}}

# Duplicate the complete articulated lead rig for up to three additional cast members.
# Each duplicate owns independent animation actions and its own root transform.
cast = cfg.get("actors", [])
if cast:
    source_objects = [root] + list(root.children_recursive)
    for actor_index, actor_cfg in enumerate(cast[:3]):
        wrapper = bpy.data.objects.new("Cast root " + actor_cfg["id"], None)
        scene.collection.objects.link(wrapper)
        wrapper.location = (float(actor_cfg.get("positionX", (-2.1 if actor_index % 2 == 0 else 2.1))), 0, 0)
        wrapper.scale = (float(actor_cfg.get("scale", 0.78)),) * 3
        object_map = {}
        for original in source_objects:
            clone = original.copy()
            if original.data is not None:
                clone.data = original.data.copy()
            if original.animation_data and original.animation_data.action:
                clone.animation_data_create()
                clone.animation_data.action = original.animation_data.action.copy()
            scene.collection.objects.link(clone)
            object_map[original] = clone
        for original in source_objects:
            clone = object_map[original]
            if original is root:
                clone.parent = wrapper
            elif original.parent in object_map:
                clone.parent = object_map[original.parent]
            clone.matrix_basis = original.matrix_basis.copy()
        actor_palette = actor_cfg.get("palette", {})
        actor_skin = material("Cast " + actor_cfg["id"] + " skin", actor_palette.get("body", "#d9a06c"))
        actor_hair = material("Cast " + actor_cfg["id"] + " hair", actor_palette.get("hair", "#342b2a"))
        actor_clothes = material("Cast " + actor_cfg["id"] + " clothing", actor_palette.get("clothing", "#4e79a7"))
        actor_accent = material("Cast " + actor_cfg["id"] + " accent", actor_palette.get("accent", "#f0c45b"))
        for original in source_objects:
            clone = object_map[original]
            if clone.data is None or not hasattr(clone.data, "materials") or len(clone.data.materials) == 0:
                continue
            original_name = original.name.lower()
            if any(token in original_name for token in ("hair", "brow")):
                chosen_material = actor_hair
            elif any(token in original_name for token in ("torso", "upper arm", "thigh")):
                chosen_material = actor_clothes
            elif "belt" in original_name:
                chosen_material = actor_accent
            elif any(token in original_name for token in ("head", "neck", "ear", "palm", "thumb", "finger", "forearm", "eye white")):
                chosen_material = actor_skin
            else:
                continue
            clone.data.materials.clear()
            clone.data.materials.append(chosen_material)
        # Apply the same reusable proportion contract to every cast rig, rather
        # than scaling only the actor wrapper. This keeps hands, joint pivots and
        # limb lengths consistent with the selected character profile.
        actor_profile = actor_cfg.get("rigProfile", {})
        lead_profile = cfg.get("rigProfile", {})
        # The duplicated rig already contains the lead profile's proportions.
        # Apply only the ratio to reach the cast member's selected profile;
        # multiplying by absolute profile values would double-scale when the
        # lead itself is chibi/heroic.
        def profile_ratio(key):
            lead_value = float(lead_profile.get(key, 1.0))
            actor_value = float(actor_profile.get(key, 1.0))
            return actor_value / max(0.001, lead_value)
        def scale_axis(obj, axis, factor):
            value = obj.location.copy()
            value[axis] *= float(factor)
            obj.location = value
        def scale_object(obj, factor):
            obj.scale = tuple(float(value) * float(factor) for value in obj.scale)
        for original in source_objects:
            clone = object_map[original]
            object_name = original.name
            if object_name == "Head pivot":
                scale_object(clone, profile_ratio("headScale"))
            elif object_name == "Torso":
                scale_object(clone, profile_ratio("torsoScale"))
            elif object_name.startswith("Shoulder pivot "):
                scale_axis(clone, 0, profile_ratio("shoulderWidth"))
            elif object_name.startswith(("Elbow pivot ", "Wrist pivot ")):
                clone.location *= profile_ratio("armLength")
            elif object_name.startswith("Hip pivot "):
                scale_axis(clone, 0, profile_ratio("hipWidth"))
            elif object_name.startswith(("Knee pivot ", "Ankle pivot ")):
                scale_axis(clone, 2, profile_ratio("legLength"))
            elif object_name.startswith(("Upper arm ", "Forearm ")):
                clone.scale.z *= profile_ratio("armLength")
            elif object_name.startswith(("Thigh ", "Shin ")):
                clone.scale.z *= profile_ratio("legLength")
            elif object_name.startswith(("Palm ", "Palm grip anchor ", "Finger base ", "Finger distal pivot ", "Thumb base ")):
                scale_object(clone, profile_ratio("handScale"))
        actor_root = object_map[root]
        hand_targets[actor_cfg["id"]] = {
            "left": object_map[shoulders["L"]["gripAnchor"]],
            "right": object_map[shoulders["R"]["gripAnchor"]]
        }
        actor_shoulders = {label: object_map[shoulders[label]["shoulder"]] for label in ("L", "R")}
        actor_elbows = {label: object_map[shoulders[label]["elbow"]] for label in ("L", "R")}
        actor_wrists = {label: object_map[shoulders[label]["wrist"]] for label in ("L", "R")}
        actor_legs = {label: object_map[legs[label]["hip"]] for label in ("L", "R")}
        actor_knees = {label: object_map[legs[label]["knee"]] for label in ("L", "R")}
        actor_ankles = {label: object_map[legs[label]["ankle"]] for label in ("L", "R")}
        actor_mouth = object_map[mouth]
        actor_head_pivot = object_map[head_pivot]
        actor_eyes = [object_map[obj] for obj in eye_parts]
        actor_pupils = [object_map[obj] for obj in pupil_parts]
        actor_pupil_bases = {pupil: pupil.location.copy() for pupil in actor_pupils}
        actor_brows = [(object_map[brow], side) for brow, side in brow_parts]
        actor_fingers = {label: [object_map[pivot] for pivot in shoulders[label]["fingers"]] for label in ("L", "R")}
        actor_finger_tips = {label: [object_map[pivot] for pivot in shoulders[label]["fingerTips"]] for label in ("L", "R")}
        actor_thumbs = {label: object_map[shoulders[label]["thumbPivot"]] for label in ("L", "R")}
        actor_cues = actor_cfg.get("actionCues", [])
        actor_base_action = actor_cfg.get("action", "idle")
        actor_base_expression = actor_cfg.get("expression", "happy")
        for frame in range(frames):
            time_seconds = frame / fps
            actor_expression = actor_base_expression
            actor_frame_expression = actor_base_expression
            actor_expression_weight = 0.0
            actor_expression_cue = next((item for item in actor_cfg.get("expressionCues", []) if item["startSeconds"] <= time_seconds < item["endSeconds"]), None)
            if actor_expression_cue:
                actor_frame_expression = actor_expression_cue["expression"]
                actor_expression_weight = hand_cue_weight(actor_expression_cue, time_seconds)
            cue = next((item for item in actor_cues if item["startSeconds"] <= time_seconds < item["endSeconds"]), None)
            dialogue_active = bool(actor_cfg.get("dialogue")) and float(actor_cfg.get("dialogueStartSeconds", 0)) <= time_seconds < float(actor_cfg.get("dialogueStartSeconds", 0)) + float(actor_cfg.get("dialogueDurationSeconds", 0))
            actor_action = "talk" if dialogue_active else (cue["action"] if cue else actor_base_action)
            actor_blend = 1.0
            if cue and not dialogue_active:
                blend_seconds = float(cue.get("blendSeconds", 0.22))
                if blend_seconds > 0:
                    blend_in = max(0.0, min(1.0, (time_seconds - cue["startSeconds"]) / blend_seconds))
                    blend_out = max(0.0, min(1.0, (cue["endSeconds"] - time_seconds) / blend_seconds))
                    actor_blend = min(blend_in, blend_out)
                    actor_blend = motion_blend_curve(actor_blend, cue.get("blendCurve", "smoothstep"))
            phase_actor = time_seconds * (2 * math.pi) * (3.2 if actor_action == "run" else 1.8)
            gait_actor = math.sin(phase_actor)
            bob_actor = 0.035 * math.sin(phase_actor * 2) * actor_blend
            actor_root.location = (0, 0, bob_actor)
            actor_root.rotation_euler = (0, 0, math.sin(phase_actor * 0.5) * 0.65 * actor_blend if actor_action == "turn" else 0)
            if actor_action == "jump":
                actor_root.location.z += max(0, math.sin(phase_actor * 1.5)) * 0.85 * actor_blend
            elif actor_action == "sit":
                actor_root.location.z -= 0.32 * actor_blend
            key(actor_root, frame, location=actor_root.location.copy(), rotation=actor_root.rotation_euler.copy())
            actor_nod = math.radians(1.8) * math.sin(phase_actor * 2.2) if actor_action == "talk" else math.radians(0.65) * math.sin(phase_actor * 0.8)
            actor_tilt = math.radians(2.0 if actor_frame_expression == "sad" else -1.5 if actor_frame_expression == "thinking" else 0.0)
            actor_head_pivot.rotation_euler = (actor_nod * actor_blend, 0, actor_tilt * actor_blend)
            actor_head_pivot.keyframe_insert(data_path="rotation_euler", frame=frame)
            for label, sign in (("L", -1), ("R", 1)):
                arm_rotation = [0, 0, 0]
                elbow_rotation = [0, 0, 0]
                wrist_rotation = [0, 0, 0]
                if actor_action == "wave" and label == "R":
                    arm_rotation = [math.radians(-18), math.radians(-12), math.radians(-82)]
                    elbow_rotation = [math.radians(-18), 0, math.radians(-12)]
                    wrist_rotation = [0, 0, math.radians(24 * math.sin(phase_actor * 3))]
                elif actor_action == "point" and label == "R":
                    arm_rotation = [0, math.radians(-5), math.radians(-58)]
                    elbow_rotation = [math.radians(8), 0, math.radians(12)]
                elif actor_action in ("walk", "run"):
                    arm_rotation = [0, 0, math.radians(22 * gait_actor * sign)]
                    elbow_rotation = [math.radians(10 + 9 * abs(gait_actor)), 0, 0]
                elif actor_action == "dance":
                    arm_rotation = [math.radians(8 * math.sin(phase_actor)), 0, math.radians((-48 if label == "R" else 48) + 18 * math.sin(phase_actor * 2))]
                elif actor_action == "talk":
                    arm_rotation = [0, 0, math.radians((-10 if label == "R" else 10) + 6 * math.sin(phase_actor * 3))]
                arm_rotation = [value * actor_blend for value in arm_rotation]
                elbow_rotation = [value * actor_blend for value in elbow_rotation]
                wrist_rotation = [value * actor_blend for value in wrist_rotation]
                arm_target = next((item for item in cfg.get("armTargets", []) if item["actorId"] == actor_cfg["id"] and item["hand"] == ("left" if label == "L" else "right") and item["startSeconds"] <= time_seconds < item["endSeconds"]), None)
                if arm_target:
                    actor_rig = actor_cfg.get("rigProfile", {})
                    ik_shoulder, ik_elbow = solve_two_bone_arm(sign, arm_target["targetX"], arm_target["targetZ"], float(actor_rig.get("shoulderWidth", 1.0)), float(actor_rig.get("armLength", 1.0)), arm_target.get("poleX"), arm_target.get("poleZ"))
                    ik_weight = hand_cue_weight(arm_target, time_seconds)
                    arm_rotation[1] = arm_rotation[1] * (1.0 - ik_weight) + ik_shoulder * ik_weight
                    elbow_rotation[1] = elbow_rotation[1] * (1.0 - ik_weight) + ik_elbow * ik_weight
                key(actor_shoulders[label], frame, rotation=arm_rotation)
                key(actor_elbows[label], frame, rotation=elbow_rotation)
                key(actor_wrists[label], frame, rotation=wrist_rotation)
                hand_name = "left" if label == "L" else "right"
                hand_cue = next((cue for cue in cfg.get("handCues", []) if cue["actorId"] == actor_cfg["id"] and cue["hand"] == hand_name and cue["startSeconds"] <= time_seconds < cue["endSeconds"]), None)
                hand_weight = hand_cue_weight(hand_cue, time_seconds) if hand_cue else 0.0
                hand_values = hand_cue.get("fingerCurls", HAND_POSE_CURLS[hand_cue["pose"]]) if hand_cue else None
                for finger_index, finger_pivot in enumerate(actor_fingers[label]):
                    if actor_action == "point" and label == "R":
                        curl = 0.0 if finger_index == 1 else 0.72
                    elif actor_action in ("wave", "talk"):
                        curl = 0.16 + 0.10 * math.sin(phase_actor * 2 + finger_index)
                    else:
                        curl = 0.10 + 0.06 * math.sin(phase_actor * 2 + finger_index)
                    if hand_cue:
                        curl = curl * (1.0 - hand_weight) + float(hand_values[finger_index]) * hand_weight
                    # Match lead-rig MCP fan and independent distal curl on every cast hand.
                    finger_spread = (finger_index - 1.5) * 0.045 * sign * (float(hand_cue.get("fingerSpread", 1.0)) if hand_cue else 1.0)
                    key(finger_pivot, frame, rotation=[curl * 0.62 * actor_blend, finger_spread * actor_blend, 0])
                    distal_pivot = actor_finger_tips[label][finger_index]
                    key(distal_pivot, frame, rotation=[curl * 0.78 * actor_blend, 0, 0])
                thumb_curl = 0.34 if actor_action == "point" and label == "R" else 0.12 + 0.05 * math.sin(phase_actor * 2)
                if hand_cue:
                    thumb_curl = thumb_curl * (1.0 - hand_weight) + float(hand_values[4]) * hand_weight
                thumb_opposition = math.radians(sign * (18 + 9 * min(1.0, thumb_curl)))
                key(actor_thumbs[label], frame, rotation=[thumb_curl * actor_blend, 0, thumb_opposition * actor_blend])
                if actor_action in ("walk", "run"):
                    hip_angle = math.radians(30 * gait_actor * sign * actor_blend)
                    knee_angle = math.radians(max(0, -gait_actor * sign) * 35 * actor_blend)
                    key(actor_legs[label], frame, rotation=[hip_angle, 0, 0])
                    key(actor_knees[label], frame, rotation=[knee_angle, 0, 0])
                    key(actor_ankles[label], frame, rotation=[-(hip_angle + knee_angle * 0.45), 0, 0])
                elif actor_action == "sit":
                    key(actor_legs[label], frame, rotation=[math.radians(72 * actor_blend), 0, 0])
                    key(actor_knees[label], frame, rotation=[math.radians(-82 * actor_blend), 0, 0])
                    key(actor_ankles[label], frame, rotation=[math.radians(12 * actor_blend), 0, 0])
                leg_target = next((item for item in cfg.get("legTargets", []) if item["actorId"] == actor_cfg["id"] and item["leg"] == ("left" if label == "L" else "right") and item["startSeconds"] <= time_seconds < item["endSeconds"]), None)
                if leg_target:
                    actor_rig = actor_cfg.get("rigProfile", {})
                    ik_hip, ik_knee = solve_two_bone_leg(sign, leg_target["targetY"], leg_target["targetZ"], float(actor_rig.get("shoulderWidth", 1.0)), float(actor_rig.get("legLength", 1.0)), leg_target.get("poleY"), leg_target.get("poleZ"))
                    ik_weight = hand_cue_weight(leg_target, time_seconds)
                    current_hip = actor_legs[label].rotation_euler.x
                    current_knee = actor_knees[label].rotation_euler.x
                    solved_hip = current_hip * (1.0 - ik_weight) + ik_hip * ik_weight
                    solved_knee = current_knee * (1.0 - ik_weight) + ik_knee * ik_weight
                    key(actor_legs[label], frame, rotation=[solved_hip, 0, 0])
                    key(actor_knees[label], frame, rotation=[solved_knee, 0, 0])
                    current_ankle = actor_ankles[label].rotation_euler.x
                    key(actor_ankles[label], frame, rotation=[current_ankle * (1.0 - ik_weight) - (ik_hip + ik_knee * 0.45) * ik_weight, 0, 0])
            blink_actor = blink_envelope(frame, fps, offset=(actor_index + 1) * max(2, fps // 3))
            actor_eye_tension_profiles = {"happy": 0.91, "sad": 0.88, "surprised": 1.12, "angry": 0.76, "thinking": 0.86, "neutral": 1.0}
            actor_base_eye_tension = actor_eye_tension_profiles.get(actor_expression, 1.0)
            actor_target_eye_tension = actor_eye_tension_profiles.get(actor_frame_expression, 1.0)
            actor_eye_tension = actor_base_eye_tension + (actor_target_eye_tension - actor_base_eye_tension) * actor_expression_weight
            for eye in actor_eyes:
                eye.scale.z = (0.18 if eye.name.startswith("Eye white") else 0.095) * blink_actor * actor_eye_tension
                eye.keyframe_insert(data_path="scale", frame=frame)
            actor_x = float(actor_cfg.get("positionX", 0))
            gaze_target = actor_cfg.get("gazeTarget", "camera")
            target_x = 0.0 if gaze_target in ("camera", "lead") else next(
                (float(other.get("positionX", 0)) for other in cast if other.get("id") == gaze_target),
                0.0
            )
            actor_center_gaze = max(-0.035, min(0.035, (target_x - actor_x) * 0.018))
            actor_saccade = micro_saccade(time_seconds, actor_index + 1)
            actor_gaze_x = max(-0.055, min(0.055, actor_center_gaze + 0.006 * math.sin(time_seconds * 1.9) + 0.009 * actor_saccade))
            actor_gaze_y = max(-0.025, min(0.025, 0.003 * math.sin(time_seconds * 0.8) + 0.004 * actor_saccade))
            for pupil in actor_pupils:
                pupil.location = actor_pupil_bases[pupil] + Vector((actor_gaze_x, actor_gaze_y, 0))
                pupil.keyframe_insert(data_path="location", frame=frame)
            actor_base_brow = EXPRESSION_BROW_ANGLES.get(actor_expression, EXPRESSION_BROW_ANGLES["neutral"])
            actor_target_brow = EXPRESSION_BROW_ANGLES.get(actor_frame_expression, EXPRESSION_BROW_ANGLES["neutral"])
            for brow, side in actor_brows:
                brow_x = actor_base_brow[0] + (actor_target_brow[0] - actor_base_brow[0]) * actor_expression_weight
                brow_z = actor_base_brow[1] + (actor_target_brow[1] - actor_base_brow[1]) * actor_expression_weight
                brow.rotation_euler.x = math.radians(brow_x)
                brow.rotation_euler.z = math.radians(side * brow_z)
                brow.keyframe_insert(data_path="rotation_euler", frame=frame)
            actor_viseme = next((cue for cue in actor_cfg.get("mouthCues", []) if cue["start"] <= time_seconds < cue["end"]), None)
            if actor_viseme:
                actor_mouth.scale = mouth_scale_for_viseme(actor_viseme["shape"])
            elif actor_frame_expression == "surprised":
                actor_mouth.scale = (0.18, 0.045, 0.11)
            elif actor_frame_expression == "angry":
                actor_mouth.scale = (0.16, 0.045, 0.045)
            elif actor_action == "talk":
                actor_mouth.scale = (0.16, 0.045, 0.055 + 0.035 * abs(math.sin(phase_actor * 5)))
            else:
                actor_mouth.scale = (0.16, 0.045, 0.055)
            actor_mouth.keyframe_insert(data_path="scale", frame=frame)

# Resolve approach/reach/touch positions against the animated wrist transforms.
# This keeps contact cues aligned with the actual character pose instead of a
# fixed world-space hand approximation.
for prop_id, prop in prop_objects.items():
    for interaction in prop_interactions[prop_id]:
        if interaction["state"] not in ("approach", "reach", "touch"):
            continue
        actor_id = interaction.get("actorId", "lead")
        hand_name = "left" if interaction.get("hand") == "left" else "right"
        hand_target = hand_targets[actor_id][hand_name]
        side = -1.0 if hand_name == "left" else 1.0
        start_frame = max(0, min(frames - 1, int(round(interaction["startSeconds"] * fps))))
        end_frame = max(start_frame + 1, min(frames - 1, int(round(interaction["endSeconds"] * fps))))
        offset = interaction.get("gripOffset", [0.0, 0.0, 0.0])
        rotation = interaction.get("gripRotation", [0.0, 0.0, 0.0])
        local_grip = Matrix.Translation(Vector(offset)) @ Euler(tuple(rotation), "XYZ").to_matrix().to_4x4()
        scene.frame_set(start_frame)
        bpy.context.view_layer.update()
        approach = Matrix.Translation(Vector((side * 0.30, 0.0, -0.18))) @ local_grip
        prop.matrix_world = hand_target.matrix_world @ approach
        prop.keyframe_insert(data_path="location", frame=start_frame)
        prop.keyframe_insert(data_path="rotation_euler", frame=start_frame)
        scene.frame_set(end_frame)
        bpy.context.view_layer.update()
        prop.matrix_world = hand_target.matrix_world @ local_grip
        prop.keyframe_insert(data_path="location", frame=end_frame)
        prop.keyframe_insert(data_path="rotation_euler", frame=end_frame)
scene.frame_set(0)
bpy.context.view_layer.update()

# Child Of constraints attach props to the real wrist pivots. Transfers cross-fade
# ownership; release holds the final hand pose until the last frame before detaching.
for prop_id, prop in prop_objects.items():
    interactions = prop_interactions[prop_id]
    for interaction in interactions:
        actor_id = interaction.get("actorId", "lead")
        if actor_id not in hand_targets:
            raise RuntimeError("Prop interaction references an unknown actor: " + str(actor_id))
        hand_name = "left" if interaction.get("hand") == "left" else "right"
        hand_target = hand_targets[actor_id][hand_name]
        start_frame = max(0, min(frames - 1, int(round(interaction["startSeconds"] * fps))))
        end_frame = max(start_frame + 1, min(frames - 1, int(round(interaction["endSeconds"] * fps))))
        if interaction["state"] in ("grip", "transfer"):
            previous_constraints = [item for item in prop.constraints if item.type == "CHILD_OF"]
            for previous in previous_constraints:
                previous.influence = 1.0
                previous.keyframe_insert(data_path="influence", frame=start_frame)
                previous.influence = 0.0
                previous.keyframe_insert(data_path="influence", frame=end_frame)
            scene.frame_set(start_frame)
            bpy.context.view_layer.update()
            # Grip transforms are palm-local: wrist rotation now carries both
            # prop position and orientation, including receiver-side transfers.
            offset = interaction.get("gripOffset", [0.0, 0.0, 0.0])
            rotation = interaction.get("gripRotation", [0.0, 0.0, 0.0])
            local_grip = Matrix.Translation(Vector(offset)) @ Euler(tuple(rotation), "XYZ").to_matrix().to_4x4()
            hand_world_at_grip = hand_target.matrix_world.copy()
            if not previous_constraints:
                prop.matrix_world = hand_world_at_grip @ local_grip
                prop.keyframe_insert(data_path="location", frame=start_frame)
                prop.keyframe_insert(data_path="rotation_euler", frame=start_frame)
                bpy.context.view_layer.update()
            prop_world_at_grip = hand_world_at_grip @ local_grip
            scene.frame_set(0)
            bpy.context.view_layer.update()
            constraint = prop.constraints.new(type="CHILD_OF")
            constraint.name = "Grip " + prop_id + " " + actor_id + " " + hand_name
            constraint.target = hand_target
            constraint.inverse_matrix = hand_world_at_grip.inverted() @ prop_world_at_grip
            constraint.influence = 0.0
            constraint.keyframe_insert(data_path="influence", frame=start_frame)
            constraint.influence = 1.0
            constraint.keyframe_insert(data_path="influence", frame=end_frame)
        elif interaction["state"] == "release":
            for constraint in prop.constraints:
                if constraint.type == "CHILD_OF":
                    constraint.influence = 1.0
                    constraint.keyframe_insert(data_path="influence", frame=start_frame)
                    constraint.keyframe_insert(data_path="influence", frame=max(start_frame, end_frame - 1))
                    constraint.influence = 0.0
                    constraint.keyframe_insert(data_path="influence", frame=end_frame)

# After release, integrate gravity and a damped ground bounce until the next grip.
for prop_id, prop in prop_objects.items():
    interactions = prop_interactions[prop_id]
    for interaction_index, interaction in enumerate(interactions):
        if interaction["state"] != "release":
            continue
        end_frame = max(0, min(frames - 1, int(round(interaction["endSeconds"] * fps))))
        next_grip_frame = next((
            max(0, min(frames - 1, int(round(next_item["startSeconds"] * fps))))
            for next_item in interactions[interaction_index + 1:]
            if next_item["state"] in ("grip", "transfer")
        ), frames - 1)
        actor_id = interaction.get("actorId", "lead")
        hand_name = "left" if interaction.get("hand") == "left" else "right"
        hand_target = hand_targets[actor_id][hand_name]
        # Sample the animated wrist immediately before detachment. The released
        # prop inherits the hand's measured world-space velocity instead of a
        # fixed throw vector, so catches, handoffs and moving-arm releases agree.
        previous_sample_frame = max(0, end_frame - 2)
        release_sample_frame = max(0, end_frame - 1)
        scene.frame_set(previous_sample_frame)
        bpy.context.view_layer.update()
        previous_hand_position = hand_target.matrix_world.translation.copy()
        previous_hand_matrix = hand_target.matrix_world.copy()
        scene.frame_set(release_sample_frame)
        bpy.context.view_layer.update()
        release_hand_position = hand_target.matrix_world.translation.copy()
        release_hand_rotation = hand_target.matrix_world.to_quaternion()
        release_world_transform = prop.matrix_world.copy()
        position = release_world_transform.translation.copy()
        release_orientation = release_world_transform.to_quaternion()
        previous_hand_rotation = previous_hand_matrix.to_quaternion()
        hand_rotation_delta = release_hand_rotation @ previous_hand_rotation.inverted()
        spin_axis, spin_angle = hand_rotation_delta.to_axis_angle()
        angular_velocity = spin_axis * (spin_angle * fps)
        maximum_spin_speed = 6.0
        if angular_velocity.length > maximum_spin_speed:
            angular_velocity = angular_velocity.normalized() * maximum_spin_speed
        # The Child Of influence reaches zero at end_frame. Re-apply the last
        # constrained world transform after detachment and key both location
        # and rotation so the object cannot snap back to its pre-grip transform.
        scene.frame_set(end_frame)
        bpy.context.view_layer.update()
        prop.matrix_world = release_world_transform
        prop.keyframe_insert(data_path="location", frame=end_frame)
        prop.keyframe_insert(data_path="rotation_euler", frame=end_frame)
        sample_delta = release_hand_position - previous_hand_position
        velocity = sample_delta * fps
        # Keep authored arm motion from producing unstable launch speeds while
        # preserving its direction and a small natural downward release bias.
        maximum_release_speed = 4.5
        if velocity.length > maximum_release_speed:
            velocity = velocity.normalized() * maximum_release_speed
        velocity.z -= 0.12
        collision_radius = prop_radii[prop_id]
        for physics_frame in range(end_frame + 1, max(end_frame + 1, next_grip_frame)):
            velocity.z -= 9.81 / fps
            position += velocity / fps
            if angular_velocity.length > 1e-5:
                spin_step = Quaternion(angular_velocity.normalized(), angular_velocity.length / fps)
                release_orientation = spin_step @ release_orientation
            if position.z < collision_radius:
                position.z = collision_radius
                if abs(velocity.z) > 0.55:
                    velocity.z = -velocity.z * float(interaction.get("restitution", 0.34))
                    surface_friction = float(interaction.get("friction", 0.22))
                    velocity.x *= max(0.05, 1.0 - surface_friction)
                    velocity.y *= max(0.05, 1.0 - surface_friction)
                    angular_velocity *= max(0.05, 1.0 - surface_friction * 1.45)
                else:
                    velocity.z = 0.0
                    ground_friction = float(interaction.get("friction", 0.22))
                    velocity.x *= max(0.05, 1.0 - ground_friction * 0.55)
                    velocity.y *= max(0.05, 1.0 - ground_friction * 0.55)
                    angular_velocity *= max(0.05, 1.0 - ground_friction * 0.82)
            prop.location = position
            prop.rotation_euler = release_orientation.to_euler("XYZ")
            prop.keyframe_insert(data_path="location", frame=physics_frame)
            prop.keyframe_insert(data_path="rotation_euler", frame=physics_frame)

# Resolve deterministic prop-to-prop overlaps after hand constraints and drop physics.
# A few bounded relaxation passes avoid residual overlaps in dense three-plus prop scenes.
if len(prop_objects) > 1:
    prop_items = list(prop_objects.items())
    for collision_frame in range(frames):
        scene.frame_set(collision_frame)
        bpy.context.view_layer.update()
        # Eight bounded Gauss-Seidel passes improve dense prop separation while
        # retaining deterministic work and early exit once no overlap remains.
        for collision_pass in range(8):
            changed = False
            for first_index in range(len(prop_items)):
                first_id, first_prop = prop_items[first_index]
                first_held = any(constraint.type == "CHILD_OF" and constraint.influence > 0.5 for constraint in first_prop.constraints)
                for second_index in range(first_index + 1, len(prop_items)):
                    second_id, second_prop = prop_items[second_index]
                    second_held = any(constraint.type == "CHILD_OF" and constraint.influence > 0.5 for constraint in second_prop.constraints)
                    first_position = first_prop.matrix_world.translation.copy()
                    second_position = second_prop.matrix_world.translation.copy()
                    delta = second_position - first_position
                    distance = delta.length
                    minimum_distance = prop_radii[first_id] + prop_radii[second_id]
                    if distance >= minimum_distance:
                        continue
                    direction = delta.normalized() if distance > 0.0001 else Vector((1, 0, 0))
                    correction = direction * (minimum_distance - distance + 0.001)
                    if not first_held and not second_held:
                        first_prop.location -= correction * 0.5
                        second_prop.location += correction * 0.5
                        key(first_prop, collision_frame, location=first_prop.location.copy())
                        key(second_prop, collision_frame, location=second_prop.location.copy())
                        changed = True
                    elif not first_held:
                        first_prop.location -= correction
                        key(first_prop, collision_frame, location=first_prop.location.copy())
                        changed = True
                    elif not second_held:
                        second_prop.location += correction
                        key(second_prop, collision_frame, location=second_prop.location.copy())
                        changed = True
            if not changed:
                break
            bpy.context.view_layer.update()

# Ensure generated meshes have usable UVs for optional mounted bitmap maps.
def ensure_generated_mesh_uvs():
    mesh_objects = [obj for obj in scene.objects if obj.type == "MESH" and obj.data is not None and len(obj.data.polygons) > 0 and len(obj.data.uv_layers) == 0]
    for obj in mesh_objects:
        try:
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            try:
                bpy.ops.uv.smart_project(island_margin=0.025, area_weight=0.0, correct_aspect=True)
            except TypeError:
                # Older supported Blender builds omit the area_weight option.
                bpy.ops.uv.smart_project(island_margin=0.025, correct_aspect=True)
            bpy.ops.object.mode_set(mode="OBJECT")
            if len(obj.data.uv_layers) == 0:
                print("Blender UV warning: smart unwrap did not create UVs for " + obj.name, file=sys.stderr)
        except (RuntimeError, TypeError, AttributeError) as error:
            if bpy.context.object and bpy.context.object.mode != "OBJECT":
                bpy.ops.object.mode_set(mode="OBJECT")
            print("Blender UV warning: automatic smart unwrap failed for " + obj.name + ": " + str(error), file=sys.stderr)
        finally:
            bpy.ops.object.select_all(action="DESELECT")
    # Existing UV layers may be present but inactive on imported meshes.
    for obj in scene.objects:
        if obj.type == "MESH" and obj.data is not None and len(obj.data.uv_layers) > 0 and obj.data.uv_layers.active is None:
            obj.data.uv_layers.active = obj.data.uv_layers[0]

ensure_generated_mesh_uvs()

# Smooth interpolation and render.
for obj in scene.objects:
    animation = obj.animation_data
    if animation and animation.action:
        for curve in animation.action.fcurves:
            for point in curve.keyframe_points:
                point.interpolation = "BEZIER"
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = os.path.join(cfg["outputDir"], "frame-")
scene.render.use_file_extension = True
scene.camera.data.lens = 50
scene.render.image_settings.color_mode = "RGBA"
scene.render.film_transparent = False
scene.render.resolution_percentage = 100
scene.frame_set(0)
bpy.ops.render.render(animation=True)
