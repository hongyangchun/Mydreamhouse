"""
BMesh & Blender object helpers with automatic world-metric tri-planar Box UV projection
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


def append_bm_box(
    bm: bmesh.types.BMesh,
    center: tuple,
    size: tuple,
    rot_matrix=None,
    mat_idx: int = None,
) -> list:
    """Append an axis-sized, optionally rotated & translated box into `bm`."""
    verts = bmesh.ops.create_cube(bm, size=1.0)["verts"]
    bmesh.ops.scale(bm, vec=Vector(size), verts=verts)
    if rot_matrix is not None:
        bmesh.ops.rotate(bm, cent=Vector((0, 0, 0)), matrix=rot_matrix, verts=verts)
    bmesh.ops.translate(bm, vec=Vector(center), verts=verts)
    if mat_idx is not None:
        for v in verts:
            for f in v.link_faces:
                f.material_index = mat_idx
    return verts


def append_lofted_tube(
    bm: bmesh.types.BMesh,
    pts: list,
    radii: list,
    segs: int = 8,
    mat_idx: int = 0,
    cap_tip: bool = False,
    up_axis: str = "Z",
):
    """Append a smoothly lofted tapered tube along `pts` with parallel-frame cross sections."""
    if len(pts) < 2:
        return
    rings = []
    for idx, (pt, rad) in enumerate(zip(pts, radii)):
        t_dir = (pts[1] - pts[0]) if idx == 0 else (pts[-1] - pts[-2]) if idx == len(pts) - 1 else (pts[idx + 1] - pts[idx - 1])
        tangent = t_dir.normalized() if t_dir.length >= 1e-5 else Vector((0, 0, 1))
        if up_axis == "X":
            up = Vector((1, 0, 0)) if abs(tangent.x) < 0.85 else Vector((0, 1, 0))
        else:
            up = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((1, 0, 0))
        u_ax = tangent.cross(up).normalized()
        v_ax = tangent.cross(u_ax).normalized()
        rings.append([
            bm.verts.new(pt + (u_ax * math.cos(2.0 * math.pi * s / segs) + v_ax * math.sin(2.0 * math.pi * s / segs)) * rad)
            for s in range(segs)
        ])
    for r0, r1 in zip(rings, rings[1:]):
        for s in range(segs):
            s2 = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[s2], r1[s2], r1[s]))
            f.material_index = mat_idx
            f.smooth = True
    if cap_tip:
        f_end = bm.faces.new(tuple(rings[-1]))
        f_end.material_index = mat_idx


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
        for m in (mat if isinstance(mat, (list, tuple)) else (mat,)):
            obj.data.materials.append(m)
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
    return add_box(
        name,
        (0.5 * (x0 + x1), 0.5 * (y0 + y1), 0.5 * (z0 + z1)),
        (abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)),
        mat=mat,
        collection=collection,
        bevel=bevel,
        uv_scale=uv_scale,
    )


def add_cone_obj(
    name: str,
    center: tuple,
    radius1: float,
    radius2: float,
    depth: float,
    mat=None,
    collection: str = "Ground_Floor",
    segments: int = 20,
    rot_euler=(0.0, 0.0, 0.0),
    smooth: bool = True,
    uv_scale: float = 0.6,
    scale_vec=None,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segments, radius1=radius1, radius2=radius2, depth=depth
    )
    if scale_vec is not None:
        bmesh.ops.scale(bm, vec=Vector(scale_vec), verts=bm.verts)
    obj = create_mesh_obj(name, bm, mat=mat, collection=collection, smooth=smooth, uv_scale=uv_scale)
    obj.location = Vector(center)
    obj.rotation_euler = rot_euler
    return obj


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
    return add_cone_obj(
        name, center, radius, radius, height, mat=mat, collection=collection,
        segments=segments, rot_euler=rot_euler, smooth=True, uv_scale=uv_scale,
    )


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
    """Create a hinged or sliding interactive door leaf whose origin sits at `hinge_pos`."""
    bm = bmesh.new()
    if is_glass and frame_mat is not None:
        ft, ht = 0.055, thickness * 0.5
        boxes = (
            ((0.0, width), (-ht, ht), (0.0, ft), 0),
            ((0.0, width), (-ht, ht), (height - ft, height), 0),
            ((0.0, ft), (-ht, ht), (ft, height - ft), 0),
            ((width - ft, width), (-ht, ht), (ft, height - ft), 0),
            ((ft, width - ft), (-0.012, 0.012), (ft, height - ft), 1),
        )
        for (x0, x1), (y0, y1), (z0, z1), mi in boxes:
            append_bm_box(bm, (0.5 * (x0 + x1), 0.5 * (y0 + y1), 0.5 * (z0 + z1)), (x1 - x0, y1 - y0, z1 - z0), mat_idx=mi)
        mats_pair = [frame_mat, door_mat]
    else:
        append_bm_box(bm, (width * 0.5, 0.0, height * 0.5), (width, thickness, height), mat_idx=0)
        for sy in (-thickness * 0.65, thickness * 0.65):
            append_bm_box(bm, (width - 0.14, sy, 1.02), (0.14, 0.04, 0.03), mat_idx=1)
        mats_pair = [door_mat, handle_mat]
    obj = create_mesh_obj(name, bm, mat=mats_pair, collection=collection, uv_scale=0.6)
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
    delta = Vector((p1[0], p1[1], 0.0)) - Vector((p0[0], p0[1], 0.0))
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
        for uv in (u0, u1):
            if uv > u_cuts[-1] + 1e-4:
                u_cuts.append(uv)
    if length > u_cuts[-1] + 1e-4:
        u_cuts.append(length)

    bm_wall, bm_frame, bm_glass = bmesh.new(), bmesh.new(), bmesh.new()

    def append_local_box(bm, u_a, u_b, t_a, t_b, z_a, z_b):
        if (u_b - u_a) >= 1e-4 and (t_b - t_a) >= 1e-4 and (z_b - z_a) >= 1e-4:
            append_bm_box(bm, (0.5 * (u_a + u_b), 0.5 * (t_a + t_b), 0.5 * (z_a + z_b)), (u_b - u_a, t_b - t_a, z_b - z_a))

    half_t = 0.5 * thickness
    for i in range(len(u_cuts) - 1):
        ua, ub = u_cuts[i], u_cuts[i + 1]
        u_mid = 0.5 * (ua + ub)
        matching = [op for op in ops_sorted if op["u0"] <= u_mid <= op["u1"]]
        if not matching:
            append_local_box(bm_wall, ua, ub, -half_t, half_t, z_base, z_base + height)
            continue
        op = matching[0]
        oz0, oz1 = max(0.0, op["z0"]), min(height, op["z1"])
        if oz0 > 0.01:
            append_local_box(bm_wall, ua, ub, -half_t, half_t, z_base, z_base + oz0)
        if height - oz1 > 0.01:
            append_local_box(bm_wall, ua, ub, -half_t, half_t, z_base + oz1, z_base + height)

        otype = op.get("type", "window")
        ft = 0.055
        fh = 0.5 * min(thickness * 0.62, 0.14)
        if otype in ("window", "door"):
            sill_h = ft if oz0 > 0.01 else 0.020
            prev_is_glaze = False
            if i > 0:
                prev_u_mid = 0.5 * (u_cuts[i - 1] + u_cuts[i])
                prev_m = [pop for pop in ops_sorted if pop["u0"] <= prev_u_mid <= pop["u1"]]
                prev_is_glaze = bool(
                    prev_m and prev_m[0].get("type", "window") in ("window", "door")
                    and abs(prev_m[0]["z1"] - op["z1"]) < 0.02
                )
            append_local_box(bm_frame, ua, ub, -fh, fh, z_base + oz1 - ft, z_base + oz1)
            append_local_box(bm_frame, ua, ub, -fh, fh, z_base + oz0, z_base + oz0 + sill_h)
            if not prev_is_glaze:
                append_local_box(bm_frame, ua, ua + ft, -fh, fh, z_base + oz0 + sill_h, z_base + oz1 - ft)
            append_local_box(bm_frame, ub - ft, ub, -fh, fh, z_base + oz0 + sill_h, z_base + oz1 - ft)
            mullions = op.get("mullions", max(1, int((ub - ua) / 1.4)))
            for m in range(1, mullions):
                mu = ua + (ub - ua) * (m / mullions)
                append_local_box(bm_frame, mu - 0.022, mu + 0.022, -fh * 0.72, fh * 0.72, z_base + oz0 + sill_h, z_base + oz1 - ft)
            if not op.get("leave_open", False):
                glass_u0 = ua if prev_is_glaze else ua + ft - 0.004
                append_local_box(bm_glass, glass_u0, ub - ft + 0.004, -0.010, 0.010, z_base + oz0 + sill_h - 0.004, z_base + oz1 - ft + 0.004)
        elif otype == "open":
            pad = half_t + 0.008
            append_local_box(bm_frame, ua, ub, -pad, pad, z_base + oz1 - 0.045, z_base + oz1)
            append_local_box(bm_frame, ua, ua + 0.045, -pad, pad, z_base + oz0, z_base + oz1 - 0.045)
            append_local_box(bm_frame, ub - 0.045, ub, -pad, pad, z_base + oz0, z_base + oz1 - 0.045)

    created = []
    world_m = Matrix.Translation((p0[0], p0[1], 0.0)) @ Matrix.Rotation(angle, 4, "Z")
    for suffix, bm, mat in (("Wall", bm_wall, wall_mat), ("Frame", bm_frame, frame_mat), ("Glass", bm_glass, glass_mat)):
        if len(bm.verts) > 0:
            bmesh.ops.transform(bm, matrix=world_m, verts=bm.verts)
            created.append(create_mesh_obj(f"{name}_{suffix}", bm, mat=mat, collection=collection, smooth=False, uv_scale=uv_scale))
        else:
            bm.free()
    return created


def add_walkable_collider_box(name: str, center: tuple, size: tuple, mat, rot_euler=(0.0, 0.0, 0.0)) -> bpy.types.Object:
    """Create an invisible walkable collider box registered in Colliders_Walkable."""
    obj = add_box(name, center, size, mat=mat, collection=COLLECTIONS["collidersWalkable"])
    obj.rotation_euler = rot_euler
    obj["collider_only"] = True
    return obj


def add_walkable_collider_bounds(name: str, x0: float, x1: float, y0: float, y1: float, z0: float, z1: float, mat) -> bpy.types.Object:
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
