import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateClient} from './firebase-config.mjs';
const config = {project_info:{project_id:'demo',project_number:'123'},client:[{
  client_info:{android_client_info:{package_name:'com.hotpizzaace.ordering.staging'},mobilesdk_app_id:'1:123:android:test'},
  api_key:[{current_key:'test'}]
}]};
test('Firebase config matches the Android package and project',()=>{
  validateClient(config,'staging','demo');
  assert.throws(()=>validateClient(config,'release','demo'));
  assert.throws(()=>validateClient(config,'staging','other'));
  assert.throws(()=>validateClient({...config,client:[]},'staging','demo'));
  assert.throws(()=>validateClient({...config,client:config.client.concat(config.client)},'staging','demo'));
});

test('Release rejects mismatched sender IDs and missing API keys', () => {
  const release = structuredClone(config);
  const client = release.client[0];
  client.client_info.android_client_info.package_name = 'com.hotpizzaace.ordering';
  assert.throws(()=>validateClient(release,'release','demo'));
  release.project_info.project_id='hot-pizza-ace-production';
  validateClient(release,'release','hot-pizza-ace-production');
  assert.throws(()=>validateClient(release,'staging','hot-pizza-ace-production'));
  assert.throws(()=>validateClient(release,'release',undefined));
  release.project_info.project_number = '999';
  assert.throws(()=>validateClient(release,'release','hot-pizza-ace-production'));
  release.project_info.project_number = '123';
  client.api_key = [];
  assert.throws(()=>validateClient(release,'release','hot-pizza-ace-production'));
});

import {releasePushIssues} from './firebase-config.mjs';
test('Production requires isolated direct FCM, no diagnostics or Expo sender',()=>{
  const env={HPA_FIREBASE_PROJECT_ID:'hot-pizza-ace-production',EXPO_PUBLIC_DIRECT_FCM:'true'};
  assert.deepEqual(releasePushIssues(env),[]);
  for(const bad of [{HPA_FIREBASE_PROJECT_ID:'another-project'},{HPA_FIREBASE_PROJECT_ID:'hot-pizza-ace'},{EXPO_PUBLIC_FCM_DIAGNOSTIC:'true'},
      {EXPO_PUBLIC_DIRECT_FCM:'false'},{EXPO_PUBLIC_EAS_PROJECT_ID:'example'}])
    assert.ok(releasePushIssues({...env,...bad}).length);
  const client=structuredClone(config);
  client.project_info.project_id='hot-pizza-ace-production';
  client.client[0].client_info.android_client_info.package_name='com.hotpizzaace.ordering';
  assert.throws(()=>validateClient({...client,type:'service_account'},'release','hot-pizza-ace-production'));
  client.client.push(config.client[0]);
  assert.throws(()=>validateClient(client,'release','hot-pizza-ace-production'));
});
