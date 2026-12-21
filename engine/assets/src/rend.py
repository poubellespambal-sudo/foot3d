import bpy, numpy as np, math


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.samples = 24
    s.cycles.use_denoising = False
    s.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("w")
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.8, 0.9, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    l = bpy.data.lights.new("k", "SUN")
    l.energy = 3
    l.angle = 0.1
    o = bpy.data.objects.new("k", l)
    o.rotation_euler = (0.9, 0.1, 0.7)
    s.collection.objects.link(o)


def mesh(name, v, f, uv=None, fuv=None, color=(0.8, 0.8, 0.8), tex=None, alpha=False, smooth=True):
    """v in y-up metres -> Blender z-up."""
    m = bpy.data.meshes.new(name)
    m.from_pydata([(a[0], -a[2], a[1]) for a in v], [], [list(map(int, q)) for q in f])
    m.update()
    if uv is not None:
        l = m.uv_layers.new()
        flat = np.array([uv[i] for q in fuv for i in q], np.float32)
        l.data.foreach_set("uv", flat.ravel())
    if smooth:
        m.polygons.foreach_set("use_smooth", [True] * len(m.polygons))
    mt = bpy.data.materials.new(name)
    mt.use_nodes = True
    bs = mt.node_tree.nodes["Principled BSDF"]
    bs.inputs["Base Color"].default_value = (*color, 1)
    bs.inputs["Roughness"].default_value = 0.6
    if tex:
        t = mt.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(tex)
        mt.node_tree.links.new(t.outputs[0], bs.inputs["Base Color"])
        if alpha:
            mt.node_tree.links.new(t.outputs[1], bs.inputs["Alpha"])
    m.materials.append(mt)
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    return o


def shot(path, target, dist, az=0, el=0, res=(500, 700), fov=30):
    s = bpy.context.scene
    c = bpy.data.objects.get("cam")
    if not c:
        c = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        s.collection.objects.link(c)
        s.camera = c
    c.data.angle = math.radians(fov)
    tx, ty, tz = target
    a = math.radians(az)
    e = math.radians(el)
    c.location = (
        tx + dist * math.sin(a) * math.cos(e),
        -tz - dist * math.cos(a) * math.cos(e),
        ty + dist * math.sin(e),
    )
    c.rotation_euler = (math.pi / 2 - e, 0, a)
    s.render.resolution_x, s.render.resolution_y = res
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)


def sheet(paths, out):
    from PIL import Image

    ims = [Image.open(p).convert("RGB") for p in paths]
    W = Image.new("RGB", (sum(i.width for i in ims), max(i.height for i in ims)))
    x = 0
    for i in ims:
        W.paste(i, (x, 0))
        x += i.width
    W.save(out)
