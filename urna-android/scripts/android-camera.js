import {readFileSync,writeFileSync} from 'node:fs';
const file='android/app/src/main/AndroidManifest.xml';let xml=readFileSync(file,'utf8');
if(!xml.includes('android.permission.CAMERA'))xml=xml.replace('</manifest>','    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>');
writeFileSync(file,xml);
