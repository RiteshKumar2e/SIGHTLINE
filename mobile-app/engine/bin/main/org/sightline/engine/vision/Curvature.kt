/**
 * Road curvature and horizon from lane lines or road edges.
 *
 * On the ground plane each line i follows x = a_i + b z + kappa z^2 / 2. Heading b and curvature kappa are shared by
 * all lines, offsets a_i are not. Solved by Huber-reweighted least squares.
 */
package org.sightline.engine.vision

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt
import kotlin.math.tan
import org.sightline.engine.Line
import org.sightline.engine.fitLine
import org.sightline.engine.median
import org.sightline.engine.solve
import org.sightline.engine.span

private const val Z_MIN = 5.0
private const val Z_MAX = 45.0

/** kappa: 1/m, positive to the right. rms: lateral residual in m. extent: m of road the fit covers. */
class Path(val kappa: Double, val rms: Double, val extent: Double, val source: String)

/** Lateral position of the vehicle path at distance z. The vehicle starts on its own path. */
fun pathX(p: Path?, z: Double): Double = if (p == null) 0.0 else 0.5 * p.kappa * z * z

/** Points of one line, in image px, one per row. */
class Segment(val u: DoubleArray, val v: DoubleArray)

fun laneSegments(lane: Mask, scale: Double): List<Segment> = components(lane, 25).map { c ->
    val sum = LongArray(lane.height)
    val n = IntArray(lane.height)
    for (p in c) { val y = p / lane.width; sum[y] += (p % lane.width).toLong(); n[y]++ }
    // wide rows are horizontal marks such as stop lines
    val rows = n.indices.filter { n[it] > 0 && n[it] < 0.12 * lane.width }
    Segment(DoubleArray(rows.size) { (sum[rows[it]].toDouble() / n[rows[it]] + 0.5) * scale }, DoubleArray(rows.size) { (rows[it] + 0.5) * scale })
}

private fun edgeSegments(road: Mask, scale: Double): List<Segment> {
    val lu = ArrayList<Double>(); val lv = ArrayList<Double>()
    val ru = ArrayList<Double>(); val rv = ArrayList<Double>()
    val w = road.width
    for (r in 0 until road.height) {
        var first = -1
        var last = -1
        var n = 0
        for (x in 0 until w) if (road.data[r * w + x]) { if (first < 0) first = x; last = x; n++ }
        if (n < 4) continue
        if (first > 2) { lu.add((first + 0.5) * scale); lv.add((r + 0.5) * scale) }
        if (last < w - 3) { ru.add((last + 0.5) * scale); rv.add((r + 0.5) * scale) }
    }
    return listOf(Segment(lu.toDoubleArray(), lv.toDoubleArray()), Segment(ru.toDoubleArray(), rv.toDoubleArray())).filter { it.u.size >= 6 }
}

private fun fit(segments: List<Segment>, cam: Camera, source: String, minExtent: Double): Path? {
    val xs = ArrayList<Double>(); val zs = ArrayList<Double>(); val ids = ArrayList<Int>()
    var k = 0
    for (s in segments) {
        val z = ArrayList<Double>(); val x = ArrayList<Double>()
        for (i in s.v.indices) {
            val rho = cam.rho(s.v[i])
            if (rho > 1 / Z_MAX && rho < 1 / Z_MIN) { z.add(1 / rho); x.add(cam.lateral(s.u[i], 1 / rho)) }
        }
        if (z.size < 5 || z.max() - z.min() < 4 || x.all { abs(it) > 12 }) continue
        xs.addAll(x); zs.addAll(z); repeat(z.size) { ids.add(k) }
        k++
    }
    val x = xs.toDoubleArray()
    val z = zs.toDoubleArray()
    if (k == 0 || span(z) < minExtent) return null
    val n = x.size
    val p = k + 2
    val w0 = DoubleArray(n) { 1 / z[it] } // pixel noise grows with distance
    val w = w0.copyOf()
    var sol = DoubleArray(p)
    fun predict(i: Int) = sol[ids[i]] + sol[k] * z[i] + sol[k + 1] * 0.5 * z[i] * z[i]
    val at = IntArray(3)
    val value = DoubleArray(3)
    repeat(12) {
        val a = Array(p) { DoubleArray(p) }
        val b = DoubleArray(p)
        for (i in 0 until n) {
            val ww = w[i] * w[i]
            at[0] = ids[i]; value[0] = 1.0
            at[1] = k; value[1] = z[i]
            at[2] = k + 1; value[2] = 0.5 * z[i] * z[i]
            for (r in 0..2) {
                b[at[r]] += ww * value[r] * x[i]
                for (c in 0..2) a[at[r]][at[c]] += ww * value[r] * value[c]
            }
        }
        // light ridge on heading and curvature keeps short, near-straight fits stable
        a[k][k] += 0.25
        a[k + 1][k + 1] += 64.0
        sol = solve(a, b)
        val res = DoubleArray(n) { i -> abs(predict(i) - x[i]) }
        val s = max(median(res), 0.03)
        for (i in 0 until n) w[i] = w0[i] * sqrt(min(1.0, 1.5 * s / max(res[i], 1e-9)))
    }
    var e = 0.0
    var sw = 0.0
    for (i in 0 until n) { val ww = w[i] * w[i]; val d = predict(i) - x[i]; e += ww * d * d; sw += ww }
    val rms = sqrt(e / sw)
    return if (!(rms <= 0.8) || !sol[k + 1].isFinite()) null else Path(sol[k + 1], rms, span(z), source)
}

/** Curvature from lane lines, falling back to road edges. Null when neither fits. */
fun estimatePath(road: Mask, lane: List<Segment>, scale: Double, cam: Camera): Path? =
    fit(lane, cam, "lane lines", 12.0) ?: fit(edgeSegments(road, scale), cam, "road edges", 15.0)

/**
 * Row where the two lines bounding the vehicle's own lane converge. Only the nearest line on each side is used:
 * lines further out are often kerbs or merging lanes that are not parallel to the road.
 */
fun horizonFromLines(lane: List<Segment>, cam: Camera): Double? {
    var left: Line? = null // u = slope v + intercept
    var right: Line? = null
    val from = cam.horizon + 0.2 * (cam.height - cam.horizon)
    for (s in lane) {
        val at = s.v.indices.filter { s.v[it] > from }
        val u = DoubleArray(at.size) { s.u[at[it]] }
        val v = DoubleArray(at.size) { s.v[at[it]] }
        if (v.size < 8 || span(v) < 0.06 * cam.height) continue
        val l = fitLine(v, u)
        if (v.indices.sumOf { abs(l.slope * v[it] + l.intercept - u[it]) } / v.size >= 0.006 * cam.width) continue
        if (l.slope < 0) { if (left == null || l.slope > left.slope) left = l }
        else if (l.slope > 0 && (right == null || l.slope < right.slope)) right = l
    }
    if (left == null || right == null || right.slope - left.slope < 0.5) return null
    return (left.intercept - right.intercept) / (right.slope - left.slope)
}

/** Median-filtered horizon. Rejects values more than `maxDeg` from the configured row. */
class HorizonTracker(private val base: Camera, private val window: Int = 15, private val minSamples: Int = 5, maxDeg: Double = 4.0) {
    private val rows = ArrayDeque<Double>()
    private val maxPx = base.f * tan(Math.toRadians(maxDeg))

    fun update(row: Double?): Pair<Camera, String> {
        if (row != null && abs(row - base.horizon) <= maxPx) {
            rows.addLast(row)
            if (rows.size > window) rows.removeFirst()
        }
        return if (rows.size >= minSamples) base.withHorizon(median(rows.toDoubleArray())) to "lane convergence" else base to "configured"
    }
}
