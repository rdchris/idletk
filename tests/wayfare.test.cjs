const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const env=vm.createContext({});
vm.runInContext(fs.readFileSync('IdleTK-Browser-Meter/wayfare.js','utf8'),env);

test('Wayfare labels earlier settings even when cast counts were unavailable',()=>{
  const earlier={actor:'Sonia',control:JSON.stringify([[],[['wayfare_poet',4]],[]])};
  assert.equal(env.wayfareLabel(env.wayfareSetting(earlier)),'Autocast on');
  assert.equal(env.wayfareLabel(env.wayfareSetting({...earlier,control:'[[],[],[]]'})),'Autocast off');
  assert.equal(env.wayfareSetting({...earlier,control:'invalid'}),null);
});
