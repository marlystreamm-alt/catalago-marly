import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePackage,packageCredentials,duplicateRegistration,reviewBulk,deliveryWhatsAppUrl} from '../src/lib/stock/registration.ts';
import {stockCredentialsText} from '../src/lib/stock/delivery-panel.ts';
const access=[{platform:'Disney Anual',username:'d@example.test',password:'ficticia-1'},{platform:'ViX Premium Anual',username:'v@example.test',password:'ficticia-2'}];
const pack={id:'package',businessId:null,platform:'Disney + ViX Premium anual',username:access[0].username,stockKind:'complete',packageAccesses:access};
test('package has two complete accesses and one delivery message',()=>{
 validatePackage(access);
 assert.match(packageCredentials(access),/ViX Premium Anual\nUsuario: v@example.test/);
 assert.match(stockCredentialsText(pack),/Disney Anual[\s\S]*ViX Premium Anual/);
 assert.throws(()=>validatePackage([access[0],{...access[0],username:' D@EXAMPLE.TEST '}]),/duplicados/);
 assert.throws(()=>validatePackage([access[0],{...access[1],password:''}]),/Completa/);
});
test('package and individual identities block duplicate access only within the same business',()=>{
 const individual={id:'individual',businessId:null,stockKind:'complete',platform:access[1].platform,username:access[1].username};
 assert.equal(duplicateRegistration([pack],individual),true);
 assert.equal(duplicateRegistration([individual],pack),true);
 assert.equal(duplicateRegistration([pack],{...individual,businessId:'another-store'}),false);
});
test('bulk review detects an existing account, duplicate lines and invalid fields before saving',()=>{
 const result=reviewBulk('v@example.test | fake\na@example.test | fake\nA@example.test | other\nmissing@example.test','complete',access[1].platform,[pack],null);
 assert.deepEqual(result.map(x=>[x.duplicate,x.invalid]),[[true,false],[false,false],[true,false],[false,true]]);
});
test('WhatsApp draft contains exactly the requested recipient and text, including Mexican prefix',()=>{
 const url=new URL(deliveryWhatsAppUrl('8440000000','Hola 😀\nDatos ficticios'));
 assert.equal(url.origin,'https://wa.me');assert.equal(url.pathname,'/528440000000');assert.equal(url.searchParams.get('text'),'Hola 😀\nDatos ficticios');
 assert.equal(deliveryWhatsAppUrl('123','mensaje'),'');
});
