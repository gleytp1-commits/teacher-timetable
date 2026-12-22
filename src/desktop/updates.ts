import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { invoke } from '@tauri-apps/api/core';
import type { UpdateStatus } from '@/types/timetable';
import { history } from './history';

export function updates(currentVersion:string, emit:(value:UpdateStatus)=>void) {
  const repo = 'https://github.com/gleytp1-commits/teacher-timetable';
  let status:UpdateStatus = {state:'idle',source:'github',currentVersion,canPauseResume:false};
  let update:Update | null = null;
  function publish(state:UpdateStatus['state'], patch:Partial<UpdateStatus>={}) {
    status = {...status,state,...patch};
    emit(status);
    return status;
  }
  const pending = 'teacher-timetable:install';
  return {
    getUpdateStatus:()=>status,
    getAboutInfo:()=>({
      appName:'Teacher Timetable',currentVersion,latestVersion:status.availableVersion || currentVersion,
      buildNumber:history[0].build,releaseDate:history[0].release_date,lastUpdateAt:'',
      lastUpdateVersion:currentVersion,updateStatus:status.state,updateServerUrl:repo,
      pendingUpdateSuccessVersion:localStorage.getItem(pending)===currentVersion ? currentVersion : '',
      lastRollbackMessage:''
    }),
    getChangelog:()=>history,
    acknowledgeUpdateBanner:()=>localStorage.removeItem(pending),
    async checkForUpdates(){
      if (['checking','downloading','downloaded'].includes(status.state)) return status;
      publish('checking',{message:'',availableVersion:undefined});
      try {
        if (!await invoke<boolean>('signed_updates')) {
          const res=await fetch('https://api.github.com/repos/gleytp1-commits/teacher-timetable/releases/latest',{signal:AbortSignal.timeout(12000)});
          if(!res.ok) throw Error('GitHub '+res.status);
          const version=String((await res.json()).tag_name).replace(/^v/,'');
          if(!/^\d+\.\d+\.\d+$/.test(version)) throw Error('รูปแบบเวอร์ชันไม่ถูกต้อง');
          if(version.localeCompare(currentVersion,'en',{numeric:true})>0)
            return publish('error',{availableVersion:version,message:'พบเวอร์ชัน '+version+' แต่โปรแกรมนี้ไม่มีคีย์ตรวจสอบลายเซ็น'});
          return publish('not-available');
        }
        await update?.close();
        update=await check({timeout:15000});
        return update ? publish('available',{availableVersion:update.version,releaseNotes:update.body,releaseDate:update.date}) : publish('not-available');
      } catch(e){ return publish(navigator.onLine?'error':'offline',{message:String(e)}); }
    },
    async downloadUpdate(){
      if (!update || status.state!=='available') throw Error('กรุณาตรวจสอบเวอร์ชันก่อน');
      let total=0, transferred=0;
      publish('downloading',{progressPercent:0});
      try {
        await update.download(event=>{
          if(event.event==='Started') total=event.data.contentLength || 0;
          if(event.event==='Progress') {
            transferred+=event.data.chunkLength;
            publish('downloading',{total,transferred,progressPercent:total?100*transferred/total:0});
          }
          if(event.event==='Finished') publish('verifying');
        });
        publish('downloaded',{progressPercent:100});
      } catch(e){publish('error',{message:String(e)}); throw e;}
    },
    pauseUpdateDownload:()=>({paused:false}),
    resumeUpdateDownload:()=>{throw Error('Tauri ไม่รองรับการดาวน์โหลดต่อ')},
    async installUpdateAndRestart(){
      if(!update || status.state!=='downloaded') throw Error('ยังไม่มีไฟล์อัปเดตที่ตรวจสอบแล้ว');
      localStorage.setItem(pending,update.version);
      await update.install();
      await relaunch();
    }
  };
}
