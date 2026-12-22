import {readFileSync} from 'node:fs'
try{
  const {hook}=await import('./workflow/runner.mjs')
  console.log(JSON.stringify(hook(JSON.parse(readFileSync(0,'utf8')))))
}catch(error){
  const reason='Workflow Lab blocked. '+error.message
  console.log(JSON.stringify({continue:false,stopReason:reason,systemMessage:reason}))
}
