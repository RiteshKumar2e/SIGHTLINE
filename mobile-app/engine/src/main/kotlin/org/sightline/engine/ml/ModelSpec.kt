/** Where each network comes from, what it expects, and how its file is recognised. */
package org.sightline.engine.ml

import java.nio.ByteBuffer
import java.security.MessageDigest

/** -1: any size. */
class Contract(val input: String, val inputShape: LongArray, val outputs: Map<String, LongArray>)

class ModelSpec(
    val key: String,
    val file: String,
    val version: String,
    val sha256: String,          // of the file in this app
    val bytes: Long,
    val architecture: String,
    val role: String,
    val license: String,
    val trainedOn: String,
    val caveat: String,
    val sourceUrl: String,
    val sourceSha256: String,    // of the published file it was made from
    val contract: Contract,
)

object Models {
    val ROAD = ModelSpec(
        key = "road", file = "yolop_live.onnx", version = "YOLOP 320 x 320, published weights, free input size",
        sha256 = "a8c459136fd9435e86705a66761532ae1fac83ee4f8dc98ea27fdc8fdecd5220", bytes = 22_131_955,
        architecture = "YOLOP, CSPDarknet encoder with two segmentation decoders. Its vehicle detector was removed",
        role = "Drivable road and lane lines", license = "MIT", trainedOn = "BDD100K (United States)",
        caveat = "Not trained on Indian roads. Unpaved shoulders and unmarked roads are outside its training set.",
        sourceUrl = "https://github.com/hustvl/YOLOP/raw/main/weights/yolop-320-320.onnx",
        sourceSha256 = "86d6e8b6dfdef195c061e9bcad82d9487bb5ee1ac4a1cf9a3dc4736657a07369",
        contract = Contract("images", longArrayOf(1, 3, -1, -1), mapOf("drive_area_seg" to longArrayOf(1, 2, -1, -1), "lane_line_seg" to longArrayOf(1, 2, -1, -1))),
    )
    val OBJECTS = ModelSpec(
        key = "objects", file = "yolox_nano_live.onnx", version = "YOLOX Nano 0.1.1rc0, published weights, free input size",
        sha256 = "3f4e338c819e1727cc2240696b8354ede1fee76e866a883cd8934f8dfd4b6016", bytes = 3_647_724,
        architecture = "YOLOX Nano, anchor-free detector",
        role = "People, animals, two-wheelers and vehicles", license = "Apache-2.0", trainedOn = "COCO 2017",
        caveat = "COCO has no auto-rickshaw, tractor or cart class. Many people and cyclists are missed.",
        sourceUrl = "https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_nano.onnx",
        sourceSha256 = "c789161ed43c8269fcd4e67c67eeeb4e80c622da2eb296a20bc6007bd18a0b7d",
        contract = Contract("images", longArrayOf(1, 3, -1, -1), mapOf("output" to longArrayOf(1, -1, 85))),
    )
    val ALL = listOf(ROAD, OBJECTS)
}

/** A network file is missing, damaged or has the wrong tensors. The message is shown to the user. */
class ModelException(message: String, cause: Throwable? = null) : Exception(message, cause)

fun sha256(data: ByteBuffer): String {
    val d = MessageDigest.getInstance("SHA-256")
    d.update(data.duplicate().apply { rewind() })
    return d.digest().joinToString("") { "%02x".format(it) }
}

/** Throws when the file is not the one this app was built with. */
fun verify(spec: ModelSpec, data: ByteBuffer) {
    if (data.capacity().toLong() != spec.bytes) throw ModelException("${spec.file} is damaged: it has ${data.capacity()} bytes instead of ${spec.bytes}.")
    if (sha256(data) != spec.sha256) throw ModelException("${spec.file} is damaged: its checksum does not match.")
}

class TensorShape(val name: String, val isFloat: Boolean, val shape: LongArray)

/** Compares a loaded network with what this code expects. Returns the first mismatch, or null. */
fun contractError(c: Contract, inputs: List<TensorShape>, outputs: List<TensorShape>): String? {
    fun check(name: String, want: LongArray, list: List<TensorShape>): String? {
        val t = list.find { it.name == name } ?: return "tensor \"$name\" is missing"
        if (!t.isFloat) return "tensor \"$name\" is not float32"
        val ok = t.shape.size == want.size && want.indices.all { want[it] == -1L || want[it] == t.shape[it] }
        return if (ok) null else "tensor \"$name\" has shape ${t.shape.contentToString()}, expected ${want.contentToString()}"
    }
    return check(c.input, c.inputShape, inputs) ?: c.outputs.entries.firstNotNullOfOrNull { check(it.key, it.value, outputs) }
}
