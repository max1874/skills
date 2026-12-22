#version 300 es
// Path tracer for icons. The scene file is pasted in below; one call adds one sample per pixel.
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D previous;
uniform int sampleIndex;
uniform float size;
uniform int VARIANT;
uniform bool DARK;
out vec4 color;

// ---- For scene files: materials ----
const int GLASS = 0, MILK = 1, SOLID = 2, METAL = 3, GLOW = 4;
struct Material { int kind; vec3 color; float roughness; float density; };

vec3 rgb(int hex) {
  vec3 c = vec3((hex >> 16) & 255, (hex >> 8) & 255, hex & 255) / 255.;
  return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c));
}
// Clear coloured glass that shows `tint` when looked at through `depth` of it.
Material glass(vec3 tint, float depth) { return Material(GLASS, -log(max(tint, .003)) / depth, .02, 0.); }
// Translucent and soft, like wax or frosted glass. Density 4 is airy, 12 nearly solid.
Material milk(vec3 tint, float density) { return Material(MILK, mix(vec3(1), tint, .06), .3, density); }
// Opaque with a sheen. Roughness 0 is lacquer, .3 satin, 1 chalk.
Material solid(vec3 tint, float roughness) { return Material(SOLID, tint, roughness, 0.); }
Material metal(vec3 tint, float roughness) { return Material(METAL, tint, roughness, 0.); }
Material glow(vec3 tint, float strength) { return Material(GLOW, tint * strength, 0., 0.); }

// ---- For scene files: shapes, as distances ----
mat2 turn(float a) { return mat2(cos(a), -sin(a), sin(a), cos(a)); }
// Union with a soft seam of width k.
float blend(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float ball(vec3 p, float r) { return length(p) - r; }
float ellipsoid(vec3 p, vec3 r) { float a = length(p / r), b = length(p / (r * r)); return a * (a - 1.) / max(b, 1e-4); }
float ring(vec3 p, float radius, float thickness) { return length(vec2(length(p.xy) - radius, p.z)) - thickness; }
float rod(vec3 p, vec3 a, vec3 b, float r) { vec3 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)) - r; }
float roundRect(vec2 p, vec2 halfSize, float corner) { vec2 q = abs(p) - halfSize + corner; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - corner; }
// Gives a flat outline thickness (half of it) and a rounded edge.
float extrude(float outline, float z, float halfDepth, float edge) { vec2 w = vec2(outline, abs(z) - halfDepth) + edge; return length(max(w, 0.)) + min(max(w.x, w.y), 0.) - edge; }

//SCENE

// ---- Light ----
uint state;
float random() {
  state = state * 747796405u + 2891336453u;
  uint w = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return float((w >> 22u) ^ w) / 4294967296.;
}
vec3 randomDirection() {
  float z = random() * 2. - 1., a = random() * 6.28318, r = sqrt(max(0., 1. - z * z));
  return vec3(r * cos(a), r * sin(a), z);
}
vec3 normalAt(vec3 p) {
  vec2 e = vec2(1, -1) * .0006;
  return normalize(e.xyy * shape(p + e.xyy) + e.yyx * shape(p + e.yyx) + e.yxy * shape(p + e.yxy) + e.xxx * shape(p + e.xxx));
}
// A large soft light above left, a small cool one on the right. render.ts keeps the same numbers for exposure.
vec3 surroundings(vec3 d) {
  float key = smoothstep(.55, .95, dot(d, normalize(vec3(-.35, .75, .55))));
  float rim = smoothstep(.75, .97, dot(d, normalize(vec3(.9, -.1, .45))));
  return vec3(.62, .64, .68) + key * vec3(3.1, 2.95, 2.75) + rim * vec3(.9, 1., 1.15);
}
float fresnel(float f0, float cosine) { return f0 + (1. - f0) * pow(1. - cosine, 5.); }

vec3 trace(vec3 origin, vec3 ray) {
  // Each path carries one colour channel with its own refraction, which gives glass edges their fringes.
  int channel = int(random() * 3.);
  vec3 weight = vec3(channel == 0, channel == 1, channel == 2) * 3.;
  float ior = 1.48 + float(channel - 1) * .022, f0 = pow((ior - 1.) / (ior + 1.), 2.);
  bool inside = false, throughGlass = false;
  Material m;
  for (int bounce = 0; bounce < 90; bounce++) {
    if (!inside) {
      float toFloor = ray.z < -1e-4 ? (FLOOR - origin.z) / ray.z : 1e9, t = 0.;
      bool hit = false;
      for (int i = 0; i < 120; i++) {
        float d = shape(origin + ray * t);
        if (d < .0005) { hit = true; break; }
        t += d;
        if (t > toFloor || t > 9.) break;
      }
      if (!hit) {
        if (toFloor > 40.) return min(weight * surroundings(ray), vec3(14));
        if (bounce > 24) return vec3(0);
        origin += ray * toFloor;
        // In a dark icon the floor seen through glass stays bright, as if lit from behind; black glass is no icon.
        weight *= DARK && throughGlass ? BACKLIGHT : backdrop(origin.xy);
        origin.z += .001;
        ray = normalize(vec3(0, 0, 1) + randomDirection());
      } else {
        vec3 p = origin + ray * t, n = normalAt(p);
        m = material(p);
        if (m.kind == GLOW) return min(weight * m.color, vec3(14));
        vec3 h = normalize(n + m.roughness * m.roughness * randomDirection());
        if (dot(h, ray) > 0.) h = n;
        bool mirrored = m.kind == METAL || random() < fresnel(f0, max(0., -dot(h, ray)));
        if (mirrored) {
          if (m.kind == METAL) weight *= m.color;
          ray = reflect(ray, h);
          if (dot(ray, n) < 0.) ray = reflect(ray, n);
          origin = p + n * .0015;
        } else if (m.kind == SOLID) {
          weight *= m.color;
          ray = normalize(n + randomDirection());
          origin = p + n * .0015;
        } else {
          ray = refract(ray, h, 1. / ior);
          origin = p - n * .002;
          inside = true;
          throughGlass = throughGlass || m.kind == GLASS;
        }
      }
    } else {
      float stop = m.kind == MILK ? -log(1. - random()) / m.density : 1e9, t = 0.;
      int met = 1;  // 0 scatter, 1 surface, 2 lamp
      for (int i = 0; i < 80; i++) {
        vec3 p = origin + ray * t;
        float wall = -shape(p), core = lamp(p);
        if (core < .001) { met = 2; break; }
        if (wall < .0004) break;
        t += min(wall, core);
        if (t > stop) { t = stop; met = 0; break; }
      }
      if (m.kind == GLASS) weight *= exp(-m.color * t);
      origin += ray * t;
      if (met == 2) return min(weight * lampColor(), vec3(14));
      if (met == 0) {
        weight *= m.color;
        ray = randomDirection();
      } else {
        vec3 n = normalAt(origin), h = normalize(n + m.roughness * m.roughness * randomDirection()), leaving = refract(ray, -h, ior);
        float cosine = abs(dot(ray, h));
        if (dot(leaving, leaving) < .5 || random() < fresnel(f0, sqrt(max(0., 1. - ior * ior * (1. - cosine * cosine))))) {
          ray = reflect(ray, -n);
          origin -= n * .002;
        } else {
          ray = leaving;
          origin += n * .002;
          inside = false;
        }
      }
    }
    if (bounce > 10) {
      float survive = min(.97, max(weight.x, max(weight.y, weight.z)));
      if (random() > survive) return vec3(0);
      weight /= survive;
    }
  }
  return vec3(0);
}

void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  state = uint(pixel.x) * 1973u + uint(pixel.y) * 9499648u + uint(sampleIndex) * 26699u;
  random();
  random();
  vec2 at = (vec2(pixel) + vec2(random(), random())) / size * 2. - 1.;
  vec3 light = trace(vec3(0, 0, 7), normalize(vec3(at * 1.32, -7.)));
  if (any(isnan(light)) || any(isinf(light))) light = vec3(0);
  // Alpha adds up the squares, so the develop pass knows how noisy each pixel still is.
  color = texelFetch(previous, pixel, 0) + vec4(light, dot(light, light));
}
