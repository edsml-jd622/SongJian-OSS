import {readConfig,readBridgeSite} from './src/config.mjs';
import {spawnSync} from 'node:child_process';
import {mkdirSync,writeFileSync,existsSync,unlinkSync} from 'node:fs';
import {homedir} from 'node:os';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,createHash} from 'node:crypto';
const dir=fileURLToPath(new URL('.',import.meta.url)),config=join(dir,'.env');
const [op,kind,model,origin]=process.argv.slice(2);
const run=(cmd,args,env=process.env)=>{
 const r=spawnSync(cmd,args,{env,stdio:'inherit',windowsHide:true});
 if(r.status!==0)throw Error(cmd+' failed');
};
if(op==='init'){
 const token=randomBytes(32).toString('base64url');
 const data={AI_PROVIDER:kind,AI_MODEL:model,AI_CLI_CONFIG_DIR:join(homedir(),'.songjian',kind||'cli'),SONGJIAN_SITE_URL:origin,SONGJIAN_BRIDGE_TOKEN:token};
 if(!['codex','claude-code'].includes(kind)||Object.values(data).some(v=>!v||/["\r\n]/.test(v)))throw Error('init codex|claude-code MODEL HTTPS_ORIGIN');
 readBridgeSite(data);readConfig(data);
 mkdirSync(data.AI_CLI_CONFIG_DIR,{recursive:true,mode:0o700});
 writeFileSync(config,Object.entries(data).map(([k,v])=>k+'="'+v+'"').join('\n')+'\n',{flag:'wx',mode:0o600});
 console.log('Worker secret BRIDGE_TOKEN_SHA256 = '+createHash('sha256').update(token).digest('hex'));
}else{
 process.loadEnvFile(config);
 const {primary:p}=readConfig();readBridgeSite();
 const client={...process.env,[p.kind==='codex'?'CODEX_HOME':'CLAUDE_CONFIG_DIR']:p.configDir};
 for(const key of Object.keys(client))if(/TOKEN|SECRET|PASSWORD|API_KEY|DIRECT_KEY/i.test(key))delete client[key];
 if(op==='login'||op==='doctor'){
  if(p.transport==='cli')run(p.command,op==='login'?(p.kind==='codex'?['login']:['auth','login']):['--version'],client);
  if(op==='doctor'){
   console.log('Site, token format and provider configuration valid. No model request sent.');
   if(p.transport==='cli')run(p.command,p.kind==='codex'?['login','status']:['auth','status'],client);
  }
 }else if(op==='enable'||op==='disable'){
  const enable=op==='enable',node=process.execPath,main=join(dir,'src/main.mjs');
  const clean={...process.env};for(const k of Object.keys(clean))if(/TOKEN|SECRET|API_KEY|PASSWORD/.test(k))delete clean[k];
  if(process.platform==='win32'){
   const code=enable?[
   '$ErrorActionPreference="Stop"',
   '$action=New-ScheduledTaskAction -Execute $env:SJ_NODE -Argument $env:SJ_ARGS -WorkingDirectory $env:SJ_DIR',
   '$user=[Security.Principal.WindowsIdentity]::GetCurrent().Name',
   '$trigger=New-ScheduledTaskTrigger -AtLogOn -User $user',
   '$settings=New-ScheduledTaskSettingsSet -Hidden -RestartCount 10 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)',
   'Register-ScheduledTask -TaskName SongJianUserBridge -Action $action -Trigger $trigger -Settings $settings -User $user',
   'Start-ScheduledTask -TaskName SongJianUserBridge'
   ]:['Stop-ScheduledTask -TaskName SongJianUserBridge','Unregister-ScheduledTask -TaskName SongJianUserBridge -Confirm:$false'];
   run('powershell.exe',['-NoProfile','-NonInteractive','-Command',code.join(';')],{...clean,SJ_NODE:node,SJ_DIR:dir,SJ_ARGS:'--env-file="'+config+'" "'+main+'"'});
  }else if(process.platform==='linux'){
   const folder=join(homedir(),'.config/systemd/user'),unit='songjian-bridge.service',file=join(folder,unit);
   if(enable){
    mkdirSync(folder,{recursive:true});
    if(/[%"$\\\r\n]/.test(node+dir))throw Error('Unsupported installation path');
    writeFileSync(file,'[Unit]\nDescription=SongJian bridge\n[Service]\nExecStart="'+node+'" "--env-file='+config+'" "'+main+'"\nRestart=on-failure\nRestartSec=10\n[Install]\nWantedBy=default.target\n',{mode:0o600,flag:'wx'});
    run('systemctl',['--user','daemon-reload'],clean);
   }
   run('systemctl',['--user',op,'--now',unit],clean);
   if(!enable&&existsSync(file))unlinkSync(file);
  }else if(process.platform==='darwin'){
   const folder=join(homedir(),'Library/LaunchAgents'),file=join(folder,'org.songjian.bridge.plist');
   if(enable){
    mkdirSync(folder,{recursive:true});
    const args=[node,'--env-file='+config,main].map(x=>'<string>'+x.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</string>').join('');
    writeFileSync(file,'<plist version="1.0"><dict><key>Label</key><string>org.songjian.bridge</string><key>ProgramArguments</key><array>'+args+'</array><key>RunAtLoad</key><true/><key>KeepAlive</key><true/></dict></plist>',{mode:0o600,flag:'wx'});
   }
   run('launchctl',[enable?'bootstrap':'bootout','gui/'+process.getuid(),file],clean);
   if(!enable)unlinkSync(file);
  }else throw Error('Unsupported platform');
 }else throw Error('Choose init, login, doctor, enable or disable');
}
