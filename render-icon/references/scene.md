# Writing a scene

A scene is GLSL ES 3.00 pasted into the tracer. Errors come back with the line number of your file.

## Space

The camera looks straight down the z axis from z = 7. At z = 0 the tile spans about −1.32 to 1.32 in x and y;
x is right, y is up, z comes towards the viewer. Keep the form within about ±0.95. The floor is the backdrop,
a plane at `FLOOR`. Keep every shape above it: the gap sets how soft the shadow is.

## Must define

```glsl
float shape(vec3 p)          // distance to the nearest surface, negative inside
Material material(vec3 p)    // what the nearest surface at p is made of
vec3 backdrop(vec2 at)       // floor colour; use rgb(0x……), it comes out as written away from shadows
```

## May define

```glsl
const float FLOOR = -.8;
const vec3 BACKLIGHT = vec3(.92, .91, .89);   // what glass shows behind it in the dark picture
float lamp(vec3 p)           // distance to a light inside glass or milk
vec3 lampColor()             // e.g. rgb(0xffa63d) * 4.
```

`VARIANT` (int, from 1) and `DARK` (bool) are set by the command.

## Shapes

| Function | Gives |
| --- | --- |
| `ball(p, r)`, `ellipsoid(p, radii)` | round forms |
| `ring(p, radius, thickness)` | a torus lying flat |
| `rod(p, a, b, r)` | a line with round ends |
| `roundRect(p.xy, halfSize, corner)` | a flat outline, for `extrude` |
| `extrude(outline, p.z, halfDepth, edge)` | thickness and a rounded edge for any flat outline |
| `blend(a, b, k)` | union with a soft seam |
| `min(a, b)`, `max(a, -b)` | union, cut |
| `p.xy *= turn(angle)` | rotation in a plane, in radians; turn `yz` and `xz` a little to show depth |

A form that is bent, twisted or tapered is no longer a true distance. Multiply its result by .5 to .85 until
holes and speckles disappear.

A band that turns over: work in the ring's cross-section, `q = vec2(length(p.xy) - radius, p.z)`, and rotate `q`
by `atan(p.y, p.x) * .5` for one half twist, or `* 1.` for a full one. With a full twist the two faces stay
separate, so `sign(q.y)` can give each its own colour.

A line drawn in space: write it as `vec3 at(float t)`, take the nearest of about 20 points, then slide to the
closest one with a few steps of `t += dot(p - c, d) / dot(d, d)` (`c` the point, `d` the derivative at `t`).
Straight pieces show facets. `t` also gives the colour along the line. Keep crossing parts apart in z.

## Materials

| Constructor | Looks like | Notes |
| --- | --- | --- |
| `glass(tint, depth)` | clear coloured glass | `tint` is the colour seen through `depth` of it. Overlaps multiply: neighbouring hues stay clean, opposite hues turn grey. Needs a light backdrop |
| `milk(tint, density)` | wax, frosted glass | 4 airy to 12 nearly solid. The slowest to render. Shows a `lamp` well |
| `solid(tint, roughness)` | lacquer 0, satin .3, chalk 1 | the clearest silhouette at small sizes |
| `metal(tint, roughness)` | mirror to brushed | reflects a plain studio, so give it curves |
| `glow(tint, strength)` | a light you can see | strength 1 to 4 |

Pieces of glass or milk should not intersect each other or anything solid; leave a gap.

Two or more materials: compare the distances in `material` and return the nearest one's. GLSL has no `?:` for
materials, so use `if`.

## Time

`draft` spends 6 seconds a picture and `final` 45, whatever the material; `--seconds` changes it. The number of
samples is printed. Under about 60 samples in a draft, blotches are noise, not design.
