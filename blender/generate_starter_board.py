"""Generate a clean 8x8 chessboard project and GLB using Blender background mode.

Run:
  blender --background --python blender/generate_starter_board.py -- \
    --output blender-output/starter-board.glb \
    --blend-output blender-output/starter-board.blend
"""
import argparse
import os
import sys
import bpy


def arguments():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default="blender-output/starter-board.glb")
    parser.add_argument("--blend-output", default="blender-output/starter-board.blend")
    parser.add_argument("--pieces-output", default="blender-output/chess-pieces.glb")
    return parser.parse_args(argv)


def material(name, color, metallic=0.0, roughness=0.65):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def cube(name, location, scale, mat, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("Soft precision edges", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        obj.modifiers.new("Weighted corner normals", "WEIGHTED_NORMAL")
    return obj



def lathe_piece(name, profile, mat, segments=32):
    vertices = []
    faces = []
    for radius, height in profile:
        for index in range(segments):
            angle = (2.0 * 3.141592653589793 * index) / segments
            vertices.append((radius * __import__("math").cos(angle), radius * __import__("math").sin(angle), height))
    for ring in range(len(profile) - 1):
        for index in range(segments):
            a = ring * segments + index
            b = ring * segments + (index + 1) % segments
            c = (ring + 1) * segments + (index + 1) % segments
            d = (ring + 1) * segments + index
            faces.append((a, b, c, d))
    faces.append(tuple(range(segments - 1, -1, -1)))
    start = (len(profile) - 1) * segments
    faces.append(tuple(start + index for index in range(segments)))
    mesh = bpy.data.meshes.new(name + " precision mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(mat)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    bevel = obj.modifiers.new("Micro edge highlights", "BEVEL")
    bevel.width = 0.012
    bevel.segments = 2
    obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    return obj


def create_chess_piece(kind, color, mat):
    profiles = {
        "pawn": [(0.22,0.02),(0.31,0.04),(0.34,0.09),(0.29,0.14),(0.20,0.19),(0.14,0.27),(0.13,0.49),(0.19,0.55),(0.22,0.60),(0.18,0.66),(0.10,0.70),(0.0,0.70)],
        "rook": [(0.24,0.02),(0.34,0.05),(0.36,0.12),(0.29,0.17),(0.23,0.24),(0.22,0.66),(0.29,0.72),(0.34,0.78),(0.34,0.88),(0.0,0.88)],
        "knight": [(0.23,0.02),(0.34,0.06),(0.35,0.13),(0.28,0.18),(0.21,0.25),(0.20,0.46),(0.25,0.52),(0.0,0.52)],
        "bishop": [(0.23,0.02),(0.34,0.06),(0.35,0.13),(0.27,0.18),(0.18,0.27),(0.14,0.40),(0.17,0.50),(0.22,0.59),(0.17,0.70),(0.10,0.82),(0.0,0.94)],
        "queen": [(0.23,0.02),(0.35,0.06),(0.36,0.13),(0.28,0.18),(0.18,0.28),(0.15,0.44),(0.20,0.54),(0.26,0.61),(0.20,0.70),(0.27,0.77),(0.0,0.80)],
        "king": [(0.23,0.02),(0.35,0.06),(0.36,0.13),(0.28,0.18),(0.18,0.28),(0.15,0.46),(0.21,0.56),(0.27,0.63),(0.19,0.72),(0.13,0.80),(0.0,0.84)],
    }
    parts = [lathe_piece("piece-body", profiles[kind], mat)]
    if kind == "pawn":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.17, location=(0,0,0.82))
        head = bpy.context.object
        head.name = "pawn-orb"
        head.data.materials.append(mat)
        parts.append(head)
    elif kind == "rook":
        for x in (-0.19, 0.0, 0.19):
            for y in (-0.19, 0.0, 0.19):
                if abs(x) + abs(y) > 0.2:
                    bpy.ops.mesh.primitive_cube_add(size=1, location=(x,y,0.94))
                    block = bpy.context.object
                    block.dimensions = (0.13,0.13,0.17)
                    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
                    block.data.materials.append(mat)
                    parts.append(block)
    elif kind == "knight":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, location=(0,0,0.68))
        head = bpy.context.object
        head.name = "knight-head"
        head.scale = (0.20,0.16,0.34)
        head.rotation_euler[1] = -0.22
        head.data.materials.append(mat)
        parts.append(head)
        bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=0.12, radius2=0.035, depth=0.24, location=(0.02,-0.13,0.78))
        muzzle = bpy.context.object
        muzzle.name = "knight-muzzle"
        muzzle.rotation_euler[0] = 1.1
        muzzle.data.materials.append(mat)
        parts.append(muzzle)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, location=(0.03,0.02,1.02))
        ear = bpy.context.object
        ear.name = "knight-ear"
        ear.scale = (0.07,0.08,0.19)
        ear.data.materials.append(mat)
        parts.append(ear)
    elif kind == "bishop":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, location=(0,0,0.83))
        orb = bpy.context.object
        orb.name = "bishop-finial"
        orb.scale = (0.09,0.09,0.13)
        orb.data.materials.append(mat)
        parts.append(orb)
    elif kind == "queen":
        for index in range(7):
            angle = 2.0 * 3.141592653589793 * index / 7
            bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=0.065, location=(0.22*__import__("math").cos(angle),0.22*__import__("math").sin(angle),0.86))
            jewel = bpy.context.object
            jewel.name = "queen-crown-jewel"
            jewel.data.materials.append(mat)
            parts.append(jewel)
    elif kind == "king":
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0,0,1.01))
        cross_v = bpy.context.object
        cross_v.name = "king-cross-vertical"
        cross_v.dimensions = (0.09,0.09,0.34)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        cross_v.data.materials.append(mat)
        parts.append(cross_v)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0,0,1.04))
        cross_h = bpy.context.object
        cross_h.name = "king-cross-horizontal"
        cross_h.dimensions = (0.27,0.09,0.09)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        cross_h.data.materials.append(mat)
        parts.append(cross_h)

    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = f"Piece_{color}_{kind}"
    obj.data.name = obj.name + "_mesh"
    obj.location = (0,0,0)
    return obj


def export_chess_pieces(path, white, black):
    bpy.ops.object.select_all(action="DESELECT")
    pieces = []
    kinds = ("pawn", "rook", "knight", "bishop", "queen", "king")
    for kind in kinds:
        pieces.append(create_chess_piece(kind, "white", white))
        pieces.append(create_chess_piece(kind, "black", black))
    bpy.ops.object.select_all(action="DESELECT")
    for piece in pieces:
        piece.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    result = bpy.ops.export_scene.gltf(filepath=os.path.abspath(path), export_format="GLB", use_selection=True)
    if "FINISHED" not in result or not os.path.isfile(path) or os.path.getsize(path) == 0:
        raise RuntimeError("Chess piece GLB export failed")
    bpy.ops.object.select_all(action="DESELECT")
    for piece in pieces:
        piece.select_set(True)
    bpy.ops.object.delete(use_global=False)


def main():
    args = arguments()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    dark = material("Obsidian blue", (0.055, 0.09, 0.15), 0.18, 0.38)
    light = material("Frosted silver", (0.62, 0.72, 0.84), 0.12, 0.42)
    frame = material("Midnight alloy", (0.025, 0.045, 0.075), 0.72, 0.28)
    export_chess_pieces(args.pieces_output, light, dark)

    cube("Arena foundation", (0, 0, -0.18), (8.55, 8.55, 0.3), frame, 0.08)
    for rank in range(8):
        for file in range(8):
            tile_mat = light if (rank + file) % 2 == 0 else dark
            cube(f"Square_{file}_{rank}", (file - 3.5, rank - 3.5, 0), (0.99, 0.99, 0.12), tile_mat, 0.025)

    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]

    blend_path = os.path.abspath(args.blend_output)
    glb_path = os.path.abspath(args.output)
    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    os.makedirs(os.path.dirname(glb_path), exist_ok=True)

    # Save the editable native Blender project before exporting the web asset.
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    export_result = bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        use_selection=True,
    )
    if "FINISHED" not in export_result:
        raise RuntimeError(f"GLB export did not finish: {export_result}")
    if not os.path.isfile(glb_path) or os.path.getsize(glb_path) == 0:
        raise RuntimeError(f"GLB export did not create a valid file: {glb_path}")

    print(f"Saved Blender project: {blend_path}")
    print(f"Exported starter board: {glb_path}")


if __name__ == "__main__":
    main()
