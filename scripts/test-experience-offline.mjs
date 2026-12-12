import assert from 'node:assert/strict';
import { startOfflineWeb } from './offline-web.mjs';
import {mkdir,mkdtemp} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {withOfflinePostgres} from './offline-postgres.mjs';
import {PostgresUnitOfWork,migrate} from '../server/database/src/index.ts';
import {CommandExecutor,QueryService,sha256Fingerprinter,systemClock,uuidIds} from '../server/kernel/src/index.ts';
import {createApp} from '../server/api/src/app.ts';
const output=process.env.SHADOW_WEB_TEST_ARTIFACTS??await mkdtemp(join(tmpdir(),'life-experience-'));await mkdir(output,{recursive:true});
await withOfflinePostgres(async url=>{
  const unitOfWork=new PostgresUnitOfWork({connectionString:url}),pool=unitOfWork.pool;let web;
  try{
    await migrate(pool);await pool.query("update write_epochs set stage='life',epoch=epoch+1");await unitOfWork.ensurePrincipal('subject_example');
    const executor=new CommandExecutor({unitOfWork,ids:uuidIds,clock:systemClock,fingerprinter:sha256Fingerprinter}),queries=new QueryService(unitOfWork);
    const app=createApp({unitOfWork,executor,queries,developmentAuth:true});
    web = await startOfflineWeb(app, 'chrome');
    const { browser, origin } = web;
    const page=await browser.newPage({viewport:{width:1440,height:1000},timezoneId:'Asia/Shanghai'}),errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.clock.install({time:new Date('2026-10-19T13:15:00Z')});
    await page.goto(origin);
    await page.getByRole('button',{name:'查找功能',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'全部功能'});
    await dialog.waitFor();
    await dialog.getByLabel('找功能').fill('理发卡');
    await dialog.getByRole('button',{name:'次卡余额与使用'}).click();
    await page.getByRole('heading',{name:'次卡与服务权益',exact:false}).waitFor();
    await page.goBack();
    await page.getByRole('navigation',{name:'主要导航'}).getByRole('button',{name:'生活',exact:true}).waitFor();
    await page.getByRole('button',{name:'查找功能',exact:true}).click();
    await page.clock.pauseAt(new Date('2026-10-19T13:20:00Z'));
    let searches=0;
    page.on('request',request=>{
      const url=new URL(request.url());
      if(url.pathname==='/api/search'&&url.searchParams.get('q')==='保修')searches++;
    });
    await dialog.getByLabel('找功能').fill('保修');
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await page.clock.runFor(500);
    assert.equal(searches,0,'closing search cancels the pending request');
    assert.equal(await page.getByRole('button',{name:'查找功能',exact:true}).evaluate(element=>element===document.activeElement),true);
    for(let i=0;i<2;i++){
      await page.keyboard.press('Control+k');
      await dialog.waitFor();
      await page.clock.runFor(500);
      await dialog.getByText('没有匹配的生活记录').waitFor();
      await page.keyboard.press('Escape');
    }
    assert.equal(searches,1,'resume unfinished search on reopen and reuse completed results');
    await page.clock.resume();
    await page.getByRole('navigation',{name:'主要导航'}).getByRole('button',{name:'记录',exact:true}).click();
    await page.getByRole('navigation',{name:'record二级导航'}).getByRole('button',{name:'健康',exact:true}).click();
    let release;
    const delayed=new Promise(resolve=>release=resolve);
    await page.route('**/api/health/trend?**',async route=>{
      const metric=new URL(route.request().url()).searchParams.get('metric_key');
      if(metric==='weight')await delayed;
      const body={metric_key:metric,points:[{id:'test-'+metric,occurred_on:'2026-10-19',occurred_at:null,value:metric==='weight'?'68.4':'62',unit:metric==='weight'?'kg':'bpm',source_kind:'manual',revision:1}],coverage:{from:'2026-10-19',to:'2026-10-19',points:1,truncated:false},as_of:'2026-10-19T13:15:00Z'};
      await route.fulfill({json:body});
    });
    const metric=page.locator('.health-panel select');
    await metric.selectOption('body_fat');
    await metric.selectOption('weight');
    await metric.selectOption('heart_rate');
    await page.locator('.trend-hero').getByText('62',{exact:false}).waitFor();
    release();
    await page.waitForTimeout(250);
    assert.match(await page.locator('.trend-hero').innerText(),/62/);
    assert.doesNotMatch(await page.locator('.trend-hero').innerText(),/68.4/);
    await page.setViewportSize({width:360,height:800});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.screenshot({path:join(output,'health-mobile.png'),fullPage:true});
    assert.deepEqual(errors,[]);
    console.log('Artifacts: '+output);
    console.log('PASS feature aliases, direct destination, browser back, modal focus and stale trend response.');
  }finally{await web?.close();await unitOfWork.close();}
});
