"""Generate a premium, detailed Staunton-inspired chess set and arena with Blender."""
import argparse
import math
import os
import sys
import bpy
from mathutils import Vector


def arguments():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default="blender-output/starter-board.glb")
    parser.add_argument("--blend-output", default="blender-output/starter-board.blend")
    parser.add_argument("--pieces-output", default="blender-output/chess-pieces.glb")
    return parser.parse_args(argv)


def material(name, color, metallic=0.0, roughness=0.4):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def smooth(obj):
    if obj.type == "MESH":
        for face in obj.data.polygons:
            face.use_smooth = True
    return obj


def bevel(obj, width=0.018, segments=3):
    mod = obj.modifiers.new("Precision edge radii", "BEVEL")
    mod.width = width
    mod.segments = segments
    obj.modifiers.new("Weighted corner normals", "WEIGHTED_NORMAL")
    return obj


def lathe(name, profile, mat, segments=96):
    verts, faces = [], []
    for radius, height in profile:
        for i in range(segments):
            angle = math.tau * i / segments
            verts.append((radius * math.cos(angle), radius * math.sin(angle), height))
    for ring in range(len(profile) - 1):
        for i in range(segments):
            a = ring * segments + i
            b = ring * segments + (i + 1) % segments
            c = (ring + 1) * segments + (i + 1) % segments
            d = (ring + 1) * segments + i
            faces.append((a, b, c, d))
    faces.append(tuple(range(segments - 1, -1, -1)))
    end = (len(profile) - 1) * segments
    faces.append(tuple(end + i for i in range(segments)))
    mesh = bpy.data.meshes.new(name + " | precision lathe")
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    smooth(obj)
    bevel(obj, 0.008, 2)
    return obj


def torus(name, major, minor, z, mat, major_segments=72, minor_segments=16):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=major_segments, minor_segments=minor_segments,
        location=(0, 0, z), major_radius=major, minor_radius=minor
    )
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    smooth(obj)
    return obj


def sphere(name, location, scale, mat, segments=40, rings=24):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=segments, ring_count=rings, location=location
    )
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    smooth(obj)
    return obj


def cube(name, location, dimensions, mat, edge=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if edge:
        bevel(obj, edge, 3)
    return obj


def cone(name, location, radius_bottom, radius_top, depth, mat, vertices=64):
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices, radius1=radius_bottom, radius2=radius_top,
        depth=depth, location=location
    )
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(mat)
    bevel(obj, 0.012, 3)
    smooth(obj)
    return obj


def horse_silhouette(name, mat, accent):
    # A recognizable, extruded horse-head profile rather than a primitive sphere.
    outline = [
        (-0.22, 0.20), (-0.30, 0.38), (-0.27, 0.66), (-0.36, 0.91),
        (-0.18, 0.84), (-0.07, 0.98), (0.02, 0.82), (0.20, 0.76),
        (0.29, 0.62), (0.25, 0.48), (0.43, 0.38), (0.39, 0.29),
        (0.19, 0.30), (0.10, 0.18), (-0.08, 0.15)
    ]
    depth = 0.15
    verts = [(x, y, z) for y in (-depth, depth) for x, z in outline]
    n = len(outline)
    faces = [tuple(range(n - 1, -1, -1)), tuple(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    mesh = bpy.data.meshes.new(name + " sculpted silhouette")
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bevel(obj, 0.035, 4)
    # Eye and bridle details are separate inlaid pieces, joined into the final asset.
    eye = sphere("Knight | polished eye", (0.12, -0.166, 0.68), (0.035, 0.018, 0.035), accent, 24, 16)
    cheek = cube("Knight | cheek guard", (0.12, -0.17, 0.43), (0.24, 0.025, 0.035), accent, 0.012)
    return [obj, eye, cheek]


def create_piece(kind, color, body, trim, jewel):
    parts = []
    # Each silhouette has a broad, stepped tournament base with machined trim.
    base = [
        (0.00, 0.018), (0.30, 0.018), (0.355, 0.035), (0.37, 0.075),
        (0.35, 0.105), (0.31, 0.125), (0.30, 0.16), (0.265, 0.185),
        (0.235, 0.205)
    ]
    parts.append(lathe("Turned pedestal", base, body))
    parts.append(torus("Base | lower inlay", 0.348, 0.014, 0.055, trim))
    parts.append(torus("Base | upper inlay", 0.292, 0.012, 0.145, trim))

    if kind == "pawn":
        parts.append(lathe("Pawn | tapered stem", [
            (0.22,0.19),(0.205,0.23),(0.15,0.29),(0.115,0.38),
            (0.105,0.51),(0.13,0.57),(0.18,0.60)
        ], body))
        parts.append(torus("Pawn | collar", 0.17, 0.018, 0.59, trim))
        parts.append(lathe("Pawn | neck", [(0.12,0.57),(0.13,0.62),(0.105,0.68)], body))
        parts.append(sphere("Pawn | spherical crown", (0,0,0.79), (0.155,0.155,0.155), body))
        parts.append(torus("Pawn | crown fillet", 0.12, 0.012, 0.68, trim))

    elif kind == "rook":
        parts.append(lathe("Rook | tower shaft", [
            (0.22,0.18),(0.23,0.23),(0.18,0.29),(0.18,0.68),
            (0.23,0.72),(0.27,0.76),(0.27,0.84),(0.22,0.88)
        ], body))
        parts.append(torus("Rook | capital ring", 0.255, 0.018, 0.78, trim))
        parts.append(lathe("Rook | crown", [(0.22,0.84),(0.29,0.88),(0.29,0.96),(0.25,0.99)], body))
        for i in range(8):
            a = math.tau * i / 8
            block = cube("Rook | merlon", (0.205*math.cos(a),0.205*math.sin(a),1.035),
                         (0.13,0.13,0.16), body, 0.018)
            block.rotation_euler[2] = a
            parts.append(block)

    elif kind == "knight":
        parts.append(lathe("Knight | neck and breast", [
            (0.22,0.18),(0.24,0.24),(0.18,0.34),(0.16,0.48),
            (0.19,0.58),(0.22,0.64)
        ], body))
        parts.extend(horse_silhouette("Knight | sculpted horse head", body, jewel))

    elif kind == "bishop":
        parts.append(lathe("Bishop | mitre stem", [
            (0.22,0.18),(0.23,0.24),(0.16,0.32),(0.13,0.48),
            (0.15,0.59),(0.20,0.65),(0.18,0.72)
        ], body))
        parts.append(lathe("Bishop | mitre", [
            (0.16,0.66),(0.20,0.72),(0.18,0.82),(0.12,0.94),
            (0.055,1.04),(0.0,1.10)
        ], body))
        parts.append(torus("Bishop | mitre band", 0.18, 0.018, 0.75, trim))
        # A narrow diagonal inlay makes the bishop's mitre unmistakable.
        slash = cube("Bishop | diagonal inlay", (0,-0.174,0.88), (0.035,0.025,0.22), jewel, 0.01)
        slash.rotation_euler[1] = -0.42
        parts.append(slash)
        parts.append(sphere("Bishop | finial", (0,0,1.08), (0.055,0.055,0.07), trim))

    elif kind == "queen":
        parts.append(lathe("Queen | royal waist", [
            (0.22,0.18),(0.23,0.24),(0.16,0.34),(0.13,0.49),
            (0.16,0.62),(0.22,0.70),(0.24,0.75)
        ], body))
        parts.append(torus("Queen | collar", 0.22, 0.02, 0.71, trim))
        parts.append(lathe("Queen | crown bowl", [
            (0.18,0.73),(0.24,0.78),(0.27,0.84),(0.24,0.90),
            (0.18,0.92)
        ], body))
        for i in range(8):
            a = math.tau * i / 8
            parts.append(sphere("Queen | crown pearl",
                (0.235*math.cos(a),0.235*math.sin(a),0.99),
                (0.055,0.055,0.085), trim, 24, 16))
        parts.append(sphere("Queen | central sapphire", (0,0,0.93), (0.085,0.085,0.10), jewel))

    elif kind == "king":
        parts.append(lathe("King | royal shaft", [
            (0.22,0.18),(0.23,0.24),(0.16,0.34),(0.13,0.52),
            (0.16,0.66),(0.22,0.74),(0.24,0.79)
        ], body))
        parts.append(torus("King | collar", 0.22, 0.022, 0.76, trim))
        parts.append(lathe("King | crown", [
            (0.17,0.78),(0.22,0.84),(0.18,0.91),(0.12,0.98),
            (0.075,1.04)
        ], body))
        parts.append(sphere("King | orb", (0,0,1.07), (0.095,0.095,0.095), jewel))
        parts.append(cube("King | cross stem", (0,0,1.25), (0.075,0.075,0.30), trim, 0.018))
        parts.append(cube("King | cross arms", (0,0,1.28), (0.25,0.075,0.075), trim, 0.018))

    bpy.ops.object.select_all(action="DESELECT")
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    final = bpy.context.object
    final.name = f"Piece_{color}_{kind}"
    final.data.name = final.name + "_mesh"
    final.location = (0,0,0)
    return final


def export_chess_pieces(path, materials):
    body_white, body_black, trim_white, trim_black, jewel_white, jewel_black = materials
    pieces = []
    for kind in ("pawn","rook","knight","bishop","queen","king"):
        pieces.append(create_piece(kind, "white", body_white, trim_white, jewel_white))
        pieces.append(create_piece(kind, "black", body_black, trim_black, jewel_black))
    bpy.ops.object.select_all(action="DESELECT")
    for obj in pieces:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    result = bpy.ops.export_scene.gltf(filepath=os.path.abspath(path), export_format="GLB", use_selection=True)
    if "FINISHED" not in result or not os.path.isfile(path) or os.path.getsize(path) == 0:
        raise RuntimeError("Premium chess piece GLB export failed")
    bpy.ops.object.select_all(action="DESELECT")
    for obj in pieces:
        obj.select_set(True)
    bpy.ops.object.delete(use_global=False)


def main():
    args = arguments()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    white = material("Porcelain titanium | pearl", (0.72,0.82,0.94), 0.72, 0.22)
    black = material("Obsidian | deep blue", (0.018,0.035,0.065), 0.82, 0.19)
    white_trim = material("Palladium | bright machined trim", (0.42,0.68,0.88), 0.9, 0.18)
    black_trim = material("Blue steel | machined trim", (0.10,0.25,0.42), 0.92, 0.2)
    white_jewel = material("Ice crystal | inlay", (0.18,0.62,0.95), 0.58, 0.16)
    black_jewel = material("Sapphire | inlay", (0.025,0.16,0.38), 0.72, 0.16)
    frame = material("Midnight alloy | arena", (0.025,0.045,0.075), 0.72, 0.25)

    export_chess_pieces(args.pieces_output,
        (white, black, white_trim, black_trim, white_jewel, black_jewel))

    cube("Arena foundation", (0,0,-0.18), (8.55,8.55,0.3), frame, 0.08)
    for rank in range(8):
        for file in range(8):
            tile_mat = white if (rank+file) % 2 == 0 else black
            cube(f"Square_{file}_{rank}", (file-3.5,rank-3.5,0),
                 (0.99,0.99,0.12), tile_mat, 0.025)

    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
    blend_path = os.path.abspath(args.blend_output)
    glb_path = os.path.abspath(args.output)
    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    os.makedirs(os.path.dirname(glb_path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    result = bpy.ops.export_scene.gltf(filepath=glb_path, export_format="GLB", use_selection=True)
    if "FINISHED" not in result or not os.path.isfile(glb_path) or os.path.getsize(glb_path) == 0:
        raise RuntimeError("Arena GLB export failed")
    print(f"Saved editable Blender scene: {blend_path}")
    print(f"Exported arena: {glb_path}")


if __name__ == "__main__":
    main()
