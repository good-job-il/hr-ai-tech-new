import assert from 'node:assert/strict';
import {test} from 'node:test';
import {previewJobLink} from '../lib/job-link-import.mjs';

const listing='https://www.alljobs.co.il/Employer/HP/default.aspx?cid=305081&JobCategoriesFilter=594';
const direct='https://www.alljobs.co.il/Search/UploadSingle.aspx?JobID=8903399';
const card=id=>'<article id="job-box'+id+'"><a href="/Search/UploadSingle.aspx?JobID='+id+'"><h2>רכז תפעול</h2></a>'+
  '<div class="job-content-top-img"><img alt="דרושים במנורה מבטחים"></div>'+
  '<div class="job-content-top-location">מיקום המשרה: <a href="/SearchResultsGuest.aspx?city=789">רמת גן</a></div>'+
  '<div class="job-content-top-type">סוג משרה: משרה מלאה</div>'+
  '<div id="job-content-top-acord'+id+'">תיאור תפקיד<br>תחומי אחריות-<br>מענה לפניות<br>דרישות:<br>בגרות מלאה</div></article>';

test('AllJobs reads 36 distinct posts across the same filtered employer listing',async()=>{
  const requested=[];
  const result=await previewJobLink(listing,async url=>{
    requested.push(url);
    const page=Number(new URL(url).searchParams.get('page')||1);
    const pagination=[1,2,3,4].map(n=>'<a href="'+listing+'&page='+n+'">'+n+'</a>').join('');
    const cards=Array.from({length:page===4?6:10},(_,i)=>card(8903399+(page-1)*10+i)).join('');
    return {url,html:'<main id="vacancies">'+cards+card(8903399)+card(0)+pagination+
      '<a href="'+listing.replace('594','165')+'&page=5">Other filter</a></main>'};
  });
  assert.equal(result.records.length,36);
  assert.equal(result.records[0].location,'רמת גן');
  assert.equal(result.records[0].requirements,'בגרות מלאה');
  assert.equal(result.records[0].responsibilities,'מענה לפניות');
  assert.equal(result.records[0].employment_type,'full-time');
  assert.equal(result.records[0].source_url,direct);
  assert.equal(result.more,false);
  assert.deepEqual(requested,[listing,...[2,3,4].map(n=>listing+'&page='+n)]);
});

test('AllJobs direct links return only the requested post and preserve its canonical URL',async()=>{
  const result=await previewJobLink(direct+'&from=listing',async url=>({url,html:'<section id="divResults">'+card(8903399)+card(8903400)+'</section>'}));
  assert.equal(result.records.length,1);
  assert.equal(result.records[0].source_url,direct);
  assert.equal(result.records[0].company,'מנורה מבטחים');
});

test('AllJobs reports a verification page and preserves readable records if pagination fails',async()=>{
  const verification='<title>Radware Page</title>';
  await assert.rejects(previewJobLink(direct,async url=>({url,html:verification})),/source_blocks_import/);
  const result=await previewJobLink(listing,async url=>({url,html:url===listing
    ?'<main id="vacancies">'+card(8903399)+'<a href="'+listing+'&page=2">Next</a></main>'
    :verification}));
  assert.equal(result.records.length,1);
  assert.equal(result.unavailable,1);
});
