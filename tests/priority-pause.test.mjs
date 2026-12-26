import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
await db.exec(`create table menu_businesses(id int primary key,slug text,active boolean,access_suspended boolean,strict_modules boolean);
insert into menu_businesses values (1,'ma2',true,false,true),(2,'martgor-piloto',true,false,true),(3,'martgor-piloto-comercial',true,false,true);
create table notification_settings(id int,enabled boolean,channel_push boolean,repeat_enabled boolean,channel_alexa boolean,channel_alexa_app boolean,escalate_enabled boolean,escalate_channel text);
insert into notification_settings values (1,true,true,false,true,true,true,'alexa');`);
const sql=readFileSync('scripts/priority/pause.sql','utf8');
for(const live of [false,true]){
 await db.exec(live?sql.replaceAll('rollback;','commit;'):sql);
 const r=await db.query('select id from menu_businesses where access_suspended and not active');
 assert.deepEqual(r.rows,live?[{id:3}]:[]);
 assert.equal((await db.query('select count(*) n from menu_businesses where active and not access_suspended')).rows[0].n,live?2:3);
 assert.equal((await db.query('select enabled and channel_push and not repeat_enabled and channel_alexa=$1 and channel_alexa_app=$1 and escalate_enabled=$1 as ok from notification_settings',[!live])).rows[0].ok,true);
}
await db.close();console.log('PGlite dry run + isolated simulation OK');
