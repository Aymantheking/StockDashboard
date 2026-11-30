import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {fileURLToPath} from 'node:url'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {defaultInventoryCategories,defaultSettings} from '../src/features/settings/settingsDefaults.ts'
import {divisions,collaboratorGroups} from '../src/shared/types/organization.ts'

test('organization values retain persisted contract ordering and settings defaults are independently editable',()=>{
 assert.deepEqual(divisions,['Division 1','Division 2','Division 3','Division 4','Admin'])
 assert.deepEqual(collaboratorGroups,['Group 1','Group 2','Group 3','Group 4'])
 assert.deepEqual(defaultInventoryCategories,['Microprocessors','Microcontrollers','PCBs','Sensors','Actuators','Development Boards','Communication Modules','Connectors','Cables','Power Modules','Test Equipment','Tools','Other'])
 const first=defaultSettings(),second=defaultSettings();assert.deepEqual(first,second)
 first.inventoryCategories.push('Configured category');first.stockLocations.splice(0,1)
 assert.equal(second.inventoryCategories.length,13);assert.equal(defaultInventoryCategories.length,13)
 assert.equal(second.stockLocations[0],'Office');assert.equal(second.appName,'Scalian Inventory System')
 for(const catalog of [divisions,collaboratorGroups,defaultInventoryCategories]){assert(Object.isFrozen(catalog));assert.throws(()=>catalog.push('Corruption'),TypeError)}
 const consumer=[...defaultInventoryCategories];consumer.reverse();consumer.push('Local choice');assert.equal(defaultSettings().inventoryCategories[0],'Microprocessors');assert.equal(defaultSettings().inventoryCategories.length,13)
})

test('request and purchase badges preserve exact class order, workflow palettes and unknown-status fallback',async()=>{
 const server=await createServer({root:fileURLToPath(new URL('..',import.meta.url)),optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'})
 try{
  const {WorkflowStatusBadge}=await server.ssrLoadModule('/src/shared/components/WorkflowStatusBadge.tsx')
  const request={Pending:'bg-yellow-100 text-yellow-800',Approved:'bg-green-100 text-green-800',Rejected:'bg-red-100 text-red-800',Reserved:'bg-[var(--magenta-soft)] text-[var(--magenta)]',Borrowed:'bg-[#EFEAFB] text-[#4E2D8C]','Return Pending':'bg-purple-100 text-purple-800',Returned:'bg-green-100 text-green-800',Damaged:'bg-red-100 text-red-800',Cancelled:'bg-gray-100 text-gray-800'}
  const purchase={Received:request.Returned,Cancelled:request.Cancelled,'In Transit':'bg-blue-100 text-blue-800',Ordered:request.Borrowed,Approved:request.Approved}
  for(const [variant,colors,shape] of [['request',request,'px-3 py-1 rounded-full'],['purchase',purchase,'rounded-full px-3 py-1']])for(const status of [...Object.keys(colors),'Unknown',variant==='request'?'Received':'Borrowed']){
   const html=renderToStaticMarkup(React.createElement(WorkflowStatusBadge,{variant,status}));assert.equal(html,`<span class="${shape} text-sm font-semibold ${colors[status]||request.Pending}">${status}</span>`)
  }
  for(const variant of ['request','purchase'])for(const status of ['constructor','__proto__','toString','hasOwnProperty','pending','APPROVED','']){
   const shape=variant==='request'?'px-3 py-1 rounded-full':'rounded-full px-3 py-1';const colors=variant==='request' && Object.hasOwn(Object.prototype,status)?'undefined undefined':request.Pending
   assert.equal(renderToStaticMarkup(React.createElement(WorkflowStatusBadge,{variant,status})),`<span class="${shape} text-sm font-semibold ${colors}">${status}</span>`)
  }
 }finally{await server.close()}
})
