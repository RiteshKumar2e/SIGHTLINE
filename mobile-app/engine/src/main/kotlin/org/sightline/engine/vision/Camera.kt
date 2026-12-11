package org.sightline.engine.vision

import kotlin.math.atan
import kotlin.math.max
import kotlin.math.tan

/** Flat-ground pinhole camera. All range maths is done in inverse distance. */
class Camera(
    val f: Double,
    val cx: Double,
    val cy: Double,
    val horizon: Double,     // image row of the horizon, px
    val mountHeight: Double, // metres above the road
    val width: Int,
    val height: Int,
) {
    private val tilt = atan((horizon - cy) / f)

    fun withHorizon(row: Double) = Camera(f, cx, cy, row, mountHeight, width, height)

    /** Inverse ground distance (1/m) for image row v. Zero at and above the horizon. */
    fun rho(v: Double): Double = max(tan(max(atan((v - cy) / f) - tilt, 0.0)) / mountHeight, 0.0)

    /** Image row where flat ground at distance d (m) appears. */
    fun row(d: Double): Double = cy + f * tan(atan(mountHeight / d) + tilt)
    fun col(x: Double, d: Double): Double = cx + f * x / d
    fun lateral(u: Double, d: Double): Double = (u - cx) * d / f

    companion object {
        fun of(width: Int, height: Int, focalPx: Double, mountHeight: Double, horizonFrac: Double = 0.5) =
            Camera(focalPx, width / 2.0, height / 2.0, horizonFrac * height, mountHeight, width, height)

        /** Focal length in pixels of a side that spans `fovDeg`. */
        fun focal(side: Int, fovDeg: Double): Double = side / 2.0 / tan(Math.toRadians(fovDeg) / 2)
    }
}
