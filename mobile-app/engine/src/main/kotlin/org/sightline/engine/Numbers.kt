/** Small numeric helpers. Internals are SI; km/h exists only at the edges. */
package org.sightline.engine

import java.math.BigDecimal
import java.math.RoundingMode
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.sqrt

const val G = 9.81 // m/s^2

fun kmhToMs(v: Double): Double = v / 3.6
fun msToKmh(v: Double): Double = v * 3.6
fun clip(x: Double, lo: Double, hi: Double): Double = minOf(maxOf(x, lo), hi)

/** Rounds half to even, so image sizes match the reference implementation. */
fun roundEven(x: Double): Int = Math.rint(x).toInt()

fun round(x: Double, digits: Int = 0): Double {
    var k = 1.0
    repeat(digits) { k *= 10 }
    return floor(x * k + 0.5) / k
}

/** A number for a sentence. Never uses a locale, so stored text reads the same everywhere. */
fun fixed(x: Double, digits: Int = 0): String = BigDecimal(x).setScale(digits, RoundingMode.HALF_UP).toPlainString()

/** Percentile with linear interpolation, p in 0 to 100. NaN for no values. */
fun percentile(xs: DoubleArray, p: Double): Double {
    if (xs.isEmpty()) return Double.NaN
    val s = xs.copyOf().also { it.sort() }
    val at = (s.size - 1) * p / 100
    val i = floor(at).toInt()
    return s[i] + (s[minOf(i + 1, s.size - 1)] - s[i]) * (at - i)
}

/** The same for 8-bit pixels from `from` until `to`, by counting instead of sorting. */
fun percentile(xs: ByteArray, p: Double, from: Int = 0, to: Int = xs.size): Double {
    val n = to - from
    if (n <= 0) return Double.NaN
    val count = IntArray(256)
    for (i in from until to) count[xs[i].toInt() and 255]++
    fun value(k: Int): Int {
        var v = 0
        var seen = count[0]
        while (seen <= k) seen += count[++v]
        return v
    }
    val at = (n - 1) * p / 100
    val i = floor(at).toInt()
    val lo = value(i)
    return if (at == i.toDouble()) lo.toDouble() else lo + (value(i + 1) - lo) * (at - i)
}

fun median(xs: DoubleArray): Double = percentile(xs, 50.0)
fun span(xs: DoubleArray): Double = if (xs.isEmpty()) 0.0 else xs.max() - xs.min()

/** Piecewise linear interpolation, constant outside the table. */
fun interp(x: Double, xs: DoubleArray, ys: DoubleArray): Double {
    if (x <= xs[0]) return ys[0]
    for (i in 1 until xs.size) {
        if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1])
    }
    return ys.last()
}

class Line(val slope: Double, val intercept: Double, val r: Double)

/** Least-squares line y = slope x + intercept, with the correlation coefficient. */
fun fitLine(xs: DoubleArray, ys: DoubleArray): Line {
    val mx = xs.average()
    val my = ys.average()
    var sxx = 0.0
    var sxy = 0.0
    var syy = 0.0
    for (i in xs.indices) {
        val dx = xs[i] - mx
        val dy = ys[i] - my
        sxx += dx * dx
        sxy += dx * dy
        syy += dy * dy
    }
    val slope = sxy / sxx
    return Line(slope, my - slope * mx, sxy / sqrt(sxx * syy))
}

/** Solves A x = b in place by Gaussian elimination with partial pivoting. */
fun solve(a: Array<DoubleArray>, b: DoubleArray): DoubleArray {
    val n = b.size
    for (c in 0 until n) {
        var p = c
        for (r in c + 1 until n) if (abs(a[r][c]) > abs(a[p][c])) p = r
        a[c] = a[p].also { a[p] = a[c] }
        b[c] = b[p].also { b[p] = b[c] }
        for (r in c + 1 until n) {
            val f = a[r][c] / a[c][c]
            if (f == 0.0) continue
            for (k in c until n) a[r][k] -= f * a[c][k]
            b[r] -= f * b[c]
        }
    }
    val x = DoubleArray(n)
    for (r in n - 1 downTo 0) {
        var s = b[r]
        for (k in r + 1 until n) s -= a[r][k] * x[k]
        x[r] = s / a[r][r]
    }
    return x
}
