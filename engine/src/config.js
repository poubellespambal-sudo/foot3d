// Distances in metres, times in replay seconds.
const ART = Object.freeze({
  thigh: 0.455, shin: 0.435, ankleHeight: 0.088,
  maxCadence: 2.35, // complete strides / second
  kickLead: 0.28, kickFollow: 0.34, kickRange: 1.18,
  ballRadius: 0.11, shadowSize: 2048, pixelRatioCap: 2,
});
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
