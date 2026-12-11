/** The local database. Pictures are never stored in it, or anywhere else. */
package org.sightline.mobile.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Update
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

/** Null columns mean "not known", never zero. Times are wall clock in ms. */
@Entity(tableName = "sessions")
data class SessionRow(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val startedAt: Long,
    val endedAt: Long? = null,
    val interrupted: Boolean = false,      // the app was closed before monitoring was stopped
    val settings: String,                  // JSON of AppSettings at the start
    val frontCamera: Boolean,
    val networks: String,                  // file names and checksums
    val received: Int = 0,
    val analysed: Int = 0,
    val dropped: Int = 0,
    val failed: Int = 0,
    val valid: Int = 0,
    val risks: String = "{}",              // JSON: risk level to number of pictures
    val lowestAdviceKmh: Double? = null,
    val medianAdviceKmh: Double? = null,
    val medianAnalysisMs: Double? = null,
    val slowAnalysisMs: Double? = null,    // 95th percentile
    val medianDelayMs: Double? = null,     // camera to result
    val batteryStart: Int? = null,
    val batteryEnd: Int? = null,
    val events: Int = 0,
)

private const val SESSION = "sessionId"

@Entity(tableName = "readings", foreignKeys = [ForeignKey(SessionRow::class, ["id"], [SESSION], onDelete = ForeignKey.CASCADE)], indices = [Index(SESSION)])
data class ReadingRow(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val sessionId: Long,
    val at: Long,
    val state: String,
    val risk: String,
    val speedKmh: Double?,
    val speedSource: String,
    val adviceKmh: Double?,
    val distanceM: Double?,
    val distanceLowerM: Double?,
    val radiusM: Double?,
    val limiting: String,
    val roadScore: Double?,
    val light: String,
)

@Entity(tableName = "events", primaryKeys = [SESSION, "number"], foreignKeys = [ForeignKey(SessionRow::class, ["id"], [SESSION], onDelete = ForeignKey.CASCADE)])
data class EventRow(
    val sessionId: Long,
    val number: Int,
    val key: String,
    val severity: String,
    val stage: String,
    val title: String,
    val detail: String,
    val confidence: Double?,
    val startedAt: Long,
    val updatedAt: Long,
    val frames: Int,
    val evidence: String,                  // JSON of Evidence
)

@Entity(tableName = "sensor_readings", foreignKeys = [ForeignKey(SessionRow::class, ["id"], [SESSION], onDelete = ForeignKey.CASCADE)], indices = [Index(SESSION)])
data class SensorRow(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val sessionId: Long,
    val at: Long,
    val gpsState: String,
    val accuracyM: Double?,
    val speedAccuracyKmh: Double?,
    val fixAgeMs: Long?,
    val latitude: Double?,                 // only when the user asked to keep positions
    val longitude: Double?,
)

@Entity(tableName = "performance", foreignKeys = [ForeignKey(SessionRow::class, ["id"], [SESSION], onDelete = ForeignKey.CASCADE)], indices = [Index(SESSION)])
data class PerformanceRow(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val sessionId: Long,
    val at: Long,
    val analysisMs: Double?,
    val delayMs: Double?,
    val framesPerSecond: Double?,
    val dropped: Int,
    val cpuPercent: Double?,
    val memoryMb: Double?,
    val batteryPercent: Int?,
    val batteryC: Double?,
    val thermal: Int?,
    val reduced: Boolean,
)

@Entity(tableName = "networks")
data class NetworkRow(@PrimaryKey val key: String, val file: String, val version: String, val sha256: String, val license: String, val loadedAt: Long, val loadMs: Long)

@Entity(tableName = "reports", foreignKeys = [ForeignKey(SessionRow::class, ["id"], [SESSION], onDelete = ForeignKey.CASCADE)], indices = [Index(SESSION)])
data class ReportRow(@PrimaryKey(autoGenerate = true) val id: Long = 0, val sessionId: Long, val createdAt: Long, val format: String, val file: String)

@Entity(tableName = "settings")
data class SettingRow(@PrimaryKey val key: String, val value: String)

@Dao
interface SightlineDao {
    @Insert suspend fun add(s: SessionRow): Long
    @Update suspend fun update(s: SessionRow)
    @Query("SELECT * FROM sessions WHERE id = :id") suspend fun session(id: Long): SessionRow?
    @Query("SELECT * FROM sessions WHERE id = :id") fun watchSession(id: Long): Flow<SessionRow?>
    @Query("SELECT * FROM sessions WHERE endedAt IS NOT NULL ORDER BY startedAt DESC LIMIT 500") fun watchSessions(): Flow<List<SessionRow>>
    @Query("SELECT * FROM sessions WHERE endedAt IS NULL") suspend fun unfinished(): List<SessionRow>
    @Query("DELETE FROM sessions WHERE id = :id") suspend fun deleteSession(id: Long)
    @Query("DELETE FROM sessions") suspend fun deleteSessions()

    @Insert suspend fun add(r: ReadingRow)
    @Query("SELECT * FROM readings WHERE sessionId = :id ORDER BY at") suspend fun readings(id: Long): List<ReadingRow>
    @Upsert suspend fun put(e: EventRow)
    @Query("SELECT * FROM events WHERE sessionId = :id ORDER BY startedAt") fun watchEvents(id: Long): Flow<List<EventRow>>
    @Query("SELECT * FROM events WHERE sessionId = :id ORDER BY startedAt") suspend fun events(id: Long): List<EventRow>
    @Query("UPDATE events SET stage = 'RESOLVED' WHERE sessionId = :id") suspend fun resolveEvents(id: Long)
    @Insert suspend fun add(s: SensorRow)
    @Query("SELECT * FROM sensor_readings WHERE sessionId = :id ORDER BY at") suspend fun sensors(id: Long): List<SensorRow>
    @Insert suspend fun add(p: PerformanceRow)
    @Query("SELECT * FROM performance WHERE sessionId = :id ORDER BY at") suspend fun performance(id: Long): List<PerformanceRow>

    @Insert(onConflict = OnConflictStrategy.REPLACE) suspend fun put(n: NetworkRow)
    @Insert suspend fun add(r: ReportRow): Long
    @Query("SELECT * FROM reports ORDER BY createdAt DESC") fun watchReports(): Flow<List<ReportRow>>
    @Query("SELECT * FROM reports WHERE sessionId = :id") suspend fun reports(id: Long): List<ReportRow>
    @Query("SELECT * FROM reports") suspend fun allReports(): List<ReportRow>
    @Query("DELETE FROM reports WHERE id = :id") suspend fun deleteReport(id: Long)

    @Insert(onConflict = OnConflictStrategy.REPLACE) suspend fun put(s: SettingRow)
    @Query("SELECT value FROM settings WHERE `key` = :key") suspend fun setting(key: String): String?
}

@androidx.room.Database(
    entities = [SessionRow::class, ReadingRow::class, EventRow::class, SensorRow::class, PerformanceRow::class, NetworkRow::class, ReportRow::class, SettingRow::class],
    version = 1,
)
abstract class Database : RoomDatabase() {
    abstract fun dao(): SightlineDao

    companion object {
        fun open(context: Context): Database = Room.databaseBuilder(context, Database::class.java, "sightline.db").build()
        fun inMemory(context: Context): Database = Room.inMemoryDatabaseBuilder(context, Database::class.java).build()
    }
}
