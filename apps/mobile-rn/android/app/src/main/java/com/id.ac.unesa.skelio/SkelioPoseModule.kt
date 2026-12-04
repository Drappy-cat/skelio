package id.ac.unesa.skelio

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import ai.onnxruntime.TensorInfo
import ai.onnxruntime.providers.NNAPIFlags
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.util.Log
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.security.MessageDigest
import java.util.Collections
import java.util.EnumSet
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

class SkelioPoseModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  companion object {
    private const val TAG = "SkelioPose"
    private const val BUNDLED_ASSET_PATH = "models/yolo11n_pose_256.onnx"
    private const val CACHED_MODEL_FILENAME = "yolo11n_pose_256.onnx"
    private const val META_FILENAME = "model_meta_v2.json"
    private const val MIN_VALID_MODEL_BYTES = 100_000L
  }

  private val executor = Executors.newSingleThreadExecutor { runnable ->
    Thread(runnable, "skelio-local-ort").apply {
      priority = Thread.MAX_PRIORITY
    }
  }

  private val cacheDir: File by lazy {
    File(reactContext.filesDir, "model_cache").apply { mkdirs() }
  }
  private val cachedModelFile: File by lazy { File(cacheDir, CACHED_MODEL_FILENAME) }
  private val metaFile: File by lazy { File(cacheDir, META_FILENAME) }
  private val framePath0: String by lazy {
    File(reactContext.cacheDir, "skelio_local_frame_0.jpg").absolutePath
  }
  private val framePath1: String by lazy {
    File(reactContext.cacheDir, "skelio_local_frame_1.jpg").absolutePath
  }

  private var ortEnv: OrtEnvironment? = null
  private var ortSession: OrtSession? = null
  private var inputName: String = "images"
  private var outputName: String = "output0"
  private var imgsz: Int = 256
  private var numKpts: Int = 17
  private var kptDims: Int = 3
  private var numClasses: Int = 1
  private var numThreads: Int = 2
  private var epName: String = "CPU-2T"

  private var cachedModelName: String = CACHED_MODEL_FILENAME
  private var cachedSource: String = "bundled"
  private var cachedSha256: String = ""
  private var cachedSizeBytes: Long = 0L
  private var cachedUpdatedAtMs: Long = 0L

  // Reusable preprocessing & output buffers (zero per-frame GC churn)
  private var letterboxBitmap: Bitmap? = null
  private var letterboxCanvas: Canvas? = null
  private val resizePaint = Paint(Paint.FILTER_BITMAP_FLAG)
  private val dstRect = Rect()
  private val decodeOpts =
      BitmapFactory.Options().apply {
        inPreferredConfig = Bitmap.Config.ARGB_8888
        inScaled = false
      }
  private var pixelBuf: IntArray = IntArray(0)
  private var floatArr: FloatArray = FloatArray(0)
  private var inputFloatBuf: FloatBuffer? = null
  private var outFlatBuf: FloatArray = FloatArray(0)

  override fun getName(): String = "SkelioPose"

  private fun computeSha256(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    FileInputStream(file).use { fis ->
      val buf = ByteArray(64 * 1024)
      while (true) {
        val read = fis.read(buf)
        if (read <= 0) break
        digest.update(buf, 0, read)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
  }

  private fun saveMeta(
      modelName: String,
      source: String,
      sha256: String,
      sizeBytes: Long,
      updatedAtMs: Long,
  ) {
    cachedModelName = modelName
    cachedSource = source
    cachedSha256 = sha256
    cachedSizeBytes = sizeBytes
    cachedUpdatedAtMs = updatedAtMs
    try {
      val obj = JSONObject()
      obj.put("modelName", modelName)
      obj.put("source", source)
      obj.put("sha256", sha256)
      obj.put("sizeBytes", sizeBytes)
      obj.put("updatedAtMs", updatedAtMs)
      metaFile.writeText(obj.toString())
    } catch (_: Exception) {
    }
  }

  private fun loadMetaFromDisk() {
    if (!metaFile.exists()) return
    try {
      val obj = JSONObject(metaFile.readText())
      cachedModelName = obj.optString("modelName", CACHED_MODEL_FILENAME)
      cachedSource = obj.optString("source", "bundled")
      cachedSha256 = obj.optString("sha256", "")
      cachedSizeBytes = obj.optLong("sizeBytes", cachedModelFile.length())
      cachedUpdatedAtMs = obj.optLong("updatedAtMs", cachedModelFile.lastModified())
    } catch (_: Exception) {
    }
  }

  private fun ensureSeededModelOnDisk(): File {
    if (cachedModelFile.exists() && cachedModelFile.length() >= MIN_VALID_MODEL_BYTES) {
      loadMetaFromDisk()
      if (cachedSha256.isBlank() || cachedSizeBytes != cachedModelFile.length()) {
        val sha = computeSha256(cachedModelFile)
        saveMeta(
            modelName = cachedModelName.ifBlank { CACHED_MODEL_FILENAME },
            source = cachedSource.ifBlank { "bundled" },
            sha256 = sha,
            sizeBytes = cachedModelFile.length(),
            updatedAtMs = System.currentTimeMillis(),
        )
      }
      return cachedModelFile
    }

    val tmp = File(cacheDir, "$CACHED_MODEL_FILENAME.seed.tmp")
    reactContext.assets.open(BUNDLED_ASSET_PATH).use { input ->
      FileOutputStream(tmp).use { output ->
        input.copyTo(output, bufferSize = 64 * 1024)
      }
    }
    if (cachedModelFile.exists()) {
      cachedModelFile.delete()
    }
    if (!tmp.renameTo(cachedModelFile)) {
      tmp.copyTo(cachedModelFile, overwrite = true)
      tmp.delete()
    }
    val sha = computeSha256(cachedModelFile)
    saveMeta(
        modelName = CACHED_MODEL_FILENAME,
        source = "bundled",
        sha256 = sha,
        sizeBytes = cachedModelFile.length(),
        updatedAtMs = System.currentTimeMillis(),
    )
    return cachedModelFile
  }

  private fun ensureBuffers(sz: Int) {
    val existingBmp = letterboxBitmap
    if (existingBmp == null || existingBmp.width != sz || existingBmp.height != sz) {
      existingBmp?.recycle()
      val bmp = Bitmap.createBitmap(sz, sz, Bitmap.Config.ARGB_8888)
      letterboxBitmap = bmp
      letterboxCanvas = Canvas(bmp)
      pixelBuf = IntArray(sz * sz)
      floatArr = FloatArray(3 * sz * sz)
      inputFloatBuf =
          ByteBuffer.allocateDirect(3 * sz * sz * 4)
              .order(ByteOrder.nativeOrder())
              .asFloatBuffer()
    }
  }

  private data class ProviderCandidate(
      val name: String,
      val threads: Int,
      val configure: (OrtSession.SessionOptions) -> Unit,
  )

  private fun benchmarkSessionMs(env: OrtEnvironment, session: OrtSession, inName: String, sz: Int): Double {
    ensureBuffers(sz)
    val buf = inputFloatBuf!!
    val shape = longArrayOf(1L, 3L, sz.toLong(), sz.toLong())
    // 1 warmup + 3 timed runs -> ambil median
    val runs = DoubleArray(3)
    for (iter in -1 until 3) {
      buf.rewind()
      val t0 = System.nanoTime()
      OnnxTensor.createTensor(env, buf, shape).use { dummyTensor ->
        session.run(Collections.singletonMap(inName, dummyTensor)).use { _ -> }
      }
      val ms = (System.nanoTime() - t0) / 1_000_000.0
      if (iter >= 0) {
        runs[iter] = ms
      }
    }
    runs.sort()
    return runs[1]
  }

  private fun loadSessionInternal(modelFile: File) {
    try {
      ortSession?.close()
    } catch (_: Exception) {
    }
    ortSession = null

    val env = ortEnv ?: OrtEnvironment.getEnvironment().also { ortEnv = it }

    // Auto-benchmark provider pada perangkat ini agar selalu memilih backend tercepat:
    // 1. NNAPI-FP16 (akselerasi NPU/GPU Android)
    // 2. CPU-2T (2 core besar ARM64 NEON, bebas thrashing core LITTLE & konversi XNNPACK)
    // 3. XNNPACK-2T (SIMD ARM64 2 thread khusus bila lebih kencang pada chipset tertentu)
    val candidates = listOf(
        ProviderCandidate("NNAPI-FP16", 2) { opts ->
          opts.setIntraOpNumThreads(2)
          opts.setInterOpNumThreads(1)
          opts.setExecutionMode(OrtSession.SessionOptions.ExecutionMode.SEQUENTIAL)
          opts.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
          opts.addNnapi(EnumSet.of(NNAPIFlags.USE_FP16))
        },
        ProviderCandidate("CPU-2T", 2) { opts ->
          opts.setIntraOpNumThreads(2)
          opts.setInterOpNumThreads(1)
          opts.setExecutionMode(OrtSession.SessionOptions.ExecutionMode.SEQUENTIAL)
          opts.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
        },
        ProviderCandidate("XNNPACK-2T", 2) { opts ->
          // ORT intraOp=1 + XNNPACK 2 threads mencegah bentrok threadpool di big.LITTLE
          opts.setIntraOpNumThreads(1)
          opts.setInterOpNumThreads(1)
          opts.setExecutionMode(OrtSession.SessionOptions.ExecutionMode.SEQUENTIAL)
          opts.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
          opts.addXnnpack(mapOf("intra_op_num_threads" to "2"))
        },
    )

    var bestSession: OrtSession? = null
    var bestMs = Double.MAX_VALUE
    var bestName = "CPU-2T"
    var bestThreads = 2

    for (cand in candidates) {
      var trialSession: OrtSession? = null
      try {
        val opts = OrtSession.SessionOptions()
        cand.configure(opts)
        trialSession = env.createSession(modelFile.absolutePath, opts)
        val inName = trialSession.inputNames.firstOrNull() ?: "images"
        val inInfo = trialSession.inputInfo[inName]?.info as? TensorInfo
        val inShape = inInfo?.shape
        val sz = if (inShape != null && inShape.size == 4 && inShape[2] > 0L) inShape[2].toInt() else 256
        val medMs = benchmarkSessionMs(env, trialSession, inName, sz)
        Log.i(TAG, "Provider probe ${cand.name}: median=${"%.1f".format(medMs)}ms")

        if (medMs < bestMs) {
          try {
            bestSession?.close()
          } catch (_: Exception) {
          }
          bestSession = trialSession
          bestMs = medMs
          bestName = cand.name
          bestThreads = cand.threads
          trialSession = null
        } else {
          trialSession.close()
        }
      } catch (e: Throwable) {
        Log.w(TAG, "Provider ${cand.name} tidak didukung/gagal: ${e.message}")
        try {
          trialSession?.close()
        } catch (_: Exception) {
        }
      }
    }

    val session =
        bestSession
            ?: env.createSession(
                modelFile.absolutePath,
                OrtSession.SessionOptions().apply {
                  setIntraOpNumThreads(2)
                  setInterOpNumThreads(1)
                  setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
                },
            )

    ortSession = session
    epName = bestName
    numThreads = bestThreads
    Log.i(TAG, "Provider terpilih: $epName (${"%.1f".format(bestMs)}ms)")

    inputName = session.inputNames.firstOrNull() ?: "images"
    outputName = session.outputNames.firstOrNull() ?: "output0"

    val inInfo = session.inputInfo[inputName]?.info as? TensorInfo
    val inShape = inInfo?.shape
    imgsz =
        if (inShape != null && inShape.size == 4 && inShape[2] > 0L) {
          inShape[2].toInt()
        } else {
          256
        }

    // Baca metadata kpt_shape (kompatibel 17-kpt COCO & 13-kpt calisthenics)
    numKpts = 17
    kptDims = 3
    try {
      val kptMeta = session.metadata?.customMetadata?.get("kpt_shape")
      if (!kptMeta.isNullOrBlank()) {
        val nums = Regex("\\d+").findAll(kptMeta).map { it.value.toInt() }.toList()
        if (nums.size >= 2) {
          numKpts = nums[0]
          kptDims = nums[1]
        }
      }
    } catch (_: Exception) {
    }

    val outInfo = session.outputInfo[outputName]?.info as? TensorInfo
    val outShape = outInfo?.shape
    val outChannels =
        if (outShape != null && outShape.size >= 2 && outShape[1] > 0L) {
          outShape[1].toInt()
        } else {
          56
        }
    numClasses = max(1, outChannels - 4 - (numKpts * kptDims))

    ensureBuffers(imgsz)
  }

  private fun buildStatusMap(): WritableMap {
    val map = Arguments.createMap()
    map.putBoolean("ready", ortSession != null)
    map.putBoolean("exists", cachedModelFile.exists() && cachedModelFile.length() >= MIN_VALID_MODEL_BYTES)
    map.putString("modelName", cachedModelName)
    map.putString("source", cachedSource)
    map.putString("sha256", cachedSha256)
    map.putDouble("sizeBytes", cachedSizeBytes.toDouble())
    map.putDouble("updatedAtMs", cachedUpdatedAtMs.toDouble())
    map.putInt("imgsz", imgsz)
    map.putInt("numKpts", numKpts)
    map.putInt("threads", numThreads)
    map.putString("provider", epName)
    map.putString("framePath0", framePath0)
    map.putString("framePath1", framePath1)
    return map
  }

  private data class RawDetection(
      val x1: Float,
      val y1: Float,
      val x2: Float,
      val y2: Float,
      val score: Float,
      val cls: Int,
      val candidateIdx: Int,
  )

  private fun boxIou(a: RawDetection, b: RawDetection): Float {
    val xx1 = max(a.x1, b.x1)
    val yy1 = max(a.y1, b.y1)
    val xx2 = min(a.x2, b.x2)
    val yy2 = min(a.y2, b.y2)
    val inter = max(0f, xx2 - xx1) * max(0f, yy2 - yy1)
    if (inter <= 0f) return 0f
    val areaA = max(0f, a.x2 - a.x1) * max(0f, a.y2 - a.y1)
    val areaB = max(0f, b.x2 - b.x1) * max(0f, b.y2 - b.y1)
    return inter / (areaA + areaB - inter + 1e-6f)
  }

  private fun pushDetectionToArray(
      detectionsArr: com.facebook.react.bridge.WritableArray,
      x1: Float,
      y1: Float,
      x2: Float,
      y2: Float,
      score: Float,
      cls: Int,
      candIdx: Int,
      clsEnd: Int,
      numCand: Int,
      left: Int,
      top: Int,
      invR: Float,
  ) {
    val detMap = Arguments.createMap()
    val bboxArr = Arguments.createArray()
    bboxArr.pushDouble(x1.toDouble())
    bboxArr.pushDouble(y1.toDouble())
    bboxArr.pushDouble(x2.toDouble())
    bboxArr.pushDouble(y2.toDouble())
    detMap.putArray("bbox", bboxArr)
    detMap.putDouble("score", score.toDouble())
    detMap.putInt("cls", cls)

    val kptsArr = Arguments.createArray()
    for (k in 0 until numKpts) {
      val baseCh = clsEnd + k * kptDims
      val kx = (outFlatBuf[(baseCh + 0) * numCand + candIdx] - left) * invR
      val ky = (outFlatBuf[(baseCh + 1) * numCand + candIdx] - top) * invR
      val kc =
          if (kptDims >= 3) {
            outFlatBuf[(baseCh + 2) * numCand + candIdx]
          } else {
            1.0f
          }
      val ptArr = Arguments.createArray()
      ptArr.pushDouble(kx.toDouble())
      ptArr.pushDouble(ky.toDouble())
      ptArr.pushDouble(kc.toDouble())
      kptsArr.pushArray(ptArr)
    }
    detMap.putArray("keypoints", kptsArr)
    detectionsArr.pushMap(detMap)
  }

  @ReactMethod
  fun initModel(promise: Promise) {
    executor.execute {
      try {
        val modelFile = ensureSeededModelOnDisk()
        if (ortSession == null) {
          loadSessionInternal(modelFile)
        }
        promise.resolve(buildStatusMap())
      } catch (e: Throwable) {
        promise.reject("ERR_ORT_INIT", e.message ?: "Gagal inisialisasi ONNX lokal", e)
      }
    }
  }

  @ReactMethod
  fun getCacheInfo(promise: Promise) {
    executor.execute {
      try {
        if (cachedModelFile.exists() && cachedModelFile.length() >= MIN_VALID_MODEL_BYTES) {
          loadMetaFromDisk()
          if (cachedSizeBytes <= 0L) {
            cachedSizeBytes = cachedModelFile.length()
          }
        }
        promise.resolve(buildStatusMap())
      } catch (e: Throwable) {
        promise.reject("ERR_CACHE_INFO", e.message ?: "Gagal membaca info cache", e)
      }
    }
  }

  @ReactMethod
  fun resetModelCache(promise: Promise) {
    executor.execute {
      try {
        if (cachedModelFile.exists()) {
          cachedModelFile.delete()
        }
        if (metaFile.exists()) {
          metaFile.delete()
        }
        val modelFile = ensureSeededModelOnDisk()
        loadSessionInternal(modelFile)
        promise.resolve(buildStatusMap())
      } catch (e: Throwable) {
        promise.reject("ERR_CACHE_RESET", e.message ?: "Gagal mereset cache model", e)
      }
    }
  }

  @ReactMethod
  fun syncModelFromServer(baseUrl: String, token: String, promise: Promise) {
    executor.execute {
      try {
        val cleanBase = baseUrl.trim().trimEnd('/')
        if (cleanBase.isEmpty()) {
          promise.reject("ERR_SYNC_URL", "Alamat server kosong.")
          return@execute
        }

        ensureSeededModelOnDisk()

        val infoConn = (URL("$cleanBase/api/model/info").openConnection() as HttpURLConnection).apply {
          requestMethod = "GET"
          connectTimeout = 8000
          readTimeout = 15000
          if (token.isNotBlank()) {
            setRequestProperty("Authorization", "Bearer ${token.trim()}")
          }
        }
        val infoCode = infoConn.responseCode
        if (infoCode == 401) {
          infoConn.disconnect()
          promise.reject("ERR_SYNC_AUTH", "PIN/token server ditolak (HTTP 401).")
          return@execute
        }
        if (infoCode !in 200..299) {
          infoConn.disconnect()
          promise.reject("ERR_SYNC_INFO", "Server tidak menyediakan /api/model/info (HTTP $infoCode).")
          return@execute
        }
        val infoBody = infoConn.inputStream.bufferedReader().use { it.readText() }
        infoConn.disconnect()

        val infoJson = JSONObject(infoBody)
        val remoteName = infoJson.optString("model_name", CACHED_MODEL_FILENAME)
        val remoteSha = infoJson.optString("sha256", "").trim().lowercase()
        val downloadPath = infoJson.optString("download_url", "/api/model/download")

        if (remoteSha.isNotEmpty() &&
            remoteSha == cachedSha256.lowercase() &&
            cachedModelFile.exists() &&
            cachedModelFile.length() >= MIN_VALID_MODEL_BYTES) {
          if (ortSession == null) {
            loadSessionInternal(cachedModelFile)
          }
          val out = buildStatusMap()
          out.putBoolean("updated", false)
          out.putBoolean("upToDate", true)
          promise.resolve(out)
          return@execute
        }

        val dlUrl =
            if (downloadPath.startsWith("http://") || downloadPath.startsWith("https://")) {
              downloadPath
            } else {
              "$cleanBase/${downloadPath.trimStart('/')}"
            }
        val dlConn = (URL(dlUrl).openConnection() as HttpURLConnection).apply {
          requestMethod = "GET"
          connectTimeout = 10000
          readTimeout = 60000
          if (token.isNotBlank()) {
            setRequestProperty("Authorization", "Bearer ${token.trim()}")
          }
        }
        val dlCode = dlConn.responseCode
        if (dlCode !in 200..299) {
          dlConn.disconnect()
          promise.reject("ERR_SYNC_DL", "Gagal mengunduh model dari server (HTTP $dlCode).")
          return@execute
        }

        val tmpFile = File(cacheDir, "$CACHED_MODEL_FILENAME.dl.tmp")
        val digest = MessageDigest.getInstance("SHA-256")
        var totalBytes = 0L
        BufferedInputStream(dlConn.inputStream, 64 * 1024).use { input ->
          FileOutputStream(tmpFile).use { output ->
            val buf = ByteArray(64 * 1024)
            while (true) {
              val read = input.read(buf)
              if (read <= 0) break
              output.write(buf, 0, read)
              digest.update(buf, 0, read)
              totalBytes += read
            }
          }
        }
        dlConn.disconnect()

        val actualSha = digest.digest().joinToString("") { "%02x".format(it) }
        if (totalBytes < MIN_VALID_MODEL_BYTES) {
          tmpFile.delete()
          promise.reject("ERR_SYNC_CORRUPT", "File model unduhan tidak lengkap ($totalBytes byte).")
          return@execute
        }
        if (remoteSha.isNotEmpty() && actualSha != remoteSha) {
          tmpFile.delete()
          promise.reject("ERR_SYNC_HASH", "Checksum SHA-256 model unduhan tidak cocok.")
          return@execute
        }

        if (cachedModelFile.exists()) {
          cachedModelFile.delete()
        }
        if (!tmpFile.renameTo(cachedModelFile)) {
          tmpFile.copyTo(cachedModelFile, overwrite = true)
          tmpFile.delete()
        }

        saveMeta(
            modelName = remoteName,
            source = "server",
            sha256 = actualSha,
            sizeBytes = totalBytes,
            updatedAtMs = System.currentTimeMillis(),
        )
        loadSessionInternal(cachedModelFile)

        val out = buildStatusMap()
        out.putBoolean("updated", true)
        out.putBoolean("upToDate", true)
        promise.resolve(out)
      } catch (e: Throwable) {
        promise.reject("ERR_SYNC_FAILED", e.message ?: "Gagal menyinkronkan model dari server", e)
      }
    }
  }

  @ReactMethod
  fun inferFile(
      filePath: String,
      confThresh: Double,
      iouThresh: Double,
      maxPersons: Int,
      promise: Promise,
  ) {
    executor.execute {
      val t0 = System.nanoTime()
      var srcBitmap: Bitmap? = null
      try {
        var session = ortSession
        var env = ortEnv
        if (session == null || env == null) {
          val modelFile = ensureSeededModelOnDisk()
          loadSessionInternal(modelFile)
          session = ortSession!!
          env = ortEnv!!
        }

        srcBitmap = BitmapFactory.decodeFile(filePath, decodeOpts)
        if (srcBitmap == null) {
          val empty = Arguments.createMap()
          empty.putDouble("inferMs", 0.0)
          empty.putInt("frameW", 0)
          empty.putInt("frameH", 0)
          empty.putInt("numKpts", numKpts)
          empty.putArray("detections", Arguments.createArray())
          promise.resolve(empty)
          return@execute
        }

        val w0 = srcBitmap.width
        val h0 = srcBitmap.height
        val sz = imgsz
        ensureBuffers(sz)

        // Letterbox identik dengan Ultralytics (center=True, pad=114, bilinear)
        val r = min(sz.toFloat() / max(1, h0).toFloat(), sz.toFloat() / max(1, w0).toFloat())
        val newW = (w0 * r).roundToInt().coerceIn(1, sz)
        val newH = (h0 * r).roundToInt().coerceIn(1, sz)
        val dw = (sz - newW) / 2.0f
        val dh = (sz - newH) / 2.0f
        val left = (dw - 0.1f).roundToInt().coerceAtLeast(0)
        val top = (dh - 0.1f).roundToInt().coerceAtLeast(0)

        val canvas = letterboxCanvas!!
        canvas.drawColor(Color.rgb(114, 114, 114))
        dstRect.set(left, top, left + newW, top + newH)
        canvas.drawBitmap(srcBitmap, null, dstRect, resizePaint)

        // Ekstrak ARGB -> NCHW Float32 RGB [0..1]
        val bmp = letterboxBitmap!!
        bmp.getPixels(pixelBuf, 0, sz, 0, 0, sz, sz)
        val planeSize = sz * sz
        val plane2 = planeSize * 2
        val inv255 = 1.0f / 255.0f
        for (i in 0 until planeSize) {
          val p = pixelBuf[i]
          floatArr[i] = ((p shr 16) and 0xFF) * inv255
          floatArr[planeSize + i] = ((p shr 8) and 0xFF) * inv255
          floatArr[plane2 + i] = (p and 0xFF) * inv255
        }

        val inBuf = inputFloatBuf!!
        inBuf.rewind()
        inBuf.put(floatArr)
        inBuf.rewind()

        val detectionsArr = Arguments.createArray()
        val inputShape = longArrayOf(1L, 3L, sz.toLong(), sz.toLong())

        OnnxTensor.createTensor(env, inBuf, inputShape).use { inputTensor ->
          session.run(Collections.singletonMap(inputName, inputTensor)).use { results ->
            val outTensor = results[0] as OnnxTensor
            val outShape = outTensor.info.shape
            val channels = outShape[1].toInt()
            val numCand = outShape[2].toInt()
            val totalFloats = channels * numCand
            if (outFlatBuf.size < totalFloats) {
              outFlatBuf = FloatArray(totalFloats)
            }
            val fb = outTensor.floatBuffer
            fb.rewind()
            fb.get(outFlatBuf, 0, totalFloats)

            val clsEnd = 4 + numClasses
            val confMin = confThresh.toFloat()
            val invR = 1.0f / max(1e-6f, r)
            val fw = w0.toFloat()
            val fh = h0.toFloat()

            if (maxPersons <= 1) {
              // Fast path single-person (O(N), tanpa alokasi list, sort, atau NMS)
              var topIdx = -1
              var topScore = confMin
              var topCls = 0
              for (n in 0 until numCand) {
                var score = -1f
                var cls = 0
                if (numClasses == 1) {
                  score = outFlatBuf[4 * numCand + n]
                } else {
                  for (c in 0 until numClasses) {
                    val s = outFlatBuf[(4 + c) * numCand + n]
                    if (s > score) {
                      score = s
                      cls = c
                    }
                  }
                }
                if (score >= topScore) {
                  topScore = score
                  topIdx = n
                  topCls = cls
                }
              }

              if (topIdx >= 0) {
                val cx = outFlatBuf[topIdx]
                val cy = outFlatBuf[numCand + topIdx]
                val bw = outFlatBuf[2 * numCand + topIdx]
                val bh = outFlatBuf[3 * numCand + topIdx]
                val halfW = bw * 0.5f
                val halfH = bh * 0.5f
                val x1 = ((cx - halfW - left) * invR).coerceIn(0f, fw)
                val y1 = ((cy - halfH - top) * invR).coerceIn(0f, fh)
                val x2 = ((cx + halfW - left) * invR).coerceIn(0f, fw)
                val y2 = ((cy + halfH - top) * invR).coerceIn(0f, fh)
                pushDetectionToArray(
                    detectionsArr, x1, y1, x2, y2, topScore, topCls, topIdx, clsEnd, numCand, left, top, invR,
                )
              }
            } else {
              val candidates = ArrayList<RawDetection>(16)
              for (n in 0 until numCand) {
                var bestConf = -1f
                var bestCls = 0
                if (numClasses == 1) {
                  bestConf = outFlatBuf[4 * numCand + n]
                } else {
                  for (c in 0 until numClasses) {
                    val s = outFlatBuf[(4 + c) * numCand + n]
                    if (s > bestConf) {
                      bestConf = s
                      bestCls = c
                    }
                  }
                }
                if (bestConf < confMin) continue

                val cx = outFlatBuf[n]
                val cy = outFlatBuf[numCand + n]
                val bw = outFlatBuf[2 * numCand + n]
                val bh = outFlatBuf[3 * numCand + n]
                val halfW = bw * 0.5f
                val halfH = bh * 0.5f
                val x1 = ((cx - halfW - left) * invR).coerceIn(0f, fw)
                val y1 = ((cy - halfH - top) * invR).coerceIn(0f, fh)
                val x2 = ((cx + halfW - left) * invR).coerceIn(0f, fw)
                val y2 = ((cy + halfH - top) * invR).coerceIn(0f, fh)
                candidates.add(RawDetection(x1, y1, x2, y2, bestConf, bestCls, n))
              }

              if (candidates.isNotEmpty()) {
                candidates.sortByDescending { it.score }
                val iouLim = iouThresh.toFloat()
                val maxKeep = max(1, maxPersons)
                val kept = ArrayList<RawDetection>(min(maxKeep, candidates.size))
                for (cand in candidates) {
                  var suppressed = false
                  for (k in kept) {
                    if (boxIou(cand, k) > iouLim) {
                      suppressed = true
                      break
                    }
                  }
                  if (!suppressed) {
                    kept.add(cand)
                    if (kept.size >= maxKeep) break
                  }
                }

                for (det in kept) {
                  pushDetectionToArray(
                      detectionsArr,
                      det.x1,
                      det.y1,
                      det.x2,
                      det.y2,
                      det.score,
                      det.cls,
                      det.candidateIdx,
                      clsEnd,
                      numCand,
                      left,
                      top,
                      invR,
                  )
                }
              }
            }
          }
        }

        val inferMs = (System.nanoTime() - t0) / 1_000_000.0
        val res = Arguments.createMap()
        res.putDouble("inferMs", inferMs)
        res.putInt("frameW", w0)
        res.putInt("frameH", h0)
        res.putInt("numKpts", numKpts)
        res.putArray("detections", detectionsArr)
        promise.resolve(res)
      } catch (e: Throwable) {
        promise.reject("ERR_ORT_INFER", e.message ?: "Gagal inferensi ONNX lokal", e)
      } finally {
        try {
          srcBitmap?.recycle()
        } catch (_: Exception) {
        }
      }
    }
  }

  override fun invalidate() {
    executor.execute {
      try {
        ortSession?.close()
      } catch (_: Exception) {
      }
      ortSession = null
      try {
        letterboxBitmap?.recycle()
      } catch (_: Exception) {
      }
      letterboxBitmap = null
      letterboxCanvas = null
    }
    executor.shutdown()
    super.invalidate()
  }
}
