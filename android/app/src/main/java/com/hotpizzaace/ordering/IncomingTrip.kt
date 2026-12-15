package com.hotpizzaace.ordering

import android.app.*
import android.content.*
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.media.AudioAttributes
import android.os.*
import android.provider.Settings
import android.view.*
import android.widget.*
import androidx.core.app.NotificationCompat
import org.json.JSONObject
import expo.modules.notifications.service.ExpoFirebaseMessagingService

object Ring {
  const val ID=38206
  const val CHANNEL="delivery_voice"
  val handler=Handler(Looper.getMainLooper())
  @Volatile var pending:JSONObject?=null
  @Volatile var until=0L
  fun valid(id:String?)=id!=null && pending?.optString("call")==id && SystemClock.elapsedRealtime()<until
  fun stop(c:Context,id:String?) {
    if(id==null || pending?.optString("call")!=id)return
    pending=null
    c.getSystemService(NotificationManager::class.java).cancel(ID)
  }
  fun show(c:Context,data:JSONObject,ms:Long) {
    val id=data.getString("call")
    if(valid(id))return
    val nm=c.getSystemService(NotificationManager::class.java)
    if(!nm.areNotificationsEnabled())return
    val sound=Settings.System.DEFAULT_RINGTONE_URI
    if(Build.VERSION.SDK_INT>=26){
      val channel=NotificationChannel(CHANNEL,"Incoming delivery calls",NotificationManager.IMPORTANCE_HIGH)
      channel.enableVibration(true)
      channel.setSound(sound,AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build())
      nm.createNotificationChannel(channel)
    }
    val intent=Intent(c,IncomingTrip::class.java).setAction(id).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    val pi=PendingIntent.getActivity(c,0,intent,PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val title=if(data.getString("role")=="rider") "Customer calling" else "Delivery partner calling"
    val builder=NotificationCompat.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.sym_call_incoming)
      .setContentTitle(title).setContentText("Hot Pizza Ace · Tap to answer")
      .setPriority(NotificationCompat.PRIORITY_MAX).setCategory(NotificationCompat.CATEGORY_CALL)
      .setSound(sound,android.media.AudioManager.STREAM_RING).setVibrate(longArrayOf(0,500,500))
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setOngoing(true)
      .setContentIntent(pi).setTimeoutAfter(ms)
    if(Build.VERSION.SDK_INT<34 || nm.canUseFullScreenIntent())builder.setFullScreenIntent(pi,true)
    val note=builder.build()
    note.flags=note.flags or Notification.FLAG_INSISTENT
    pending=data
    until=SystemClock.elapsedRealtime()+ms
    nm.notify(ID,note)
    handler.postDelayed({stop(c,id)},ms)
  }
}

class TripMessages: ExpoFirebaseMessagingService() {
  override fun handleIntent(intent:Intent) {
    if(intent.getStringExtra("kind")!="trip_call")return super.handleIntent(intent)
    val data=JSONObject()
    for(k in listOf("role","order","call","guest"))data.put(k,intent.getStringExtra(k))
    if(data.optString("role") !in listOf("customer","rider"))return
    if(!listOf("call","order").all{data.optString(it).matches(Regex("[a-fA-F0-9-]{36}"))})return
    val age=(System.currentTimeMillis()-intent.getLongExtra("google.sent_time",System.currentTimeMillis())).coerceIn(0,30000)
    try { Ring.show(applicationContext,data.put("kind","trip_call"),45000-age) }
    catch(e:Exception){super.handleIntent(intent)}
  }
}

class IncomingTrip:Activity() {
  private val handler=Handler(Looper.getMainLooper())
  private val check=object:Runnable {
    override fun run(){
      if(!Ring.valid(intent.action))finishAndRemoveTask() else handler.postDelayed(this,400)
    }
  }
  override fun onCreate(savedInstanceState:Bundle?){
    super.onCreate(savedInstanceState)
    window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    drawCall()
    handler.post(check)
  }
  override fun onNewIntent(i:Intent){super.onNewIntent(i);setIntent(i);drawCall()}
  override fun onDestroy(){handler.removeCallbacksAndMessages(null);super.onDestroy()}
  private fun drawCall(){
    val id=intent.action
    val data=Ring.pending
    if(data==null || !Ring.valid(id)){finishAndRemoveTask();return}
    val caller=if(data.optString("role")=="rider")"Customer" else "Delivery partner"
    fun dp(n:Int)=(n*resources.displayMetrics.density).toInt()
    val root=LinearLayout(this).apply{
      orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER
      setPadding(dp(20),dp(36),dp(20),dp(42))
      setBackgroundColor(Color.rgb(19,37,33))
    }
    fun label(value:String,size:Float,color:Int=Color.WHITE)=TextView(this).apply{
      text=value;textSize=size;gravity=Gravity.CENTER;setTextColor(color)
    }
    root.addView(label("HOT PIZZA ACE",15f,Color.rgb(255,193,138)))
    root.addView(Space(this),LinearLayout.LayoutParams(1,0,1f))
    root.addView(label(caller.take(1),42f).apply{
      background=GradientDrawable().apply{shape=GradientDrawable.OVAL;setColor(Color.rgb(51,84,72))}
    },dp(106),dp(106))
    root.addView(label(caller,31f).apply{setPadding(0,dp(24),0,dp(8))})
    root.addView(label("Incoming internet call",17f))
    root.addView(label("Your phone number stays private",14f,Color.LTGRAY))
    root.addView(Space(this),LinearLayout.LayoutParams(1,0,1.3f))
    val row=LinearLayout(this)
    fun action(answer:Boolean){
      val button=label(if(answer)"Answer" else "Decline",18f)
      button.background=GradientDrawable().apply{cornerRadius=dp(34).toFloat();setColor(if(answer)Color.rgb(9,133,79) else Color.rgb(203,52,44))}
      button.setOnClickListener {
        if(!Ring.valid(id)){finishAndRemoveTask();return@setOnClickListener}
        getSystemService(NotificationManager::class.java).cancel(Ring.ID)
        fun choose(accept:Boolean){
          if(Ring.valid(id)){
            data.put("choice",if(accept)"answer" else "decline")
            if(accept)startActivity(Intent(this,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP))
          }
          finishAndRemoveTask()
        }
        val guard=getSystemService(KeyguardManager::class.java)
        if(answer && Build.VERSION.SDK_INT>=26 && guard.isKeyguardLocked){
          guard.requestDismissKeyguard(this,object:KeyguardManager.KeyguardDismissCallback(){
            override fun onDismissSucceeded()=choose(true)
            override fun onDismissCancelled()=choose(false)
            override fun onDismissError()=choose(!guard.isKeyguardLocked)
          })
        }else choose(answer)
      }
      row.addView(button,LinearLayout.LayoutParams(0,dp(64),1f).apply{setMargins(dp(6),0,dp(6),0)})
    }
    action(false);action(true)
    root.addView(row,LinearLayout.LayoutParams(-1,-2))
    setContentView(root)
  }
}
