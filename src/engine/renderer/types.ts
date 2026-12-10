import type { EyeTransform } from '../affine';
import type { Eye } from '../units';

export type { Eye };

/**
 * Anaglyph filter channel. All mapping is runtime data from calibration.
 * - 'red'  : long-wavelength filter (common to every anaglyph pair)
 * - 'blue' : narrow-band blue filter (generic "red-blue" glasses)
 * - 'cyan' : blue+green filter (classic "red-cyan" glasses)
 *
 * 'blue' and 'cyan' are kept as separate channels because the filter pass-bands differ:
 * feeding a red-cyan (blue+green) channel to a narrow blue filter, or the reverse, loses
 * brightness and separation. The default pair is red/blue.
 */
export type ChannelName = 'red' | 'blue' | 'cyan';

/** The non-red half of the pair currently in use, given the lens type. */
export type PartnerChannel = 'blue' | 'cyan';

export interface ChannelSettings {
  channel: ChannelName;
  /** 0..1 multiplier on the channel's intensity (ghosting reduction). */
  gain: number;
  /** Gamma applied to the eye's layer luminance (WebGL backend only). */
  gamma: number;
}

export interface EyeChannelMap {
  left: ChannelSettings;
  right: ChannelSettings;
}

export const DEFAULT_CHANNEL_MAP: EyeChannelMap = {
  left: { channel: 'red', gain: 1, gamma: 1 },
  right: { channel: 'blue', gain: 1, gamma: 1 },
};

/** Normal anaglyph pairing: red in one eye, blue (or cyan) in the other. */
export function isRedChannel(channel: ChannelName): boolean {
  return channel === 'red';
}

/** Which eye carries the red filter for this map. */
export function redEyeOf(channels: EyeChannelMap): 'left' | 'right' {
  return channels.left.channel === 'red' ? 'left' : 'right';
}

/** The paired non-red channel currently in use ('blue' unless a cyan profile was calibrated). */
export function partnerChannelOf(channels: EyeChannelMap): PartnerChannel {
  const left = channels.left.channel;
  const right = channels.right.channel;
  return left === 'cyan' || right === 'cyan' ? 'cyan' : 'blue';
}

/**
 * How the two eye layers are combined.
 *
 * - `additive`: bright content on a dark neutral field (classic digital anaglyph). Comfortable
 *   to look at, but a narrow-band blue filter only ever passes one primary, so the blue eye's
 *   picture is a small fraction of the red eye's luminance. That imbalance is exactly what the
 *   brain resolves by suppressing the blue eye.
 * - `field`: each eye gets its own channel colour as a full-field background and that eye's
 *   content is punched out of it (dark-on-bright). This is how printed red/blue test cards are
 *   built: the two fields add up to magenta, and every target is a dark hole that only one eye
 *   can see. Both eyes then work at their channel's peak output and every target has identical
 *   (maximal) contrast in both eyes.
 *
 * In `field` mode `contrast` modulates how deep the hole is, not the field brightness, so the
 * dichoptic balance semantics are preserved.
 */
export type Polarity = 'field' | 'additive';

/** Matches printed red/blue cards, so the on-screen picture and the card look the same. */
export const DEFAULT_POLARITY: Polarity = 'field';

export interface RenderOptions {
  transforms: { left: EyeTransform; right: EyeTransform };
  channels: EyeChannelMap;
  /** Per-eye stimulus contrast 0..1 (dichoptic balance). */
  contrast: { left: number; right: number };
  /** Neutral dark background (0..255 gray). Red filters leak green; keep it dark. */
  backgroundGray: number;
  /** Defaults to `additive` when omitted, so un-migrated callers keep the old look. */
  polarity?: Polarity;
}

export interface EyeLayers {
  left: HTMLCanvasElement;
  right: HTMLCanvasElement;
}

export type RendererId = 'anaglyph-canvas2d' | 'anaglyph-webgl' | 'sbs' | 'webxr';

export interface StereoRenderer {
  readonly id: RendererId;
  readonly supported: boolean;
  /** Bind the output canvas. width/height are CSS px; dpr sizes the backing store. */
  attach(canvas: HTMLCanvasElement, width: number, height: number, dpr: number): void;
  resize(width: number, height: number, dpr: number): void;
  /** Composite the two eye layers into the output canvas. */
  composite(layers: EyeLayers, options: RenderOptions): void;
  dispose(): void;
}

/**
 * Peak output of each channel, matching the palette of a printed red/blue card:
 * red `#FF0000`, blue `#0000FF`, and both fields adding up to magenta `#FF00FF`.
 * Green stays at 0 for red/blue — a narrow blue filter must not be fed any green, and the red
 * filter blocks it anyway, so a green component would only add crosstalk.
 */
export function channelRgb(channel: ChannelName): [number, number, number] {
  if (channel === 'red') return [255, 0, 0];
  if (channel === 'blue') return [0, 0, 255];
  return [0, 255, 255];
}

export function channelColor(channel: ChannelName, intensity: number): [number, number, number] {
  const k = Math.max(0, Math.min(1, intensity));
  const peak = channelRgb(channel);
  return [
    Math.round(peak[0] * k),
    Math.round(peak[1] * k),
    Math.round(peak[2] * k),
  ];
}
