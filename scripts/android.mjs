// Completa o projeto Android gerado pelo Tauri: Compartilhar e uma janela só.
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";

const main = "src-tauri/gen/android/app/src/main";
const manifest = `${main}/AndroidManifest.xml`;
let xml = readFileSync(manifest, "utf8");

if (!xml.includes("android.intent.action.SEND")) {
  const share = `
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
                <data android:mimeType="image/*" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.SEND_MULTIPLE" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="image/*" />
            </intent-filter>
        </activity>`;
  if (!xml.includes("</activity>")) throw new Error("AndroidManifest.xml sem activity");
  xml = xml.replace("</activity>", share.trimStart());
}
if (/android:launchMode="[^"]*"/.test(xml)) xml = xml.replace(/android:launchMode="[^"]*"/, 'android:launchMode="singleTask"');
else xml = xml.replace("<activity", '<activity android:launchMode="singleTask"');
writeFileSync(manifest, xml);
copyFileSync("src-tauri/android/MainActivity.kt", `${main}/java/com/leaosa/outthinker/MainActivity.kt`);
console.log(xml);
