"""Blender, em lote. Executar apenas sobre um arquivo novo de fábrica."""
from pathlib import Path
import bpy, math
from mathutils import Vector
out=Path(__file__).resolve().parent/'assets'
out.mkdir(exist_ok=True)
def clear():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
def color(name,rgb):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*rgb,1)
    m.roughness=.34
    node=m.node_tree.nodes.get("Principled BSDF")
    node.inputs['Base Color'].default_value=(*rgb,1)
    node.inputs['Roughness'].default_value=.34
    return m
blue=color("Marinho",(.025,.32,.92))
mint=color("Turquesa",(.02,.84,.62))
light=color("Marfim",(.82,.9,1))
coral=color("Coral",(.94,.07,.13))
gold=color("Âmbar",(1,.52,.035))
def atom(p,r,c):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=14,location=p,radius=r)
    bpy.context.object.data.materials.append(c)
    bpy.ops.object.shade_smooth()
def link(a,b,c,r=.05):
    a=Vector(a);b=Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(vertices=14,radius=r,depth=(b-a).length,location=(a+b)/2)
    obj=bpy.context.object
    obj.rotation_euler=(b-a).to_track_quat("Z","Y").to_euler()
    obj.data.materials.append(c)
def save(name):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.join()
    bpy.ops.export_scene.gltf(filepath=str(out/(name+'.glb')), export_format="GLB",export_animations=False)
clear()
for side in (-1,1):
    p=(side*math.sin(math.radians(52.25)),0,-math.cos(math.radians(52.25)))
    link((0,0,0),p,light,.105)
    atom(p,.305,light)
atom((0,0,0),.535,coral)
save("water")
clear()
# Esquema de uma dupla hélice, sem escala atômica.
prev=None
for i in range(17):
    t=i*2*math.pi/10.5
    a,b=[(s*.77*math.cos(t),s*.77*math.sin(t),.29*(i-8)) for s in (-1,1)]
    for j,p in enumerate((a,b)):
        mat=(mint,blue)[j]
        atom(p,.112,mat)
        if prev:link(prev[j],p,mat,.08)
        link(p,(0,0,p[2]),(gold,coral,light,mint)[(i+2*j)%4],.058)
    prev=(a,b)
save("helix")
