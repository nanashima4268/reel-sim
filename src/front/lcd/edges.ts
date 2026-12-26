/**
 * Smooths the edges of a finished picture in the one pass that copies it (after Timothy Lottes' FXAA): where the brightness
 * steps, it reads along the step instead of across it. Smoothing while drawing (multisampling) made an iPhone 13 Pro lower
 * the whole picture's quality, even with 2 samples (docs/research/rendering.md).
 */
import * as THREE from 'three';

/** `lift`: how many times brighter its darkest parts come out; full light and the hues stay */
export function edgeMaterial(map: THREE.Texture, lift = 1): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map } },
    depthTest: false,
    depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D map; varying vec2 vUv;
      // brightness as seen: the picture is read as linear light
      float seen(vec3 c){ return sqrt(dot(c,vec3(.2126,.7152,.0722))); }
      void main(){
        vec2 px=1./vec2(textureSize(map,0));
        vec3 mid=texture2D(map,vUv).rgb;
        float m=seen(mid);
        float nw=seen(texture2D(map,vUv+px*vec2(-.5,.5)).rgb), ne=seen(texture2D(map,vUv+px*.5).rgb);
        float sw=seen(texture2D(map,vUv-px*.5).rgb), se=seen(texture2D(map,vUv+px*vec2(.5,-.5)).rgb);
        float lo=min(m,min(min(nw,ne),min(sw,se))), hi=max(m,max(max(nw,ne),max(sw,se)));
        vec3 c=mid;
        if(hi-lo>max(.035,hi*.1)){
          vec2 dir=vec2((sw+se)-(nw+ne),(nw+sw)-(ne+se));
          float least=1./(min(abs(dir.x),abs(dir.y))+max((nw+ne+sw+se)*.03,.008));
          dir=clamp(dir*least,-6.,6.)*px;
          vec3 a=.5*(texture2D(map,vUv-dir/6.).rgb+texture2D(map,vUv+dir/6.).rgb);
          vec3 b=.5*a+.25*(texture2D(map,vUv-dir*.5).rgb+texture2D(map,vUv+dir*.5).rgb);
          float s=seen(b);
          c=s<lo||s>hi?a:b;
        }
        ${lift === 1 ? '' : `c*=${lift.toFixed(3)}/(1.+${(lift - 1).toFixed(3)}*max(c.r,max(c.g,c.b)));\n        `}gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
}
