export async function boot() {
  const mod = await import("three");
  const THREE = ((mod as { default?: unknown }).default ?? mod) as typeof import("three");
  const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
  const { ANIMATED_BGS } = await import("../client/src/lib/animated-backgrounds");
  return { THREE, ANIMATED_BGS, makeEnv(renderer: import("three").WebGLRenderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const tex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    return tex;
  } };
}
