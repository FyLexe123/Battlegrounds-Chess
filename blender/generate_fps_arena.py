import bpy, math, os, sys
from mathutils import Vector

# Battlegrounds Chess - stylized fantasy FPS arena generator
args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default):
    return args[args.index(name)+1] if name in args else default
out_glb = arg("--output", "blender-output/fps-arena.glb")
out_blend = arg("--blend-output", "blender-output/fps-arena.blend")
os.makedirs(os.path.dirname(out_glb), exist_ok=True)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
for datablocks in (bpy.data.materials,):
    pass

def mat(name, color, metallic=0.0, rough=0.5, emission=None):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get("Principled BSDF"); p.inputs["Base Color"].default_value=(*color,1)
    p.inputs["Metallic"].default_value=metallic; p.inputs["Roughness"].default_value=rough
    if emission:
        p.inputs["Emission Color"].default_value=(*color,1); p.inputs["Emission Strength"].default_value=emission
    return m
stone=mat("Arena | pale carved limestone",(0.53,0.61,0.69),0.18,0.72)
floor=mat("Arena | cool slate",(0.12,0.18,0.25),0.28,0.48)
gold=mat("Arena | brushed warm metal",(0.72,0.43,0.16),0.72,0.28)
blue=mat("Arena | arcane cyan",(0.06,0.48,0.78),0.35,0.25,3.0)
violet=mat("Arena | arcane violet",(0.34,0.12,0.68),0.35,0.25,2.0)
dark=mat("Arena | shadow insets",(0.035,0.055,0.085),0.25,0.55)

def cube(name, loc, scale, material, bevel=0.12):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o=bpy.context.object; o.name=name
    o.dimensions=scale; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material: o.data.materials.append(material)
    if bevel:
        mod=o.modifiers.new("Soft machined edges","BEVEL"); mod.width=bevel; mod.segments=3
        o.modifiers.new("Weighted corner normals","WEIGHTED_NORMAL")
    return o
def cyl(name, loc, radius, depth, material, vertices=48):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc)
    o=bpy.context.object; o.name=name
    if material:o.data.materials.append(material)
    mod=o.modifiers.new("Edge highlights","BEVEL"); mod.width=.06; mod.segments=3
    o.modifiers.new("Weighted normals","WEIGHTED_NORMAL")
    return o

# Octagonal arena foundation and central dueling platform
cyl("Arena foundation | octagonal", (0,0,-.35), 15.5,.7,floor,8)
cyl("Arena dais | outer ring",(0,0,.08),10.6,.35,gold,8)
cyl("Arena dais | playable surface",(0,0,.28),9.9,.28,stone,8)
cyl("Arena center | inlaid disk",(0,0,.44),3.0,.06,dark,64)
cyl("Arena center | glowing sigil",(0,0,.49),2.35,.035,blue,64)
# Radial floor panels
for i in range(8):
    a=math.tau*i/8
    o=cube("Floor radial inlay %02d"%i,(6.2*math.cos(a),6.2*math.sin(a),.46),(5.1,.055,.035),gold,.025)
    o.rotation_euler[2]=a
# Perimeter walls, buttresses, and decorative arches
for i in range(8):
    a=math.tau*i/8
    x,y=13.0*math.cos(a),13.0*math.sin(a)
    pillar=cube("Outer bastion %02d"%i,(x,y,3.1),(1.5,1.5,6.2),stone,.18); pillar.rotation_euler[2]=a
    cap=cube("Bastion crown %02d"%i,(x,y,6.35),(2.0,2.0,.38),gold,.09); cap.rotation_euler[2]=a
    glow=cube("Bastion light %02d"%i,(x,y,4.5),(.16,.16,1.7),blue,.04); glow.rotation_euler[2]=a
# Low perimeter barrier leaves clear sightlines into the arena
for i in range(8):
    a=math.tau*(i+.5)/8
    x,y=13.0*math.cos(a),13.0*math.sin(a)
    wall=cube("Perimeter parapet %02d"%i,(x,y,1.05),(9.6,.55,2.1),stone,.14); wall.rotation_euler[2]=a
# Floating fantasy energy pylons - decorative, not weapons
for i in range(4):
    a=math.tau*(i+.5)/4
    x,y=10.7*math.cos(a),10.7*math.sin(a)
    cyl("Arcane pylon base %02d"%i,(x,y,.75),.85,.35,gold)
    cyl("Arcane pylon core %02d"%i,(x,y,2.2),.28,2.6,blue,32)
    cyl("Arcane pylon crown %02d"%i,(x,y,3.65),.62,.25,violet,32)
# Entry gates on opposite sides
for side in (-1,1):
    y=side*13.0
    cube("Gate frame left",( -2.1,y,2.8),(.55,.85,5.6),gold,.08)
    cube("Gate frame right",( 2.1,y,2.8),(.55,.85,5.6),gold,.08)
    cube("Gate lintel",(0,y,5.55),(4.7,.9,.55),gold,.08)
    cube("Gate portal",(0,y+(-.15 if side<0 else .15),2.8),(3.25,.12,4.5),blue,.06)
# World and lighting
world=bpy.context.scene.world or bpy.data.worlds.new("Arena atmosphere")
bpy.context.scene.world=world; world.use_nodes=True
world.node_tree.nodes["Background"].inputs[0].default_value=(0.035,0.055,0.09,1)
world.node_tree.nodes["Background"].inputs[1].default_value=.45
def area(name, loc, power, color, size):
    bpy.ops.object.light_add(type="AREA", location=loc); l=bpy.context.object; l.name=name
    l.data.energy=power; l.data.color=color; l.data.shape="DISK"; l.data.size=size
    l.rotation_euler=(Vector((0,0,0))-l.location).to_track_quat("-Z","Y").to_euler()
area("Arena key | soft daylight",(2,-7,18),4200,(.72,.84,1.0),12)
area("Arena fill | warm bounce",(-12,3,10),2600,(1.0,.62,.34),10)
area("Arena rim | cool",(10,9,12),3000,(.22,.55,1.0),8)
# Camera for a useful Blender preview; GLB includes it only as scene context
bpy.ops.object.camera_add(location=(23,-28,23)); cam=bpy.context.object; cam.name="Arena preview camera"
cam.rotation_euler=(Vector((0,0,1.5))-cam.location).to_track_quat("-Z","Y").to_euler()
cam.data.lens=42; bpy.context.scene.camera=cam
# Render setup and export selected scene as glTF binary
scene=bpy.context.scene; scene.render.engine="BLENDER_EEVEE_NEXT"
scene.render.resolution_x=1440; scene.render.resolution_y=900; scene.render.resolution_percentage=100
scene.render.image_settings.file_format="PNG"
bpy.ops.wm.save_as_mainfile(filepath=out_blend)
bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB", export_apply=True)
print("FPS ARENA GENERATED:",out_glb)
