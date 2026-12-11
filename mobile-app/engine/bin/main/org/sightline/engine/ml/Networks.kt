/** ONNX Runtime adapters, CPU only. Each checks the file's tensors before first use. */
package org.sightline.engine.ml

import ai.onnxruntime.OnnxJavaType
import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtException
import ai.onnxruntime.OrtSession
import ai.onnxruntime.TensorInfo
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import org.sightline.engine.roundEven
import org.sightline.engine.vision.Box
import org.sightline.engine.vision.Detection
import org.sightline.engine.vision.Grid
import org.sightline.engine.vision.Image
import org.sightline.engine.vision.RoadMasks
import org.sightline.engine.vision.resize

/** What the analyser needs to see. Replaceable in tests. */
interface Eyes {
    fun road(img: Image): RoadMasks
    fun objects(img: Image, side: Int): List<Detection>
}

/** Half the logical processors: more threads than fast cores only adds waiting and heat. */
fun defaultThreads(): Int = ceil(Runtime.getRuntime().availableProcessors() / 2.0).toInt().coerceIn(1, 4)

/** One loaded network. Not thread safe: the analysis thread owns it. */
class Network private constructor(val spec: ModelSpec, private val env: OrtEnvironment, private val session: OrtSession) : AutoCloseable {
    private var buffer: FloatBuffer = direct(0)

    /** A reused input buffer for 3 x height x width values. */
    fun input(width: Int, height: Int): FloatBuffer {
        val n = 3 * width * height
        if (buffer.capacity() != n) buffer = direct(n)
        buffer.clear()
        return buffer
    }

    fun <T> run(data: FloatBuffer, width: Int, height: Int, read: (OrtSession.Result) -> T): T {
        data.rewind()
        return OnnxTensor.createTensor(env, data, longArrayOf(1, 3, height.toLong(), width.toLong())).use { x ->
            session.run(mapOf(spec.contract.input to x)).use(read)
        }
    }

    override fun close() = session.close()

    companion object {
        private fun direct(n: Int) = ByteBuffer.allocateDirect(n * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()

        /** `data` is a direct buffer, such as a memory-mapped file, with the whole network. */
        fun load(spec: ModelSpec, data: ByteBuffer, threads: Int = defaultThreads()): Network {
            verify(spec, data)
            try {
                val env = OrtEnvironment.getEnvironment().apply { setTelemetry(false) }
                val session = OrtSession.SessionOptions().use { o ->
                    o.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
                    o.setIntraOpNumThreads(threads)
                    o.setInterOpNumThreads(1)
                    o.setExecutionMode(OrtSession.SessionOptions.ExecutionMode.SEQUENTIAL)
                    o.addConfigEntry("session.intra_op.allow_spinning", "0") // waiting threads must not heat the phone
                    env.createSession(data.duplicate().apply { rewind() }, o)
                }
                val bad = contractError(spec.contract, session.inputInfo.map { shapeOf(it.key, it.value.info) }, session.outputInfo.map { shapeOf(it.key, it.value.info) })
                if (bad != null) {
                    session.close()
                    throw ModelException("${spec.file}: $bad")
                }
                return Network(spec, env, session)
            } catch (e: OrtException) {
                throw ModelException("${spec.file} could not be loaded. ${e.message}", e)
            }
        }

        private fun shapeOf(name: String, info: Any): TensorShape {
            val t = info as? TensorInfo
            return TensorShape(name, t?.type == OnnxJavaType.FLOAT, t?.shape ?: LongArray(0))
        }
    }
}

private fun OrtSession.Result.tensor(name: String): OnnxTensor = get(name).orElse(null) as? OnnxTensor ?: throw ModelException("the network returned no \"$name\"")

private class Boxed(val img: Image, val ratio: Double, val w: Int, val h: Int)

/** Scales the image into the top-left of a width x height canvas filled with grey. */
private fun letterbox(img: Image, width: Int, height: Int): Boxed {
    val r = min(width.toDouble() / img.width, height.toDouble() / img.height)
    val w = max(1, roundEven(img.width * r))
    val h = max(1, roundEven(img.height * r))
    val small = resize(img, w, h, area = r < 1)
    if (w == width && h == height) return Boxed(small, r, w, h)
    val data = ByteArray(width * height * 3) { 114 }
    for (y in 0 until h) small.data.copyInto(data, y * width * 3, y * w * 3, (y + 1) * w * 3)
    return Boxed(Image(data, width, height), r, w, h)
}

/** The long side becomes `side`, and both sides a multiple of 32, as the networks need. */
private fun fitted(img: Image, side: Int): Boxed {
    val k = side.toDouble() / max(img.width, img.height)
    fun up(x: Int) = ceil(roundEven(x * k) / 32.0).toInt() * 32
    return letterbox(img, up(img.width), up(img.height))
}

private val MEAN = floatArrayOf(0.485f, 0.456f, 0.406f)
private val STD = floatArrayOf(0.229f, 0.224f, 0.225f)
private const val ROAD_SIDE = 320

/**
 * Foreground probability of a two-class head, cropped to the picture. The published network applies a softmax on top
 * of two sigmoids, which confines the share to [0.27, 0.73]; the log-odds recover the sigmoid difference.
 */
private fun foreground(t: OnnxTensor, width: Int, w: Int, h: Int): Grid {
    val d = t.floatBuffer
    val n = d.remaining() / 2
    val out = FloatArray(w * h)
    for (y in 0 until h) for (x in 0 until w) {
        val i = y * width + x
        val a = d.get(i)
        val b = d.get(n + i)
        val p = (b / max(a + b, 1e-6f)).coerceIn(1e-3f, 1 - 1e-3f)
        out[y * w + x] = ((ln(p / (1 - p)) + 1) / 2).coerceIn(0f, 1f)
    }
    return Grid(out, w, h)
}

/** Road and lane masks at up to 960 px across, from one look at the whole frame. */
fun segmentRoad(net: Network, img: Image): RoadMasks {
    val b = fitted(img, ROAD_SIDE)
    val x = net.input(b.img.width, b.img.height)
    val n = b.img.width * b.img.height
    for (c in 0..2) { // blue, green, red bytes to normalised red, green, blue planes
        val s = 1 / STD[c]
        for (i in 0 until n) x.put(((b.img.data[i * 3 + 2 - c].toInt() and 255) / 255f - MEAN[c]) * s)
    }
    val scale = max(1.0, img.width / 960.0)
    val gw = roundEven(img.width / scale)
    val gh = roundEven(img.height / scale)
    return net.run(x, b.img.width, b.img.height) {
        RoadMasks(resize(foreground(it.tensor("drive_area_seg"), b.img.width, b.w, b.h), gw, gh), resize(foreground(it.tensor("lane_line_seg"), b.img.width, b.w, b.h), gw, gh), scale)
    }
}

/** The COCO classes that matter on a road. */
private val CLASS_ID = intArrayOf(0, 1, 2, 3, 5, 7, 15, 16, 17, 18, 19, 20)
private val CLASS_NAME = arrayOf("person", "bicycle", "car", "motorcycle", "bus", "truck", "cat", "dog", "horse", "sheep", "cow", "elephant")

/** Keeps the best of overlapping boxes. */
fun suppress(found: List<Detection>, iou: Double): List<Detection> {
    val out = ArrayList<Detection>()
    for (d in found.sortedByDescending { it.score }) if (out.none { it.box.overlap(d.box) > iou }) out.add(d)
    return out
}

/** Decodes the raw head: one row of 85 values for each cell of the 8, 16 and 32 px grids. */
fun decodeObjects(o: FloatBuffer, width: Int, height: Int, ratio: Double, threshold: Double): List<Detection> {
    val cells = intArrayOf(8, 16, 32).sumOf { (width / it) * (height / it) }
    if (o.remaining() != cells * 85) throw ModelException("the detector returned ${o.remaining()} values instead of ${cells * 85}")
    val found = ArrayList<Detection>()
    var row = 0
    for (stride in intArrayOf(8, 16, 32)) {
        val k = stride / ratio
        for (gy in 0 until height / stride) for (gx in 0 until width / stride) {
            var score = 0f
            var best = -1
            val here = o.get(row + 4)
            if (here > threshold) for (c in CLASS_ID.indices) {
                val s = here * o.get(row + 5 + CLASS_ID[c])
                if (s > score) { score = s; best = c }
            }
            if (score > threshold) {
                val cx = (o.get(row) + gx) * k
                val cy = (o.get(row + 1) + gy) * k
                val w = exp(o.get(row + 2).toDouble()) * k
                val h = exp(o.get(row + 3).toDouble()) * k
                found.add(Detection(CLASS_NAME[best], score.toDouble(), Box(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)))
            }
            row += 85
        }
    }
    return suppress(found, 0.45)
}

const val OBJECT_SIDE = 416

fun detectObjects(net: Network, img: Image, side: Int = OBJECT_SIDE, threshold: Double = 0.35): List<Detection> {
    val b = fitted(img, side)
    val x = net.input(b.img.width, b.img.height)
    val n = b.img.width * b.img.height
    for (c in 0..2) for (i in 0 until n) x.put((b.img.data[i * 3 + c].toInt() and 255).toFloat())
    return net.run(x, b.img.width, b.img.height) { decodeObjects(it.tensor("output").floatBuffer, b.img.width, b.img.height, b.ratio, threshold) }
}

class NetworkEyes(private val road: Network, private val objects: Network) : Eyes, AutoCloseable {
    override fun road(img: Image) = segmentRoad(road, img)
    override fun objects(img: Image, side: Int) = detectObjects(objects, img, side)

    /** The first run is slow because buffers are created, so it happens on an empty picture before monitoring. */
    fun warmUp() {
        val grey = Image(ByteArray(640 * 360 * 3) { 114 }, 640, 360)
        road(grey)
        objects(grey, OBJECT_SIDE)
    }

    override fun close() {
        road.close()
        objects.close()
    }
}
