/**
 * Display-referred (post-AgX, sRGB) contrast look approximating Blender's
 * `AgX - Medium High Contrast`: a soft luminance S-curve around middle grey with a mild
 * chroma restore. Runs between OutputPass and SMAAPass so it never fights the
 * linear-HDR filmic grade. Numbers come from `scripts/tone_curve_probe.py`
 * (PyOCIO probe of Blender's config.ocio vs the three.js r174 AgX sigmoid).
 */
export const DISPLAY_LOOK_CONFIG = Object.freeze({
  contrast: 1.12,
  pivot: 0.465, // where scene-linear 0.18 lands after AgX (middle grey)
  saturation: 1.06,
});

export const DISPLAY_LOOK_SHADER = {
  name: 'DisplayLookShader',
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: DISPLAY_LOOK_CONFIG.contrast },
    uPivot: { value: DISPLAY_LOOK_CONFIG.pivot },
    uSaturation: { value: DISPLAY_LOOK_CONFIG.saturation },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uPivot;
    uniform float uSaturation;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = max(texel.rgb, vec3(0.0));
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // Soft S-curve: full extra slope through the mids, relaxing gently below 0.24 so dark
      // shadows never get pulled below the clip floor by linear-pivot subtraction (Phase 2B clip_lo fix).
      float weight = smoothstep(0.03, 0.24, luma) * (1.0 - smoothstep(0.84, 0.98, luma));
      float slope = 1.0 + (uContrast - 1.0) * weight;
      float shaped = clamp(uPivot + (luma - uPivot) * slope, 0.0, 1.0);
      col = luma > 1e-4 ? col * (shaped / luma) : vec3(shaped);
      float postLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = max(vec3(0.0), mix(vec3(postLuma), col, uSaturation));
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), texel.a);
    }
  `,
};
