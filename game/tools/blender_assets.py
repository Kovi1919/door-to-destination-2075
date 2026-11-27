# Builds the game's modelled assets in Blender and writes game/data/assets.json.
#   "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background --python game/tools/blender_assets.py
# Every asset is modelled here from scratch (no downloaded models), shaded by a Cycles ambient-occlusion bake into
# vertex colours, and written as plain triangles: positions (float32), normals (int8) and colours (uint8), base64.
# Assets: two tree crowns, a person (standing, striding, two walk-cycle poses, seated) with a separate head, three towers
# of a 2075 city, and for the emergencies a stretcher and an AED drone.
# Axes are converted to the game's (y up). Tree crowns fit a unit sphere; towers are 1 unit tall; people are in metres.
import bpy, bmesh, math, random, json, base64, struct, os, sys
from mathutils import Vector, Matrix, noise

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "assets.json")
random.seed(2075)
S = bpy.context.scene
S.render.engine = 'CYCLES'
S.cycles.device = 'CPU'
S.cycles.samples = 48
try:
    S.world.light_settings.distance = 4.0
except Exception:
    pass
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
MAT = bpy.data.materials.new("bake")

def activate(o):
    bpy.context.view_layer.update()
    for x in bpy.data.objects:
        try:
            x.select_set(False)
        except Exception:
            pass
    o.select_set(True)
    bpy.context.view_layer.objects.active = o

def new_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    me.materials.append(MAT)
    return o

def apply_mod(o, m):
    activate(o)
    bpy.ops.object.modifier_apply(modifier=m.name)

def shade_smooth(o, smooth=True):
    for p in o.data.polygons:
        p.use_smooth = smooth

def bake_ao(o, distance=4.0, ground=None):
    """Ambient occlusion into the colour attribute 'AO' (per corner)."""
    me = o.data
    if "AO" not in me.color_attributes:
        me.color_attributes.new(name="AO", type='FLOAT_COLOR', domain='CORNER')
    me.color_attributes.active_color = me.color_attributes["AO"]
    try:
        me.color_attributes.render_color_index = list(me.color_attributes.keys()).index("AO")
    except Exception:
        pass
    try:
        S.world.light_settings.distance = distance
    except Exception:
        pass
    g = None
    if ground is not None:
        bpy.ops.mesh.primitive_plane_add(size=400, location=(o.location.x, o.location.y, ground))
        g = bpy.context.active_object
    activate(o)
    S.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='AO')
    if g is not None:
        bpy.data.objects.remove(g, do_unlink=True)

def export(o, base=None, ao_lo=.38, ao_pow=1.0, shade=None):
    """Triangles in game axes. base: function(world position, normal, polygon index) -> (r, g, b)."""
    me = o.data
    me.calc_loop_triangles()
    ao = me.color_attributes["AO"].data if "AO" in me.color_attributes else None
    basecol = me.attributes.get("Base")
    P, N, C = [], [], []
    try:
        ln = me.corner_normals
        nrm = lambda li: ln[li].vector
    except Exception:
        nrm = lambda li: me.loops[li].normal
    for t in me.loop_triangles:
        for li in t.loops:
            v = me.vertices[me.loops[li].vertex_index].co
            n = nrm(li) if me.polygons[t.polygon_index].use_smooth else t.normal
            a = ao[li].color[0] if ao else 1.0
            a = ao_lo + (1 - ao_lo) * (max(0.0, min(1.0, a)) ** ao_pow)
            if basecol is not None:
                b = basecol.data[li].color[:3]
            elif base:
                b = base(v, n, t.polygon_index)
            else:
                b = (1, 1, 1)
            if shade:
                a *= shade(v, n)
            P += [v.x, v.z, -v.y]; N += [n.x, n.z, -n.y]
            C += [max(0, min(255, round(255 * b[k] * a))) for k in range(3)]
    m = max(abs(x) for x in P) or 1.0                        # positions as 16-bit integers: one part in 32,767 of the largest coordinate
    return {"n": len(P) // 3, "s": m / 32767,
            "p": base64.b64encode(struct.pack("<%dh" % len(P), *[round(x / m * 32767) for x in P])).decode(),
            "nm": base64.b64encode(struct.pack("%db" % len(N), *[max(-127, min(127, round(x * 127))) for x in N])).decode(),
            "c": base64.b64encode(bytes(C)).decode()}

ASSETS = {}

# ------------------------------------------------------------------ tree crowns
def crown(name, blobs, squash=1.0, target=105):
    bm = bmesh.new()
    for (x, y, z, r) in blobs:
        m = Matrix.Translation((x, y, z)) @ Matrix.Diagonal((r, r, r * squash, 1))
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0, matrix=m)
    o = new_obj(name, bm)
    md = o.modifiers.new("remesh", 'REMESH'); md.mode = 'VOXEL'; md.voxel_size = .11; apply_mod(o, md)
    me = o.data
    for v in me.vertices:                                   # lumpy leaf masses
        d = noise.noise(v.co * 2.3) * .13 + noise.noise(v.co * 5.1) * .05
        v.co += v.normal * d
    md = o.modifiers.new("dec", 'DECIMATE'); md.ratio = min(1.0, target / max(1, len(me.polygons))); apply_mod(o, md)
    me = o.data
    lo = Vector((min(v.co.x for v in me.vertices), min(v.co.y for v in me.vertices), min(v.co.z for v in me.vertices)))
    hi = Vector((max(v.co.x for v in me.vertices), max(v.co.y for v in me.vertices), max(v.co.z for v in me.vertices)))
    c = (lo + hi) / 2; k = 1 / max((hi - lo).x, (hi - lo).y, (hi - lo).z) * 2
    for v in me.vertices:
        v.co = (v.co - c) * k
    shade_smooth(o, False)
    bake_ao(o, distance=1.2, ground=-1.25)
    ASSETS[name] = export(o, ao_lo=.36, shade=lambda v, n: .86 + .14 * max(0, n.z) + .06 * v.z)
    print(name, len(o.data.polygons), "faces")
    bpy.data.objects.remove(o, do_unlink=True)

crown("crown0", [(0, 0, 0, 1.0), (.75, .2, .1, .7), (-.6, .45, .15, .72), (-.2, -.7, .05, .68), (.35, -.45, .5, .6), (0, .2, .65, .62)], .85)
crown("crown1", [(0, 0, -.3, .8), (.3, .15, .35, .72), (-.25, -.1, .8, .62), (.05, .1, 1.3, .45), (-.4, .35, .1, .5), (.45, -.3, -.1, .5)], 1.0)

# ------------------------------------------------------------------ people (clothes of 2075: a plain close-fitting suit)
def person(name, pose, robot=False):
    hipL, hipR, armL, armR = pose                            # forward swing of each leg and arm, in metres at the foot or hand
    V = [(0, 0, .95), (0, 0, 1.22), (0, 0, 1.44), (0, 0, 1.53),
         (.19, 0, 1.43), (.235, armL * .45, 1.17), (.25, armL, .93),
         (-.19, 0, 1.43), (-.235, armR * .45, 1.17), (-.25, armR, .93),
         (.095, 0, .92), (.1, hipL * .55, .5), (.1, hipL, .09), (.1, hipL - .13, .035),
         (-.095, 0, .92), (-.1, hipR * .55, .5), (-.1, hipR, .09), (-.1, hipR - .13, .035)]
    E = [(0, 1), (1, 2), (2, 3), (2, 4), (4, 5), (5, 6), (2, 7), (7, 8), (8, 9), (0, 10), (10, 11), (11, 12), (12, 13), (0, 14), (14, 15), (15, 16), (16, 17)]
    R = [(.15, .1), (.14, .095), (.16, .1), (.055, .055), (.062, .062), (.048, .048), (.04, .04), (.062, .062), (.048, .048), (.04, .04),
         (.085, .085), (.062, .062), (.048, .048), (.045, .035), (.085, .085), (.062, .062), (.048, .048), (.045, .035)]
    me = bpy.data.meshes.new(name); me.from_pydata(V, E, []); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); me.materials.append(MAT)
    md = o.modifiers.new("skin", 'SKIN')
    for i, r in enumerate(R):
        me.skin_vertices[0].data[i].radius = r
    me.skin_vertices[0].data[0].use_root = True
    apply_mod(o, md)
    md = o.modifiers.new("sub", 'SUBSURF'); md.levels = 1; apply_mod(o, md)
    md = o.modifiers.new("dec", 'DECIMATE'); md.ratio = min(1.0, 380 / max(1, len(o.data.polygons))); apply_mod(o, md)
    shade_smooth(o, True)
    bake_ao(o, distance=.6, ground=0.0)
    def base(v, n, pi):
        if robot:                                            # a humanoid helper: white shell, dark joints, a blue chest light
            if v.z < .1 or abs(v.z - .5) < .05 or .88 < v.z < .98 or (abs(v.x) > .2 and abs(v.z - 1.17) < .045) or 1.49 < v.z: return (.13, .15, .18)
            if v.y < -.06 and 1.28 < v.z < 1.36 and abs(v.x) < .06: return (.45, .85, 1.0)
            return (.95, .96, .98)
        if v.z < .11: return (.14, .14, .16)                 # shoes
        if v.z < .97: return (.5, .5, .56)                   # trousers: a darker shade of the suit colour
        if abs(v.x) > .2 and v.z < .99: return (.95, .8, .7) # hands
        if 1.2 < v.z < 1.26: return (.72, .72, .76)          # a belt line
        return (1, 1, 1)
    me = o.data
    for v in me.vertices:
        v.co.z -= .85                                        # the game places a person by a point 0.85 m above the feet
    ASSETS[name] = export(o, base=lambda v, n, pi: base(Vector((v.x, v.y, v.z + .85)), n, pi), ao_lo=.5)
    print(name, len(o.data.polygons), "faces")
    bpy.data.objects.remove(o, do_unlink=True)

person("person0", (0, 0, .02, -.02))
person("person1", (.2, -.2, -.16, .16))
person("robot", (.06, -.06, -.05, .05), robot=True)
person("walkA", (.24, -.24, -.18, .18))                      # two contact poses of a walk cycle (with person0 as the passing pose)
person("walkB", (-.24, .24, .18, -.18))

def seated(name):
    """A person sitting on a seat 0.45 m high, arms forward to work; origin at the feet (not 0.85 m up)."""
    V = [(0, 0, .5), (0, 0, .77), (0, 0, .99), (0, 0, 1.08),
         (.19, 0, .98), (.24, -.2, .8), (.2, -.42, .76),
         (-.19, 0, .98), (-.24, -.2, .8), (-.2, -.42, .76),
         (.095, 0, .47), (.1, -.42, .5), (.1, -.46, .09), (.1, -.59, .035),
         (-.095, 0, .47), (-.1, -.42, .5), (-.1, -.46, .09), (-.1, -.59, .035)]
    E = [(0, 1), (1, 2), (2, 3), (2, 4), (4, 5), (5, 6), (2, 7), (7, 8), (8, 9), (0, 10), (10, 11), (11, 12), (12, 13), (0, 14), (14, 15), (15, 16), (16, 17)]
    R = [(.15, .1), (.14, .095), (.16, .1), (.055, .055), (.062, .062), (.048, .048), (.04, .04), (.062, .062), (.048, .048), (.04, .04),
         (.085, .085), (.062, .062), (.048, .048), (.045, .035), (.085, .085), (.062, .062), (.048, .048), (.045, .035)]
    me = bpy.data.meshes.new(name); me.from_pydata(V, E, []); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); me.materials.append(MAT)
    md = o.modifiers.new("skin", 'SKIN')
    for i, r in enumerate(R):
        me.skin_vertices[0].data[i].radius = r
    me.skin_vertices[0].data[0].use_root = True
    apply_mod(o, md)
    md = o.modifiers.new("sub", 'SUBSURF'); md.levels = 1; apply_mod(o, md)
    md = o.modifiers.new("dec", 'DECIMATE'); md.ratio = min(1.0, 400 / max(1, len(o.data.polygons))); apply_mod(o, md)
    shade_smooth(o, True)
    bake_ao(o, distance=.6, ground=0.0)
    def base(v, n, pi):
        if v.z < .11: return (.14, .14, .16)
        if v.z < .56 or (v.y < -.25 and v.z < .6): return (.5, .5, .56)
        if (Vector((abs(v.x), v.y, v.z)) - Vector((.2, -.42, .76))).length < .075: return (.95, .8, .7)
        return (1, 1, 1)
    ASSETS[name] = export(o, base=base, ao_lo=.5)
    print(name, len(o.data.polygons), "faces")
    bpy.data.objects.remove(o, do_unlink=True)
seated("seated")

# ------------------------------------------------------------------ emergency equipment
def add_box(bm, size, loc, rx=0.0):
    m = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rx, 4, 'Y') @ Matrix.Diagonal(Vector((size[0], size[1], size[2], 1.0)))
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)
def add_cyl(bm, p0, p1, r, seg=10, caps=True):
    a, b = Vector(p0), Vector(p1); d = b - a
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    m = Matrix.Translation((a + b) / 2) @ q.to_matrix().to_4x4()
    bmesh.ops.create_cone(bm, cap_ends=caps, segments=seg, radius1=r, radius2=r, depth=d.length, matrix=m)

def stretcher():
    """A powered stretcher, 2 m long along x, head at -x with a raised backrest; origin on the floor."""
    bm = bmesh.new()
    add_box(bm, (1.95, .56, .05), (0, 0, .6))                               # deck
    add_box(bm, (1.3, .5, .09), (.28, 0, .67))                              # mattress, foot part
    add_box(bm, (.62, .5, .09), (-.68, 0, .76), rx=-.42)                    # backrest, raised
    for y in (-.29, .29): add_cyl(bm, (-1.0, y, .64), (1.0, y, .64), .018)  # side rails
    for x in (-1.06, 1.06): add_cyl(bm, (x, -.25, .62), (x, .25, .62), .02) # handles
    for x in (-.62, .62):
        for y in (-.22, .22): add_cyl(bm, (x, y, .58), (x * .8, y, .13), .022); add_cyl(bm, (x * .8, y - .03, .07), (x * .8, y + .03, .07), .065, seg=12)
    add_box(bm, (1.2, .08, .04), (0, 0, .15))                               # base bar
    o = new_obj("stretcher", bm); shade_smooth(o, False)
    bake_ao(o, distance=.5, ground=0.0)
    def base(v, n, pi):
        if v.z > .645 and abs(v.y) < .255: return (.22, .45, .72)          # mattress
        if v.z < .14: return (.16, .17, .19)                                # wheels and base
        return (.78, .8, .83)                                               # aluminium frame
    ASSETS["stretcher"] = export(o, base=base, ao_lo=.45)
    print("stretcher", len(o.data.polygons), "faces")
    bpy.data.objects.remove(o, do_unlink=True)
stretcher()

def aed_drone():
    """An AED drone, about 1.1 m across: white body, four guarded rotors, the green AED case underneath."""
    bm = bmesh.new()
    add_box(bm, (.5, .5, .12), (0, 0, 0))
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_cyl(bm, (0, 0, .02), (sx * .38, sy * .38, .02), .028)                                  # arm
            add_cyl(bm, (sx * .38, sy * .38, -.02), (sx * .38, sy * .38, .07), .045)                  # motor
            add_cyl(bm, (sx * .38, sy * .38, .03), (sx * .38, sy * .38, .08), .25, seg=24, caps=False) # rotor guard
            add_box(bm, (.46, .035, .006), (sx * .38, sy * .38, .085))                                # blade (parked)
    add_box(bm, (.36, .26, .2), (0, 0, -.17))                                                          # AED case
    add_box(bm, (.3, .06, .022), (0, 0, .07)); add_box(bm, (.06, .3, .022), (0, 0, .071))             # the red cross on top
    o = new_obj("aeddrone", bm); shade_smooth(o, False)
    bake_ao(o, distance=.4, ground=-.4)
    def base(v, n, pi):
        if v.z > .061 and (abs(v.x) < .032 or abs(v.y) < .032) and abs(v.x) < .16 and abs(v.y) < .16: return (.95, .2, .2)
        if v.z < -.065: return (.16, .66, .38)
        if abs(v.x) > .2 or abs(v.y) > .2: return (.2, .22, .25)
        return (.95, .96, .97)
    ASSETS["aeddrone"] = export(o, base=base, ao_lo=.5)
    print("aeddrone", len(o.data.polygons), "faces")
    bpy.data.objects.remove(o, do_unlink=True)
aed_drone()

def head():
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1.0)
    o = new_obj("head", bm)
    for v in o.data.vertices:
        v.co = Vector((v.co.x * .135, v.co.y * .16, v.co.z * .17))
    shade_smooth(o, True)
    def base(v, n, pi):
        hair = v.z > .06 - .5 * v.y or (v.y > .04 and v.z > -.06)   # hair over the top and the back (the face looks to -y)
        return (.3, .22, .2) if hair else (1, 1, 1)
    ASSETS["head"] = export(o, base=base, shade=lambda v, n: .8 + .2 * max(0, n.z))
    bpy.data.objects.remove(o, do_unlink=True)
head()
def robot_head():
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1.0)
    o = new_obj("robothead", bm)
    for v in o.data.vertices:
        v.co = Vector((v.co.x * .13, v.co.y * .135, v.co.z * .15))
    shade_smooth(o, True)
    def base(v, n, pi):
        if v.y < -.045 and -.035 < v.z < .065: return (.45, .85, 1.0) if .0 < v.z < .03 else (.08, .1, .13)   # a dark visor with a blue light line
        return (.95, .96, .98)
    ASSETS["robothead"] = export(o, base=base, shade=lambda v, n: .82 + .18 * max(0, n.z))
    bpy.data.objects.remove(o, do_unlink=True)
robot_head()

# ------------------------------------------------------------------ towers of a 2075 city
GLASS, SLAB, GREEN, LIGHT, DARK = (.2, .36, .52), (.93, .95, .97), (.36, .62, .3), (.55, .9, 1.0), (.16, .19, .23)

def ring(n, rx, ry, rot=0.0, power=2.0, cx=0.0, cy=0.0):
    """A superellipse outline: power 2 is an ellipse, higher is a rounded square."""
    pts = []
    for i in range(n):
        a = i / n * math.tau
        c, s = math.cos(a), math.sin(a)
        x = rx * math.copysign(abs(c) ** (2 / power), c); y = ry * math.copysign(abs(s) ** (2 / power), s)
        pts.append((cx + x * math.cos(rot) - y * math.sin(rot), cy + x * math.sin(rot) + y * math.cos(rot)))
    return pts

class Builder:
    def __init__(self):
        self.bm = bmesh.new(); self.col = self.bm.loops.layers.float_color.new("Base")
    def face(self, vs, color):
        try:
            f = self.bm.faces.new(vs)
        except ValueError:
            return
        for l in f.loops:
            l[self.col] = (*color, 1)
    def prism(self, pts0, z0, pts1, z1, color, top=None, bottom=False):
        a = [self.bm.verts.new((x, y, z0)) for x, y in pts0]; b = [self.bm.verts.new((x, y, z1)) for x, y in pts1]; n = len(a)
        for i in range(n):
            self.face([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]], color)
        if top is not None:
            self.face(b, top)
        if bottom:
            self.face(list(reversed(a)), color)
    def done(self, name):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        return new_obj(name, self.bm)

def finish(name, o, height):
    shade_smooth(o, False)
    bake_ao(o, distance=14.0, ground=0.0)
    for v in o.data.vertices:
        v.co /= height
    ASSETS[name] = export(o, ao_lo=.42)
    print(name, len(o.data.polygons), "faces")
    bpy.data.objects.remove(o, do_unlink=True)

def tower_twist():
    """A twisting, tapering tower: every floor is turned 2 degrees; pod decks ring it every 12 floors; a garden and a mast on top."""
    B = Builder(); F, H = 46, 3.9; z = 0
    for f in range(F):
        t = f / F; r = 17 * (1 - .32 * t * t); rot = math.radians(2.0 * f)
        B.prism(ring(12, r * .94, r * .94, rot, 3.2), z, ring(12, r * .94, r * .94, rot + math.radians(1.6), 3.2), z + H - .5, GLASS)
        B.prism(ring(12, r, r, rot + math.radians(1.6), 3.2), z + H - .5, ring(12, r, r, rot + math.radians(2), 3.2), z + H, SLAB, top=SLAB, bottom=True)
        if f % 12 == 11:                                     # a pod deck: a wide ring with a lit rim
            B.prism(ring(20, r + 7, r + 7), z + H, ring(20, r + 7, r + 7), z + H + .35, SLAB, top=DARK, bottom=True)
            B.prism(ring(20, r + 7.15, r + 7.15), z + H + .1, ring(20, r + 7.15, r + 7.15), z + H + .3, LIGHT)
        z += H
    B.prism(ring(12, 10, 10), z, ring(12, 9, 9), z + 1.2, GREEN, top=GREEN)
    B.prism(ring(6, .7, .7), z + 1.2, ring(6, .25, .25), z + 26, SLAB, top=LIGHT)
    finish("tower0", B.done("tower0"), z + 26)

def tower_terraces():
    """Three round towers of different heights on one base, with roof gardens and two sky bridges."""
    B = Builder(); H = 4.0; top = 0
    B.prism(ring(16, 34, 26, 0, 2.6), 0, ring(16, 33, 25, 0, 2.6), 9, GLASS, top=GREEN)
    for (cx, cy, r, floors) in [(-15, 4, 11, 34), (10, -6, 12.5, 44), (17, 12, 9, 24)]:
        z = 9
        for f in range(floors):
            k = 1 + .06 * math.sin(f * .5)
            B.prism(ring(10, r * .95 * k, r * .95 * k, 0, 2, cx, cy), z, ring(10, r * .95 * k, r * .95 * k, 0, 2, cx, cy), z + H - .5, GLASS)
            B.prism(ring(10, r * k + .5, r * k + .5, 0, 2, cx, cy), z + H - .5, ring(10, r * k + .5, r * k + .5, 0, 2, cx, cy), z + H, SLAB, top=SLAB, bottom=True)
            if f % 9 == 8:                                   # a planted balcony ring
                B.prism(ring(10, r + 3.2, r + 3.2, 0, 2, cx, cy), z + H, ring(10, r + 3.2, r + 3.2, 0, 2, cx, cy), z + H + .9, GREEN, top=GREEN, bottom=True)
            z += H
        B.prism(ring(14, r * .9, r * .9, 0, 2, cx, cy), z, ring(14, r * .5, r * .5, 0, 2, cx, cy), z + 3.5, GREEN, top=GREEN)
        top = max(top, z + 3.5)
    for (x0, y0, x1, y1, zz) in [(-15, 4, 10, -6, 9 + 26 * H), (10, -6, 17, 12, 9 + 20 * H)]:   # sky bridges
        d = Vector((x1 - x0, y1 - y0, 0)); L = d.length; d.normalize(); n = Vector((-d.y, d.x, 0)) * 2.2
        a, b = Vector((x0, y0, 0)) + d * 8, Vector((x1, y1, 0)) - d * 8
        q = [(a + n), (b + n), (b - n), (a - n)]
        B.prism([(p.x, p.y) for p in q], zz, [(p.x, p.y) for p in q], zz + 3.4, GLASS, top=SLAB, bottom=True)
    finish("tower1", B.done("tower1"), top)

def tower_needle():
    """A slender oval tower that swells in the middle, with a pod port near the top and a spire."""
    B = Builder(); F, H = 58, 3.8; z = 0
    for f in range(F):
        t = f / F; k = .72 + .5 * math.sin(math.pi * min(1, t * 1.15)) ** 1.5 * (1 - .35 * t)
        rx, ry = 13 * k, 8.5 * k
        B.prism(ring(12, rx * .95, ry * .95), z, ring(12, rx * .95, ry * .95), z + H - .45, GLASS)
        B.prism(ring(12, rx, ry), z + H - .45, ring(12, rx, ry), z + H, SLAB, top=SLAB, bottom=True)
        if f in (40, 41):
            B.prism(ring(20, rx + 9, ry + 9), z + H, ring(20, rx + 9, ry + 9), z + H + .35, SLAB, top=DARK, bottom=True)
            B.prism(ring(20, rx + 9.15, ry + 9.15), z + H + .1, ring(20, rx + 9.15, ry + 9.15), z + H + .3, LIGHT)
        z += H
    B.prism(ring(10, 5, 3.4), z, ring(10, .3, .3), z + 44, SLAB, top=LIGHT)
    finish("tower2", B.done("tower2"), z + 44)

tower_twist(); tower_terraces(); tower_needle()

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w") as f:
    json.dump({"_about": "Modelled and shaded in Blender by game/tools/blender_assets.py (ambient occlusion baked into vertex colours). Do not edit by hand.", "assets": ASSETS}, f)
print("wrote", OUT, os.path.getsize(OUT) // 1024, "KB", {k: v["n"] // 3 for k, v in ASSETS.items()})
