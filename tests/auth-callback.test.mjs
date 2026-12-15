import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { loginCallback, readLoginCode } from "../src/auth-callback.mjs";
const prod = loginCallback({production:true});
const staging = loginCallback({staging:true});
test("Android package and native receiver match the OAuth destinations", async () => {
  const read = name => readFile(new URL("../"+name, import.meta.url),"utf8");
  const pkg = JSON.parse(await read("app.json")).expo.android.package;
  assert.equal(prod,pkg+"://auth/callback");
  assert.equal(staging,pkg+".staging://auth/callback");
  const manifest = await read("android/app/src/main/AndroidManifest.xml");
  assert.ok(manifest.includes('android:scheme="${applicationId}" android:host="auth" android:path="/callback"'));
  assert.throws(()=>loginCallback({}));
});
test("OAuth accepts one code for the same variant only",()=>{
  for(const callback of [prod,staging]) {
    assert.equal(readLoginCode(callback+"?code=synthetic",callback),"synthetic");
    for(const suffix of ["","?code=","?code=a&code=b","?error=cancel&code=a","?code=a#token","/extra?code=a"])
      assert.throws(()=>readLoginCode(callback+suffix,callback));
    assert.throws(()=>readLoginCode((callback===prod?staging:prod)+"?code=a",callback));
  }
});
