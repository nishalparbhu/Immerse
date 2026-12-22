import {test} from 'node:test'
import assert from 'node:assert/strict'
import {draft} from '../workflow/pull-request.mjs'
import {needsCheckpoint} from '../workflow/runner.mjs'
const inputs={branch:'task/guide-focus',base:'codex/immerse-development',comparison:'base',head:'tip'}
const pr={base:{ref:inputs.base,sha:'base'},head:{sha:'tip'},draft:true,html_url:'PR'}
test('publish opens only a draft on the checked branch and reuses an existing PR',async()=>{
 let requests=0
 const request=async (path,data)=>{
   if(path.startsWith('/pulls?'))return []
   if(path.startsWith('/git/ref/heads/'))return {object:{sha:path.endsWith(inputs.base)?'base':'tip'}}
   requests++
   assert.equal(path,'/pulls')
   assert.equal(data.draft,true)
   assert.equal(data.head,inputs.branch)
   assert.equal(data.base,inputs.base)
   return pr
 }
 assert.equal(await draft(inputs,request),'PR')
 assert.equal(requests,1)
 assert.equal(await draft(inputs,async()=>[pr]),'PR')
 await assert.rejects(draft({...inputs,comparison:'new'},request),/Remote changed/)
 await assert.rejects(draft({...inputs,head:'new'},async()=>[pr]),/different base or revision/)
 assert.equal(requests,1)
})
test('a delegated edit gets a checkpoint and a retry stays with its first draft',()=>{
 assert.equal(needsCheckpoint(null,'a'),true)
 assert.equal(needsCheckpoint({state:'Passed',turn:'a'},'b'),true)
 assert.equal(needsCheckpoint({state:'Blocked',repairPending:true},'b'),false)
})
