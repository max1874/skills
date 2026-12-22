// Three sheets of coloured glass, slightly turned. Shipped as the icon of an app that keeps copies of what you save.
// Variants: 1 warm, 2 warm with two sheets, 3 violet.
const float FLOOR = -1.02;

float sheet(vec3 p, int i) {
  float k = float(i) - 1.;
  if (VARIANT == 2) { if (i == 1) return 1e3; k *= .75; }
  p.x += .02;
  p.yz *= turn(.30);
  p.xz *= turn(-.32);
  p -= k * vec3(.40, .16, .34);
  p.xy *= turn(-.15 * k + .06);
  return extrude(roundRect(p.xy, vec2(.655), .24), p.z, .125, .08);
}
float shape(vec3 p) { return min(sheet(p, 0), min(sheet(p, 1), sheet(p, 2))); }

Material material(vec3 p) {
  float a = sheet(p, 0), b = sheet(p, 1), c = sheet(p, 2);
  int i = a < b && a < c ? 0 : b < c ? 1 : 2;
  if (VARIANT == 3) return glass(i == 0 ? rgb(0xa58cf5) : i == 1 ? rgb(0xf59ac8) : rgb(0xfbe0b0), .25);
  return glass(i == 0 ? rgb(0xfa9090) : i == 1 ? rgb(0xfcc67a) : rgb(0xfde990), .25);
}
vec3 backdrop(vec2 at) { return DARK ? rgb(0x2a282a) : rgb(0xf7f5f2); }
