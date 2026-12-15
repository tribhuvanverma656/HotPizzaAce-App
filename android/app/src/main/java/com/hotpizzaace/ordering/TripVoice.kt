package com.hotpizzaace.ordering

import android.webkit.*
import android.view.ViewGroup
import com.facebook.react.bridge.*
import org.json.JSONObject

// Local audio-only WebRTC document. No JS interface, cookies, external scripts or navigation.
class TripVoice(private val ctx: ReactApplicationContext): ReactContextBaseJavaModule(ctx),LifecycleEventListener {
  private var web: WebView? = null
  private var session: String? = null
  private val origin = "https://trip-voice.invalid/"
  init { ctx.addLifecycleEventListener(this) }
  override fun getName() = "TripVoice"
  @ReactMethod fun ringing(p:Promise) {
    val data=Ring.pending
    p.resolve(if(data!=null && Ring.valid(data.optString("call"))) data.toString() else null)
  }
  @ReactMethod fun silence(id:String) { Ring.stop(ctx,id) }
  @ReactMethod fun ringSettings() {
    val action=if(android.os.Build.VERSION.SDK_INT>=34 && !ctx.getSystemService(android.app.NotificationManager::class.java).canUseFullScreenIntent()) "android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT" else "android.settings.APP_NOTIFICATION_SETTINGS"
    val intent=android.content.Intent(action).putExtra("android.provider.extra.APP_PACKAGE",ctx.packageName)
    if(action.endsWith("FULL_SCREEN_INTENT"))intent.data=android.net.Uri.parse("package:"+ctx.packageName)
    ctx.runOnUiQueueThread {runCatching{ctx.currentActivity?.startActivity(intent)}}
  }
  private fun close() {
    session=null
    web?.let { (it.parent as? ViewGroup)?.removeView(it); it.destroy() }
    web=null
  }
  override fun onHostResume() {}
  override fun onHostPause() { close() }
  override fun onHostDestroy() { close() }
  override fun invalidate() {
    ctx.removeLifecycleEventListener(this)
    ctx.runOnUiQueueThread { close() }
    super.invalidate()
  }
  @ReactMethod fun start(id:String,caller:Boolean,p:Promise) {
    ctx.runOnUiQueueThread {
      try {
        val activity=ctx.currentActivity ?: error("Open the app")
        check(ctx.lifecycleState == com.facebook.react.common.LifecycleState.RESUMED)
        close()
        session=id
        val v=WebView(activity)
        web=v
        v.settings.apply {
          javaScriptEnabled=true
          allowFileAccess=false
          allowContentAccess=false
          mediaPlaybackRequiresUserGesture=false
          cacheMode=WebSettings.LOAD_NO_CACHE
        }
        v.webChromeClient=object:WebChromeClient(){
          override fun onPermissionRequest(r:PermissionRequest) {
            if(web===v && session==id && r.origin.toString().trimEnd('/')==origin.trimEnd('/') &&
              r.resources.contentEquals(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)))
              r.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else r.deny()
          }
        }
        v.webViewClient=object:WebViewClient(){
          override fun shouldOverrideUrlLoading(view:WebView,request:WebResourceRequest)=true
          override fun onPageFinished(view:WebView,url:String) {
            if(web===v && url==origin)view.evaluateJavascript("void init($caller)",null)
          }
        }
        activity.addContentView(v,ViewGroup.LayoutParams(1,1))
        v.loadDataWithBaseURL(origin,ctx.assets.open("trip-voice.html").bufferedReader().use{it.readText()},"text/html","UTF-8",null)
        p.resolve(true)
      } catch(e:Exception){close();p.reject("voice",e)}
    }
  }
  @ReactMethod fun poll(id:String,caller:Boolean,sdp:String?,muted:Boolean,p:Promise) {
    ctx.runOnUiQueueThread {
      val v=web
      if(v==null||session!=id){p.reject("voice","Session closed");return@runOnUiQueueThread}
      val type=if(caller)"answer" else "offer"
      val receive=if(sdp==null)"" else "receive('$type',"+JSONObject.quote(sdp)+");"
      v.evaluateJavascript("if(typeof report==='function'){mute($muted);$receive report()}"){p.resolve(it)}
    }
  }
  @ReactMethod fun stop(id:String){ctx.runOnUiQueueThread { if(session==id)close() }}
}
