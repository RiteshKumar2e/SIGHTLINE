/** Flat-ground pinhole camera. All range maths is done in inverse distance. */
import { radians } from '../utils/numbers.js'

export interface CameraOptions {
  width: number
  height: number
  hfovDeg: number
  mountHeight: number
  horizonFrac?: number
  focalPx?: number | null
}

export class Camera {
  private readonly tilt: number

  constructor(
    readonly f: number,
    readonly cx: number,
    readonly cy: number,
    readonly horizon: number,      // image row of the horizon, px
    readonly mountHeight: number,  // metres above the road
    readonly width: number,
    readonly height: number,
  ) {
    this.tilt = Math.atan((horizon - cy) / f)
  }

  static create(o: CameraOptions): Camera {
    const f = o.focalPx || o.width / 2 / Math.tan(radians(o.hfovDeg) / 2)
    return new Camera(f, o.width / 2, o.height / 2, (o.horizonFrac ?? 0.5) * o.height, o.mountHeight, o.width, o.height)
  }

  withHorizon(row: number): Camera {
    return new Camera(this.f, this.cx, this.cy, row, this.mountHeight, this.width, this.height)
  }

  /** Inverse ground distance (1/m) for image row v. Zero at and above the horizon. */
  rho(v: number): number {
    const below = Math.atan((v - this.cy) / this.f) - this.tilt
    return Math.max(Math.tan(Math.max(below, 0)) / this.mountHeight, 0)
  }

  /** Image row where flat ground at distance d (m) appears. */
  row(d: number): number {
    return this.cy + this.f * Math.tan(Math.atan(this.mountHeight / d) + this.tilt)
  }

  col(x: number, d: number): number {
    return this.cx + (this.f * x) / d
  }

  lateral(u: number, d: number): number {
    return ((u - this.cx) * d) / this.f
  }
}
