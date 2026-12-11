/** The few image operations the pipeline needs, in plain Kotlin. No OpenCV library is shipped with the app. */
package org.sightline.engine.vision

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/** 8-bit pixels, interleaved, with `channels` values each. Three channels are blue, green, red. */
class Image(val data: ByteArray, val width: Int, val height: Int, val channels: Int = 3) {
    init { require(width > 0 && height > 0 && data.size == width * height * channels) { "frame size does not match its pixels" } }
}
class Mask(val data: BooleanArray, val width: Int, val height: Int)
class Grid(val data: FloatArray, val width: Int, val height: Int)

/** For each target cell: which source cells it draws from, and how much. */
private class Weights(val from: IntArray, val offset: IntArray, val share: FloatArray)

private fun areaWeights(src: Int, dst: Int): Weights {
    val k = src.toDouble() / dst
    val from = IntArray(dst)
    val offset = IntArray(dst + 1)
    val share = ArrayList<Float>()
    for (i in 0 until dst) {
        val a = i * k
        val b = min(a + k, src.toDouble())
        val first = min(floor(a + 1e-9).toInt(), src - 1)
        val end = max(min(ceil(b - 1e-9).toInt(), src), first + 1)
        from[i] = first
        for (j in first until end) share.add(((min(b, j + 1.0) - max(a, j.toDouble())) / (b - a)).toFloat())
        offset[i + 1] = share.size
    }
    return Weights(from, offset, share.toFloatArray())
}

private fun linearWeights(src: Int, dst: Int): Weights {
    val k = src.toDouble() / dst
    val from = IntArray(dst)
    val share = FloatArray(dst * 2)
    for (i in 0 until dst) {
        val x = (i + 0.5) * k - 0.5
        var at = floor(x).toInt()
        var t = x - at
        if (at < 0) { at = 0; t = 0.0 }
        if (at >= src - 1) { at = max(src - 2, 0); t = if (src == 1) 0.0 else 1.0 }
        from[i] = at
        share[2 * i] = (1 - t).toFloat()
        share[2 * i + 1] = t.toFloat()
    }
    return Weights(from, IntArray(dst + 1) { 2 * it }, share)
}

/** Rows first, then columns, with source rows read once each. `put` receives finished rows. */
private inline fun separable(sw: Int, sh: Int, dw: Int, dh: Int, ch: Int, x: Weights, y: Weights, read: (Int) -> Float, put: (Int, FloatArray) -> Unit) {
    val n = dw * ch
    val acc = FloatArray(n)
    val cached = IntArray(2) { -1 }
    val lines = Array(2) { FloatArray(n) }
    for (r in 0 until dh) {
        acc.fill(0f)
        for (j in y.offset[r] until y.offset[r + 1]) {
            val row = y.from[r] + j - y.offset[r]
            if (row >= sh) continue
            val slot = row and 1
            val line = lines[slot]
            if (cached[slot] != row) {
                cached[slot] = row
                val base = row * sw * ch
                for (c in 0 until dw) {
                    val a = x.offset[c]
                    val b = x.offset[c + 1]
                    for (q in 0 until ch) {
                        var s = 0f
                        for (i in a until b) {
                            val col = x.from[c] + i - a
                            if (col < sw) s += x.share[i] * read(base + col * ch + q)
                        }
                        line[c * ch + q] = s
                    }
                }
            }
            val w = y.share[j]
            for (i in 0 until n) acc[i] += w * line[i]
        }
        put(r, acc)
    }
}

fun resize(img: Image, width: Int, height: Int, area: Boolean): Image {
    if (img.width == width && img.height == height) return img
    val ch = img.channels
    val out = ByteArray(width * height * ch)
    val x = if (area) areaWeights(img.width, width) else linearWeights(img.width, width)
    val y = if (area) areaWeights(img.height, height) else linearWeights(img.height, height)
    val src = img.data
    separable(img.width, img.height, width, height, ch, x, y, { (src[it].toInt() and 255).toFloat() }) { r, line ->
        val at = r * width * ch
        for (i in line.indices) out[at + i] = min((line[i] + 0.5f).toInt(), 255).toByte()
    }
    return Image(out, width, height, ch)
}

fun resize(g: Grid, width: Int, height: Int): Grid {
    if (g.width == width && g.height == height) return Grid(g.data.copyOf(), width, height)
    val out = FloatArray(width * height)
    val src = g.data
    separable(g.width, g.height, width, height, 1, linearWeights(g.width, width), linearWeights(g.height, height), { src[it] }) { r, line -> line.copyInto(out, r * width) }
    return Grid(out, width, height)
}

fun toGray(img: Image): Image {
    val d = img.data
    val out = ByteArray(img.width * img.height)
    var at = 0
    for (i in out.indices) {
        out[i] = (((d[at].toInt() and 255) * 1868 + (d[at + 1].toInt() and 255) * 9617 + (d[at + 2].toInt() and 255) * 4899 + 8192) shr 14).toByte()
        at += 3
    }
    return Image(out, img.width, img.height, 1)
}

/** One plane of a camera frame: samples `step` bytes apart, rows `stride` bytes apart. */
class Plane(val data: ByteArray, val stride: Int, val step: Int)

/**
 * A camera frame (YUV 4:2:0, full range BT.601 as Android cameras deliver it) as an upright picture. `rotation` is the clockwise turn
 * that makes it upright, as the camera reports it. Rotation happens here, so pixels are touched once.
 */
fun fromYuv(y: Plane, u: Plane, v: Plane, width: Int, height: Int, rotation: Int): Image {
    val turned = rotation == 90 || rotation == 270
    val w = if (turned) height else width
    val h = if (turned) width else height
    val out = ByteArray(w * h * 3)
    for (r in 0 until height) {
        val yr = r * y.stride
        val ur = (r shr 1) * u.stride
        val vr = (r shr 1) * v.stride
        // target index of column 0 in this row, and how far one source column moves it
        val start: Int
        val move: Int
        when (rotation) {
            90 -> { start = w - 1 - r; move = w }
            180 -> { start = (h - 1 - r) * w + w - 1; move = -1 }
            270 -> { start = (h - 1) * w + r; move = -w }
            else -> { start = r * w; move = 1 }
        }
        var at = start * 3
        for (c in 0 until width) {
            val l = y.data[yr + c * y.step].toInt() and 255
            val cb = (u.data[ur + (c shr 1) * u.step].toInt() and 255) - 128
            val cr = (v.data[vr + (c shr 1) * v.step].toInt() and 255) - 128
            out[at] = byte(l + ((454 * cb) shr 8))
            out[at + 1] = byte(l - ((88 * cb + 183 * cr) shr 8))
            out[at + 2] = byte(l + ((359 * cr) shr 8))
            at += move * 3
        }
    }
    return Image(out, w, h)
}

private fun byte(x: Int): Byte = (if (x < 0) 0 else if (x > 255) 255 else x).toByte()

fun threshold(g: Grid, t: Double): Mask {
    val limit = t.toFloat()
    return Mask(BooleanArray(g.data.size) { g.data[it] > limit }, g.width, g.height)
}

/** 8-connected components of at least `minArea` pixels, as lists of pixel indices in order of their first pixel. */
fun components(m: Mask, minArea: Int = 1): List<IntArray> {
    val w = m.width
    val h = m.height
    val left = m.data.copyOf()
    val queue = IntArray(left.size)
    val out = ArrayList<IntArray>()
    for (s in left.indices) {
        if (!left[s]) continue
        left[s] = false
        queue[0] = s
        var head = 0
        var tail = 1
        while (head < tail) {
            val p = queue[head++]
            val x = p % w
            val y = p / w
            for (yy in max(y - 1, 0)..min(y + 1, h - 1)) for (xx in max(x - 1, 0)..min(x + 1, w - 1)) {
                val q = yy * w + xx
                if (left[q]) { left[q] = false; queue[tail++] = q }
            }
        }
        if (tail >= minArea) out.add(queue.copyOf(tail))
    }
    return out
}

/** Clockwise from east. */
private val DX = intArrayOf(1, 1, 0, -1, -1, -1, 0, 1)
private val DY = intArrayOf(0, 1, 1, 1, 0, -1, -1, -1)

/** Walks once around the outside of the component whose first pixel in reading order is `start`. */
private fun border(m: Mask, start: Int): List<IntArray> {
    val w = m.width
    fun on(x: Int, y: Int) = x in 0 until w && y in 0 until m.height && m.data[y * w + x]
    val sx = start % w
    val sy = start / w
    val out = arrayListOf(intArrayOf(sx, sy))
    var x = sx
    var y = sy
    var from = 4 // the pixel to the west is off
    var firstMove = -1
    while (out.size <= m.data.size) {
        var dir = -1
        for (i in 1..8) {
            val d = (from + i) and 7
            if (on(x + DX[d], y + DY[d])) { dir = d; break }
        }
        if (dir < 0) return out // a single pixel
        if (x == sx && y == sy) { if (firstMove < 0) firstMove = dir else if (dir == firstMove) { out.removeAt(out.size - 1); return out } }
        x += DX[dir]
        y += DY[dir]
        out.add(intArrayOf(x, y))
        from = (dir + 4) and 7
    }
    return out
}

private fun areaOf(p: List<IntArray>): Double {
    var s = 0.0
    for (i in p.indices) { val a = p[i]; val b = p[(i + 1) % p.size]; s += a[0].toDouble() * b[1] - b[0].toDouble() * a[1] }
    return abs(s) / 2
}

/** Douglas-Peucker on an open run of points, ends kept. */
private fun simplify(p: List<IntArray>, a: Int, b: Int, eps: Double, keep: BooleanArray) {
    val stack = ArrayDeque<IntArray>()
    stack.add(intArrayOf(a, b))
    while (stack.isNotEmpty()) {
        val (i, j) = stack.removeLast()
        val ax = p[i][0].toDouble()
        val ay = p[i][1].toDouble()
        val bx = p[j % p.size][0] - ax
        val by = p[j % p.size][1] - ay
        val len = hypot(bx, by)
        var worst = eps
        var at = -1
        for (k in i + 1 until j) {
            val dx = p[k][0] - ax
            val dy = p[k][1] - ay
            val d = if (len == 0.0) hypot(dx, dy) else abs(dx * by - dy * bx) / len
            if (d > worst) { worst = d; at = k }
        }
        if (at >= 0) { keep[at] = true; stack.add(intArrayOf(i, at)); stack.add(intArrayOf(at, j)) }
    }
}

/** Outer outlines for drawing: largest first, simplified, in image pixels as x, y, x, y. */
fun outlines(m: Mask, scale: Double, limit: Int = 12, minArea: Double = 20.0): List<FloatArray> {
    val found = ArrayList<Pair<Double, FloatArray>>()
    for (c in components(m, minArea.toInt())) {
        val p = border(m, c[0])
        val area = areaOf(p)
        if (area < minArea) continue
        var far = 0
        var best = -1
        for (i in p.indices) { val dx = p[i][0] - p[0][0]; val dy = p[i][1] - p[0][1]; val d = dx * dx + dy * dy; if (d > best) { best = d; far = i } }
        val keep = BooleanArray(p.size)
        keep[0] = true
        keep[far] = true
        simplify(p, 0, far, 1.2, keep)
        simplify(p, far, p.size, 1.2, keep)
        val kept = p.filterIndexed { i, _ -> keep[i] }
        found.add(area to FloatArray(kept.size * 2) { ((kept[it / 2][it % 2] + 0.5) * scale).toFloat() })
    }
    return found.sortedByDescending { it.first }.take(limit).map { it.second }
}
