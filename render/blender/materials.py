"""How each surface reacts to light. Blender describes a material as a graph of nodes."""
import bpy

# Average colour of the two skin photographs; the player's own colour is relative to it.
SKIN_PHOTO = {False: (.62, .345, .222), True: (.0978, .042, .021)}


def image(path, colour=True):
    i = bpy.data.images.load(path, check_existing=True)
    i.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return i


class Material:
    """Shorthand to build a node graph. Values can be numbers, colours or node outputs."""

    def __init__(self, name):
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.tree.nodes.clear()
        self.output = self.node("OutputMaterial")

    def node(self, kind, inputs=None, **properties):
        n = self.tree.nodes.new("ShaderNode" + kind)
        for key, value in properties.items():
            setattr(n, key, value)
        for key, value in (inputs or {}).items():
            self.plug(value, n.inputs[key])
        return n

    def plug(self, value, socket):
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        elif socket.type == "RGBA" and len(value) == 3:
            socket.default_value = (*value, 1)
        else:
            socket.default_value = value

    def math(self, operation, a, b=0.):
        return self.node("Math", {0: a, 1: b}, operation=operation).outputs[0]

    def mix(self, factor, a, b, blend="MIX"):
        n = self.node("Mix", data_type="RGBA", blend_type=blend)
        for socket, value in zip([s for s in n.inputs if s.enabled], (factor, a, b)):
            self.plug(value, socket)
        return next(s for s in n.outputs if s.enabled)

    def picture(self, path, **properties):
        n = self.node("TexImage", **properties)
        n.image = image(path)
        return n

    def noise(self, scale, detail=2., position=None):
        return self.node("TexNoise", {"Scale": scale, "Detail": detail, "Vector": position or self.node("TexCoord").outputs["Object"]}).outputs[0]

    def attribute(self, name):
        """The red, green, blue values stored on each vertex."""
        a = self.node("Attribute", attribute_name=name)
        return self.node("SeparateColor", {0: a.outputs["Color"]}).outputs

    def bump(self, height, distance, strength, normal=None):
        inputs = {"Height": height, "Distance": distance, "Strength": strength}
        if normal:
            inputs["Normal"] = normal
        return self.node("Bump", inputs).outputs[0]

    def surface(self, colour, roughness=.5, **more):
        """Blender's general-purpose surface. E.g. coat_weight=.4 sets "Coat Weight"."""
        inputs = {"Base Color": colour, "Roughness": roughness, **{k.replace("_", " ").title().replace("Ior", "IOR"): v for k, v in more.items()}}
        self.shader = self.node("BsdfPrincipled", inputs)
        self.finish(self.shader.outputs[0])
        return self.material

    def finish(self, shader):
        self.tree.links.new(shader, self.output.inputs[0])
        return self.material


def skin(path, looks):
    m = Material("skin")
    photo = m.picture(path).outputs[0]
    tint = tuple(a / b for a, b in zip(looks["skin"], SKIN_PHOTO[looks["dark"]]))
    colour = m.mix(1., photo, tint, "MULTIPLY")
    patches = m.noise(9., 4.)                                                    # skin is never one even colour
    colour = m.mix(.22, colour, m.mix(patches, (.55, .35, .32), (1.25, 1.12, 1.05)), "MULTIPLY")
    pores = m.node("TexVoronoi", {"Scale": 1100., "Vector": m.node("TexCoord").outputs["Object"]}).outputs[0]
    grain = m.math("ADD", m.math("MULTIPLY", pores, .5), m.math("MULTIPLY", m.noise(420., 3.), .8))
    light = m.node("RGBToBW", {0: photo}).outputs[0]
    relief = m.bump(m.math("ADD", grain, m.math("MULTIPLY", light, 1.5)), .00035, .8)
    scalp = m.attribute("extra")[2]
    colour = m.mix(m.math("MULTIPLY", scalp, .75), colour, tuple(1.3 * c for c in looks["hair"]))
    colour = m.node("HueSaturation", {"Saturation": .86, "Color": colour}).outputs[0]
    roughness = m.math("ADD", .40, m.math("MULTIPLY", patches, .26))
    # Subsurface: light enters the skin and comes out a few millimetres further, redder.
    return m.surface(colour, roughness, normal=relief, subsurface_weight=.15 if looks["dark"] else .22, subsurface_scale=.008,
                     subsurface_radius=(1., .35, .2), coat_weight=.05, coat_roughness=.3)


def cloth(path, trim):
    m = Material("cloth")
    garment, a, b = m.attribute("extra")[:3]                                     # which garment, distance to its edges
    shirt = m.math("LESS_THAN", garment, .2)
    ribs = m.math("MAXIMUM", m.math("LESS_THAN", a, .30), m.math("LESS_THAN", b, .26))
    colour = m.mix(m.math("MULTIPLY", ribs, shirt), m.picture(path).outputs[0], tuple(trim))
    uv = m.node("Mapping", {"Vector": m.node("UVMap").outputs[0], "Scale": (260., 160., 1.)}).outputs[0]
    knit = m.node("TexVoronoi", {"Scale": 3., "Randomness": .12, "Vector": uv}).outputs[0]
    relief = m.bump(m.noise(14., 3.), .012, .45, normal=m.bump(knit, .0006, .45))
    return m.surface(colour, .62, normal=relief, sheen_weight=.35, sheen_roughness=.4, subsurface_weight=.05, subsurface_scale=.01)


def plain(name, colour=(1., 1., 1.), path=None, **surface):
    m = Material(name)
    if path:
        colour = m.mix(1., m.picture(path).outputs[0], colour, "MULTIPLY")
    return m.surface(colour, **surface)


def cutout(path, colour):
    """A picture with holes: nets, brows, hair cards."""
    m = Material("cutout")
    p = m.picture(path)
    return m.surface(m.mix(1., p.outputs[0], colour, "MULTIPLY"), .6, alpha=p.outputs[1])


def glowing(colour, strength, path=None):
    m = Material("glow")
    if path:
        colour = m.mix(1., m.picture(path).outputs[0], colour, "MULTIPLY")
    return m.finish(m.node("Emission", {"Color": colour, "Strength": strength}).outputs[0])


def hair(colour):
    m = Material("hair")
    n = m.node("BsdfHairPrincipled", {}, parametrization="COLOR")
    for key, value in (("Color", colour), ("Roughness", .32), ("Random Roughness", .2)):
        m.plug(value, n.inputs[key])
    return m.finish(n.outputs[0])
