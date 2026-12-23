import { invoke, isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { listen } from '@tauri-apps/api/event';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readFile, writeFile } from '@tauri-apps/plugin-fs';
import { revealItemInDir } from '@tauri-apps/plugin-opener';
import type { DesktopAPI, BackupFileInfo, UpdateStatus, SolverProgressEvent, BulkExportProgress, IpcResult } from '@/types/timetable';
import { flushDatabase, initDatabase, reloadDatabase, replaceDatabase, snapshot } from './db/database';
import * as school from './services/timetableService';
import * as sub from './services/substituteService';
import * as bulk from './services/bulkExportService';
import * as solver from './services/schedulerService';
import { exportTimetableToExcel } from './services/excelService';
import { generateImportTemplateExcel, importSchoolDataFromExcel } from './services/excelImportService';
import { TimetableConflictError } from './services/conflictService';
import { resetSettingsTableInPlace } from './reset';
import { updates } from './updates';

function channel<T>() {
  const listeners=new Set<(v:T)=>void>();
  return {
    emit:(v:T)=>listeners.forEach(fn=>fn(v)),
    subscribe(fn:(v:T)=>void){listeners.add(fn);return ()=>{listeners.delete(fn)}}
  };
}
const progress=channel<SolverProgressEvent>(), exportsProgress=channel<BulkExportProgress>(), statuses=channel<UpdateStatus>();
const basename=(path:string)=>path.split(/[\\/]/).pop()!;
function selected(path:string|null){
  if (!path) throw Error('ยกเลิก');
  return path;
}
async function output(defaultPath:string) {
  const ext=defaultPath.split('.').pop()!;
  return selected(await save({defaultPath,filters:[{name:ext.toUpperCase(),extensions:[ext]}]}));
}
async function input(ext:string) {
  return selected(await open({multiple:false,filters:[{name:ext.toUpperCase(),extensions:[ext]}]}));
}
function backup(reason:string){
  return invoke<BackupFileInfo>('create_backup',{reason,limit:school.getAppSettings().maxBackups ?? 10});
}
type Methods = Required<Omit<DesktopAPI,'onSchedulerProgress'|'onBulkExportProgress'|'onUpdateStatus'>>;
type Operations = {[K in keyof Methods]:(...args:Parameters<Methods[K]>)=>unknown};
type Info=NonNullable<Awaited<ReturnType<Methods['getAppInfo']>>['data']>;
function bridge(info:Info):DesktopAPI {
  const win=getCurrentWindow();
  const ops:Operations={
    ...school,
    getTeachingAssignments:(f={})=>school.getTeachingAssignments(f),
    scanAllConflicts:(f={})=>school.scanAllSchoolConflicts(f),
    getSettings:school.getAppSettings,updateSettings:school.updateAppSettings,
    findSubstituteCandidates:sub.findSubstituteCandidates,
    listSubstitutions:(f={})=>sub.listSubstitutions(f),
    saveSubstitution:sub.saveSubstitution,deleteSubstitution:sub.deleteSubstitution,
    exportSubstitutionNoticePdf:async f=>sub.exportSubstitutionNoticePdf(await output('substitutions.pdf'),f),
    generateTimetable:req=>solver.generateTimetableSolutions(req,progress.emit),
    stopTimetableGeneration:solver.stopTimetableGeneration,
    applyGeneratedTimetable:solver.applyGeneratedTimetable,
    getAppInfo:()=>info,openDataFolder:()=>invoke('open_data_folder'),
    windowMinimize:()=>win.minimize(),windowClose:()=>win.close(),
    windowIsMaximized:()=>win.isMaximized(),
    windowToggleMaximize:async()=>{await win.toggleMaximize();return win.isMaximized()},
    ...updates(info.version,statuses.emit),
    exportExcel:async opts=>{
      const filePath=await output('timetable.xlsx');
      await exportTimetableToExcel(filePath,opts);
      return {filePath};
    },
    downloadExcelImportTemplate:async()=>generateImportTemplateExcel(await output('template.xlsx')),
    importSchoolExcel:async term=>importSchoolDataFromExcel(await input('xlsx'),term),
    exportPdf:()=>{window.print();return {filePath:''}},
    printCurrentView:()=>window.print(),
    bulkExportPdf:async opts=>bulk.exportBulkTeachersPdf(await output('teachers.pdf'),opts,exportsProgress.emit),
    bulkExportClassroomsPdf:async opts=>bulk.exportBulkClassroomsPdf(await output('classrooms.pdf'),opts,exportsProgress.emit),
    bulkChooseDirectory:async()=>({dirPath:selected(await open({directory:true,recursive:true}))}),
    bulkChooseZipPath:async()=>({filePath:await output('timetables.zip')}),
    bulkSavePngFile:p=>bulk.saveSingleTeacherPng(p.dirPath,p.fileName,p.base64Data),
    bulkSaveSinglePngDialog:async p=>{
      const filePath=await output(bulk.sanitizeFileName(p.defaultFileName));
      await writeFile(filePath,Uint8Array.from(atob(p.base64Data.split(',').pop()!),c=>c.charCodeAt(0)));
      return {filePath};
    },
    bulkStartZip:bulk.startPngZipSession,bulkAddPngToZip:p=>bulk.addPngToZipSession(p.fileName,p.base64Data),
    bulkFinishZip:bulk.finishPngZipSession,bulkCancelZip:bulk.cancelPngZipSession,
    bulkOpenLocation:path=>revealItemInDir(path),
    listBackups:()=>invoke('backups'),
    createBackup:async({customLocation,reason='manual'}={})=>{
      if(!customLocation) return backup(reason);
      const filePath=await output('teacher-timetable.db');
      const bytes=snapshot();
      await writeFile(filePath,bytes);
      return {filePath,fileName:basename(filePath),sizeBytes:bytes.length,createdAt:new Date().toISOString(),reason};
    },
    restoreBackup:async path=>{
      const restoredFrom=path || await input('db');
      const bytes=path ? new Uint8Array(await invoke<ArrayBuffer>('read_database',{name:basename(path)})) : await readFile(restoredFrom);
      if(!bytes.length) throw Error('ไฟล์ว่าง');
      await backup('before-restore');
      replaceDatabase(bytes);
      return {restoredFrom};
    },
    deleteBackup:path=>invoke('delete_backup',{name:basename(path)}),
    performFactoryReset:async({mode,backupBeforeReset=true})=>{
      const backupCreated=backupBeforeReset ? await backup('before-reset') : undefined;
      if(mode==='full-reset') replaceDatabase();
      else resetSettingsTableInPlace();
      if(mode!=='reset-settings') for(const key of Object.keys(localStorage)) if(key.startsWith('teacher-timetable:')) localStorage.removeItem(key);
      return {mode,backupCreated,clearedTempFiles:0,message:'รีเซ็ตสำเร็จ'};
    }
  };
  let queue:Promise<unknown>=Promise.resolve();
  const api=Object.fromEntries(Object.entries(ops).map(([key,operation])=>[key,(...args:unknown[])=>{
    const independent=/^(window|stopTimetable|generateTimetable|checkForUpdates|downloadUpdate|getUpdateStatus)/.test(key);
    async function execute():Promise<IpcResult>{
      try {
        const data=await Reflect.apply(operation,null,args);
        if(!independent) await flushDatabase();
        return {success:true,data};
      } catch(e) {
        if(!independent && /^(create|update|delete|move|set|import|restore|apply|save|clone|toggle|perform)/.test(key)){
          try {await reloadDatabase()} catch(err){return {success:false,error:String(err)}}
        }
        return {success:false,error:e instanceof Error?e.message:String(e),conflicts:e instanceof TimetableConflictError?e.conflicts:undefined};
      }
    }
    if(independent) return execute();
    queue=queue.then(execute,execute);
    return queue;
  }])) as Methods;
  return {...api,onSchedulerProgress:progress.subscribe,onBulkExportProgress:exportsProgress.subscribe,onUpdateStatus:statuses.subscribe};
}

async function start(){
  if(!isTauri()) throw Error('กรุณาเปิด Teacher Timetable ผ่าน Tauri');
  const smoke=await invoke<boolean>('smoke_mode');
  const fail=(e:unknown)=>invoke('smoke_result',{success:false,detail:String(e)});
  try {
    await initDatabase();
    await listen<SolverProgressEvent>('solver-progress',ev=>progress.emit(ev.payload));
    document.addEventListener('mousedown',ev=>{
      if(ev.button!==0 || !(ev.target instanceof Element) || !ev.target.closest('.titlebar-drag') ||
          ev.target.closest('.titlebar-no-drag,button,input,select,a')) return;
      const win=getCurrentWindow();
      void (ev.detail===2?win.toggleMaximize():win.startDragging());
    });
    const api=bridge(await invoke<Info>('app_info'));
    window.desktopAPI=api;
    if(smoke) void smokeCheck(api).catch(fail);
    else if(school.getAppSettings().autoCheckUpdate) void api.checkForUpdates();
  } catch(e){if(smoke) await fail(e); throw e}
}
let ready:Promise<void>|undefined;
export function startDesktop(){return ready ??= start()}

async function smokeCheck(api:DesktopAPI){
  const {unwrap}=await import('@/lib/api');
  const dir=(await unwrap(api.getAppInfo())).userDataPath;
  const term={academicYearId:1,semesterId:1};
  const teacherIds=[(await unwrap(api.getTeachers()))[0].id];
  await exportTimetableToExcel(dir+'/school.xlsx',term);
  await bulk.exportBulkTeachersPdf(dir+'/teacher.pdf',{...term,teacherIds,paperSize:'A4',orientation:'landscape',fontFamily:'Sarabun',sortBy:'name'});
  for(const name of ['teacher.pdf','school.xlsx']) {
    if((await readFile(dir+'/'+name)).length<500) throw Error('Invalid export: '+name);
  }
  const result=await unwrap(api.generateTimetable({...term,timeLimitSeconds:6,numSolutions:1}));
  if(result.status!=='ok' || !result.solutions.length) throw Error('solver: '+result.message);
  const file=await unwrap(api.createBackup());
  const year=await unwrap(api.createAcademicYear({year:'2999'}));
  await reloadDatabase();
  if(!(await unwrap(api.getAcademicYears())).some(y=>y.id===year.id)) throw Error('save failed');
  await unwrap(api.restoreBackup(file.filePath));
  if((await unwrap(api.getAcademicYears())).some(y=>y.id===year.id)) throw Error('restore failed');
  await unwrap(api.deleteBackup(file.filePath));
  for(let i=0;i<100 && !document.querySelector('.workspace-top');i++) await new Promise(resolve=>setTimeout(resolve,100));
  const header=document.querySelector('.workspace-top');
  if(!header || getComputedStyle(header).display!=='flex') throw Error('UI: '+document.body.innerText.slice(0,300));
  const root=document.documentElement;
  root.dataset.smoke='true';
  for(const choice of ['light','dark','system']){
    const option=document.querySelector<HTMLButtonElement>('.appearance-bar [data-appearance-option="'+choice+'"]');
    if(!option) throw Error('Missing theme option '+choice);
    option.click();
    await new Promise(resolve=>setTimeout(resolve,250));
    const dark=choice==='dark' || (choice==='system' && matchMedia('(prefers-color-scheme: dark)').matches);
    if(option.getAttribute('aria-pressed')!=='true' || getComputedStyle(root).colorScheme!==(dark?'dark':'light') ||
       getComputedStyle(root).getPropertyValue('--ios-bg').trim().toLowerCase()!==(dark?'#1c1c1e':'#f5f5f7')) throw Error('Theme switch failed: '+choice);
  }
  if(await invoke<boolean>('test_updates')){
    const status=await unwrap(api.checkForUpdates());
    if(status.state!=='not-available' && status.state!=='available') throw Error('Updater: '+status.message);
  }
  const controls=document.querySelectorAll('.traffic button');
  if(controls.length!==3 || getComputedStyle(controls[0],'::before').width!=='13px') throw Error('Missing macOS window controls');
  window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyK',ctrlKey:true}));
  if(!document.activeElement?.matches('.school-nav input[type=search]')) throw Error('Search shortcut failed');
  await invoke('smoke_result',{success:true,detail:'WebView2, styles, Excel, Thai PDF, solver, CRUD, reload, backup and restore OK'});
}
