import React, { useState } from 'react';
import { Copy, Check, FileCode, Smartphone } from 'lucide-react';

interface Props {
  theme?: 'light' | 'dark';
}

export const AndroidCodeViewer: React.FC<Props> = ({ theme = 'dark' }) => {
  const isLight = theme === 'light';
  const [copied, setCopied] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'kotlin' | 'playstore' | 'gradle'>('kotlin');

  const handleCopyCode = async () => {
    try {
      const res = await fetch('/PicFinder.kt');
      const text = await res.text();
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  const cardClass = isLight ? 'liquid-glass-light text-slate-900' : 'liquid-glass-dark text-slate-100';

  return (
    <div className="max-w-5xl mx-auto w-full p-4 sm:p-6 space-y-5">
      {/* Top Banner */}
      <div className={`rounded-3xl p-5 transition-all ${cardClass}`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-emerald-500/20">
              <FileCode className="w-5 h-5" />
            </div>
            <div>
              <h2 className={`text-base sm:text-lg font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                PicFinder.kt — Android-app för Google Play Store
              </h2>
              <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                Sparad i projektet som{' '}
                <code className={`font-mono font-semibold ${isLight ? 'text-blue-600' : 'text-sky-300'}`}>/android/PicFinder.kt</code>{' '}
                och{' '}
                <code className={`font-mono font-semibold ${isLight ? 'text-blue-600' : 'text-sky-300'}`}>/public/PicFinder.kt</code>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyCode}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl text-xs font-semibold transition-all shadow-md whitespace-nowrap"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-200" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Kopierad till urklipp!' : 'Kopiera hela Kotlin-filen'}</span>
          </button>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className={`inline-flex items-center gap-1 p-1 rounded-2xl overflow-x-auto max-w-full ${cardClass}`}>
        {[
          { id: 'kotlin', label: 'PicFinder.kt' },
          { id: 'playstore', label: 'Android Studio & Google Play Store' },
          { id: 'gradle', label: 'build.gradle.kts & AndroidManifest.xml' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSubTab(tab.id as any)}
            className={`px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
              activeSubTab === tab.id
                ? isLight
                  ? 'bg-white text-blue-600 shadow-xs'
                  : 'bg-white/15 text-white shadow-xs'
                : isLight
                  ? 'text-slate-600 hover:text-slate-900'
                  : 'text-slate-300 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Kotlin Code */}
      {activeSubTab === 'kotlin' && (
        <div className={`rounded-3xl overflow-hidden ${cardClass}`}>
          <div className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
            isLight
              ? 'bg-white/50 border-black/5 text-slate-600'
              : 'bg-slate-950/60 border-white/10 text-slate-400'
          }`}>
            <span className="font-mono">PicFinder.kt (Kotlin · Jetpack Compose Material 3)</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              Android 10+ (API 29–35) · Room FTS5 · ML Kit · Play Billing 7
            </span>
          </div>
          <div className={`p-4 max-h-[600px] overflow-auto font-mono text-xs leading-relaxed ${
            isLight ? 'bg-white/80 text-slate-800' : 'bg-slate-950/75 text-slate-300'
          }`}>
            <pre>
{`// PicFinder.kt — Android-klient för Google Play Store
// Jetpack Compose + Material 3 + Room FTS5 + ML Kit OCR + Play Billing 7.x

package com.picfinder.android

object AppConfig {
    const val API_BASE_URL = "${window.location.origin}"
    const val APP_TOKEN = "<AI_ACCESS_CODE>"
    const val PLAY_SUBSCRIPTION_PRODUCT_ID = "picfinder_pro_monthly" // 69 kr/mån i Google Play Console
    const val DAILY_FREE_SEARCH_LIMIT = 2
}

// 1. Daglig kvot (max 2 gratissökningar per dag) & Google Play Billing (69 kr/mån)
class DailyQuotaTracker(context: Context) {
    // Återställs automatiskt vid nytt datum via LocalDate.now().toString()
}

class PlayBillingManager(
    context: Context,
    private val onProStatusChanged: (Boolean) -> Unit
) : PurchasesUpdatedListener {
    // Ansluter BillingClient, verifierar prenumeration och bekräftar köp automatiskt
}

// 2. Android MediaStore & ML Kit OCR på enheten
class AndroidPhotoScanner(private val context: Context) {
    // Hämtar användarens bilder via MediaStore.Images.Media (READ_MEDIA_IMAGES)
    // Läser av skyltar, kvitton och dokument på enheten med Google ML Kit
    // Skalar ned till max 768 px JPEG innan krypterad uppladdning till /v1/analyze
}

// 3. Room SQLite + FTS5 & Hybrid Vektorrankning
@Fts5
@Entity(tableName = "assets_fts")
data class AssetFtsEntity(val title: String, val searchDocument: String, val ocrText: String)

object VectorRanker {
    fun cosineSimilarity(a: FloatArray, b: FloatArray): Float { ... }
}

// 4. OpenAI Semantic API-klient (OkHttp + Coroutines)
class PicFinderApiClient {
    suspend fun semanticSearchIntent(query: String, outputDim: Int = 768): JSONObject
}

// 5. Jetpack Compose Material 3 Skärm
@Composable
fun PicFinderAndroidScreen(
    isPro: Boolean,
    remainingFreeSearches: Int,
    onSearch: (String) -> Unit,
    onUpgradePro: () -> Unit
) { ... }`}
            </pre>
          </div>
        </div>
      )}

      {/* Tab 2: Android Studio & Play Store Setup */}
      {activeSubTab === 'playstore' && (
        <div className={`rounded-3xl p-6 space-y-5 ${cardClass}`}>
          <div className="flex items-center gap-3">
            <Smartphone className="w-6 h-6 text-emerald-500" />
            <h3 className={`text-base font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
              Publicera PicFinder som Android-app på Google Play Store
            </h3>
          </div>

          <div className={`space-y-3 text-xs sm:text-sm ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
            {[
              {
                num: '1',
                title: 'Skapa Android-projekt i Android Studio',
                body: (
                  <>
                    Välj <span className="text-blue-500 font-semibold">Empty Activity (Jetpack Compose)</span>, paketnamn{' '}
                    <code className="text-blue-500 font-mono">com.picfinder.android</code>, Minimum SDK{' '}
                    <span className="text-blue-500 font-semibold">API 29 (Android 10)</span> och Target SDK{' '}
                    <span className="text-blue-500 font-semibold">API 35 (Android 15)</span>.
                  </>
                ),
              },
              {
                num: '2',
                title: 'Klistra in PicFinder.kt & beroenden',
                body: (
                  <>
                    Lägg till <code className="text-blue-500 font-mono">/android/PicFinder.kt</code> i app-modulen och koppla in{' '}
                    <strong>Room FTS5</strong>, <strong>Google ML Kit Text Recognition</strong>, <strong>OkHttp</strong> och{' '}
                    <strong>Google Play Billing Library 7.x</strong> i <code className="font-mono">build.gradle.kts</code>.
                  </>
                ),
              },
              {
                num: '3',
                title: 'Konfigurera 69 kr/mån i Google Play Console',
                body: (
                  <>
                    Skapa en prenumeration med ID <code className="text-emerald-500 font-mono">picfinder_pro_monthly</code> på{' '}
                    <strong>69 kr/mån</strong> under <em>Monetize → Subscriptions</em> i Google Play Console. Intäkterna betalas ut direkt till ditt kopplade Google Payments / bankkonto.
                  </>
                ),
              },
              {
                num: '4',
                title: 'Pekning mot din PicFinder-backend',
                body: (
                  <>
                    Sätt <code className="font-mono">API_BASE_URL</code> i <code className="font-mono">AppConfig</code> till din driftade serveradress:
                    <code className={`block mt-1.5 p-2 rounded-lg border font-mono text-xs ${
                      isLight ? 'bg-white/90 text-amber-800 border-black/10' : 'bg-slate-950/70 text-yellow-300 border-white/10'
                    }`}>
                      API_BASE_URL = &quot;{window.location.origin}&quot;
                    </code>
                  </>
                ),
              },
              {
                num: '5',
                title: 'Bygg signerat Android App Bundle (.aab)',
                body: (
                  <>
                    Välj <span className="text-emerald-500 font-semibold">Build &gt; Generate Signed App Bundle / APK</span>, välj{' '}
                    <strong>Android App Bundle (.aab)</strong> och ladda upp till Google Play Console (Internal Testing → Production).
                  </>
                ),
              },
            ].map((step) => (
              <div
                key={step.num}
                className={`flex items-start gap-3 p-3.5 rounded-2xl border ${
                  isLight ? 'bg-white/65 border-black/5' : 'bg-white/[0.04] border-white/10'
                }`}
              >
                <span className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  {step.num}
                </span>
                <div className="min-w-0 flex-1">
                  <strong className={`block mb-0.5 ${isLight ? 'text-slate-900' : 'text-white'}`}>{step.title}</strong>
                  {step.body}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Gradle & Manifest */}
      {activeSubTab === 'gradle' && (
        <div className="space-y-4">
          <div className={`rounded-3xl p-5 ${cardClass}`}>
            <h3 className={`text-sm font-bold mb-2 ${isLight ? 'text-slate-900' : 'text-white'}`}>
              app/build.gradle.kts
            </h3>
            <pre className={`p-3 rounded-xl border font-mono text-xs overflow-x-auto ${
              isLight ? 'bg-white/80 border-black/10 text-amber-800' : 'bg-slate-950/80 border-white/10 text-yellow-300'
            }`}>
{`android {
    namespace = "com.picfinder.android"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.picfinder.android"
        minSdk = 29
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }
}

dependencies {
    implementation("androidx.compose.material3:material3:1.3.1")
    implementation("androidx.room:room-ktx:2.6.1")
    implementation("com.google.mlkit:text-recognition:16.0.1")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.android.billingclient:billing-ktx:7.1.1")
}`}
            </pre>
          </div>

          <div className={`rounded-3xl p-5 ${cardClass}`}>
            <h3 className={`text-sm font-bold mb-2 ${isLight ? 'text-slate-900' : 'text-white'}`}>
              AndroidManifest.xml (Behörigheter &amp; Google Play Billing)
            </h3>
            <pre className={`p-3 rounded-xl border font-mono text-xs overflow-x-auto ${
              isLight ? 'bg-white/80 border-black/10 text-indigo-800' : 'bg-slate-950/80 border-white/10 text-cyan-300'
            }`}>
{`<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />
<uses-permission android:name="android.permission.READ_MEDIA_VISUAL_USER_SELECTED" />
<uses-permission
    android:name="android.permission.READ_EXTERNAL_STORAGE"
    android:maxSdkVersion="32" />
<uses-permission android:name="com.android.vending.BILLING" />`}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
