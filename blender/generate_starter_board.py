"""Build a polished starter chess arena, editable .blend, GLB asset and PNG preview.

Run:
  blender --background --python blender/generate_starter_board.py -- \
    --output blender-output/starter-board.glb \
    --blend-output blender-output/starter-board.blend \
    --render-output blender-output/starter-board-preview.png
"""
import argparse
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
    parser.add_argument("--render-output", default="blender-output/starter-board-preview.png")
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
        mod.segments = 4
        obj.modifiers.new("Weighted corner normals", "WEIGHTED_NORMAL")
    return obj


def aim_at(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()


def add_area_light(name, location, energy, size, color, target=(0, 0, 0)):
    data = bpy.data.lights.new(name, type="AREA")
    data.energy = energy
    data.shape = "DISK"
    data.size = size
    data.color = color
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    aim_at(obj, target)
    return obj


def main():
    args = arguments()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    dark = material("Obsidian blue", (0.025, 0.055, 0.105), 0.28, 0.3)
    light = material("Frosted silver", (0.58, 0.69, 0.82), 0.16, 0.34)
    frame = material("Midnight alloy", (0.018, 0.032, 0.06), 0.78, 0.22)
    floor_mat = material("Studio graphite", (0.012, 0.019, 0.032), 0.12, 0.48)

    board_objects = []
    board_objects.append(cube("Arena foundation", (0, 0, -0.2), (8.7, 8.7, 0.34), frame, 0.09))
    for rank in range(8):
        for file in range(8):
            tile_mat = light if (rank + file) % 2 == 0 else dark
            board_objects.append(
                cube("Square_%s_%s" % (file, rank), (file - 3.5, rank - 3.5, 0.015),
                     (0.99, 0.99, 0.12), tile_mat, 0.028)
            )

    # Export only the playable board geometry; studio objects stay in the .blend.
    bpy.ops.object.select_all(action="DESELECT")
    for obj in board_objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = board_objects[0]

    blend_path = os.path.abspath(args.blend_output)
    glb_path = os.path.abspath(args.output)
    render_path = os.path.abspath(args.render_output)
    for path in (blend_path, glb_path, render_path):
        os.makedirs(os.path.dirname(path), exist_ok=True)

    bpy.ops.export_scene.gltf(filepath=glb_path, export_format="GLB", use_selection=True)

    # Studio floor, camera and soft multi-light setup for a review render.
    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -0.39))
    floor = bpy.context.object
    floor.name = "Studio floor"
    floor.data.materials.append(floor_mat)

    camera_data = bpy.data.cameras.new("Arena hero camera")
    camera = bpy.data.objects.new("Arena hero camera", camera_data)
    bpy.context.collection.objects.link(camera)
    camera.location = (10.5, -12.5, 12.8)
    aim_at(camera, (0, 0, 0))
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = 13.2
    bpy.context.scene.camera = camera

    add_area_light("Key softbox", (1.5, -5.5, 10), 1500, 7.0, (0.78, 0.87, 1.0))
    add_area_light("Cool rim", (5.5, 4.5, 7), 1100, 6.0, (0.42, 0.62, 1.0))
    add_area_light("Silver fill", (-6, 1, 5), 850, 5.0, (0.78, 0.86, 1.0))

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 1200
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = render_path
    scene.render.film_transparent = False
    scene.world.color = (0.025, 0.035, 0.055)
    try:
        scene.view_settings.view_transform = "AgX"
    except Exception:
        pass

    # Keep the editable scene selected cleanly when opened.
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = None
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.render.render(write_still=True)

    print("Saved Blender project: " + blend_path)
    print("Exported board asset: " + glb_path)
    print("Rendered preview: " + render_path)


if __name__ == "__main__":
    main()
