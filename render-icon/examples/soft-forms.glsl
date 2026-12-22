// Variants: 1 a waxy flower with a lamp in it, 2 a milky pebble with a lamp in it, 3 a satin ribbon with one half twist.
const float FLOOR = -.62;

float flower(vec3 p) {
  p.xy *= turn(.2);
  float d = ellipsoid(p, vec3(.42, .42, .2));
  for (int i = 0; i < 5; i++) {
    vec3 q = p;
    q.xy *= turn(float(i) * 1.2566);
    float y = q.y - .5;
    q.z -= .32 * y * y + .1 * y;
    d = blend(d, ellipsoid(q - vec3(0, .52, 0), vec3(.37, .44, .17)), .13);
  }
  return d * .8;  // bent shapes are not true distances: scale them down until the holes go away
}
float ribbon(vec3 p) {
  p.xy *= turn(.5);
  p.yz *= turn(-.45);
  vec2 q = vec2(length(p.xy) - .72, p.z);
  q *= turn(atan(p.y, p.x) * .5 + .6);
  return roundRect(q, vec2(.33, .05), .05) * .6;
}
float shape(vec3 p) { return VARIANT == 1 ? flower(p) : VARIANT == 2 ? ellipsoid(p, vec3(.92, .8, .46)) : ribbon(p); }
float lamp(vec3 p) { return VARIANT == 1 ? ball(p - vec3(0, 0, .03), .115) : VARIANT == 2 ? ball(p - vec3(.12, -.05, .02), .25) : 1e3; }
vec3 lampColor() { return rgb(0xffb45a) * 3.; }
Material material(vec3 p) {
  if (VARIANT == 3) return solid(rgb(0xfdf6ec), .4);
  return milk(rgb(0xfff0dc), VARIANT == 1 ? 11. : 6.5);
}
vec3 backdrop(vec2 at) {
  if (DARK) return rgb(0x232225);
  return VARIANT == 1 ? rgb(0xf4775a) : VARIANT == 2 ? rgb(0x33494d) : rgb(0x1f5fd0);
}
