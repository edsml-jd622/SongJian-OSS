import {execFileSync} from 'node:child_process';
import {readFileSync,lstatSync} from 'node:fs';
const list=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const blocked=[];
for(const file of list){
 if(lstatSync(file).isSymbolicLink()||/(^|\/)(\.dev\.vars|\.env|\.wrangler|node_modules|dist|\.local)(\/|$)|\.(sqlite\d*|pfx|pem|key|log|bak|zip|tar)$/i.test(file)){blocked.push(file);continue}
 if(/(^|\/)(exercise-media|catalogue\/media)\//i.test(file)||/^site\/integrations\/open-gym\/.*\.(gif|webp|jpe?g|png|avif|mp4|webm|mov|m4v|svg)$/i.test(file)){blocked.push(file);continue}
 const buf=readFileSync(file);
 if(buf.includes(0)&&!/\.(png|webm)$/i.test(file)){blocked.push(file);continue}
 if(/(?:github_pat_[a-zA-Z0-9_]{60,}|xox[baprs]-[A-Za-z0-9-]{16,}|AIza[0-9A-Za-z_-]{35}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:postgres(?:ql)?|mysql):\/\/[^/\s]+:[^/\s]+@|(?:^|\n)\s*(?:CLOUDFLARE_API_TOKEN|OPENAI_DIRECT_KEY|VOICE_SECRET|SONGJIAN_BRIDGE_TOKEN)\s*=\s*["']?[a-zA-Z0-9_-]{24,})/.test(buf.toString('latin1'))){blocked.push(file);continue}
 if(buf.includes(0))continue;
 if(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|sk-(?:proj-)?[a-zA-Z0-9_-]{35,}|gh[pousr]_[A-Za-z0-9]{36,}|AKIA[A-Z0-9]{16}|[A-Za-z]:[\\/]Users[\\/]|^[<=>]{7} /m.test(buf.toString()))blocked.push(file);
}
console.log(list.length+' source files checked');
if(blocked.length){console.error(blocked);process.exitCode=1}
