"""Generate a clean 8x8 chessboard GLB using Blender in background mode.

Run:
  blender --background --python blender/generate_starter_board.py -- --output blender-output/starter-board.glb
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


def main():
    args = arguments()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    dark = material("Obsidian blue", (0.055, 0.09, 0.15), 0.18, 0.38)
    light = material("Frosted silver", (0.62, 0.72, 0.84), 0.12, 0.42)
    frame = material("Midnight alloy", (0.025, 0.045, 0.075), 0.72, 0.28)

    cube("Arena foundation", (0, 0, -0.18), (8.55, 8.55, 0.3), frame, 0.08)
    for rank in range(8):
        for file in range(8):
            tile_mat = light if (rank + file) % 2 == 0 else dark
            cube(f"Square_{file}_{rank}", (file - 3.5, rank - 3.5, 0), (0.99, 0.99, 0.12), tile_mat, 0.025)

    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(args.output), export_format="GLB", use_selection=True)
    print(f"Exported starter board: {args.output}")


if __name__ == "__main__":
    main()
