import { writeFile } from 'node:fs/promises';
import { defaults, steps } from './scenarios.mjs';

const collection = {
  info: {
    name: 'IT4409 Assignment 08 — RBAC T01–T24',
    description: 'Chạy toàn bộ collection theo thứ tự. Setup tạo tài khoản qa-<runId> riêng; không sửa vai trò tài khoản giảng viên. Cleanup xóa mềm tài khoản tạm. T01–T24 bám theo đề; E01–E18 kiểm tra bổ sung. Không export collection sau khi chạy nếu còn access token trong giá trị biến.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: Object.entries(defaults).map(([key,value])=>({key,value,type:'string'})),
  item: [],
};
for(const [index,step] of steps.entries()) {
  const header=Object.entries({ ...(step.body!==undefined||step.rawBody!==undefined ? {'Content-Type':'application/json'} : {}),
    ...(step.auth ? {Authorization:`Bearer {{${step.auth}}}`} : {}), ...step.headers }).map(([key,value])=>({key,value}));
  const events=[];
  if(index===0) events.push({listen:'prerequest',script:{type:'text/javascript',exec:[
    "pm.collectionVariables.set('runId', Date.now().toString(36)+Math.random().toString(36).slice(2,6));",
  ]}});
  const checks=[`pm.test(${JSON.stringify(step.name)}, function () {`,
    `  pm.response.to.have.status(${step.status});`,
    '  const body = pm.response.text() ? pm.response.json() : null;',
    '  const vars = { get: key => pm.variables.get(key), set: (key,value) => pm.collectionVariables.set(key,value) };',
    '  const headers = { get: key => pm.response.headers.get(key) };',
    '  const expect = (condition, message) => pm.expect(Boolean(condition), message).to.equal(true);',
    ...(step.code ? [`  pm.expect(body.error.code).to.equal(${JSON.stringify(step.code)});`] : []),
    ...(step.status===204 ? ["  pm.expect(pm.response.text()).to.equal('');"] : []),
    step.verify ?? '',
    '});',
  ];
  events.push({listen:'test',script:{type:'text/javascript',exec:checks}});
  collection.item.push({name:step.name,event:events,request:{
    method:step.method,header,url:'{{baseUrl}}'+step.path,
    ...(step.body!==undefined||step.rawBody!==undefined ? {body:{mode:'raw',raw:step.rawBody ?? JSON.stringify(step.body,null,2),options:{raw:{language:'json'}}}} : {}),
  }});
}
await writeFile(new URL('./IT4409-Assignment-08.postman_collection.json',import.meta.url), JSON.stringify(collection,null,2)+'\n');
console.log(`Đã xuất ${collection.item.length} request vào Postman collection.`);
