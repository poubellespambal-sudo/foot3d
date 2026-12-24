// Camera effects, computed on the finished picture before it reaches the screen:
//   1. scene drawn in high dynamic range, with multisampling (smooth edges) and depth;
//   2. ambient occlusion: darker where two surfaces nearly touch;
//   3. depth of field: what is far from the focus gets blurry;
//   4. bloom: floodlights glow;
//   5. tone mapping, light colour grading, vignette and film grain.
const post = (() => {
  const quad = new THREE.FullScreenQuad(), size = new THREE.Vector2();
  const uvPass = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const pass = (uniforms, fragmentShader, o = {}) => new THREE.ShaderMaterial({uniforms, vertexShader: uvPass, fragmentShader: 'varying vec2 vUv;\n' + fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...o});
  const lens = {near: {value: .3}, far: {value: 1500}, tanHalf: {value: new THREE.Vector2()}, depthMap: {value: null}};
  const DEPTH = `uniform sampler2D depthMap; uniform float near, far; uniform vec2 tanHalf;
    float distanceAt(vec2 uv){ float d = texture2D(depthMap, uv).r; return near*far/(far-d*(far-near)); }
    float dither(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056,.00583715)))); }`;
  const ao = pass({...lens, texel: {value: new THREE.Vector2()}}, DEPTH + `uniform vec2 texel;
    // Read exactly one depth pixel, and use that pixel's own position.
    vec3 viewAt(vec2 uv){ uv = (floor(uv/texel)+.5)*texel; float z = distanceAt(uv); return vec3((uv*2.-1.)*tanHalf*z, -z); }
    void main(){
      vec3 p = viewAt(vUv+texel*.25); float z = -p.z;
      if (z > 90.) { gl_FragColor = vec4(1., z, 0., 1.); return; }
      vec3 r = viewAt(vUv+texel*.25+vec2(texel.x,0.))-p, l = p-viewAt(vUv+texel*.25-vec2(texel.x,0.)), u = viewAt(vUv+texel*.25+vec2(0.,texel.y))-p, d = p-viewAt(vUv+texel*.25-vec2(0.,texel.y));
      vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
      float radius = .42, spin = dither(gl_FragCoord.xy)*6.2832, sum = 0.; vec2 reach = radius/(z*tanHalf)*.5;
      reach = min(reach, vec2(.12));
      for (int i = 0; i < 12; i++) {
        float k = (float(i)+.5)/12., a = spin+float(i)*2.39996;
        vec3 q = viewAt(vUv+vec2(cos(a),sin(a))*reach*sqrt(k))-p; float len = length(q);
        sum += max(0., dot(q,n)/max(len,.001)-.12)*(1.-smoothstep(radius*.6, radius*1.7, len));
      }
      gl_FragColor = vec4(mix(clamp(1.-sum/12.*2.3,0.,1.), 1., smoothstep(55.,90.,z)), z, 0., 1.);
    }`);
  const lensPass = pass({...lens, colourMap: {value: null}, aoMap: {value: null}, aoOn: {value: 1}, aoTexel: {value: new THREE.Vector2()}, focus: {value: 20}, aperture: {value: 0}, maxBlur: {value: 0}, width: {value: 1}, aspect: {value: 1}}, DEPTH + `
    uniform sampler2D colourMap, aoMap; uniform float width, aoOn, focus, aperture, maxBlur, aspect; uniform vec2 aoTexel;
    float blurAt(float z){ return min(maxBlur, aperture*abs(z-focus)/max(z,.1)); }
    void main(){
      float z = distanceAt(vUv); vec3 c = min(texture2D(colourMap, vUv).rgb, vec3(24.));
      if (maxBlur > 0.) {
        // Each tap reads a slightly smaller copy of the picture: smooth blur, few taps.
        float own = blurAt(z);
        // The rim of a sharp player keeps its smoothed edge.
        for (int i = 0; i < 4; i++) { vec2 o = i < 2 ? vec2(float(i*2-1),0.) : vec2(0.,float(i*2-5)); float n = distanceAt(vUv+o/vec2(width,width/aspect)); if (n < z*.97) own = min(own, blurAt(n)); }
        float level = clamp(log2(max(1., own*width*.42)), 0., 3.), spin = dither(gl_FragCoord.xy)*6.2832, total = 1.;
        for (int i = 0; i < 26; i++) {
          float k = sqrt((float(i)+.5)/26.), a = spin+float(i)*2.39996; vec2 uv = vUv+vec2(cos(a), sin(a)*aspect)*maxBlur*k;
          float there = distanceAt(uv), blur = blurAt(there);
          // A sharp foreground never leaks into the blur behind it.
          float w = smoothstep(maxBlur*k*.8, maxBlur*k*1.05, there > z ? min(blur, own) : blur);
          c += min(textureLod(colourMap, uv, level).rgb, vec3(24.))*w; total += w;
        }
        c /= total;
      }
      if (aoOn > .5) {
        float s = 0., t = 0.;
        for (int x = -1; x <= 2; x++) for (int y = -1; y <= 2; y++) { vec2 q = texture2D(aoMap, vUv+(vec2(x,y)-.5)*aoTexel).rg; float w = 1./(.02+abs(q.g-z)/z*20.); s += q.r*w; t += w; }
        float occlusion = s/t; c *= mix(vec3(occlusion), vec3(1.), .12+.55*smoothstep(.6,2.5,max(c.r,c.g)));
      }
      gl_FragColor = vec4(c, 1.);
    }`);
  const finish = pass({colourMap: {value: null}, exposure: {value: 1}, seed: {value: 0}}, `
    uniform sampler2D colourMap; uniform float exposure, seed;
    float grain(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031+seed); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    void main(){
      vec3 c = texture2D(colourMap, vUv).rgb;
      float l = dot(c, vec3(.2126,.7152,.0722));
      c = max(vec3(0.), mix(vec3(l), c, 1.10));                      // a little more colour
      c = mix(c*vec3(.95,.99,1.07), c*vec3(1.02,1.,.97), smoothstep(0.,.5,l));   // cool shadows, warm lights
      vec2 v = vUv-.5; c *= 1.-.55*pow(dot(v,v)*1.6, 1.4);
      gl_FragColor = vec4(c*exposure, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor.rgb += (grain(gl_FragCoord.xy)-.5)*.014;
    }`, {toneMapped: true});
  let main, clean, half, bloom, key = '';
  function prepare() {
    renderer.getDrawingBufferSize(size);
    const next = [size.x, size.y, quality.samples, quality.ao, quality.dof].join();
    if (next === key) return; key = next;
    for (const t of [main, clean, half]) { t?.depthTexture?.dispose(); t?.dispose(); }
    bloom?.dispose();
    main = new THREE.WebGLRenderTarget(size.x, size.y, {type: THREE.HalfFloatType, samples: quality.samples, generateMipmaps: quality.dof, minFilter: quality.dof ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, depthTexture: new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType)});
    clean = new THREE.WebGLRenderTarget(size.x, size.y, {type: THREE.HalfFloatType, depthBuffer: false});
    half = new THREE.WebGLRenderTarget(Math.ceil(size.x/2), Math.ceil(size.y/2), {type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter});
    bloom = new THREE.UnrealBloomPass(new THREE.Vector2(size.x/2, size.y/2), .20, .6, 1.3);
    bloom.setSize(size.x, size.y);
  }
  const run = (material, target) => { quad.material = material; renderer.setRenderTarget(target); quad.render(renderer); };
  return {
    // blur: {focus: metres, aperture, max: share of the picture's width}
    render(scene, camera, blur, t) {
      prepare();
      renderer.info.reset();
      renderer.setRenderTarget(main); renderer.autoClear = true;
      camera.layers.set(0);
      renderer.render(scene, camera);
      const tan = Math.tan(camera.fov*DEG/2);
      lens.near.value = camera.near; lens.far.value = camera.far; lens.tanHalf.value.set(tan*camera.aspect, tan); lens.depthMap.value = main.depthTexture;
      if (quality.ao) { ao.uniforms.texel.value.set(1/size.x, 1/size.y); run(ao, half); }
      const u = lensPass.uniforms; u.colourMap.value = main.texture; u.aoMap.value = half.texture; u.aoOn.value = quality.ao ? 1 : 0; u.aoTexel.value.set(1/half.width, 1/half.height);
      u.aspect.value = camera.aspect; u.width.value = size.x; u.focus.value = blur.focus; u.aperture.value = blur.aperture; u.maxBlur.value = quality.dof ? blur.max : 0;
      run(lensPass, clean);
      if (quality.bloom) bloom.render(renderer, null, clean, 0, false);
      finish.uniforms.colourMap.value = clean.texture; finish.uniforms.seed.value = t%1;
      run(finish, null);
      // Shirt numbers and labels come last: always sharp, never tinted.
      renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; camera.layers.set(1);
      renderer.render(scene, camera);
      renderer.autoClear = true; renderer.shadowMap.autoUpdate = true; camera.layers.set(0);
    },
  };
})();
