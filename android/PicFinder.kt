// PicFinder.kt — Komplett Android-klient för Google Play Store (Kotlin + Jetpack Compose)
// Kräver: Android 10+ (API 29+, targetSdk 35), Kotlin 2.0, Jetpack Compose Material 3,
//         Room + SQLite FTS5, Google ML Kit OCR, OkHttp 4, Google Play Billing 7.x

package com.picfinder.android

import android.content.ContentUris
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.MediaStore
import android.util.Base64
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.room.*
import com.android.billingclient.api.*
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.TimeUnit
import kotlin.math.sqrt

// ============================================================================
// 1. Konfiguration (Sätts i BuildConfig / local.properties inför Play Store)
// ============================================================================
object AppConfig {
    const val API_BASE_URL = "https://din-picfinder-server.run.app"
    const val APP_TOKEN = "<AI_ACCESS_CODE>"
    const val PLAY_SUBSCRIPTION_PRODUCT_ID = "picfinder_pro_monthly" // 69 kr/mån i Google Play Console
    const val DAILY_FREE_SEARCH_LIMIT = 2
}

// Daglig kvothanterare: max 2 gratis sökningar per kalenderdag
class DailyQuotaTracker(context: Context) {
    private val prefs = context.getSharedPreferences("picfinder_daily_quota", Context.MODE_PRIVATE)

    private fun todayKey(): String = java.time.LocalDate.now().toString()

    fun remainingToday(isPro: Boolean): Int {
        if (isPro) return Int.MAX_VALUE
        val storedDate = prefs.getString("quota_date", null)
        val usedToday = if (storedDate == todayKey()) prefs.getInt("used_today", 0) else 0
        return (AppConfig.DAILY_FREE_SEARCH_LIMIT - usedToday).coerceAtLeast(0)
    }

    fun tryConsumeSearch(isPro: Boolean): Boolean {
        if (isPro) return true
        val today = todayKey()
        val storedDate = prefs.getString("quota_date", null)
        val used = if (storedDate == today) prefs.getInt("used_today", 0) else 0
        if (used >= AppConfig.DAILY_FREE_SEARCH_LIMIT) return false
        prefs.edit().putString("quota_date", today).putInt("used_today", used + 1).apply()
        return true
    }
}

// ============================================================================
// 2. Datamodeller & Google Play-kvot
// ============================================================================
data class DetectedObject(
    val name: String,
    val count: Int = 1,
    val attributes: List<String> = emptyList()
)

data class ImageAnalysis(
    val suggestedTitle: String,
    val primarySubject: String,
    val description: String,
    val mediaType: String,
    val dominantColors: List<String>,
    val objects: List<DetectedObject>,
    val tags: List<String>,
    val visibleText: String
)

@Entity(tableName = "indexed_assets")
data class IndexedAssetEntity(
    @PrimaryKey val id: String,
    val contentUri: String,
    val title: String,
    val dateTakenMs: Long,
    val mediaType: String,
    val searchDocument: String,
    val ocrText: String,
    val embeddingJson: String,
    val isFavorite: Boolean = false
)

@Fts5
@Entity(tableName = "assets_fts")
data class AssetFtsEntity(
    val title: String,
    val searchDocument: String,
    val ocrText: String
)

// ============================================================================
// 3. Google Play Billing (69 kr/mån prenumeration på Google Play Store)
// ============================================================================
class PlayBillingManager(
    context: Context,
    private val onProStatusChanged: (Boolean) -> Unit
) : PurchasesUpdatedListener {

    private val billingClient = BillingClient.newBuilder(context)
        .setListener(this)
        .enablePendingPurchases(
            PendingPurchasesParams.newBuilder().enableOneTimeProducts().build()
        )
        .build()

    fun connectAndVerifySubscription() {
        billingClient.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(result: BillingResult) {
                if (result.responseCode == BillingClient.BillingResponseCode.OK) {
                    queryActiveSubscriptions()
                }
            }
            override fun onBillingServiceDisconnected() {
                // Återanslut vid behov
            }
        })
    }

    private fun queryActiveSubscriptions() {
        val params = QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.SUBS)
            .build()
        billingClient.queryPurchasesAsync(params) { billingResult, purchases ->
            if (billingResult.responseCode == BillingClient.BillingResponseCode.OK) {
                val hasActivePro = purchases.any { purchase ->
                    purchase.products.contains(AppConfig.PLAY_SUBSCRIPTION_PRODUCT_ID) &&
                        purchase.purchaseState == Purchase.PurchaseState.PURCHASED
                }
                onProStatusChanged(hasActivePro)
            }
        }
    }

    override fun onPurchasesUpdated(result: BillingResult, purchases: MutableList<Purchase>?) {
        if (result.responseCode == BillingClient.BillingResponseCode.OK && purchases != null) {
            for (purchase in purchases) {
                if (purchase.purchaseState == Purchase.PurchaseState.PURCHASED && !purchase.isAcknowledged) {
                    val ackParams = AcknowledgePurchaseParams.newBuilder()
                        .setPurchaseToken(purchase.purchaseToken)
                        .build()
                    billingClient.acknowledgePurchase(ackParams) {
                        onProStatusChanged(true)
                    }
                }
            }
        }
    }
}

// ============================================================================
// 4. MediaStore Fotoläsare & ML Kit OCR på enheten
// ============================================================================
class AndroidPhotoScanner(private val context: Context) {
    private val textRecognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    fun queryRecentPhotos(limit: Int = 500): List<Pair<String, Uri>> {
        val photos = mutableListOf<Pair<String, Uri>>()
        val projection = arrayOf(
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME
        )
        val sortOrder = "${MediaStore.Images.Media.DATE_TAKEN} DESC"
        context.contentResolver.query(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            projection,
            null,
            null,
            sortOrder
        )?.use { cursor ->
            val idCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
            val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
            while (cursor.moveToNext() && photos.size < limit) {
                val id = cursor.getLong(idCol)
                val name = cursor.getString(nameCol) ?: "Bild"
                val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
                photos.add(name to uri)
            }
        }
        return photos
    }

    suspend fun extractOcrText(uri: Uri): String = suspendCancellableCoroutine { cont ->
        try {
            val image = InputImage.fromFilePath(context, uri)
            textRecognizer.process(image)
                .addOnSuccessListener { result -> cont.resumeWith(Result.success(result.text.trim())) }
                .addOnFailureListener { cont.resumeWith(Result.success("")) }
        } catch (_: Exception) {
            cont.resumeWith(Result.success(""))
        }
    }

    fun downscaleToJpegBase64(uri: Uri, maxDim: Int = 768): String? {
        val stream = context.contentResolver.openInputStream(uri) ?: return null
        val original = BitmapFactory.decodeStream(stream) ?: return null
        val scale = minOf(maxDim.toFloat() / original.width, maxDim.toFloat() / original.height, 1f)
        val scaled = Bitmap.createScaledBitmap(
            original,
            (original.width * scale).toInt().coerceAtLeast(1),
            (original.height * scale).toInt().coerceAtLeast(1),
            true
        )
        val baos = ByteArrayOutputStream()
        scaled.compress(Bitmap.CompressFormat.JPEG, 82, baos)
        return Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
    }
}

// ============================================================================
// 5. OpenAI Backend API-klient (OkHttp + Coroutines)
// ============================================================================
class PicFinderApiClient {
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .build()

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    suspend fun semanticSearchIntent(query: String, outputDim: Int = 768): JSONObject =
        withContext(Dispatchers.IO) {
            val bodyJson = JSONObject()
                .put("query", query)
                .put("expandQuery", true)
                .put("returnQueryVector", true)
                .put("outputDimensionality", outputDim)

            val request = Request.Builder()
                .url("${AppConfig.API_BASE_URL}/v1/search/semantic")
                .addHeader("Authorization", "Bearer ${AppConfig.APP_TOKEN}")
                .post(bodyJson.toString().toRequestBody(jsonMediaType))
                .build()

            client.newCall(request).execute().use { response ->
                val raw = response.body?.string() ?: "{}"
                if (!response.isSuccessful) error("API-fel: HTTP ${response.code}")
                JSONObject(raw)
            }
        }
}

// ============================================================================
// 6. Vektorrankning & Jetpack Compose UI
// ============================================================================
object VectorRanker {
    fun cosineSimilarity(a: FloatArray, b: FloatArray): Float {
        if (a.size != b.size || a.isEmpty()) return 0f
        var dot = 0f
        var normA = 0f
        var normB = 0f
        for (i in a.indices) {
            dot += a[i] * b[i]
            normA += a[i] * a[i]
            normB += b[i] * b[i]
        }
        val denom = sqrt(normA) * sqrt(normB)
        return if (denom > 0f) dot / denom else 0f
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PicFinderAndroidScreen(
    isPro: Boolean,
    remainingFreeSearches: Int,
    onSearch: (String) -> Unit,
    onUpgradePro: () -> Unit
) {
    var query by remember { mutableStateOf("") }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("PicFinder AI") },
                actions = {
                    FilledTonalButton(onClick = onUpgradePro) {
                        Text(if (isPro) "Pro aktiv" else "$remainingFreeSearches/2 idag")
                    }
                }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Sök med egna ord eller ställ en fråga...") },
                singleLine = true
            )
            Button(
                onClick = { onSearch(query) },
                modifier = Modifier.fillMaxWidth(),
                enabled = query.isNotBlank()
            ) {
                Text("Skarp AI-sökning")
            }
        }
    }
}
