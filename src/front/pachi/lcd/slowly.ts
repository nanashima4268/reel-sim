import * as T from 'three';
import type { Strip } from '../photo-worker.ts';

/** gives a picture to the GPU while the machine is played: decoded in the background, then a strip in each quiet moment */
export interface Quiet {
  renderer: T.WebGLRenderer;
  /** what is in a file, in strips from the top (Files.strips in photo-files.ts) */
  cut(file: Blob): Promise<Strip[]>;
  /** a pause between two frames, in which about 1.5 ms of work may be done */
  pause(): Promise<void>;
}
export async function slowly(url: string, { renderer, cut, pause }: Quiet): Promise<T.Texture> {
  const answer = await fetch(url);
  if (!answer.ok) throw Error(`${url}: ${answer.status}`);
  const strips = await cut(await answer.blob()), gl = renderer.getContext() as WebGL2RenderingContext;
  const [w, h] = [strips[0].width, strips.reduce((n, s) => n + s.height, 0)], levels = Math.min(4, Math.floor(Math.log2(Math.min(w, h))));
  const t = gl.createTexture()!;
  const within = (run: () => void) => (gl.activeTexture(gl.TEXTURE0), gl.bindTexture(gl.TEXTURE_2D, t), run(), renderer.resetState());
  await pause();
  within(() => {
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.SRGB8_ALPHA8, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  });
  let y = h;
  for (const s of strips) {
    // a decoded picture is not turned over on its way to the GPU, numbers are
    const picture = s.data instanceof Uint8Array ? null : await createImageBitmap(s.data, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    await pause();
    y -= s.height;
    within(() => {
      // as three gives its pictures: the first row lies on top
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      if (s.data instanceof Uint8Array) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, s.width, s.height, gl.RGBA, gl.UNSIGNED_BYTE, s.data);
      else (gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, s.width, s.height, gl.RGBA, gl.UNSIGNED_BYTE, picture!), picture!.close(), s.data.close());
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    });
  }
  await pause();
  within(() => gl.generateMipmap(gl.TEXTURE_2D));
  return new T.ExternalTexture(t);
}
