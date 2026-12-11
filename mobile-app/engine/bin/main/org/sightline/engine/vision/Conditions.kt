/**
 * Image-condition cues from plain image statistics, and the daytime fog range. These are transparent rules, not a
 * trained weather classifier. Rain and wet surfaces are not inferred: the user declares the surface.
 */
package org.sightline.engine.vision

import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import org.sightline.engine.clip
import org.sightline.engine.percentile
import org.sightline.engine.roundEven

class Conditions(
    val light: String,       // day, dim or night
    val haze: Boolean,       // low contrast around the horizon
    val fogRange: Double?,   // m, meteorological visibility, daytime only
    val sharpness: Double,
    val horizonContrast: Double,
)

private fun mirror(i: Int, n: Int): Int = if (n == 1) 0 else if (i < 0) -i else if (i >= n) 2 * n - 2 - i else i

/** Variance of the 4-neighbour Laplacian. Low values mean blur or a featureless image. */
private fun laplacianVariance(g: Image): Double {
    val d = g.data
    val w = g.width
    val h = g.height
    fun at(i: Int) = d[i].toInt() and 255
    var s = 0L
    var s2 = 0L
    for (y in 0 until h) {
        val up = mirror(y - 1, h) * w
        val dn = mirror(y + 1, h) * w
        val row = y * w
        for (x in 0 until w) {
            val v = at(up + x) + at(dn + x) + at(row + mirror(x - 1, w)) + at(row + mirror(x + 1, w)) - 4 * at(row + x)
            s += v
            s2 += (v * v).toLong()
        }
    }
    val n = (w * h).toDouble()
    val m = s / n
    return s2 / n - m * m
}

/** Mean absolute horizontal Sobel gradient of rows y0 to y1. */
private fun horizontalContrast(g: Image, y0: Int, y1: Int): Double {
    val d = g.data
    val w = g.width
    val h = y1 - y0
    fun at(i: Int) = d[i].toInt() and 255
    var s = 0L
    for (y in 0 until h) {
        val a = (y0 + mirror(y - 1, h)) * w
        val b = (y0 + y) * w
        val c = (y0 + mirror(y + 1, h)) * w
        for (x in 0 until w) {
            val l = mirror(x - 1, w)
            val r = mirror(x + 1, w)
            s += abs(at(a + r) - at(a + l) + 2 * (at(b + r) - at(b + l)) + at(c + r) - at(c + l))
        }
    }
    return s.toDouble() / (w * h) / 4
}

private fun smooth(p: DoubleArray, sigma: Double): DoubleArray {
    val r = roundEven(sigma * 8 + 1) shr 1
    val k = DoubleArray(2 * r + 1) { exp(-((it - r) * (it - r)) / (2 * sigma * sigma)) }
    val total = k.sum()
    return DoubleArray(p.size) { i ->
        var s = 0.0
        for (j in k.indices) s += k[j] * p[mirror(i + j - r, p.size).coerceIn(0, p.size - 1)]
        s / total
    }
}

/**
 * Daytime fog visibility after Hautiere et al. (2006). With L(d) = L0 e^{-kd} + A (1 - e^{-kd}) and d proportional to
 * 1/(v - v_h), the road luminance profile has an inflection at v_i with k = 2 (v_i - v_h) / (f H). Visibility is
 * 3 / k at 5 % contrast. Null when the profile has no fog signature.
 */
private fun fogVisibility(gray: Image, cam: Camera, scale: Double): Double? {
    val h = gray.height
    val w = gray.width
    val vh = cam.horizon / scale
    val c = w shr 1
    val half = max(4, w shr 4)
    val prof = smooth(DoubleArray(h) { percentile(gray.data, 50.0, it * w + c - half, it * w + c + half) }, max(1.5, h / 120.0))
    val a = max(vh + 2, 0.0).toInt()
    val b = min(vh + 0.45 * h, h * 0.92).toInt()
    if (b - a < 12) return null
    // fog brightens upward, so the profile falls with the row below the horizon
    val grad = DoubleArray(min(b, h - 1) - a) { prof[a + it + 1] - prof[a + it] }
    val i = grad.indices.minBy { grad[it] }
    if (prof[a] - prof[b - 1] < 25 || i == 0 || i == grad.size - 1 || grad[i] > -0.35) return null
    // fog decays smoothly: most of the profile must fall monotonically
    if (grad.count { it < 0.15 }.toDouble() / grad.size < 0.85) return null
    val k = 2 * (a + i - vh) / (cam.f / scale * cam.mountHeight)
    return if (k > 0) 3 / k else null
}

/** `declared` is "day" or "night" when the user said so, else null. */
fun assess(img: Image, cam: Camera, declared: String? = null): Conditions {
    val s = max(1.0, img.width / 480.0)
    val gray = toGray(resize(img, roundEven(img.width / s), roundEven(img.height / s), area = true))
    val h = gray.height
    val luma = percentile(gray.data, 50.0)
    val vh = clip(cam.horizon / s, 0.15 * h, 0.85 * h).toInt()
    val contrast = horizontalContrast(gray, max(0.0, vh - 0.12 * h).toInt(), min(h.toDouble(), vh + 0.08 * h).toInt())
    // a shaded road under a bright sky is dark in the median but is not night
    val above = max(vh, 4) * gray.width
    val measured = if (luma < 50 && percentile(gray.data, 50.0, 0, above) < 70 && percentile(gray.data, 92.0, 0, above) < 130) "night" else if (luma < 75) "dim" else "day"
    // street lamps and auto-exposure defeat every brightness rule we tried, so a declaration wins
    val light = declared ?: measured
    val haze = light != "night" && contrast < 2.5
    return Conditions(light, haze, if (haze) fogVisibility(gray, cam, s) else null, laplacianVariance(gray), contrast)
}
