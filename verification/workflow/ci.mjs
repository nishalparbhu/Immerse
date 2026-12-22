import {execFileSync} from 'node:child_process'
import {existsSync} from 'node:fs'
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
const base=process.env.IMMERSE_BASE_SHA||git('rev-parse','HEAD^')
if(!/^[0-9a-f]{40}$/.test(base))throw Error('Missing comparison revision')
const env={...process.env,CI:'true',IMMERSE_BASE_SHA:base}
const chrome=process.env['ProgramFiles(x86)']+'/Google/Chrome/Application/chrome.exe'
if(process.platform==='win32'&&!env.IMMERSE_CHROMIUM&&existsSync(chrome))env.IMMERSE_CHROMIUM=chrome
const run=(...args)=>execFileSync(process.execPath,args,{stdio:'inherit',env})
env.IMMERSE_CHECKS_COMPLETE='no'
try{
 run('verification/build.mjs')
 run('verification/verify.mjs')
 run('verification/review.mjs','--portable','--ci')
 run('verification/impact.mjs','check','ci')
 env.IMMERSE_CHECKS_COMPLETE='yes'
}finally{
 run('verification/workflow/report.mjs')
}
