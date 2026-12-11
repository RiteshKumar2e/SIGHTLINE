package org.sightline.mobile.camera

import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.os.SystemClock
import android.util.Size
import androidx.annotation.OptIn
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraState
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.lifecycle.awaitInstance
import androidx.lifecycle.LifecycleOwner
import java.nio.ByteBuffer
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.atan
import org.sightline.engine.vision.Image
import org.sightline.engine.vision.Plane
import org.sightline.engine.vision.fromYuv

/** One camera picture, copied so that the camera gets its own memory back at once. The arrays are reused. */
class RawFrame {
    private val planes = arrayOfNulls<ByteArray>(3)
    private val strides = IntArray(3)
    private val steps = IntArray(3)
    private var width = 0
    private var height = 0
    private var rotation = 0
    /** When the picture was taken, on the clock that runs since the phone started. */
    var takenAt = 0L
        private set

    fun copy(p: ImageProxy, takenAt: Long) {
        width = p.width
        height = p.height
        rotation = p.imageInfo.rotationDegrees
        this.takenAt = takenAt
        p.planes.forEachIndexed { i, plane ->
            val b: ByteBuffer = plane.buffer.duplicate().apply { rewind() }
            // the last row may lack its padding, so the array is sized for full rows
            val need = plane.rowStride * (if (i == 0) height else (height + 1) / 2)
            val to = planes[i]?.takeIf { it.size >= need } ?: ByteArray(need).also { planes[i] = it }
            b.get(to, 0, minOf(b.remaining(), need))
            strides[i] = plane.rowStride
            steps[i] = plane.pixelStride
        }
    }

    fun upright(): Image {
        fun plane(i: Int) = Plane(planes[i]!!, strides[i], steps[i])
        return fromYuv(plane(0), plane(1), plane(2), width, height, rotation)
    }
}

/** Receives every camera picture on the camera thread. Must return quickly. */
fun interface FrameSink { fun onFrame(p: ImageProxy, takenAt: Long) }

class NoCameraException(message: String) : Exception(message)

/** The real camera, through CameraX. There is no other source of pictures in this app. */
class CameraFeed(private val context: Context) {
    private val thread: ExecutorService = Executors.newSingleThreadExecutor { Thread(it, "camera") }
    private var provider: ProcessCameraProvider? = null
    private var camera: Camera? = null
    private var analysis: ImageAnalysis? = null
    private var preview: Preview? = null
    private var surface: Preview.SurfaceProvider? = null
    private var rotation = 0

    private fun selector(front: Boolean) = if (front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA

    private suspend fun provider() = provider ?: ProcessCameraProvider.awaitInstance(context).also { provider = it }

    /** Call on the main thread. `onState` hears about a camera that is taken away or comes back. */
    suspend fun open(owner: LifecycleOwner, front: Boolean, sink: FrameSink, onState: (CameraState) -> Unit): Camera {
        val p = try { provider() } catch (e: Exception) { throw NoCameraException("The camera could not be started. ${e.message}") }
        if (!p.hasCamera(selector(front))) throw NoCameraException(if (front) "This phone has no front camera." else "This phone has no back camera.")
        close()
        val wide = ResolutionSelector.Builder().setAspectRatioStrategy(AspectRatioStrategy.RATIO_16_9_FALLBACK_AUTO_STRATEGY)
        val look = ImageAnalysis.Builder()
            .setResolutionSelector(wide.setResolutionStrategy(ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER)).build())
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).setTargetRotation(rotation).build()
        val show = Preview.Builder().setResolutionSelector(ResolutionSelector.Builder().setAspectRatioStrategy(AspectRatioStrategy.RATIO_16_9_FALLBACK_AUTO_STRATEGY).build()).setTargetRotation(rotation).build()
        show.surfaceProvider = surface
        val c = try { p.bindToLifecycle(owner, selector(front), show, look) } catch (e: Exception) { throw NoCameraException("The camera could not be opened. ${e.message}") }
        val toElapsed = clockOffset(c)
        look.setAnalyzer(thread) { frame ->
            frame.use {
                val now = SystemClock.elapsedRealtime()
                val taken = it.imageInfo.timestamp / 1_000_000 + toElapsed()
                // some cameras give no usable time; then the moment of arrival is the best that is known
                sink.onFrame(it, if (now - taken in 0..5000) taken else now)
            }
        }
        c.cameraInfo.cameraState.observe(owner) { onState(it) }
        camera = c
        analysis = look
        preview = show
        return c
    }

    /** Cameras stamp their pictures on one of two clocks. Returns what to add to reach the one that counts deep sleep. */
    @OptIn(ExperimentalCamera2Interop::class)
    private fun clockOffset(c: Camera): () -> Long {
        val source = runCatching { Camera2CameraInfo.from(c.cameraInfo).getCameraCharacteristic(CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE) }.getOrNull()
        return if (source == CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE_REALTIME) ({ 0L }) else ({ SystemClock.elapsedRealtime() - System.nanoTime() / 1_000_000 })
    }

    /** The viewport comes and goes with the screen. The analysis does not depend on it. */
    fun show(s: Preview.SurfaceProvider?) {
        surface = s
        preview?.surfaceProvider = s
    }

    fun turn(displayRotation: Int) {
        rotation = displayRotation
        analysis?.targetRotation = displayRotation
        preview?.targetRotation = displayRotation
    }

    fun close() {
        analysis?.clearAnalyzer()
        provider?.unbindAll()
        camera = null
        analysis = null
        preview = null
    }
}

/**
 * Field of view along the long side, from the size of the sensor and the focal length that the phone reports. Null when it reports neither.
 * Video stabilisation crops the picture a little and is not included.
 */
fun reportedFov(context: Context, front: Boolean): Double? = runCatching {
    val m = context.getSystemService(CameraManager::class.java)
    val facing = if (front) CameraCharacteristics.LENS_FACING_FRONT else CameraCharacteristics.LENS_FACING_BACK
    val c = m.cameraIdList.map { m.getCameraCharacteristics(it) }.first { it.get(CameraCharacteristics.LENS_FACING) == facing }
    val size = c.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE)!!
    val pixels = c.get(CameraCharacteristics.SENSOR_INFO_PIXEL_ARRAY_SIZE)!!
    val active = c.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE)!!
    val focal = c.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)!!.first()
    Math.toDegrees(2 * atan(size.width.toDouble() * active.width() / pixels.width / (2 * focal)))
}.getOrNull()?.takeIf { it in 20.0..150.0 }
