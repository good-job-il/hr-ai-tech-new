begin;

-- Size affects the final window only. Classification, cohort thresholds,
-- ordering, authorization, and projection remain those of migration 116.
create or replace function public.organization_anonymous_role_results(role_codes text[], page_number integer, page_size integer)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
  result jsonb;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.memberships m
    join public.organizations o on o.id=m.organization_id
    join auth.users u on u.id=m.user_id
    where m.user_id=auth.uid() and m.status='active'
      and o.kind in ('employer','agency')
      and u.email_confirmed_at is not null and u.deleted_at is null
  ) then
    raise exception 'EMPLOYER_ACCOUNT_REQUIRED' using errcode='42501';
  end if;

  if $2 is null or $2<1 or $3 is null or $3 not in (20,50,70,100) or coalesce(cardinality($1),0) not between 1 and 24
     or exists (select 1 from unnest($1) code
       where code is null or code !~ '^[a-z0-9-]{1,48}$') then
    return '{"total":0,"rows":[]}'::jsonb;
  end if;

  -- The mapping is from the platform's bilingual career taxonomy. Raw text
  -- is used only for matching a fixed role and is never returned to clients.
  with taxonomy as (
    select item.key,item.value
    from jsonb_each($taxonomy${
      "ceo": ["מנכ ל ית","ceo","chief executive officer","מנכל","מנכ ל"],
      "coo": ["סמנכ ל ית תפעול","coo","chief operating officer","סמנכל תפעול","vp operations"],
      "cfo": ["סמנכ ל ית כספים","cfo","chief financial officer","סמנכל כספים","vp finance"],
      "cto": ["סמנכ ל ית טכנולוגיות","cto","chief technology officer","סמנכל טכנולוגיות"],
      "chief-of-staff": ["ראש ת מטה","chief of staff","ראש מטה"],
      "branch-manager": ["מנהל ת סניף","branch manager","מנהל סניף","מנהלת סניף"],
      "accountant": ["מנהל ת חשבונות","bookkeeper","מנהל חשבונות","מנהלת חשבונות","מנהח","מנה ח","הנהלת חשבונות","bookkeeping"],
      "payroll": ["חשב ת שכר","payroll specialist","חשב שכר","חשבת שכר","payroll","salary controller"],
      "controller": ["חשב ת","financial controller","controller","חשב","חשבת","חשב חברה","חשב ת חברה"],
      "assistant-controller": ["עוזר ת חשב","assistant controller","עוזר חשב","עוזרת חשב"],
      "finance-manager": ["מנהל ת כספים","finance manager","finance director","מנהל כספים","מנהלת כספים"],
      "financial-analyst": ["אנליסט ית פיננסי ת","financial analyst","אנליסט פיננסי","אנליסטית פיננסית"],
      "fp-and-a": ["כלכלן ית תקציב ובקרה","fp a analyst","fp a","fp and a","תקציב ובקרה","כלכלן","כלכלנית","כלכלן ית","economist"],
      "cpa": ["רואה ת חשבון","certified public accountant","רואה חשבון","רואת חשבון","cpa","auditor"],
      "collections": ["רכז ת גבייה","collections specialist","גבייה","גביה","collections","credit controller"],
      "treasurer": ["גזבר ית","treasurer","גזבר","גזברית","treasury"],
      "frontend": ["מפתח ת frontend","frontend developer","frontend","front end","מפתח פרונט","מפתחת פרונט"],
      "backend": ["מפתח ת backend","backend developer","backend","back end","מפתח בקאנד"],
      "fullstack": ["מפתח ת full stack","full stack developer","full stack","fullstack","פול סטאק"],
      "software-engineer": ["מהנדס ת תוכנה","software engineer","software developer","מהנדס תוכנה","מהנדסת תוכנה","מפתח תוכנה","מפתחת תוכנה"],
      "mobile": ["מפתח ת מובייל","mobile developer","android developer","ios developer","מפתח מובייל"],
      "qa": ["בודק ת תוכנה","qa engineer","qa tester","quality assurance","בודק תוכנה","בודקת תוכנה"],
      "qa-automation": ["מפתח ת אוטומציה","qa automation engineer","qa automation","automation engineer","test automation","אוטומציה לבדיקות"],
      "software-architect": ["ארכיטקט ית תוכנה","software architect","solution architect","solutions architect","ארכיטקט תוכנה"],
      "engineering-manager": ["מנהל ת פיתוח","engineering manager","software group manager","development manager","מנהל פיתוח","מנהלת פיתוח","vp r d","head of engineering","director of engineering"],
      "tech-lead": ["ראש ת צוות פיתוח","development team lead","engineering team lead","ראש צוות פיתוח","tech lead"],
      "devops": ["מהנדס ת devops","devops engineer","devops"],
      "sre": ["מהנדס ת אמינות מערכות","site reliability engineer","site reliability","sre"],
      "system-admin": ["מנהל ת מערכות","system administrator","system admin","איש סיסטם","מנהל מערכות"],
      "it-support": ["תומך ת it","it support","help desk","helpdesk","תמיכה טכנית מחשבים"],
      "network": ["מהנדס ת רשתות","network engineer","network administrator","מנהל רשת","מהנדס רשתות"],
      "cyber": ["מומחה ית אבטחת מידע","cybersecurity specialist","cybersecurity","security analyst","security engineer","אבטחת מידע","cyber security"],
      "ciso": ["מנהל ת אבטחת מידע","ciso","chief information security","מנהל אבטחת מידע"],
      "it-manager": ["מנהל ת it","it manager","head of it","מנהל it","מנהל מערכות מידע"],
      "cloud": ["מהנדס ת ענן","cloud engineer","cloud architect","מהנדס ענן"],
      "data-analyst": ["אנליסט ית נתונים","data analyst","אנליסט נתונים","אנליסטית נתונים"],
      "data-scientist": ["מדען ית נתונים","data scientist","מדען נתונים"],
      "machine-learning": ["מהנדס ת למידת מכונה","machine learning engineer","ml engineer","ai engineer"],
      "data-engineer": ["מהנדס ת נתונים","data engineer","מהנדס נתונים"],
      "bi": ["מפתח ת bi","bi developer","business intelligence","מפתח bi"],
      "dba": ["מנהל ת מסדי נתונים","database administrator","dba"],
      "product-manager": ["מנהל ת מוצר","product manager","product management","מנהל מוצר","מנהלת מוצר"],
      "product-owner": ["בעל ת מוצר","product owner","בעל מוצר"],
      "product-director": ["מנהל ת תחום מוצר","head of product","vp product","product director","מנהל תחום מוצר"],
      "ux-ui": ["מעצב ת ux ui","ux ui designer","ux designer","ui designer","ux ui","ui ux","product designer","מעצב ux","מעצבת ux"],
      "ux-research": ["חוקר ת חוויית משתמש","ux researcher","user researcher","חוקר חוויית משתמש"],
      "graphic-design": ["מעצב ת גרפי ת","graphic designer","מעצב גרפי","מעצבת גרפית"],
      "sales-rep": ["נציג ת מכירות","sales representative","sales rep","נציג מכירות","נציגת מכירות"],
      "field-sales": ["איש אשת מכירות שטח","field sales representative","field sales","מכירות שטח","סוכן מכירות"],
      "account-executive": ["מנהל ת מכירות ללקוחות","account executive"],
      "account-manager": ["מנהל ת תיקי לקוחות","account manager","מנהל תיקי לקוחות","מנהלת תיקי לקוחות"],
      "sales-manager": ["מנהל ת מכירות","sales manager","sales director","head of sales","vp sales","מנהל מכירות","מנהלת מכירות"],
      "business-development": ["מנהל ת פיתוח עסקי","business development manager","business development","פיתוח עסקי"],
      "sdr": ["נציג ת פיתוח מכירות","sales development representative","sales development","business development representative","sdr","bdr"],
      "partnerships": ["מנהל ת שותפויות","partnerships manager","partnership manager","מנהל שותפויות"],
      "marketing-manager": ["מנהל ת שיווק","marketing manager","marketing director","head of marketing","מנהל שיווק","מנהלת שיווק"],
      "performance": ["מנהל ת קמפיינים","performance marketing specialist","performance marketing","campaign manager","ppc","מנהל קמפיינים","קידום ממומן"],
      "seo": ["מקדם ת אתרים","seo specialist","seo","קידום אתרים"],
      "content": ["מנהל ת תוכן","content manager","content writer","כותב תוכן","מנהל תוכן"],
      "social": ["מנהל ת רשתות חברתיות","social media manager","social media","סושיאל","רשתות חברתיות"],
      "brand": ["מנהל ת מותג","brand manager","מנהל מותג"],
      "growth": ["מנהל ת צמיחה","growth manager","growth marketing","head of growth"],
      "crm-marketing": ["מנהל ת crm","crm manager","lifecycle marketing","marketing automation"],
      "customer-service": ["נציג ת שירות לקוחות","customer service representative","customer service","שירות לקוחות","שרות לקוחות"],
      "customer-success": ["מנהל ת הצלחת לקוח","customer success manager","customer success","csm","הצלחת לקוח"],
      "technical-support": ["מהנדס ת תמיכה","technical support engineer","support engineer","technical support","תמיכה טכנית"],
      "service-manager": ["מנהל ת שירות","customer service manager","head of support","מנהל שירות","מנהלת שירות"],
      "call-center": ["נציג ת מוקד","call center representative","call center","נציג מוקד","נציגת מוקד"],
      "recruiter": ["רכז ת גיוס","recruiter","talent acquisition","רכז גיוס","רכזת גיוס"],
      "hr-manager": ["מנהל ת משאבי אנוש","hr manager","hr director","head of hr","משאבי אנוש"],
      "hrbp": ["שותף ה עסקי ת למשאבי אנוש","hr business partner","hrbp"],
      "sourcer": ["סורסר ית","talent sourcer","sourcer","sourcing specialist","סורסינג"],
      "learning": ["מנהל ת הדרכה","learning development specialist","learning and development","learning development","מנהל הדרכה","רכז הדרכה"],
      "operations-manager": ["מנהל ת תפעול","operations manager","operations director","head of operations","מנהל תפעול","מנהלת תפעול"],
      "logistics": ["רכז ת לוגיסטיקה","logistics coordinator","לוגיסטיקה"],
      "warehouse": ["מחסנאי ת ומלקט ת","warehouse associate","warehouse worker","מחסנאי","מחסנאית","מלקט","מלקטת"],
      "warehouse-manager": ["מנהל ת מחסן","warehouse manager","מנהל מחסן","מנהלת מחסן"],
      "procurement": ["קניין ית רכש","buyer procurement specialist","procurement","buyer","קניין","קניינית","רכש"],
      "supply-chain": ["מנהל ת שרשרת אספקה","supply chain manager","supply chain","שרשרת אספקה"],
      "import-export": ["רכז ת יבוא ויצוא","import export coordinator","import export","יבוא","יצוא"],
      "project-manager": ["מנהל ת פרויקטים","project manager","project management","מנהל פרויקט","מנהלת פרויקט","מנהל ת פרויקט"],
      "back-office": ["פקיד ת בק אופיס","back office clerk","back office","בק אופיס","בקופיס"],
      "secretary": ["מזכיר ה","secretary","מזכיר","מזכירה"],
      "reception": ["פקיד ת קבלה","receptionist","פקיד קבלה","פקידת קבלה"],
      "assistant": ["עוזר ת אישי ת","personal assistant","executive assistant","עוזר אישי","עוזרת אישית"],
      "office-manager": ["מנהל ת משרד","office manager","מנהל משרד","מנהלת משרד"],
      "mechanical": ["מהנדס ת מכונות","mechanical engineer","מהנדס מכונות"],
      "electrical": ["מהנדס ת חשמל","electrical engineer","מהנדס חשמל"],
      "industrial": ["מהנדס ת תעשייה וניהול","industrial engineer","תעשייה וניהול"],
      "production": ["עובד ת ייצור","production worker","עובד ייצור","עובדת ייצור","הרכבות"],
      "production-manager": ["מנהל ת ייצור","production manager","plant manager","מנהל ייצור"],
      "quality": ["מנהל ת איכות","quality manager","quality control","בקרת איכות"],
      "technician": ["טכנאי ת","technician","טכנאי","טכנאית"],
      "electrician": ["חשמלאי ת","electrician","חשמלאי"],
      "civil-engineer": ["מהנדס ת בניין","civil engineer","מהנדס בניין"],
      "site-manager": ["מנהל ת עבודה בבנייה","construction site manager","construction manager","site manager","מנהל עבודה"],
      "real-estate": ["סוכן ת נדל ן","real estate agent","מתווך","תיווך נדלן"],
      "architect": ["אדריכל ית","architect","אדריכל","אדריכלית"],
      "nurse": ["אח ות מוסמכ ת","registered nurse","אחות מוסמכת","אח מוסמך"],
      "physician": ["רופא ה","physician","medical doctor","רופא","רופאה"],
      "pharmacist": ["רוקח ת","pharmacist","רוקח","רוקחת"],
      "caregiver": ["מטפל ת סיעודי ת","caregiver","מטפל סיעודי","סיעוד"],
      "teacher": ["מורה","teacher"],
      "trainer": ["מדריך ה","instructor","מדריך","מדריכה"],
      "kindergarten": ["גננ ת","kindergarten teacher","גננת"],
      "lawyer": ["עורך ת דין","lawyer","attorney","עורך דין","עורכת דין"],
      "legal-counsel": ["יועץ ת משפטי ת","legal counsel","general counsel","יועץ משפטי"],
      "compliance": ["קצין ת ציות","compliance officer","compliance","ציות"],
      "driver": ["נהג ת","driver","נהג","נהגת"],
      "truck-driver": ["נהג ת משאית","truck driver","נהג משאית","נהג חלוקה"],
      "courier": ["שליח ה","courier","שליח","שליחה"],
      "cook": ["טבח ית","cook","chef","טבח","טבחית"],
      "waiter": ["מלצר ית","waiter","waitress","מלצר","מלצרית"],
      "store-manager": ["מנהל ת חנות","store manager","מנהל חנות"],
      "cashier": ["קופאי ת","cashier","קופאי","קופאית"],
      "security-guard": ["מאבטח ת","security guard","מאבטח","מאבטחת"],
      "cleaner": ["עובד ת ניקיון","cleaner","ניקיון"]
    }$taxonomy$::jsonb) as item
  ), terms as materialized (
    select item.key as role_code,' ' || alias.value || ' ' as term
    from taxonomy item cross join lateral jsonb_array_elements_text(item.value) as alias
    where item.key=any($1)
  ), signals as (
    select coalesce('email:' || nullif(c.email_key,''), 'record:' || c.id::text) as person_key, concat_ws(' ',c.headline,c.previous_roles) as title, c.experience_years
    from public.candidates c where c.merged_into is null and (c.headline<>'' or c.previous_roles<>'')
    union all
    select coalesce('email:' || nullif(c.email_key,''), 'record:' || c.id::text), r.name, c.experience_years
    from public.candidate_interests i
    join public.candidates c on c.id=i.candidate_id and c.merged_into is null
    join public.career_roles r on r.id=i.role_id and r.organization_id=c.organization_id
    where i.active
    union all
    select 'email:' || lower(trim(u.email)), p.headline, null::numeric
    from public.verified_candidate_registrations v
    join public.candidate_profiles p on p.user_id=v.id
    join auth.users u on u.id=v.id
    where p.headline<>''
  ), normalized as materialized (
    select person_key,
      case when experience_years is null then null when experience_years<1 then 'entry'
        when experience_years<4 then 'one-to-three' when experience_years<7 then 'four-to-six' else 'seven-plus' end as experience_band,
      ' ' || trim(regexp_replace(
      lower(regexp_replace(title,U&'[\0591-\05C7]','','g')), '[^[:alnum:]]+', ' ', 'g')) || ' ' as title
    from signals where person_key is not null and person_key<>'email:'
  ), groups as (
    select t.role_code,n.person_key,
      case when count(distinct n.experience_band)=1 then min(n.experience_band) end as experience_band
    from terms t join normalized n on strpos(n.title,t.term)>0
    group by t.role_code,n.person_key
  ), classified as (
    select distinct on (person_key) person_key, role_code, experience_band
    from groups
    order by person_key, case role_code when 'truck-driver' then 0 when 'driver' then 2 else 1 end, role_code
  ), bucketed as (
    select *,count(*) over(partition by role_code) as role_count,
      count(*) over(partition by role_code,experience_band) as band_count
    from classified
  ), generalized as (
    select person_key, role_code, case when band_count>=10 then experience_band end as experience_band
    from bucketed where role_count>=10
  ), safe as (
    select person_key, role_code,
      case when count(*) filter(where experience_band is null) over(partition by role_code) between 1 and 9
        then null else experience_band end as experience_band
    from generalized
  ), detail_sources as materialized (
    select coalesce('email:' || nullif(c.email_key,''),'record:' || c.id::text) as person_key,
      c.id,c.updated_at,c.experience,c.current_company,c.previous_companies,c.previous_roles
    from public.candidates c
    where c.merged_into is null and (c.experience<>'' or c.current_company<>'' or c.previous_companies<>'' or c.previous_roles<>'')
  ), details as materialized (
    select distinct on (s.person_key) s.person_key,
      trim(regexp_replace(lower(c.experience), '[^[:alnum:]]+', ' ', 'g')) as experience_text,
      trim(regexp_replace(lower(concat_ws(' ',c.current_company,c.previous_companies)), '[^[:alnum:]]+', ' ', 'g')) as employer_text,
      c.previous_roles
    from safe s
    join detail_sources c using(person_key)
    order by s.person_key,c.updated_at desc,c.id
  ), categorized as (
    select s.*,
      array(select entry.code
        from (values
          ('delivery','(?:^| )(חלוקת סחורה|הפצת סחורה|משלוחים|deliveries|route delivery)( |$)'),
          ('truck','(?:^| )(נהיגה במשאית|נהיגה ברכב כבד|truck driving|heavy vehicle driving)( |$)'),
          ('warehouse','(?:^| )(ניהול מלאי|עבודת מחסן|inventory management|warehouse operations)( |$)'),
          ('service','(?:^| )(שירות לקוחות|customer service)( |$)'),
          ('accounts','(?:^| )(הנהלת חשבונות|bookkeeping|accounts payable)( |$)')
        ) entry(code,pattern)
        where d.experience_text ~ entry.pattern order by entry.code) as experience_codes,
      array(select distinct recent.role_code
        from regexp_split_to_table(d.previous_roles,'[[:cntrl:],;|]+') as part(value)
        cross join lateral (select item.key as role_code
          from taxonomy item cross join lateral jsonb_array_elements_text(item.value) a
          where strpos(' '||trim(regexp_replace(lower(part.value),'[^[:alnum:]]+',' ','g'))||' ',' '||a.value||' ')>0
          order by length(a.value) desc,item.key limit 1) recent
        where recent.role_code<>s.role_code order by recent.role_code limit 3) as previous_role_codes,
      array(select entry.code
        from (values
          ('transport','(?:^| )(חברת הסעות|תחבורה ציבורית|transport company|bus operator)( |$)'),
          ('logistics','(?:^| )(חברת הפצה|מרכז לוגיסטי|חברת לוגיסטיקה|logistics company|distribution center)( |$)'),
          ('retail','(?:^| )(רשת קמעונאית|רשת מזון|retail chain|supermarket chain)( |$)'),
          ('manufacturing','(?:^| )(מפעל|מפעל תעשייתי|factory|manufacturing plant)( |$)'),
          ('healthcare','(?:^| )(בית חולים|מרכז רפואי|hospital|medical center)( |$)')
        ) entry(code,pattern)
        where d.employer_text ~ entry.pattern order by entry.code) as workplace_codes
    from safe s left join details d using(person_key)
  ), signatures as (
    select *,count(*) over(partition by role_code,experience_band,experience_codes,previous_role_codes,workplace_codes) as detail_count
    from categorized
  ), released as (
    select *, count(*) filter(where detail_count<10 or
      (cardinality(experience_codes)+cardinality(previous_role_codes)+cardinality(workplace_codes))=0)
      over(partition by role_code,experience_band) as empty_count
    from signatures
  ), page as (
    select role_code, experience_band, person_key,
      case when detail_count>=10 and empty_count not between 1 and 9 then experience_codes else '{}'::text[] end as experience_codes,
      case when detail_count>=10 and empty_count not between 1 and 9 then previous_role_codes else '{}'::text[] end as previous_role_codes,
      case when detail_count>=10 and empty_count not between 1 and 9 then workplace_codes else '{}'::text[] end as workplace_codes
    from released
    order by role_code, experience_band nulls last,
      (detail_count>=10 and empty_count not between 1 and 9 and
       cardinality(experience_codes)+cardinality(previous_role_codes)+cardinality(workplace_codes)>0) desc,
      person_key
    limit $3 offset ($2::bigint-1)*$3
  )
  select jsonb_build_object('total',(select count(*) from safe),
    'rows',coalesce((select jsonb_agg(jsonb_build_object(
      'role_code',role_code,'experience_band',experience_band,'experience_codes',experience_codes,
      'previous_role_codes',previous_role_codes,'workplace_codes',workplace_codes)
      order by role_code,experience_band nulls last,
        (cardinality(experience_codes)+cardinality(previous_role_codes)+cardinality(workplace_codes)>0) desc,
        person_key) from page),'[]'::jsonb))
  into result;

  return result;
end;
$$;

revoke all on function public.organization_anonymous_role_results(text[],integer,integer) from public,anon,authenticated;
grant execute on function public.organization_anonymous_role_results(text[],integer,integer) to authenticated;

create or replace function public.organization_anonymous_role_page(role_codes text[], page_number integer)
returns jsonb language sql stable security invoker set search_path='' as $$
  select public.organization_anonymous_role_results(role_codes,page_number,20);
$$;

commit;
