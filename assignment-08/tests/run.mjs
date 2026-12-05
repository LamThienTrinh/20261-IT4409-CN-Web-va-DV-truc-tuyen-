import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defaults, steps } from './scenarios.mjs';

const values = new Map(Object.entries({
  ...defaults,
  baseUrl: process.env.API_BASE_URL || defaults.baseUrl,
  adminEmail: process.env.TEST_ADMIN_EMAIL || defaults.adminEmail,
  managerEmail: process.env.TEST_MANAGER_EMAIL || defaults.managerEmail,
  auditorEmail: process.env.TEST_AUDITOR_EMAIL || defaults.auditorEmail,
  memberEmail: process.env.TEST_MEMBER_EMAIL || defaults.memberEmail,
  demoPassword: process.env.TEST_PASSWORD || defaults.demoPassword,
  corsOrigin: process.env.TEST_CORS_ORIGIN || defaults.corsOrigin,
  runId: `${Date.now().toString(36)}${Math.random().toString(36).slice(2,6)}`,
}));
const vars = { get: key => values.get(key), set: (key, value) => values.set(key, value) };
const interpolate = text => String(text).replace(/\{\{([^}]+)\}\}/g, (_, key) => {
  const value = vars.get(key);
  if (value === undefined) throw new Error(`Thiếu biến ${key}`);
  return value;
});
const results = [];
const startedAt = new Date().toISOString();
let setupFailed = false;
for (const step of steps) {
  if (setupFailed) break;
  const started = performance.now();
  const result = { name: step.name, method: step.method, path: step.path, expectedStatus: step.status };
  try {
    const headers = Object.fromEntries(Object.entries(step.headers || {}).map(([key,value])=>[key,interpolate(value)]));
    if (step.auth) headers.Authorization = `Bearer ${vars.get(step.auth)}`;
    const request = { method: step.method, headers, signal: AbortSignal.timeout(15000) };
    if (step.body !== undefined || step.rawBody !== undefined) {
      headers['Content-Type'] = 'application/json';
      request.body = step.rawBody ?? interpolate(JSON.stringify(step.body));
    }
    const response = await fetch(interpolate('{{baseUrl}}'+step.path), request);
    const raw = await response.text();
    const body = raw ? JSON.parse(raw) : null;
    result.actualStatus = response.status;
    result.errorCode = body?.error?.code ?? null;
    result.issues = body?.error?.details?.map(({ field, issue }) => ({ field, issue })) ?? [];
    result.bytes = Buffer.byteLength(raw);
    assert.equal(response.status, step.status, `HTTP ${response.status}; mong đợi ${step.status}; ${body?.error?.code ?? ''}`);
    if (step.code) assert.equal(body?.error?.code, step.code, 'error.code');
    if (step.status === 204) assert.equal(raw, '', '204 phải không có body');
    if (step.verify) new Function('body','headers','vars','expect', step.verify)(body, response.headers, vars, (condition,message) => assert.ok(condition,message));
    result.passed = true;
    console.log(`PASS ${step.name}: ${response.status}${result.errorCode ? ' '+result.errorCode : ''}`);
  } catch (error) {
    result.passed = false;
    result.failure = error.message;
    console.error(`FAIL ${step.name}: ${error.message}`);
    if (step.name.startsWith('Setup')) setupFailed = true;
  }
  result.durationMs = Math.round((performance.now()-started)*100)/100;
  results.push(result);
}
const required = Array.from({ length:24 },(_,index) => {
  const id=`T${String(index+1).padStart(2,'0')}`;
  const related=results.filter(r => r.name.startsWith(id));
  return { id, passed: related.length>0 && related.every(r=>r.passed), requests: related.length,
    actual: related.map(r => `${r.actualStatus ?? 'ERR'}${r.errorCode ? ' '+r.errorCode : ''}`).join('; ') };
});
const report={ startedAt, finishedAt:new Date().toISOString(), baseUrl:vars.get('baseUrl'),
  passed:results.filter(r=>r.passed).length, failed:results.filter(r=>!r.passed).length,
  requiredPassed:required.filter(r=>r.passed).length, requiredTotal:24, required, results };
const outputDir=process.env.TEST_RESULTS_DIR || fileURLToPath(new URL('./results/',import.meta.url));
const resultPrefix=process.env.TEST_RESULTS_PREFIX || 'api';
if(!/^[a-z0-9-]+$/.test(resultPrefix)) throw new Error('TEST_RESULTS_PREFIX chỉ nhận chữ thường, số và dấu gạch nối.');
await mkdir(outputDir,{recursive:true});
await writeFile(`${outputDir}/${resultPrefix}-results.json`,JSON.stringify(report,null,2)+'\n');
await writeFile(`${outputDir}/${resultPrefix}-results.txt`,[
  `Assignment 08 API — ${report.startedAt}`,
  `Base URL: ${report.baseUrl}`,
  `Bắt buộc: ${report.requiredPassed}/24; request đạt: ${report.passed}; lỗi: ${report.failed}`,
  ...results.map(r=>`${r.passed?'PASS':'FAIL'} ${r.name} -> ${r.actualStatus ?? 'ERR'} ${r.errorCode ?? ''} (${r.durationMs} ms)${r.failure ? ' — '+r.failure : ''}`),
].join('\n')+'\n');
console.log(`\nKết quả bắt buộc: ${report.requiredPassed}/24. Request đạt: ${report.passed}, lỗi: ${report.failed}.`);
if(report.failed || report.requiredPassed!==24) process.exitCode=1;
