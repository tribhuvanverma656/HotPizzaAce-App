import {test} from 'node:test';
import assert from 'node:assert/strict';
import {updatePath} from '../src/update.mjs';
test('only published, newer, environment-matched Android updates open a first-party page',()=>{
 const m={mode:'development',version:'0.10.1',published:true,url:'https://example.com'};
 assert.equal(updatePath(m,'development','0.9.9'),'/android');
 for(const change of [{mode:'production'},{version:'0.9.9'},{version:'0.9.8'},{version:'n/a'},{published:false}])
  assert.equal(updatePath({...m,...change},'development','0.9.9'),null);
});
test('production update notice is shared by customers and riders',()=>{
 const release={mode:'production',published:true,version:'0.5.7',versionCode:23};
 assert.equal(updatePath(release,'production','0.5.6'),'/android');
 for(const v of ['0.5.7','0.5.8','1.0.0']) assert.equal(updatePath(release,'production',v),null);
 assert.equal(updatePath({...release,published:false},'production','0.5.6'),null);
 assert.equal(updatePath(release,'development','0.5.6'),null);
});
