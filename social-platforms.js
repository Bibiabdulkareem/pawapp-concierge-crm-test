(() => {
  'use strict';

  const platforms = [
    ['instagram', 'إنستغرام', 'Instagram', '#b24d89'],
    ['facebook', 'فيسبوك', 'Facebook', '#3478d4'],
    ['metaAds', 'إعلانات Meta', 'Meta Ads', '#2465ae'],
    ['whatsapp', 'واتساب', 'WhatsApp', '#249366'],
    ['snapchat', 'سناب شات', 'Snapchat', '#d3a211'],
    ['tiktok', 'تيك توك', 'TikTok', '#5e5579', 'قيد المراجعة', 'In review', 'ناطرين رد تيك توك على طلب التطبيق.', 'Waiting for TikTok to review the application.'],
    ['youtube', 'يوتيوب', 'YouTube', '#ca5656', 'بانتظار التفويض', 'Authorization pending', 'بيانات القناة وصلت. باقي تفويض قراءة إحصائيات يوتيوب على TEST.', 'Channel details received. YouTube Analytics authorization is pending on TEST.'],
    ['googleAds', 'إعلانات Google', 'Google Ads', '#4b8b79', 'بانتظار إعداد الربط', 'Setup pending', 'رقم حساب الإعلانات وصل. باقي إعداد تفويض Google Ads وواجهة API على TEST.', 'Customer ID received. Google Ads API access and authorization setup are pending on TEST.'],
  ];

  let results;
  let fetching = false;
  let failed = false;
  let adPeriod = 'maximum';

  function add(parent, tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    parent.append(element);
    return element;
  }

  function efficiency(spend, impressions, interactions) {
    const valid = n => Number.isFinite(n) && n >= 0;
    return {
      cpm: valid(spend) && valid(impressions) && impressions > 0 ? spend * 1000 / impressions : null,
      cpc: valid(spend) && valid(interactions) && interactions > 0 ? spend / interactions : null,
      rate: valid(interactions) && valid(impressions) && impressions > 0 ? interactions * 100 / impressions : null,
    };
  }

  function render(root) {
    const english = window.PawI18n?.language === 'en';
    const t = (ar, en) => english ? en : ar;
    const locale = english ? 'en-KW' : 'ar-KW';
    const formatNumber = new Intl.NumberFormat(locale);
    const formatTime = new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuwait',
    });

    root.replaceChildren();
    const title = add(root, 'div', '', 'section');
    add(title, 'h3', t('إحصائيات المنصات وحالة الربط', 'Platform insights and connection status'));
    const refresh = add(title, 'button', fetching ? t('جاري التحديث…', 'Refreshing…') : t('تحديث الإحصائيات', 'Refresh insights'), 'btn soft');
    refresh.type = 'button';
    refresh.disabled = fetching;
    refresh.addEventListener('click', refreshMetrics);
    if (failed) {
      const error = add(root, 'p', t('تعذر تحميل نتائج المنصات. جربي تحديث الإحصائيات مرة ثانية.', 'Platform results could not be loaded. Try refreshing insights again.'), 'hint');
      error.setAttribute('role', 'status');
    }

    const paid = add(root, 'section', '', 'pm-card');
    add(paid, 'h3', t('لوحة قرار الحملات الإعلانية', 'Advertising decision dashboard'));
    const filters = add(paid, 'div', '', 'pm-filters');
    const label = add(filters, 'label', t('فترة الإعلانات — ميتا وسناب', 'Ad reporting period — Meta and Snapchat'));
    const select = add(label, 'select');
    for (const [value, name] of [
      ['maximum', t('السجل المتاح', 'Available history')],
      ['last_30d', t('آخر ٣٠ يوم', 'Last 30 days')],
      ['last_90d', t('آخر ٩٠ يوم', 'Last 90 days')],
    ]) add(select, 'option', name).value = value;
    select.value = adPeriod;
    select.disabled = fetching;
    select.addEventListener('change', () => { adPeriod = select.value; void refreshMetrics(); });
    const currencyFormat = new Intl.NumberFormat(locale, {minimumFractionDigits: 2, maximumFractionDigits: 3});
    const pct = new Intl.NumberFormat(locale, {minimumFractionDigits: 2, maximumFractionDigits: 2});
    const number = n => Number.isFinite(n) ? formatNumber.format(n) : '—';
    const cash = (n,c) => Number.isFinite(n) && typeof c === 'string' && c ? currencyFormat.format(n) + ' ' + c : '—';
    const percent = n => Number.isFinite(n) ? pct.format(n) + '%' : '—';
    const comparison = add(paid, 'div', '', 'pm-platforms');
    const metricRows = [
      ['metaAds', 'Meta Ads', '#2465ae'],
      ['snapchat', 'Snapchat Ads', '#d3a211'],
    ];
    for (const [key, title, color] of metricRows) {
      const tile = add(comparison, 'article', '', 'pm-platform');
      tile.style.setProperty('--pm-color', color);
      add(tile, 'b', title);
      const platform = results?.[key];
      const live = !fetching && platform?.status === 'connected' && platform.period === adPeriod;
      const data = live ? (key === 'metaAds' ? platform.summary : platform) : null;
      if (!data) {
        add(tile, 'small', fetching ? t('جاري التحميل…', 'Loading…') : t('الإجمالي غير متاح', 'Total unavailable'), 'hint');
        continue;
      }
      const action = key === 'metaAds' ? data.clicks : data.swipes;
      const e = efficiency(data.spend, data.impressions, action);
      for (const [name, value] of [
        [t('الإنفاق', 'Spend'), cash(data.spend, data.currency)],
        [t('الظهور', 'Impressions'), number(data.impressions)],
        [key === 'metaAds' ? t('النقرات', 'Clicks') : t('السحب للأعلى', 'Swipes'), number(action)],
        [t('تكلفة ألف ظهور (CPM)', 'CPM'), cash(e.cpm, data.currency)],
        [key === 'metaAds' ? t('تكلفة النقرة', 'Cost per click') : t('تكلفة السحب', 'Cost per swipe'), cash(e.cpc, data.currency)],
        [key === 'metaAds' ? t('نسبة النقرات', 'Click rate') : t('نسبة السحب', 'Swipe rate'), percent(e.rate)],
      ]) add(tile, 'small', name + ' · ' + value);
      if (data.from && data.to) add(tile, 'small', String(data.from).slice(0, 10) + ' – ' + String(data.to).slice(0, 10), 'hint').dir = 'ltr';
      if (key === 'snapchat' && data.hasMore) add(tile, 'small', t('تقرير جزئي؛ الإجمالي غير مؤكد.', 'Partial report; totals unavailable.'), 'hint');
    }
    add(paid, 'p', t('نقارن تكلفة الظهور والتفاعل، لا ربح الحملة. النقرات والسحب ليست حجوزات. لكل منصة عملتها وفترة التقرير الفعلية، والسجل المتاح قد يختلف بين المنصات.', 'Compare exposure and interaction costs, not campaign profit. Clicks and swipes are not bookings. Each platform retains its own currency and actual reporting dates; available history may differ.'), 'hint');
    if (!fetching && results?.metaAds?.status === 'connected' && results.metaAds.period === adPeriod && Array.isArray(results.metaAds.placements)) {
      const breakdown = add(paid, 'section', '', 'pm-card');
      add(breakdown, 'h3', t('توزيع إعلانات Meta حسب منصة العرض', 'Meta ad performance by publisher platform'));
      if (!results.metaAds.placements.length) add(breakdown, 'p', t('لا توجد نتائج عرض للفترة.', 'No placement results for this period.'), 'hint');
      else {
        const bt = add(add(breakdown, 'div', '', 'pm-table'), 'table');
        const bh = add(add(bt, 'thead'), 'tr');
        for (const h of [t('المنصة','Platform'),t('الإنفاق','Spend'),t('الظهور','Impressions'),t('النقرات','Clicks'), 'CPM', 'CPC']) add(bh,'th',h).scope='col';
        const bb=add(bt,'tbody');
        for (const item of results.metaAds.placements) {
          const e=efficiency(item.spend,item.impressions,item.clicks), row=add(bb,'tr');
          for (const value of [item.platform||'—',cash(item.spend,item.currency),number(item.impressions),number(item.clicks),cash(e.cpm,item.currency),cash(e.cpc,item.currency)]) add(row,'td',value);
        }
      }
      add(breakdown, 'p', t('هذا توزيع الإنفاق داخل Meta، وليس إنفاقاً إضافياً على إجمالي Meta.', 'This is a breakdown of Meta spend, not additional spend.'), 'hint');
    }

    const grid = add(root, 'div', '', 'pm-platforms');
    for (const [key, ar, en, color, arStatus, enStatus, arDetail, enDetail] of platforms) {
      const tile = add(grid, 'article', '', 'pm-platform');
      tile.style.setProperty('--pm-color', color);
      add(tile, 'b', t(ar, en));
      if (arStatus) {
        add(tile, 'small', t(arStatus, enStatus));
        add(tile, 'small', t(arDetail, enDetail), 'hint');
        continue;
      }
      const platform = results?.[key];
      if (key === 'whatsapp') {
        add(tile, 'small', t('إحصائيات رقم الاختبار', 'Test number statistics'));
        if (platform?.status === 'available') {
          for (const [field, arLabel, enLabel] of [
            ['received', 'الرسائل الواردة', 'Incoming messages'],
            ['awaitingDelivery', 'بانتظار تأكيد التسليم', 'Awaiting delivery confirmation'],
            ['delivered', 'تم تسليمها', 'Delivered'],
            ['failed', 'تعذّر تسليمها', 'Delivery failed'],
          ]) {
            add(tile, 'small', t(arLabel, enLabel) + ' · ' + formatNumber.format(platform[field]));
          }
          const lastEvent = Date.parse(platform.lastEventAt);
          add(tile, 'small', Number.isFinite(lastEvent)
            ? t('آخر حدث مسجّل', 'Last recorded event') + ' · ' + formatTime.format(lastEvent)
            : t('بانتظار أول حدث بعد تفعيل العدّاد.', 'Waiting for the first event since counting was enabled.'), 'hint');
        } else {
          add(tile, 'small', fetching ? t('جاري التحميل…', 'Loading…')
            : t('تعذّر تحميل إحصائيات واتساب.', 'WhatsApp statistics could not be loaded.'), 'hint');
        }
        continue;
      }
      if (key === 'snapchat') {
        const connected = platform?.status === 'connected' && platform.period === adPeriod;
        add(tile, 'small', connected ? t('متصل · بيانات فعلية', 'Connected · live data')
          : fetching ? t('جاري جلب الإحصائيات…', 'Loading insights…')
          : platform?.status === 'authorization_required' ? t('التفويض مطلوب', 'Authorization required')
          : t('تعذر جلب الإحصائيات', 'Insights unavailable'));
        if (connected) {
          add(tile, 'small', t('آخر جلب من سناب', 'Last fetched from Snapchat') + ' · ' + formatTime.format(new Date(platform.updatedAt)), 'hint');
          const money = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 3 });
          for (const [field, arLabel, enLabel] of [
            ['spend', 'الإنفاق', 'Spend'], ['impressions', 'الظهور', 'Impressions'],
            ['swipes', 'السحب للأعلى', 'Swipes'], ['videoViews', 'مشاهدات الفيديو', 'Video views'],
          ]) {
            const value = platform[field];
            add(tile, 'small', t(arLabel, enLabel) + ' · ' + (Number.isFinite(value)
              ? field === 'spend' ? money.format(value) + ' ' + platform.currency : formatNumber.format(value)
              : '—'));
          }
          if (platform.hasMore) add(tile, 'small', t('النتائج جزئية؛ لا نعرض إجماليات غير مكتملة.', 'Partial results; incomplete totals are hidden.'), 'hint');
        } else if (!fetching && platform?.status === 'unavailable') {
          add(tile, 'small', t('لم يرجع سناب تقريرًا صالحًا. لا نعرض أرقامًا افتراضية.', 'Snapchat did not return a valid report. No estimated values are shown.'), 'hint');
        }
        continue;
      }
      if (key === 'metaAds') {
        const connected = platform?.status === 'connected';
        add(tile, 'small', connected ? t('متصل · بيانات فعلية', 'Connected · live data') : platform?.status === 'authorization_expired' ? t('انتهى أو تعطل التفويض', 'Authorization expired or invalid') : fetching ? t('جاري التحميل…', 'Loading…') : t('القراءة الحالية غير متاحة', 'Current data unavailable'));
        if (connected) {
          add(tile, 'small', t('آخر جلب من Meta', 'Last fetched from Meta') + ' · ' + formatTime.format(new Date(platform.updatedAt)), 'hint');
        } else {
          add(tile, 'small', platform?.status === 'unavailable'
            ? t('تعذر جلب نتائج حملات Paw Ads.', 'Could not load Paw Ads results.')
            : platform?.status === 'authorization_expired'
              ? t('يحتاج تفويض الإعلانات إلى مراجعة.', 'Ads authorization needs review.')
              : platform?.status === 'credentials_required'
                ? t('التفويض غير محفوظ على TEST.', 'Authorization not saved on TEST.')
                : t('بانتظار التحديث.', 'Awaiting refresh.'), 'hint');
          if (Number.isInteger(platform?.diagnostic?.apiCode)) add(tile,'small','Meta API: '+platform.diagnostic.apiCode,'hint');
        }
        continue;
      }
      const live = platform?.status === 'connected';
      add(tile, 'small', live ? t('متصل · بيانات فعلية', 'Connected · live data') : platform?.status === 'authorization_expired' ? t('التفويض يحتاج مراجعة', 'Authorization needs review') : fetching ? t('جاري التحميل…', 'Loading…') : t('التحديث المباشر غير متاح', 'Live update unavailable'));
      const metrics = live ? platform : platform?.snapshot;
      if (metrics) {
        add(tile, 'small', live ? t('آخر جلب من Meta', 'Last fetched from Meta') + ' · ' + formatTime.format(new Date(platform.updatedAt))
          : t('نتائج اختبار محفوظة · ٢٦ نوفمبر ٢٠٢٦', 'Verified test results · 26 Nov 2026'), 'hint');
        if (Number.isFinite(metrics.followers)) {
          add(tile, 'small', t('المتابعون: ', 'Followers: ') + formatNumber.format(metrics.followers));
        }
        if (metrics.daily?.length) {
          add(tile, 'small', key === 'instagram' ? t('الوصول اليومي', 'Daily reach') : t('مشاهدات المحتوى اليومية', 'Daily content views'));
          for (const point of metrics.daily) {
            add(tile, 'small', formatTime.format(new Date(point.endTime)) + ' · ' + formatNumber.format(point.value), 'hint');
          }
        } else if (live) {
          add(tile, 'small', t('ما رجعت Meta أرقامًا يومية للفترة.', 'Meta returned no daily values for this period.'), 'hint');
        }
      }
      if (platform?.status === 'credentials_required') {
        add(tile, 'small', t('التحديث المباشر بانتظار حفظ التفويض على خادم TEST.', 'Live refresh needs authorization saved on TEST.'), 'hint');
      } else if (platform?.status === 'unavailable' || platform?.status === 'authorization_expired') {
        add(tile, 'small', t('تعذّر الجلب المباشر. تحققي من صلاحية التفويض.', 'Live refresh failed. Check the authorization.'), 'hint');
        if (Number.isInteger(platform?.diagnostic?.apiCode)) add(tile,'small','Meta API: '+platform.diagnostic.apiCode,'hint');
      }
    }

    const snapReport = add(root, 'section', '', 'pm-card');
    add(snapReport, 'h3', t('نتائج حملات Snapchat Ads', 'Snapchat Ads campaign results'));
    const snap = results?.snapchat;
    if (fetching) {
      add(snapReport, 'p', t('جاري جلب نتائج سناب…', 'Loading Snapchat results…'), 'hint');
    } else if (snap?.status === 'connected' && snap.period === adPeriod && Array.isArray(snap.campaigns)) {
      if (snap.from && snap.to) add(snapReport, 'p', snap.from.slice(0, 10) + ' – ' + snap.to.slice(0, 10), 'hint').dir = 'ltr';
      if (!snap.campaigns.length) {
        add(snapReport, 'p', t('لم يرجع سناب حملات لهذه الفترة.', 'Snapchat returned no campaigns for this period.'), 'hint');
      } else {
        const snapTable = add(add(snapReport, 'div', '', 'pm-table'), 'table');
        const snapHead = add(add(snapTable, 'thead'), 'tr');
        for (const heading of [t('الحملة', 'Campaign'), t('الإنفاق', 'Spend'),
          t('الظهور', 'Impressions'), t('السحب للأعلى', 'Swipes'), t('مشاهدات الفيديو', 'Video views'), 'CPM', t('تكلفة السحب', 'Cost per swipe'), t('نسبة السحب', 'Swipe rate')]) {
          add(snapHead, 'th', heading).scope = 'col';
        }
        const snapBody = add(snapTable, 'tbody');
        const money = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 3 });
        const count = value => Number.isFinite(value) ? formatNumber.format(value) : '—';
        for (const campaign of snap.campaigns) {
          const row = add(snapBody, 'tr');
          add(row, 'td', campaign.name || '—');
          add(row, 'td', Number.isFinite(campaign.spend) ? money.format(campaign.spend) + ' ' + (campaign.currency || '') : '—');
          add(row, 'td', count(campaign.impressions));
          add(row, 'td', count(campaign.swipes));
          add(row, 'td', count(campaign.videoViews));
          const e=efficiency(campaign.spend,campaign.impressions,campaign.swipes);
          add(row, 'td', cash(e.cpm,campaign.currency));
          add(row, 'td', cash(e.cpc,campaign.currency));
          add(row, 'td', percent(e.rate));
        }
      }
      if (snap.hasMore) add(snapReport, 'p', t('يعرض هذا التقرير جزءًا من الحملات فقط.', 'This report shows only a subset of campaigns.'), 'hint');
    } else {
      add(snapReport, 'p', t('لا توجد نتائج سناب مؤكدة للعرض حالياً.', 'No verified Snapchat results are available yet.'), 'hint');
    }

    const report = add(root, 'section', '', 'pm-card');
    add(report, 'h3', t('نتائج حملات Meta Ads', 'Meta Ads campaign results'));
    const ads = results?.metaAds;
    if (fetching) {
      add(report, 'p', t('جاري جلب نتائج الحملات…', 'Loading campaign results…'), 'hint');
      return;
    }
    if (ads?.status !== 'connected' || ads.period !== adPeriod) {
      add(report, 'p', t('لا توجد نتائج Meta مؤكدة للعرض حالياً.', 'No verified Meta results are available yet.'), 'hint');
      return;
    }
    if (!ads.campaigns.length) {
      add(report, 'p', t('ما رجعت Meta نتائج حملات لهالفترة.', 'Meta returned no campaign results for this period.'), 'hint');
      return;
    }

    const table = add(add(report, 'div', '', 'pm-table'), 'table');
    const header = add(add(table, 'thead'), 'tr');
    for (const title of [
      t('الحملة', 'Campaign'), t('الإنفاق', 'Spend'), t('الظهور', 'Impressions'),
      t('النقرات', 'Clicks'), 'CPM', 'CPC', 'CTR', t('فترة التقرير', 'Report dates'),
    ]) {
      add(header, 'th', title).scope = 'col';
    }
    const body = add(table, 'tbody');
    const formatSpend = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 3 });
    const count = value => Number.isFinite(value) ? formatNumber.format(value) : '—';
    for (const campaign of ads.campaigns) {
      const row = add(body, 'tr');
      add(row, 'td', campaign.name || '—');
      add(row, 'td', Number.isFinite(campaign.spend)
        ? formatSpend.format(campaign.spend) + ' ' + (campaign.currency || '')
        : '—');
      add(row, 'td', count(campaign.impressions));
      add(row, 'td', count(campaign.clicks));
      const e=efficiency(campaign.spend,campaign.impressions,campaign.clicks);
      add(row,'td',cash(e.cpm,campaign.currency));
      add(row,'td',cash(e.cpc,campaign.currency));
      add(row,'td',percent(e.rate));
      const dates = add(row, 'td', campaign.from && campaign.to ? campaign.from + ' – ' + campaign.to : '—');
      dates.dir = 'ltr';
    }
    if (ads.hasMore) {
      add(report, 'p', t('تقرير الحملات جزئي؛ توجد نتائج إضافية.', 'Campaign report is partial; more results exist.'), 'hint');
    }
  }

  async function refreshMetrics() {
    if (fetching || window.PAWAPP_AUTH?.access?.role !== 'admin') return;
    fetching = true;
    failed = false;
    const current = () => document.querySelector('[data-paw-platform-insights]');
    if (current()) render(current());
    try {
      const { data, error } = await window.PAWAPP_AUTH.client.functions.invoke('concierge-social-insights-test', { body: { adPeriod } });
      if (error || !data?.instagram || !data?.facebook) throw new Error('Platform insights unavailable');
      results = data;
    } catch {
      failed = true;
      if (results) results = { ...results, metaAds: null, whatsapp: null, snapchat: null };
    } finally {
      fetching = false;
      if (current()) render(current());
    }
  }

  window.PawPlatformInsights = function(parent) {
    if (window.PAWAPP_AUTH?.access?.role !== 'admin') return;
    const root = add(parent, 'section', '', 'card pm-card');
    root.setAttribute('data-paw-platform-insights', '');
    render(root);
    if (!results && !fetching && !failed) void refreshMetrics();
  };
})();
