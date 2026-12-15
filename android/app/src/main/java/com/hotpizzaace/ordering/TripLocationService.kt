package com.hotpizzaace.ordering

import android.app.*
import android.content.Intent
import android.location.*
import android.os.*
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager

class TripPackage : ReactPackage {
  override fun createNativeModules(ctx: ReactApplicationContext) = listOf<NativeModule>(TripModule(ctx), TripVoice(ctx))
  override fun createViewManagers(ctx: ReactApplicationContext) = emptyList<ViewManager<*, *>>()
}

// All subscriptions are confined to the main thread. No session or GPS data is persisted.
class TripModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  override fun getName() = "TripGPS"
  private val main = Handler(Looper.getMainLooper())
  private val owned = mutableSetOf<String>()

  @ReactMethod fun start(id: String, promise: Promise) {
    main.post {
      try {
        val intent = Intent(ctx, TripLocationService::class.java)
        if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(intent) else ctx.startService(intent)
        owned.add(id)
        TripLocationService.listeners[id] = { fix ->
          if (fix == null) owned.remove(id)
          ctx.emitDeviceEvent("tripPosition", Arguments.createMap().apply {
            putString("id", id)
            if (fix != null) {
              putDouble("accuracy", if (fix.hasAccuracy()) fix.accuracy.toDouble() else -1.0)
              putDouble("latitude", fix.latitude)
              putDouble("longitude", fix.longitude)
              putDouble("timestamp", fix.time.toDouble())
            }
          })
        }
        promise.resolve(true)
      } catch (e: Exception) { promise.reject("gps", e) }
    }
  }

  @ReactMethod fun stop(id: String) {
    main.post {
      if (owned.remove(id)) {
        TripLocationService.listeners.remove(id)
        if (TripLocationService.listeners.isEmpty()) ctx.stopService(Intent(ctx, TripLocationService::class.java))
      }
    }
  }
  override fun invalidate() {
    main.post { owned.toList().forEach { stop(it) } }
    super.invalidate()
  }
}

class TripLocationService : Service(), LocationListener {
  companion object {
    val listeners = mutableMapOf<String, (Location?) -> Unit>()
  }
  private val manager by lazy { getSystemService(LocationManager::class.java) }
  private val main = Handler(Looper.getMainLooper())
  override fun onBind(intent: Intent?) = null
  private fun pause() {
    val callbacks = listeners.values.toList()
    listeners.clear()
    callbacks.forEach { it(null) }
    stopSelf()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    try {
      val channel = "delivery_location"
      val notifications = getSystemService(NotificationManager::class.java)
      val builder = if (Build.VERSION.SDK_INT >= 26) {
        notifications.createNotificationChannel(NotificationChannel(channel, "Trip location", NotificationManager.IMPORTANCE_LOW))
        Notification.Builder(this, channel)
      } else Notification.Builder(this)
      val open = PendingIntent.getActivity(this, 2, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
      startForeground(7304, builder.setSmallIcon(android.R.drawable.ic_menu_mylocation)
        .setContentTitle("Hot Pizza Ace • Trip GPS")
        .setContentText("Location active for pickup and delivery")
        .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true)
        .build())
      if (listeners.isEmpty()) stopSelf() else {
        val precise = checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED
        check(precise && manager.isProviderEnabled(LocationManager.GPS_PROVIDER))
        val provider = when {
          Build.VERSION.SDK_INT >= 31 && manager.isProviderEnabled("fused") -> "fused"
          else -> LocationManager.GPS_PROVIDER
        }
        manager.requestLocationUpdates(provider, 5000L, 0f, this, Looper.getMainLooper())
        main.removeCallbacksAndMessages(null)
      }
    } catch (_: Exception) { pause() }
    return START_NOT_STICKY
  }
  override fun onLocationChanged(location: Location) {
    listeners.values.toList().forEach { it(location) }
  }
  override fun onProviderDisabled(provider: String) = pause()
  override fun onProviderEnabled(provider: String) {}
  @Deprecated("Legacy callback")
  override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
  override fun onDestroy() {
    main.removeCallbacksAndMessages(null)
    manager.removeUpdates(this)
    if (listeners.isNotEmpty()) {
      val callbacks = listeners.values.toList()
      listeners.clear()
      callbacks.forEach { it(null) }
    }
    super.onDestroy()
  }
}
