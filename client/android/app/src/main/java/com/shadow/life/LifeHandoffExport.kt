package com.shadow.life

import android.app.Activity
import android.content.ClipData
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Intent
import android.database.Cursor
import android.net.Uri
import android.os.Binder
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.lifecycleScope
import java.io.File
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

private const val handoffAuthority="com.shadow.life.handoff"
private val readGrants=HandoffReadGrants()
class LifeHandoffContentProvider:ContentProvider(){
    override fun onCreate()=true
    override fun getType(uri:Uri)="application/octet-stream"
    override fun openFile(uri:Uri,mode:String):ParcelFileDescriptor {
        val c=requireNotNull(context)
        if(mode!="r" || callingPackage!=LIFE_TARGET_PACKAGE || !handoffTrusted(c,LIFE_TARGET_PACKAGE) || c.packageManager.getPackagesForUid(Binder.getCallingUid())?.contains(LIFE_TARGET_PACKAGE)!=true ||
            c.checkUriPermission(uri,Binder.getCallingPid(),Binder.getCallingUid(),Intent.FLAG_GRANT_READ_URI_PERMISSION)!=android.content.pm.PackageManager.PERMISSION_GRANTED)
            throw SecurityException("本次交接仅向指定 Shadow 提供一次读取。")
        require(uri.scheme=="content" && uri.authority==handoffAuthority && uri.query==null && uri.fragment==null && uri.pathSegments.size==1)
        val file=readGrants.consume(requireNotNull(uri.lastPathSegment),(c.applicationContext as ShadowApp).sessions.active())
        try{return ParcelFileDescriptor.open(file,ParcelFileDescriptor.MODE_READ_ONLY)}
        finally{file.delete();c.revokeUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION)}
    }
    override fun query(uri:Uri,projection:Array<out String>?,selection:String?,selectionArgs:Array<out String>?,sortOrder:String?):Cursor?=null
    override fun insert(uri:Uri,values:ContentValues?):Uri?=throw UnsupportedOperationException()
    override fun update(uri:Uri,values:ContentValues?,selection:String?,selectionArgs:Array<out String>?):Int=throw UnsupportedOperationException()
    override fun delete(uri:Uri,selection:String?,selectionArgs:Array<out String>?):Int=throw UnsupportedOperationException()
}
class LifeHandoffExportActivity:ComponentActivity(){
    private val app get()=application as ShadowApp
    private var owner by mutableStateOf<ProductSession?>(null)
    private var counts by mutableStateOf<LocalHandoffCounts?>(null)
    private var message by mutableStateOf<String?>(null)
    private var busy by mutableStateOf(false)
    private var legacy by mutableStateOf(false)
    private var segments by mutableStateOf(0)
    private var checkpoints by mutableStateOf(0)
    private var skipInterrupted by mutableStateOf(false)
    private fun trusted()=callingPackage==LIFE_TARGET_PACKAGE && handoffTrusted(this,LIFE_TARGET_PACKAGE)
    private fun load(){
        owner=null;counts=null;message=null;legacy=false;skipInterrupted=false;segments=0;checkpoints=0
        lifecycleScope.launch{
            try{
                check(trusted()){"只有受信任的 Shadow 主应用能发起交接。"}
                val expected=JSONObject(requireNotNull(intent.getStringExtra("owner")))
                val o=withContext(Dispatchers.IO){app.sessions.active()}
                check(o!=null && matchesHandoffOwner(o,expected)){"两个应用需登录到同一生活账号和服务。"}
                val store=LocalHandoff(app,app.database,app.queue,app.sessions::active)
                val found=store.inventory(o)
                check(trusted() && app.sessions.active()?.let{it.generation==o.generation && matchesHandoffOwner(it,expected)}==true)
                val local=withContext(Dispatchers.IO){recordingDirectory(app,o).listFiles().orEmpty()}
                segments=local.count{it.name.endsWith(".meta")}
                checkpoints=local.count{it.name=="location.checkpoint" || it.name.startsWith("location-") && it.name.endsWith(".pending")}
                owner=o;counts=found
            }catch(c:CancellationException){throw c}
            catch(e:Exception){message=e.localizedMessage ?: "无法检查本机交接来源。"}
        }
    }
    override fun onResume(){super.onResume();if(!busy)load()}
    private fun transfer(){
        val o=owner?:return;if(busy)return;busy=true
        lifecycleScope.launch{
            var file:File?=null
            try{
                check(trusted());val dir=File(cacheDir,"life-handoff-export")
                withContext(Dispatchers.IO){dir.listFiles()?.filter{System.currentTimeMillis()-it.lastModified()>10*60_000}?.forEach(File::delete)}
                if(!skipInterrupted && segments+checkpoints>0) {
                    if(segments>0){
                        val report=recoverRecordingSegments(app,app,o,retainOriginal=true)
                        check(report.substringAfter("；").startsWith("0 个中断片段")){"部分录音片段无法完整读取。原件已保留，可只交接现有队列。"}
                    }
                    if(checkpoints>0)recoverLocationCheckpoint(app,app,o,retainOriginal=true)
                }
                val data=LocalHandoff(app,app.database,app.queue,app.sessions::active).export(o,legacy,dir);file=data.path
                check(trusted() && app.sessions.active()?.let{it.generation==o.generation && matchesHandoffOwner(it,handoffOwner(o))}==true)
                val uri=Uri.Builder().scheme("content").authority(handoffAuthority).appendPath(readGrants.offer(data.path,o)).build()
                val result=Intent().setData(uri).apply{clipData=ClipData.newRawUri("Life",uri)}.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    .putExtra("key",data.key).putExtra("tag",data.tag)
                setResult(Activity.RESULT_OK,result);file=null;finish()
            }catch(c:CancellationException){throw c}
            catch(e:Exception){message=e.localizedMessage ?: "交接未完成，请重试。"}
            finally{file?.delete();busy=false}
        }
    }
    override fun onCreate(savedInstanceState:Bundle?){
        super.onCreate(savedInstanceState);window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        setContent { MaterialTheme { Column(Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
            Text("交接到 Shadow",style=MaterialTheme.typography.headlineMedium)
            val c=counts
            if(c!=null){
                Text("待处理命令 ${c.commands} 项，附件原件 ${c.files} 个。")
                if(segments+checkpoints>0){
                    Text("另有 ${segments} 份录音片段和 ${checkpoints} 份地点检查点。结束采集后可将可恢复内容按原编号纳入队列；原件仍会保留。")
                    Row{Checkbox(checked=skipInterrupted,onCheckedChange={skipInterrupted=it},enabled=!busy)
                        Text("本次仅交接现有队列，保留检查点供下次处理",Modifier.padding(top=12.dp))}
                }
                if(c.drafts+c.preferences>0) {
                    Text("旧版本按登录身份保存了 ${c.drafts} 项草稿内容和 ${c.preferences} 项展示偏好。")
                    Row{Checkbox(checked=legacy,onCheckedChange={legacy=it},enabled=!busy)
                        Text("这些草稿与偏好属于当前生活账号，一并交接",Modifier.padding(top=12.dp))}
                }
                Text("旧 Life 会保留本机数据。两边沿用同一提交编号，目标应用会核对重复项。")
                Button(onClick=::transfer,enabled=!busy){Text("交接给已验证的 Shadow")}
            }
            if(busy || c==null && message==null)LinearProgressIndicator(Modifier.fillMaxWidth())
            message?.let{Text(it);TextButton(onClick=::load,enabled=!busy){Text("重新检查")}}
            TextButton(onClick={finish()}){Text("取消")}
        } } }
    }
}
