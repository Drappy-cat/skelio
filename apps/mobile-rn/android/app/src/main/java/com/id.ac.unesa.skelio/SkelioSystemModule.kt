package id.ac.unesa.skelio

import android.content.Context
import android.speech.tts.TextToSpeech
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.Locale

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

  override fun invalidate() {
    tts?.stop()
    tts?.shutdown()
    tts = null
    ttsReady = false
    super.invalidate()
  }
}
