# Suppress R8 missing class warnings for unused optional Facebook Auth handler
-dontwarn com.facebook.**

# Keep Capacitor bridge, plugins, and WebView JS interfaces intact under R8
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keep class com.getcapacitor.** { *; }
-keep class io.capawesome.capacitorjs.** { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
}
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
