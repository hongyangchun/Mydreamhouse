"""
v2 BMesh & Blender object helpers with automatic world-metric tri-planar Box UV projection
so real 1K/2K PBR textures tile seamlessly in both Blender Cycles and exported Three.js GLB!
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix
from config import COLLECTIONS, link_obj, set_smooth


def apply_box_uv(bm: bmesh.types.BMesh, uv_scale: float = 0.5, material_indices=None):
    """Apply clean world-metric tri-planar Box UV mapping onto `bm` faces (optionally filtered by material index)."""
    uv_layer = bm.loops.layers.uv.verify()
    bm.normal_update()
    for face in bm.faces:
        if material_indices is not None and face.material_index not in material_indices:
            continue
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * uv_scale, co.y * uv_scale
            elif ax >= ay:
                u, v = co.y * uv_scale, co.z * uv_scale
            else:
                u, v = co.x * uv_scale, co.z * uv_scale
            loop[uv_layer].uv = (u, v)


def create_mesh_obj(
    name: str,
    bm: bmesh.types.BMesh,
    mat=None,
    collection: str = "Ground_Floor",
    smooth: bool = False,
    uv_scale: float = 0.5,
    preserve_uv: bool = False,
    recalc_normals: bool = True,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    if recalc_normals:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if not preserve_uv:
        apply_box_uv(bm, uv_scale=uv_scale)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    if mat is not None:
        if isinstance(mat, (list, tuple)):
            for m in mat:
                obj.data.materials.append(m)
        else:
            obj.data.materials.append(mat)
    link_obj(obj, collection)
    if smooth:
        set_smooth(obj)
    return obj


def add_box(
    name: str,
    center: tuple,
    size: tuple,
    mat=None,
    collection: str = "Ground_Floor",
    rot_z_deg: float = 0.0,
    bevel: float = 0.0,
    uv_scale: float = 0.5,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect="EDGES")
    obj = create_mesh_obj(name, bm, mat=mat, collection=collection, smooth=(bevel > 0.0), uv_scale=uv_scale)
    obj.location = Vector(center)
    if rot_z_deg != 0.0:
        obj.rotation_euler = (0.0, 0.0, math.radians(rot_z_deg))
    return obj


def add_box_bounds(
    name: str,
    x0: float,
    x1: float,
    y0: float,
    y1: float,
    z0: float,
    z1: float,
    mat=None,
    collection: str = "Ground_Floor",
    bevel: float = 0.0,
    uv_scale: float = 0.5,
) -> bpy.types.Object:
    cx, cy, cz = 0.5 * (x0 + x1), 0.5 * (y0 + y1), 0.5 * (z0 + z1)
    sx, sy, sz = abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)
    return add_box(name, (cx, cy, cz), (sx, sy, sz), mat=mat, collection=collection, bevel=bevel, uv_scale=uv_scale)


def add_cylinder(
    name: str,
    center: tuple,
    radius: float,
    height: float,
    mat=None,
    collection: str = "Ground_Floor",
    segments: int = 20,
    rot_euler=(0.0, 0.0, 0.0),
    uv_scale: float = 0.6,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=radius,
        depth=height,
    )
    obj = create_mesh_obj(name, bm, mat=mat, collection=collection, smooth=True, uv_scale=uv_scale)
    obj.location = Vector(center)
    obj.rotation_euler = rot_euler
    return obj


def add_interactive_door(
    name: str,
    hinge_pos: tuple,
    width: float,
    height: float,
    thickness: float,
    base_rot_z_deg: float,
    door_mat,
    handle_mat,
    door_kind: str = "swing",
    open_angle_deg: float = 85.0,
    slide_vec: tuple = (0.0, 0.0, 0.0),
    is_glass: bool = False,
    frame_mat=None,
    collection: str = "Doors_Interactive",
) -> bpy.types.Object:
    """
    Create a hinged or sliding interactive door leaf whose origin sits at `hinge_pos`
    (extending along +X from 0 to `width`, Z from 0 to `height`), tagged with custom
    properties so Three.js lets the player press E / click to open & close it with collision!
    """
    bm = bmesh.new()
    if is_glass and frame_mat is not None:
        # Slim bronze perimeter frame + glass pane (2 material slots: 0=frame, 1=glass)
        ft = 0.055
        boxes = [
            ((0.0, width), (-thickness * 0.5, thickness * 0.5), (0.0, ft), 0),
            ((0.0, width), (-thickness * 0.5, thickness * 0.5), (height - ft, height), 0),
            ((0.0, ft), (-thickness * 0.5, thickness * 0.5), (ft, height - ft), 0),
            ((width - ft, width), (-thickness * 0.5, thickness * 0.5), (ft, height - ft), 0),
            ((ft, width - ft), (-0.012, 0.012), (ft, height - ft), 1),
        ]
        for (x0, x1), (y0, y1), (z0, z1), mi in boxes:
            res = bmesh.ops.create_cube(bm, size=1.0)
            bmesh.ops.scale(bm, vec=Vector((x1 - x0, y1 - y0, z1 - z0)), verts=res["verts"])
            bmesh.ops.translate(bm, vec=Vector((0.5 * (x0 + x1), 0.5 * (y0 + y1), 0.5 * (z0 + z1))), verts=res["verts"])
            for v in res["verts"]:
                for f in v.link_faces:
                    f.material_index = mi
        obj = create_mesh_obj(name, bm, mat=[frame_mat, door_mat], collection=collection, uv_scale=0.6)
    else:
        # Solid wooden panel door with handle (slot 0 = door_mat, slot 1 = handle_mat)
        res = bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=Vector((width, thickness, height)), verts=res["verts"])
        bmesh.ops.translate(bm, vec=Vector((width * 0.5, 0.0, height * 0.5)), verts=res["verts"])
        for f in bm.faces:
            f.material_index = 0
        # Lever handle on both sides
        for sy in (-thickness * 0.65, thickness * 0.65):
            rh = bmesh.ops.create_cube(bm, size=1.0)
            bmesh.ops.scale(bm, vec=Vector((0.14, 0.04, 0.03)), verts=rh["verts"])
            bmesh.ops.translate(bm, vec=Vector((width - 0.14, sy, 1.02)), verts=rh["verts"])
            for v in rh["verts"]:
                for f in v.link_faces:
                    f.material_index = 1
        obj = create_mesh_obj(name, bm, mat=[door_mat, handle_mat], collection=collection, uv_scale=0.6)

    obj.location = Vector(hinge_pos)
    obj.rotation_euler = (0.0, 0.0, math.radians(base_rot_z_deg))
    obj["interactive_door"] = door_kind
    obj["door_open_deg"] = float(open_angle_deg)
    obj["door_slide"] = [float(slide_vec[0]), float(slide_vec[1]), float(slide_vec[2])]
    obj["door_label"] = name
    return obj


def add_wall_with_openings(
    name: str,
    p0: tuple,
    p1: tuple,
    z_base: float,
    height: float,
    thickness: float,
    openings: list,
    wall_mat,
    frame_mat,
    glass_mat,
    collection: str = "Ground_Floor",
    uv_scale: float = 0.45,
):
    """Build a straight wall from p0 to p1 with real geometric door/window cutouts."""
    v0 = Vector((p0[0], p0[1], 0.0))
    v1 = Vector((p1[0], p1[1], 0.0))
    delta = v1 - v0
    length = delta.length
    if length < 1e-4:
        return []
    dir_v = delta.normalized()
    angle = math.atan2(dir_v.y, dir_v.x)

    ops_sorted = sorted(openings, key=lambda o: o["u0"])
    u_cuts = [0.0]
    for op in ops_sorted:
        u0 = max(0.0, min(length, op["u0"]))
        u1 = max(u0, min(length, op["u1"]))
        if u0 > u_cuts[-1] + 1e-4:
            u_cuts.append(u0)
        if u1 > u_cuts[-1] + 1e-4:
            u_cuts.append(u1)
    if length > u_cuts[-1] + 1e-4:
        u_cuts.append(length)

    bm_wall = bmesh.new()
    bm_frame = bmesh.new()
    bm_glass = bmesh.new()

    def append_local_box(bm, u_a, u_b, t_a, t_b, z_a, z_b):
        if (u_b - u_a) < 1e-4 or (t_b - t_a) < 1e-4 or (z_b - z_a) < 1e-4:
            return
        res = bmesh.ops.create_cube(bm, size=1.0)
        verts = res["verts"]
        bmesh.ops.scale(bm, vec=Vector((u_b - u_a, t_b - t_a, z_b - z_a)), verts=verts)
        bmesh.ops.translate(bm, vec=Vector((0.5 * (u_a + u_b), 0.5 * (t_a + t_b), 0.5 * (z_a + z_b))), verts=verts)

    half_t = 0.5 * thickness
    for i in range(len(u_cuts) - 1):
        ua, ub = u_cuts[i], u_cuts[i + 1]
        u_mid = 0.5 * (ua + ub)
        matching = [op for op in ops_sorted if op["u0"] <= u_mid <= op["u1"]]
        if not matching:
            append_local_box(bm_wall, ua, ub, -half_t, half_t, z_base, z_base + height)
        else:
            op = matching[0]
            oz0 = max(0.0, op["z0"])
            oz1 = min(height, op["z1"])
            if oz0 > 0.01:
                append_local_box(bm_wall, ua, ub, -half_t, half_t, z_base, z_base + oz0)
            if height - oz1 > 0.01:
                append_local_box(bm_wall, ua, ub, -half_t, half_t, z_base + oz1, z_base + height)

            otype = op.get("type", "window")
            ft = 0.055
            f_depth = min(thickness * 0.62, 0.14)
            fh = 0.5 * f_depth
            if otype in ("window", "door"):
                sill_h = ft if oz0 > 0.01 else 0.020
                prev_is_glaze = False
                if i > 0:
                    prev_u_mid = 0.5 * (u_cuts[i - 1] + u_cuts[i])
                    prev_m = [pop for pop in ops_sorted if pop["u0"] <= prev_u_mid <= pop["u1"]]
                    if (
                        prev_m
                        and prev_m[0].get("type", "window") in ("window", "door")
                        and abs(prev_m[0]["z1"] - op["z1"]) < 0.02
                    ):
                        prev_is_glaze = True
                # Top head and bottom sill/track spanning full opening width
                append_local_box(bm_frame, ua, ub, -fh, fh, z_base + oz1 - ft, z_base + oz1)
                append_local_box(bm_frame, ua, ub, -fh, fh, z_base + oz0, z_base + oz0 + sill_h)
                # Vertical jambs stop strictly between sill and head (zero corner coplanar overlap!)
                if not prev_is_glaze:
                    append_local_box(bm_frame, ua, ua + ft, -fh, fh, z_base + oz0 + sill_h, z_base + oz1 - ft)
                append_local_box(bm_frame, ub - ft, ub, -fh, fh, z_base + oz0 + sill_h, z_base + oz1 - ft)
                mullions = op.get("mullions", max(1, int((ub - ua) / 1.4)))
                if mullions > 1:
                    span = ub - ua
                    for m in range(1, mullions):
                        mu = ua + span * (m / mullions)
                        append_local_box(bm_frame, mu - 0.022, mu + 0.022, -fh * 0.72, fh * 0.72, z_base + oz0 + sill_h, z_base + oz1 - ft)
                if not op.get("leave_open", False):
                    glass_u0 = ua if prev_is_glaze else ua + ft - 0.004
                    append_local_box(bm_glass, glass_u0, ub - ft + 0.004, -0.010, 0.010, z_base + oz0 + sill_h - 0.004, z_base + oz1 - ft + 0.004)
            elif otype == "open":
                append_local_box(bm_frame, ua, ub, -half_t - 0.008, half_t + 0.008, z_base + oz1 - 0.045, z_base + oz1)
                append_local_box(bm_frame, ua, ua + 0.045, -half_t - 0.008, half_t + 0.008, z_base + oz0, z_base + oz1 - 0.045)
                append_local_box(bm_frame, ub - 0.045, ub, -half_t - 0.008, half_t + 0.008, z_base + oz0, z_base + oz1 - 0.045)

    created = []
    world_m = Matrix.Translation((p0[0], p0[1], 0.0)) @ Matrix.Rotation(angle, 4, "Z")
    for suffix, bm, mat in (
        ("Wall", bm_wall, wall_mat),
        ("Frame", bm_frame, frame_mat),
        ("Glass", bm_glass, glass_mat),
    ):
        if len(bm.verts) > 0:
            bmesh.ops.transform(bm, matrix=world_m, verts=bm.verts)
            obj = create_mesh_obj(f"{name}_{suffix}", bm, mat=mat, collection=collection, smooth=False, uv_scale=uv_scale)
            created.append(obj)
        else:
            bm.free()
    return created


def add_walkable_collider_box(
    name: str,
    center: tuple,
    size: tuple,
    mat,
    rot_euler=(0.0, 0.0, 0.0),
) -> bpy.types.Object:
    """Create an invisible walkable collider box registered in Colliders_Walkable."""
    obj = add_box(name, center, size, mat=mat, collection=COLLECTIONS["collidersWalkable"])
    obj.rotation_euler = rot_euler
    obj["collider_only"] = True
    return obj


def add_walkable_collider_bounds(
    name: str,
    x0: float,
    x1: float,
    y0: float,
    y1: float,
    z0: float,
    z1: float,
    mat,
) -> bpy.types.Object:
    """Create an axis-aligned invisible walkable collider box from bounds."""
    obj = add_box_bounds(name, x0, x1, y0, y1, z0, z1, mat=mat, collection=COLLECTIONS["collidersWalkable"])
    obj["collider_only"] = True
    return obj


def instantiate_mesh(
    name: str,
    src_obj: bpy.types.Object,
    location: tuple,
    rot_z_deg: float = 0.0,
    scale=(1.0, 1.0, 1.0),
    collection: str = "Forest",
) -> bpy.types.Object:
    obj = bpy.data.objects.new(name, src_obj.data)
    obj.location = Vector(location)
    obj.rotation_euler = (0.0, 0.0, math.radians(rot_z_deg))
    obj.scale = Vector(scale)
    link_obj(obj, collection)
    return obj
