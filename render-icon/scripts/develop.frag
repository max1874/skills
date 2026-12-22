#version 300 es
// Averages the samples, removes grain in proportion to the noise that is really left, sets the exposure.
precision highp float;
precision highp sampler2D;
uniform sampler2D previous;
uniform float samples;
uniform vec3 exposure;
out vec4 color;

vec4 mean(ivec2 p) {
  p = clamp(p, ivec2(0), textureSize(previous, 0) - 1);
  vec4 sum = texelFetch(previous, p, 0) / samples;
  return vec4(sum.rgb, max(sum.a - dot(sum.rgb, sum.rgb), 0.) / samples);
}
void main() {
  ivec2 here = ivec2(gl_FragCoord.xy);
  vec3 total = vec3(0);
  float weights = 0.;
  for (int y = -4; y <= 4; y++) for (int x = -4; x <= 4; x++) {
    float difference = 0., noise = 0.;
    for (int v = -1; v <= 1; v++) for (int u = -1; u <= 1; u++) {
      vec4 a = mean(here + ivec2(u, v)), b = mean(here + ivec2(x + u, y + v));
      vec3 d = a.rgb - b.rgb;
      difference += dot(d, d);
      noise += a.a + b.a;
    }
    float w = exp(-max(difference - noise, 0.) / (.25 * noise + 1e-7));
    total += w * mean(here + ivec2(x, y)).rgb;
    weights += w;
  }
  vec3 c = total / weights * exposure;
  c = min(c, .85) + .15 * (1. - exp(-max(c - .85, 0.) / .15));
  color = vec4(mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c)), 1);
}
