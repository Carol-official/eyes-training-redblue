import { transformToMatrix } from '../affine';
import { channelColor, type EyeLayers, type RenderOptions } from './types';

/**
 * Canvas 2D anaglyph compositor. For each eye: draw the layer through its affine
 * transform into a scratch canvas, tint it to the eye's channel colour scaled by
 * gain x contrast (source-in), then add it to the output with 'lighter'. Additive
 * blending of the two channels yields correct anaglyph output on a dark background.
 * Gamma is not supported here (use the WebGL backend); gain is linear.
 *
 * With `polarity: 'field'` the same scratch canvas is instead filled with the channel
 * colour and the layer is cut out of it, which reproduces a printed red/blue card.
 */
export class Canvas2dAnaglyphBackend {
  private out: HTMLCanvasElement | null = null;
  private outCtx: CanvasRenderingContext2D | null = null;
  private readonly scratch: HTMLCanvasElement;
  private readonly scratchCtx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private dpr = 1;

  constructor() {
    this.scratch = document.createElement('canvas');
    const ctx = this.scratch.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.scratchCtx = ctx;
  }

  attach(canvas: HTMLCanvasElement, width: number, height: number, dpr: number): void {
    this.out = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.outCtx = ctx;
    this.resize(width, height, dpr);
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    if (this.out) {
      this.out.width = Math.max(1, Math.round(width * dpr));
      this.out.height = Math.max(1, Math.round(height * dpr));
    }
    this.scratch.width = Math.max(1, Math.round(width * dpr));
    this.scratch.height = Math.max(1, Math.round(height * dpr));
  }

  composite(layers: EyeLayers, options: RenderOptions): void {
    const ctx = this.outCtx;
    if (!ctx) return;
    const { width, height, dpr } = this;
    const field = options.polarity === 'field';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    // In field mode the two channel fields supply the whole background, so the neutral
    // backdrop stays black to avoid lifting the levels.
    const bg = field ? 0 : options.backgroundGray;
    ctx.fillStyle = `rgb(${bg},${bg},${bg})`;
    ctx.fillRect(0, 0, this.scratch.width, this.scratch.height);

    for (const eye of ['left', 'right'] as const) {
      const layer = layers[eye];
      const channel = options.channels[eye];
      const contrast = Math.max(0, Math.min(1, options.contrast[eye]));
      // Field mode: the channel colour paints the whole field at its gain and the contrast
      // decides how deep the content is cut out of it. Additive mode keeps gain x contrast,
      // because there the colour *is* the stimulus.
      const intensity = field ? channel.gain : channel.gain * contrast;
      const [r, g, b] = channelColor(channel.channel, intensity);
      const s = this.scratchCtx;
      s.setTransform(1, 0, 0, 1, 0, 0);
      s.globalCompositeOperation = 'source-over';
      s.globalAlpha = 1;
      s.clearRect(0, 0, this.scratch.width, this.scratch.height);
      const m = transformToMatrix(options.transforms[eye], width / 2, height / 2);
      // Layer backing store is dpr-scaled; map CSS coords -> device coords.
      const drawLayer = () => {
        s.setTransform(m[0] * dpr, m[1] * dpr, m[2] * dpr, m[3] * dpr, m[4] * dpr, m[5] * dpr);
        s.drawImage(layer, 0, 0, layer.width, layer.height, 0, 0, width, height);
        s.setTransform(1, 0, 0, 1, 0, 0);
      };
      if (field) {
        // 1. A white field. 2. 'difference' over an opaque white backdrop yields 255 - a*C
        //    (canvas blend formula), i.e. 1 - coverage once globalAlpha carries the contrast.
        //    That is the "hole" every eye sees its own picture through.
        s.fillStyle = '#fff';
        s.fillRect(0, 0, this.scratch.width, this.scratch.height);
        s.globalCompositeOperation = 'difference';
        s.globalAlpha = contrast;
        drawLayer();
        s.globalAlpha = 1;
        // 3. Tint, so the left field is red-only and the right one blue-only.
        s.globalCompositeOperation = 'multiply';
        s.fillStyle = `rgb(${r},${g},${b})`;
        s.fillRect(0, 0, this.scratch.width, this.scratch.height);
      } else {
        // 1. The eye's grayscale layer.
        drawLayer();
        // 2. Multiply by the channel colour, so each shape keeps its own gray level
        //    (a 50% frame stays at 50%). 'source-in' would discard luminance.
        s.globalCompositeOperation = 'multiply';
        s.fillStyle = `rgb(${r},${g},${b})`;
        s.fillRect(0, 0, this.scratch.width, this.scratch.height);
        // 3. Multiply also painted the empty areas; keep only where the layer has content.
        s.globalCompositeOperation = 'destination-in';
        drawLayer();
      }
      s.globalCompositeOperation = 'source-over';
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(this.scratch, 0, 0);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  dispose(): void {
    this.out = null;
    this.outCtx = null;
  }
}
