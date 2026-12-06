package id.ac.unesa.skelio

import android.content.Context
import android.os.Build
import android.speech.tts.TextToSpeech
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.Locale
import kotlin.math.ceil

class SkelioSystemModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), TextToSpeech.OnInitListener {

  private var tts: TextToSpeech? = null
  private var ttsReady: Boolean = false
  private var pendingUtterance: Pair<String, String>? = null

  private val prefs by lazy {
    reactContext.getSharedPreferences("skelio_native_store", Context.MODE_PRIVATE)
  }

  override fun getName(): String = "SkelioSystem"

  override fun onInit(status: Int) {
    ttsReady = (status == TextToSpeech.SUCCESS)
    val queued = pendingUtterance
    if (ttsReady && queued != null) {
      pendingUtterance = null
      speakNow(queued.first, queued.second)
    }
  }

  private fun ensureTts() {
    if (tts == null) {
      reactContext.runOnUiQueueThread {
        if (tts == null) {
          tts = TextToSpeech(reactContext.applicationContext, this)
        }
      }
    }
  }

  private fun speakNow(text: String, langCode: String) {
    val engine = tts ?: return
    val locale = if (langCode == "en") Locale.US else Locale("id", "ID")
    val langRes = engine.setLanguage(locale)
    if (langRes == TextToSpeech.LANG_MISSING_DATA || langRes == TextToSpeech.LANG_NOT_SUPPORTED) {
      engine.setLanguage(Locale.getDefault())
    }
    engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "skelio_coach")
  }

  @ReactMethod
  fun getItem(key: String, promise: Promise) {
    try {
      promise.resolve(prefs.getString(key, null))
    } catch (e: Exception) {
      promise.reject("ERR_STORAGE_GET", e)
    }
  }

  @ReactMethod
  fun setItem(key: String, value: String, promise: Promise) {
    try {
      prefs.edit().putString(key, value).apply()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("ERR_STORAGE_SET", e)
    }
  }

  @ReactMethod
  fun removeItem(key: String, promise: Promise) {
    try {
      prefs.edit().remove(key).apply()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("ERR_STORAGE_REMOVE", e)
    }
  }

  @ReactMethod
  fun speak(text: String, langCode: String) {
    if (text.isBlank()) return
    if (tts == null) {
      pendingUtterance = Pair(text, langCode)
      ensureTts()
      return
    }
    if (ttsReady) {
      speakNow(text, langCode)
    } else {
      pendingUtterance = Pair(text, langCode)
    }
  }

  @ReactMethod
  fun stopSpeaking() {
    tts?.stop()
  }

  private fun readDimenDp(name: String): Double {
    val res = reactContext.resources
    val id = res.getIdentifier(name, "dimen", "android")
    if (id <= 0) return 0.0
    val px = res.getDimensionPixelSize(id)
    val density = res.displayMetrics.density.coerceAtLeast(1f)
    return ceil(px / density).toDouble()
  }

  @ReactMethod
  fun getSystemInsets(promise: Promise) {
    reactContext.runOnUiQueueThread {
      try {
        val density = reactContext.resources.displayMetrics.density.coerceAtLeast(1f)
        val activity = reactContext.currentActivity
        val decorView = activity?.window?.decorView
        val rootInsets = if (decorView != null) ViewCompat.getRootWindowInsets(decorView) else null

        val map = Arguments.createMap()
        if (rootInsets != null) {
          val bars =
              rootInsets.getInsets(
                  WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
              )
          map.putDouble("top", ceil(bars.top / density).toDouble())
          map.putDouble("bottom", ceil(bars.bottom / density).toDouble())
          map.putDouble("left", ceil(bars.left / density).toDouble())
          map.putDouble("right", ceil(bars.right / density).toDouble())
        } else {
          map.putDouble("top", readDimenDp("status_bar_height"))
          map.putDouble("bottom", readDimenDp("navigation_bar_height"))
          map.putDouble("left", 0.0)
          map.putDouble("right", 0.0)
        }
        promise.resolve(map)
      } catch (e: Exception) {
        promise.reject("ERR_INSETS", e)
      }
    }
  }

  @ReactMethod
  fun setSystemBarAppearance(darkIcons: Boolean) {
    reactContext.runOnUiQueueThread {
      try {
        val window = reactContext.currentActivity?.window ?: return@runOnUiQueueThread
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          window.isNavigationBarContrastEnforced = false
        }
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        controller.isAppearanceLightStatusBars = darkIcons
        controller.isAppearanceLightNavigationBars = darkIcons
      } catch (_: Exception) {
      }
    }
  }

  override fun invalidate() {
    tts?.stop()
    tts?.shutdown()
    tts = null
    ttsReady = false
    super.invalidate()
  }
}
