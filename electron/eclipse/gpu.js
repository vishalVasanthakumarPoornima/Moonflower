/* Original procedural Moonflower scenes. Scene geometry is generated on the GPU. */
'use strict'

window.EclipseGPU = (() => {
  const vertex = `#version 300 es
    precision highp float;
    precision highp int;
    uniform vec2 resolution;
    uniform float time, motion, energy, bass, mid, treble, beat, dynamics;
    uniform int layer, scene;
    out vec3 point;
    out vec2 coord;
    out float seed;
    out vec3 ray;
    const float PI = 3.14159265;
    float hash(float n) { return fract(sin(n * 91.345) * 43758.5453); }
    float hills(vec2 p) {
      float side = smoothstep(1., 13., abs(p.x));
      return side * (2.2 + 1.45 * sin(p.y * .09 + p.x * .43)
        + .6 * sin(p.y * .31 + p.x * .7) + .45 * cos(p.y * .51 - p.x * 1.1))
        + .19 * sin(p.y * .63 + p.x * .6);
    }
    void main() {
      float pan = sin(time * (scene == 2 ? .28 : .13));
      float crane = sin(time * .08);
      float camera = motion * (.52 + .48 * energy);
      float sway = sin(time * .17) * dynamics * .34 * motion;
      vec3 origin = vec3(pan * camera * (scene == 2 ? 1.4 : 2.1) + sway, 2.7 + crane * .48 * camera, 3.);
      float pitch = scene == 3 ? -.16 : scene == 2 ? -.025 : -.081;
      vec3 front = normalize(vec3(pan * .11 * camera, pitch + crane * .032 * camera, -1.));
      vec3 right = normalize(cross(front, vec3(0., 1., 0.)));
      vec3 up = cross(right, front);
      float roll = scene == 2 ? .11 * sin(time * .19) * camera : 0.;
      vec3 rolledRight = right * cos(roll) + up * sin(roll);
      up = -right * sin(roll) + up * cos(roll);
      right = rolledRight;
      float ratio = resolution.x / resolution.y;
      if (layer == 0) {
        vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1.;
        ray = front + right * p.x * ratio * .55 + up * p.y * .55;
        gl_Position = vec4(p, .999, 1.);
        return;
      }
      int v = gl_VertexID;
      if (layer == 1) {
        int square = v / 6, corner = v % 6;
        float i = float(square % 80 + ((corner == 1 || corner >= 4) ? 1 : 0));
        float j = float(square / 80 + ((corner == 2 || corner == 3 || corner == 5) ? 1 : 0));
        coord = vec2(i, j);
        float z = 3. - j * 1.4;
        float x = (i - 40.) * .7;
        float travelled = time * (scene == 2 ? 7. : 2.4) * motion;
        vec2 lookup = vec2(x, z - travelled);
        if (scene == 2) {
          float a = i * 2. * PI / 80. + .28 * sin(z * .08 + travelled * .032);
          float scallop = pow(.5 + .5 * cos(a * 8. + z * .09), 4.);
          float r = 7. + sin(z * .34 + travelled * .15) * (.48 + .46 * bass * motion) +
            scallop * (.65 + .41 * mid * motion) + beat * .36 * motion;
          vec2 center = vec2(1.2 * sin(z * .071 + travelled * .046), .7 * sin(z * .089));
          point = vec3(center.x + r * cos(a), center.y + r * sin(a) + 2.2, z);
          coord.y += travelled / 1.4;
        } else {
          float y = hills(lookup) * (1. + bass * .42 * motion);
          if (scene == 3) {
            float wave = sin(x * .32 + lookup.y * .24 + time * .56 * motion);
            float swell = sin(x * -.17 + lookup.y * .45 - time * .31 * motion);
            y = (.94 * wave + (.49 + .34 * mid * motion) * swell +
              (.12 + .24 * treble * motion) * sin(x * 1.4 + lookup.y * .72)) * (.52 + bass * .90 * motion);
          }
          point = vec3(x, y, z);
        }
      } else if (layer == 3) {
        // Six parametric petal ribbons per bloom, with separate stems.
        int ribbon = v / 144, quad = v % 144 / 6, corner = v % 6;
        int bloom = ribbon / 7, petal = ribbon % 7;
        float t = float(quad + ((corner == 1 || corner >= 4) ? 1 : 0)) / 24.;
        float across = (corner == 2 || corner == 3 || corner == 5) ? 1. : -1.;
        seed = hash(float(bloom) + 440.);
        float z = -4. - float(bloom / 2) * 7.2 - seed * 2.9;
        float x = (mod(float(bloom), 2.) == 0. ? -1. : 1.) * (3.65 + seed * 2.3);
        float base = hills(vec2(x, z - time * 2.4 * motion)) * (1. + bass * .42 * motion);
        float bloomHeight = .90 + seed * .8;
        float lean = (.05 + mid * .23 + dynamics * .13) * sin(time * 1.4 + seed * 9.) * motion;
        float a = float(petal) * PI / 3. + seed * 8. + lean * 1.5;
        vec2 axis = vec2(cos(a), sin(a));
        float span = sin(t * PI);
        float curl = pow(t, 1.3) * (.85 + (.21 * energy + .15 * mid) * motion);
        if (petal == 6) {
          point = vec3(x + t * lean + across * .025, base + bloomHeight * t, z);
        } else {
          vec2 p = vec2(x + lean, z) + axis * curl + vec2(-axis.y, axis.x) * across * span * .23;
          point = vec3(p.x, base + bloomHeight + span * .32 + t * t * .30, p.y);
        }
        coord = vec2(t, across);
      } else {
        seed = hash(float(v) + 77.);
        float z = 2. - mod(hash(float(v) + 512.) * 115. - time * motion * (scene == 2 ? 8. : 2.8), 115.);
        float x = (hash(float(v) + 220.) - .5) * 44.;
        float y = .9 + hash(float(v) + 112.) * 9.;
        if (scene == 2) {
          float a = seed * PI * 2.;
          x = cos(a) * 6.;
          y = 2.2 + sin(a) * 6.;
        }
        float flutter = (.31 + treble * .98) * sin(seed * 240. + time * .7) * motion;
        point = vec3(x, y + flutter + beat * seed * motion * .32, z);
      }
      vec3 delta = point - origin;
      float depth = dot(delta, front);
      gl_Position = vec4(dot(delta, right) / (.55 * ratio), dot(delta, up) / .55, depth - .24, depth);
      gl_PointSize = clamp((1. + seed * 4. + 2. * treble * motion) * resolution.y / (140. * max(2., depth)), 1., 9.);
    }`
  const fragment = `#version 300 es
    precision highp float;
    precision highp int;
    uniform float time, motion, energy, bass, beat, light, mid, treble, dynamics;
    uniform int layer, scene;
    uniform vec3 accent, designSky, designRim, designWire;
    uniform float custom;
    in vec3 point;
    in vec2 coord;
    in vec3 ray;
    in float seed;
    out vec4 color;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    vec3 sky(vec3 d) {
      vec3 dark = mix(vec3(.025, .023, .079), designSky * .43, custom);
      vec3 dusk = mix(mix(vec3(.36, .12, .35), accent * .58, .24), designSky * 1.35, custom);
      if (scene == 3 && custom == 0.) {
        dark = vec3(.022, .064, .129);
        dusk = vec3(.10, .37, .47);
      }
      float horizon = exp(-abs(d.y - .025) * 8.4);
      vec3 col = mix(dark, dusk, horizon * .78);
      vec2 stars = vec2(atan(d.x, -d.z), d.y) * 156.;
      vec2 offset = vec2(hash(floor(stars) + 17.), hash(floor(stars) + 71.)) * .65 + .18;
      float speck = 1. - smoothstep(.025, .18, length(fract(stars) - offset));
      col += vec3(.62, .75, 1.) * speck * pow(hash(floor(stars)), 15.) * (.75 + treble * .45);
      vec3 anchor = normalize(vec3(-.235 + sin(time * .09) * .034 * motion, .165, -1.));
      float distance = length(d - anchor);
      float radius = scene == 2 ? .072 : scene == 3 ? .085 : .115;
      float rim = exp(-abs(distance - radius) * 46.);
      float halo = exp(-max(0., distance - radius) * 10.);
      vec3 corona = mix(mix(vec3(1., .35, .51), accent, .3), designRim, custom);
      if (scene == 3 && custom == 0.) corona = vec3(.64, .94, .98);
      col += corona * (halo * (.14 + .21 * bass) + rim * (.38 + .22 * energy + mid * .25)) * (.66 + light * .42);
      float body = 1. - smoothstep(radius - .002, radius + .001, distance);
      col = mix(col, vec3(.032, .025, .08) + corona * rim * .25, body);
      col += corona * (1. - smoothstep(.001, .004, abs(distance - radius))) * .58;
      float curtain = .25 + (.035 + mid * .042 * motion) * sin(d.x * 8. + .14 * time * motion) + .022 * cos(d.x * 16.);
      float aurora = exp(-abs(d.y - curtain) * 24.);
      float folds = .43 + .57 * pow(abs(sin(d.x * 67. + sin(d.x * 10.) * 3.)), 3.);
      vec3 auroraColor = scene == 3 ? vec3(.18, .55, .64) : vec3(.36, .24, .58);
      return col + auroraColor * aurora * folds * smoothstep(.14, .99, d.x + .65) * (.22 + mid * .44 + dynamics * .13);
    }
    void main() {
      if (layer == 0) {
        color = vec4(sky(normalize(ray)), 1.);
        return;
      }
      float distance = max(0., -point.z);
      if (layer == 2) {
        float shape = length(gl_PointCoord - .5);
        float alpha = (1. - smoothstep(.03, .47, shape)) * (.18 + .30 * seed + treble * .33);
        color = vec4(mix(vec3(1., .59, .67), vec3(.56, .76, 1.), seed), alpha * (.85 + energy * .25) * exp(-distance * .018));
        return;
      }
      if (layer == 3) {
        float edge = pow(abs(coord.y), 5.);
        float along = sin(coord.x * 3.14159265);
        float glow = (.14 + along * .38 + edge * .41) * exp(-distance * .025);
        vec3 tint = mix(vec3(.64, .26, .92), vec3(1., .59, .72), seed);
        tint = mix(tint, designWire, custom * .8);
        color = vec4(tint * (.69 + .34 * mid), glow * (.38 + light * .35 + treble * .20));
        return;
      }
      vec2 line = abs(fract(coord - .5) - .5) / max(fwidth(coord), .002);
      float grid = 1. - smoothstep(.10, 1.18, min(line.x, line.y));
      float pulse = exp(-pow((fract((distance + time * 2.4 * motion) / 25.) - .5) * 5., 2.));
      float hill = clamp(point.y * .31, 0., 1.);
      vec3 neon = mix(vec3(.49, .26, 1.), vec3(1., .38, .65), hill);
      if (scene == 3) neon = mix(vec3(.14, .57, .82), vec3(.64, .64, 1.), hill);
      if (scene == 2) neon = mix(vec3(.23, .50, .94), vec3(1., .30, .50), .18 + .44 * bass + .24 * pulse * beat);
      neon = mix(neon, designWire, custom);
      vec3 base = mix(vec3(.050, .048, .135), designSky * .6, custom) + neon * hill * .075;
      float wire = grid * (.25 + .21 * energy + .23 * mid + .18 * bass + .17 * pulse * beat) * (.55 + light * .45);
      float fog = 1. - exp(-distance * .019);
      vec3 haze = scene == 2 ? vec3(.19, .11, .31) : scene == 3 ? vec3(.08, .26, .34) : vec3(.33, .15, .36);
      haze *= .87 + .27 * energy;
      if (scene == 2) {
        float ringAxis = coord.y / 8.;
        float arch = exp(-pow((fract(ringAxis) - .5) * 8.5, 2.));
        float ribs = pow(abs(sin(coord.x * .314159 + ringAxis * .4)), 18.);
        float pulseTrain = .20 + .36 * mid + .30 * pulse * beat;
        vec3 lightPath = mix(vec3(.23, .47, .84), vec3(1., .40, .59), pulseTrain);
        vec3 room = mix(base * .45, haze, fog * .7);
        float structure = wire * .35 + (.22 + .11 * treble) * ribs + arch * (.15 + .3 * ribs) * (.48 + mid * .52 + beat * .27);
        color = vec4(room + lightPath * structure * (1. - fog * .62), 1.);
        return;
      }
      if (scene == 3) {
        vec3 normal = normalize(cross(dFdx(point), dFdy(point)));
        vec3 eye = normalize(vec3(0., 2.7, 3.) - point);
        vec3 moon = normalize(vec3(-.22, .18, -1.));
        vec3 reflected = reflect(-moon, normal);
        float reflection = pow(clamp(dot(reflected, eye), 0., 1.), 17.);
        float fresnel = pow(1. - abs(dot(normal, eye)), 3.);
        vec3 current = mix(base * .64, vec3(.13, .47, .53), fresnel * .55);
        vec3 glint = mix(vec3(.53, .85, .81), vec3(.79, .81, 1.), treble * .66) * reflection * (.54 + mid * .48 + bass * .16 + beat * .12);
        color = vec4(mix(current + glint + neon * wire * .16, haze, fog * .9), 1.);
        return;
      }
      color = vec4(mix(base + neon * wire, haze, fog * .87), 1.);
    }`
  const screenVertex = `#version 300 es
    out vec2 uv;
    void main() {
      vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      uv = corner;
      gl_Position = vec4(corner * 2. - 1., 0., 1.);
    }`
  const screenFragment = `#version 300 es
    precision highp float;
    uniform sampler2D outgoing, incoming;
    uniform vec2 pixel;
    uniform float dissolve, intensity;
    in vec2 uv;
    out vec4 color;
    vec3 sampleWorld(vec2 at) {
      vec3 a = texture(outgoing, at).rgb;
      if (dissolve <= 0.) return a;
      return mix(a, texture(incoming, at).rgb, dissolve);
    }
    vec3 highlights(vec2 at) {
      vec3 value = sampleWorld(at);
      return value * smoothstep(.29, .8, max(value.r, max(value.g, value.b)));
    }
    void main() {
      vec3 colorBase = sampleWorld(uv);
      vec2 d = pixel * 5.;
      vec3 halo = (highlights(uv + vec2(d.x, 0.)) + highlights(uv - vec2(d.x, 0.))
        + highlights(uv + vec2(0., d.y)) + highlights(uv - vec2(0., d.y))) * .18;
      halo += (highlights(uv + d) + highlights(uv - d)
        + highlights(uv + vec2(d.x, -d.y)) + highlights(uv + vec2(-d.x, d.y))) * .07;
      vec2 edge = uv * 2. - 1.;
      float aperture = 1. - .17 * smoothstep(.38, 1.85, dot(edge, edge));
      vec3 graded = (colorBase + halo * intensity) * aperture;
      color = vec4(graded, 1.);
    }`

  function rgb(hex) {
    return [1,3,5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
  }
  const scenes = { garden: 1, passage: 2, tide: 3 }

  function create(canvas, invalidate) {
    let gl, program, locations, error, timer, query, sceneDraws = 0, lost = false, chapterName
    let composite, compositeLocations, targets = [], unavailable = new Set(), targetWidth = 0, targetHeight = 0
    const gpuTimes = []
    function readGPUTime() {
      if (!query || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) {
        gpuTimes.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6)
        if (gpuTimes.length > 64) gpuTimes.shift()
      }
      gl.deleteQuery(query)
      query = null
    }
    function compile(kind, source) {
      const shader = gl.createShader(kind)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const details = gl.getShaderInfoLog(shader)
        gl.deleteShader(shader)
        throw new Error(details)
      }
      return shader
    }
    function link(vertexSource, fragmentSource) {
      const result = gl.createProgram()
      let vert, frag
      try {
        vert = compile(gl.VERTEX_SHADER, vertexSource)
        frag = compile(gl.FRAGMENT_SHADER, fragmentSource)
        gl.attachShader(result, vert)
        gl.attachShader(result, frag)
        gl.linkProgram(result)
        if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(result))
        return result
      } catch (failure) {
        gl.deleteProgram(result)
        throw failure
      } finally {
        if (vert) gl.deleteShader(vert)
        if (frag) gl.deleteShader(frag)
      }
    }
    function uniforms(program, names) {
      return Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)]))
    }
    function initialize() {
      if (program || error || lost) return !!program
      try {
        gl ||= canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' })
        if (!gl) throw Error('WebGL 2 is unavailable')
        program = link(vertex, fragment)
        composite = link(screenVertex, screenFragment)
        locations = uniforms(program, ['resolution', 'time', 'motion', 'energy', 'bass', 'beat', 'light', 'mid', 'treble', 'dynamics', 'layer', 'scene', 'accent', 'custom', 'designSky', 'designRim', 'designWire'])
        compositeLocations = uniforms(composite, ['outgoing', 'incoming', 'pixel', 'dissolve', 'intensity'])
        timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')
      } catch (failure) {
        if (program) gl.deleteProgram(program)
        if (composite) gl.deleteProgram(composite)
        program = composite = null
        error = failure.message
      }
      return !!program
    }
    function deleteTargets() {
      for (const target of targets) {
        gl.deleteFramebuffer(target.frame)
        gl.deleteTexture(target.texture)
        gl.deleteRenderbuffer(target.depth)
      }
      targets = []
      unavailable.clear()
    }
    function targetAt(index, width, height) {
      if (targetWidth !== width || targetHeight !== height) {
        deleteTargets()
        targetWidth = width
        targetHeight = height
      }
      if (targets[index] || unavailable.has(index)) return targets[index]
      const frame = gl.createFramebuffer()
      const texture = gl.createTexture()
      const depth = gl.createRenderbuffer()
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth)
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth)
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.deleteFramebuffer(frame)
        gl.deleteTexture(texture)
        gl.deleteRenderbuffer(depth)
        unavailable.add(index)
        return null
      }
      return (targets[index] = {frame, texture, depth})
    }
    function drawWorld(scene, target, options) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame ?? null)
      gl.uniform1i(locations.scene, scenes[scene])
      gl.clearColor(0, 0, 0, 1)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      gl.uniform1i(locations.layer, 0)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.enable(gl.DEPTH_TEST)
      gl.uniform1i(locations.layer, 1)
      gl.drawArrays(gl.TRIANGLES, 0, 80 * 80 * 6)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE)
      if (scene === 'garden') {
        gl.uniform1i(locations.layer, 3)
        gl.depthMask(false)
        gl.drawArrays(gl.TRIANGLES, 0, 14 * 7 * 144)
        gl.depthMask(true)
      }
      gl.uniform1i(locations.layer, 2)
      gl.drawArrays(gl.POINTS, 0, Math.round((options.quality === 'high' ? 610 : 265) * (options.design?.density || 1)))
    }
    function present(outgoing, incoming, w, h, mix, intensity) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.disable(gl.DEPTH_TEST)
      gl.disable(gl.BLEND)
      gl.useProgram(composite)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, outgoing.texture)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, (incoming ?? outgoing).texture)
      gl.uniform1i(compositeLocations.outgoing, 0)
      gl.uniform1i(compositeLocations.incoming, 1)
      gl.uniform2f(compositeLocations.pixel, 1 / w, 1 / h)
      gl.uniform1f(compositeLocations.dissolve, mix)
      gl.uniform1f(compositeLocations.intensity, intensity)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault()
      program = composite = null
      targets = []
      unavailable.clear()
      query = null
      lost = true
      invalidate()
    })
    canvas.addEventListener('webglcontextrestored', () => {
      error = null
      lost = false
      invalidate()
    })
    return {
      draw({ width, height, dpr, options, clock, chapters, energy, bass, mid, high, beat, dynamics, palette, qualityScale }) {
        const {chapter, prior, mix: dissolve}=chapters
        if (!scenes[chapter] || !width || !height || !initialize()) return false
        const pixelCap = options.quality === 'high' ? 2750000 : 1450000
        const scale = Math.min(dpr, Math.sqrt(pixelCap / (width * height)) * qualityScale)
        const w = Math.max(1, Math.round(width * scale))
        const h = Math.max(1, Math.round(height * scale))
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w
          canvas.height = h
        }
        gl.viewport(0, 0, w, h)
        gl.useProgram(program)
        gl.uniform2f(locations.resolution, w, h)
        gl.uniform1f(locations.time, options.reducedMotion ? 0 : clock)
        gl.uniform1f(locations.motion, options.reducedMotion ? 0 : options.motion * (options.design?.drift || 1))
        // Keep spatial motion disabled in reduced mode. Its steady viewpoint
        // still has a bounded lighting response to the smoothed PCM bands.
        const response = options.reducedMotion ? .78 : 1
        gl.uniform1f(locations.energy, energy * response)
        gl.uniform1f(locations.bass, bass * response)
        gl.uniform1f(locations.mid, mid * response)
        gl.uniform1f(locations.treble, high * response)
        gl.uniform1f(locations.dynamics, options.reducedMotion ? 0 : dynamics)
        gl.uniform1f(locations.beat, options.reducedMotion ? 0 : beat)
        gl.uniform1f(locations.light, options.lighting)
        chapterName = chapter
        gl.uniform3f(locations.accent, ...palette.map(channel => channel / 255))
        gl.uniform1f(locations.custom, options.design ? 1 : 0)
        if (options.design) {
          gl.uniform3f(locations.designSky, ...rgb(options.design.colors.sky))
          gl.uniform3f(locations.designRim, ...rgb(options.design.colors.rim))
          gl.uniform3f(locations.designWire, ...rgb(options.design.colors.wire))
        }
        readGPUTime()
        const measuring = timer && !query && sceneDraws % 15 === 0
        if (measuring) {
          query = gl.createQuery()
          gl.beginQuery(timer.TIME_ELAPSED_EXT, query)
        }
        const outgoing = targetAt(0, w, h)
        const incoming = outgoing && prior!==chapter ? targetAt(1, w, h) : null
        if (outgoing) {
          drawWorld(incoming ? prior : chapter, outgoing, options)
          if (incoming) drawWorld(chapter, incoming, options)
          present(outgoing, incoming, w, h, incoming ? dissolve : 0, .18 + options.lighting * .21)
        } else {
          drawWorld(chapter, null, options)
        }
        if (measuring) gl.endQuery(timer.TIME_ELAPSED_EXT)
        sceneDraws++
        return true
      },
      metrics: () => ({
        draws: sceneDraws, chapter: chapterName, gpuTimeAvailable: !!timer,
        gpuTimes: gpuTimes.slice(), error: lost ? 'WebGL context lost' : error || null,
      }),
      dispose() {
        if (query) gl.deleteQuery(query)
        deleteTargets()
        if (composite) gl.deleteProgram(composite)
        if (program) gl.deleteProgram(program)
        query = program = composite = null
      },
    }
  }
  return { create }
})()
