package expo.modules.sukoonglance

import android.content.Context
import android.graphics.Typeface
import com.facebook.react.common.assets.ReactFontManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** JS bridge for the glance surfaces (see Glance.kt and lib/glance.ts). */
class SukoonGlanceModule : Module() {
  private val context: Context?
    get() = appContext.reactContext?.applicationContext

  private var quranFont = false

  override fun definition() = ModuleDefinition {
    Name("SukoonGlance")

    // AlQalamQuran has one weight. Found as an asset font, a Text that asks for bold is looked
    // up as fonts/AlQalamQuran_bold.ttf and, there being no such file, drawn in the system's
    // Arabic font. Registered as a custom font, the same Text gets AlQalamQuran itself, which
    // Android emboldens (thicker outlines, the same advances). Done before any screen draws.
    OnCreate { quranFont = registerQuranFont() }

    /** Whether Quran text may ask for bold: AlQalamQuran is registered (see OnCreate). */
    Function("quranFontRegistered") { quranFont }

    /** Store a new payload (JSON) and apply it: notification, alarm, tile. */
    Function("sync") { json: String ->
      val ctx = context ?: return@Function false
      Glance.store(ctx, json)
      Glance.refresh(ctx)
      true
    }

    /** Forget the payload: the notification goes, the alarm is cancelled. */
    Function("clear") {
      val ctx = context ?: return@Function false
      Glance.clear(ctx)
      true
    }

    /** Whether any Sukoon widget is on the home screen. */
    Function("hasWidgets") {
      val ctx = context ?: return@Function false
      Glance.hasWidgets(ctx)
    }
  }

  private fun registerQuranFont(): Boolean {
    val ctx = context ?: return false
    return try {
      val font = Typeface.createFromAsset(ctx.assets, "fonts/$QURAN_FONT.ttf")
      ReactFontManager.getInstance().addCustomFont(QURAN_FONT, font)
      true
    } catch (e: RuntimeException) {
      false
    }
  }

  private companion object {
    const val QURAN_FONT = "AlQalamQuran"
  }
}
