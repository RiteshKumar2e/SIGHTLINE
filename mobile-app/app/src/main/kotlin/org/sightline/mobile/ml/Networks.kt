package org.sightline.mobile.ml

import android.content.res.AssetManager
import android.os.SystemClock
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.sightline.engine.ml.ModelException
import org.sightline.engine.ml.ModelSpec
import org.sightline.engine.ml.Models
import org.sightline.engine.ml.Network
import org.sightline.engine.ml.NetworkEyes

sealed interface NetworkState {
    data object Idle : NetworkState
    data object Loading : NetworkState
    class Ready(val loadMs: Map<String, Long>) : NetworkState
    class Failed(val message: String) : NetworkState
}

/** Maps the networks from the installed app into memory, checks them and keeps them while monitoring runs. */
class Networks(private val assets: AssetManager) {
    private val flow = MutableStateFlow<NetworkState>(NetworkState.Idle)
    val state: StateFlow<NetworkState> = flow.asStateFlow()
    private var eyes: NetworkEyes? = null

    /** Takes a second or more. Call from the analysis thread. */
    @Synchronized
    fun load(): NetworkEyes {
        eyes?.let { return it }
        flow.value = NetworkState.Loading
        try {
            val ms = LinkedHashMap<String, Long>()
            fun one(spec: ModelSpec): Network {
                val t = SystemClock.elapsedRealtime()
                return Network.load(spec, map(spec)).also { ms[spec.key] = SystemClock.elapsedRealtime() - t }
            }
            val road = one(Models.ROAD)
            val objects = try { one(Models.OBJECTS) } catch (e: ModelException) { road.close(); throw e }
            return NetworkEyes(road, objects).also {
                it.warmUp()
                eyes = it
                flow.value = NetworkState.Ready(ms)
            }
        } catch (e: ModelException) {
            flow.value = NetworkState.Failed(e.message ?: "A network could not be loaded.")
            throw e
        }
    }

    private fun map(spec: ModelSpec): ByteBuffer = try {
        assets.openFd("networks/${spec.file}").use { fd ->
            FileInputStream(fd.fileDescriptor).channel.use { it.map(FileChannel.MapMode.READ_ONLY, fd.startOffset, fd.declaredLength) }
        }
    } catch (e: java.io.IOException) {
        throw ModelException("${spec.file} is missing from this installation. Install the app again.", e)
    }

    /** Gives about 100 MB back. Only while no picture is being analysed. */
    @Synchronized
    fun release() {
        eyes?.close()
        eyes = null
        if (flow.value is NetworkState.Ready) flow.value = NetworkState.Idle
    }
}
