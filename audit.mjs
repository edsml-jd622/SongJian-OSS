import {execFileSync} from 'node:child_process';
import {readFileSync,lstatSync} from 'node:fs';
const list=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const blocked=[];
function privateConfig(file,buf){
 if(/(^|\/)(?:\.dev\.vars\.|\.env\.)/.test(file)&&!file.endsWith('.example'))return true;
 if(/(^|\/)(?:\.npmrc|\.netrc|\.wrangler\.env|rclone\.conf|\.ssh|\.aws)(\/|$)|\.(?:har|cookies|p12|db|rclone\.conf|sqlite\d*-(?:shm|wal|journal))$/i.test(file))return true;
 if(!['site/wrangler.jsonc','site/wrangler.open-gym.jsonc','demo/wrangler.jsonc'].includes(file))return false;
 const config=JSON.parse(buf.toString('utf8'));
 return !!(config.account_id || config.route || config.routes?.length || config.env ||
  config.d1_databases?.some(d=>!/^00000000-0000-4000-8000-00000000000[123]$/.test(d.database_id)) ||
  config.r2_buckets?.some(b=>b.bucket_name!=='songjian-local') ||
  Object.keys(config.vars||{}).some(name=>/(?:TOKEN|PASSWORD|SECRET|EMAIL|API_KEY|ACCOUNT_ID|SITE_URL)$/i.test(name)));
}
for(const file of list){
 if(lstatSync(file).isSymbolicLink()||/(^|\/)(\.dev\.vars|\.env|\.wrangler|node_modules|dist|\.local)(\/|$)|\.(sqlite\d*|pfx|pem|key|log|bak|zip|tar)$/i.test(file)){blocked.push(file);continue}
 if(/(^|\/)(exercise-media|catalogue\/media)\//i.test(file)||/^site\/integrations\/open-gym\/.*\.(gif|webp|jpe?g|png|avif|mp4|webm|mov|m4v|svg)$/i.test(file)){blocked.push(file);continue}
 const buf=readFileSync(file);
 if(privateConfig(file,buf)){blocked.push(file);continue}
 if(/(?:eyJ[\w-]{18,}\.[\w-]{14,}\.[\w-]{15,}|ASIA[A-Z0-9]{16}|(?:^|\n)\s*(?:AWS_SECRET_ACCESS_KEY|RCLONE_CONFIG_\w+_SECRET_ACCESS_KEY|SONGJIAN_BOOTSTRAP_PASSWORD|AI_API_KEY)\s*=\s*["']?[\w+/=-]{20,})/.test(buf.toString('latin1'))){blocked.push(file);continue}
 if(buf.includes(0)&&!/\.(png|webm)$/i.test(file)){blocked.push(file);continue}
 if(/(?:github_pat_[a-zA-Z0-9_]{60,}|xox[baprs]-[A-Za-z0-9-]{16,}|AIza[0-9A-Za-z_-]{35}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:postgres(?:ql)?|mysql):\/\/[^/\s]+:[^/\s]+@|(?:^|\n)\s*(?:CLOUDFLARE_API_TOKEN|OPENAI_DIRECT_KEY|VOICE_SECRET|SONGJIAN_BRIDGE_TOKEN)\s*=\s*["']?[a-zA-Z0-9_-]{24,})/.test(buf.toString('latin1'))){blocked.push(file);continue}
 if(buf.includes(0))continue;
 if(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|sk-(?:proj-)?[a-zA-Z0-9_-]{35,}|gh[pousr]_[A-Za-z0-9]{36,}|AKIA[A-Z0-9]{16}|[A-Za-z]:[\\/]Users[\\/]|^[<=>]{7} /m.test(buf.toString()))blocked.push(file);
}
console.log(list.length+' source files checked');
if(blocked.length){console.error(blocked);process.exitCode=1}
