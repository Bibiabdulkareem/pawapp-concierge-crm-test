// Synthetic contract fixtures from website 6b0dd319f7076e0008b29e98134edd7fa9e43696, LIVE intake label map, CRM f7a9ff51d0f18148224385418fa02c61e25809e6.
// Offline only. No tokens, real records, HTTP requests or database writes.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const W=require('../live/website-requests-core.js');
const matrix=[
  {
    "slug": "home-vet-visit",
    "name": [
      "Home vet visit",
      "زيارة بيطرية منزلية"
    ],
    "fields": [
      {
        "key": "pet",
        "label": [
          "What kind of pet?",
          "شنو نوع أليفك؟"
        ],
        "sample": [
          "Cat",
          "قطوة"
        ]
      },
      {
        "key": "animal",
        "label": [
          "Which species?",
          "شنو نوع الحيوان؟"
        ],
        "sample": [
          "QA animal",
          "QA animal"
        ]
      },
      {
        "key": "area",
        "label": [
          "Which area?",
          "بأي منطقة؟"
        ],
        "sample": [
          "QA area",
          "QA area"
        ]
      },
      {
        "key": "breed",
        "label": [
          "Breed, if known",
          "السلالة إذا تعرفها"
        ],
        "sample": [
          "QA breed",
          "QA breed"
        ]
      },
      {
        "key": "symptoms",
        "label": [
          "What have you noticed, and when did it start?",
          "شنو لاحظت ومتى بدت الأعراض؟"
        ],
        "sample": [
          "QA symptoms",
          "QA symptoms"
        ]
      },
      {
        "key": "vaccine",
        "label": [
          "Vaccinations",
          "حالة التطعيم"
        ],
        "sample": [
          "Up to date",
          "مكتملة"
        ]
      },
      {
        "key": "time",
        "label": [
          "Preferred day and time",
          "اليوم والوقت المناسب"
        ],
        "sample": [
          "Thursday 16:30",
          "الخميس ٤:٣٠ العصر"
        ]
      }
    ],
    "photo": true
  },
  {
    "slug": "vet-clinic-appointment",
    "name": [
      "Clinic appointment",
      "موعد بعيادة بيطرية"
    ],
    "fields": [
      {
        "key": "pet",
        "label": [
          "What kind of pet?",
          "شنو نوع أليفك؟"
        ],
        "sample": [
          "Cat",
          "قطوة"
        ]
      },
      {
        "key": "animal",
        "label": [
          "Which species?",
          "شنو نوع الحيوان؟"
        ],
        "sample": [
          "QA animal",
          "QA animal"
        ]
      },
      {
        "key": "area",
        "label": [
          "Which area?",
          "بأي منطقة؟"
        ],
        "sample": [
          "QA area",
          "QA area"
        ]
      },
      {
        "key": "concern",
        "label": [
          "Reason for your visit",
          "سبب الزيارة"
        ],
        "sample": [
          "QA concern",
          "QA concern"
        ]
      },
      {
        "key": "time",
        "label": [
          "Preferred day and time",
          "اليوم والوقت المناسب"
        ],
        "sample": [
          "Thursday 16:30",
          "الخميس ٤:٣٠ العصر"
        ]
      },
      {
        "key": "clinic",
        "label": [
          "Preferred clinic",
          "عيادة معيّنة"
        ],
        "sample": [
          "QA clinic",
          "QA clinic"
        ]
      }
    ],
    "photo": false
  },
  {
    "slug": "veterinary-specialist",
    "name": [
      "Veterinary specialist",
      "دكتور بيطري مختص"
    ],
    "fields": [
      {
        "key": "pet",
        "label": [
          "What kind of pet?",
          "شنو نوع أليفك؟"
        ],
        "sample": [
          "Cat",
          "قطوة"
        ]
      },
      {
        "key": "animal",
        "label": [
          "Which species?",
          "شنو نوع الحيوان؟"
        ],
        "sample": [
          "QA animal",
          "QA animal"
        ]
      },
      {
        "key": "concern",
        "label": [
          "Reason for your visit",
          "سبب الزيارة"
        ],
        "sample": [
          "QA concern",
          "QA concern"
        ]
      },
      {
        "key": "specialty",
        "label": [
          "Specialty, if known",
          "التخصص إذا تعرفه"
        ],
        "sample": [
          "QA specialty",
          "QA specialty"
        ]
      },
      {
        "key": "area",
        "label": [
          "Which area?",
          "بأي منطقة؟"
        ],
        "sample": [
          "QA area",
          "QA area"
        ]
      },
      {
        "key": "time",
        "label": [
          "Preferred day and time",
          "اليوم والوقت المناسب"
        ],
        "sample": [
          "Thursday 16:30",
          "الخميس ٤:٣٠ العصر"
        ]
      }
    ],
    "photo": false
  },
  {
    "slug": "whatsapp-vet-consultation",
    "name": [
      "WhatsApp vet consultation",
      "استشارة بيطرية عبر الواتساب"
    ],
    "fields": [
      {
        "key": "pet",
        "label": [
          "What kind of pet?",
          "شنو نوع أليفك؟"
        ],
        "sample": [
          "Cat",
          "قطوة"
        ]
      },
      {
        "key": "animal",
        "label": [
          "Which species?",
          "شنو نوع الحيوان؟"
        ],
        "sample": [
          "QA animal",
          "QA animal"
        ]
      },
      {
        "key": "case",
        "label": [
          "Describe the full case or add a voice note",
          "اشرح الحالة أو أضف تسجيل صوتي"
        ],
        "sample": [
          "QA case",
          "QA case"
        ]
      }
    ],
    "photo": true
  },
  {
    "slug": "pet-grooming",
    "name": [
      "Grooming",
      "العناية والحلاقة"
    ],
    "fields": [
      {
        "key": "pet",
        "label": [
          "What kind of pet?",
          "شنو نوع أليفك؟"
        ],
        "sample": [
          "Cat",
          "قطوة"
        ]
      },
      {
        "key": "animal",
        "label": [
          "Which species?",
          "شنو نوع الحيوان؟"
        ],
        "sample": [
          "QA animal",
          "QA animal"
        ]
      },
      {
        "key": "size",
        "label": [
          "Breed and size or weight",
          "السلالة والحجم أو الوزن"
        ],
        "sample": [
          "QA size",
          "QA size"
        ]
      },
      {
        "key": "vaccine",
        "label": [
          "Vaccinations",
          "حالة التطعيم"
        ],
        "sample": [
          "Up to date",
          "مكتملة"
        ]
      },
      {
        "key": "groom",
        "label": [
          "Grooming service",
          "نوع العناية والحلاقة"
        ],
        "sample": [
          "Basic",
          "أساسي"
        ]
      },
      {
        "key": "cut",
        "label": [
          "Haircut or extras",
          "قصة الشعر أو الإضافات"
        ],
        "sample": [
          "QA cut",
          "QA cut"
        ]
      },
      {
        "key": "where",
        "label": [
          "Where would you like grooming?",
          "وين تفضّل خدمة العناية والحلاقة؟"
        ],
        "sample": [
          "Mobile truck",
          "سيارة متنقلة"
        ]
      },
      {
        "key": "area",
        "label": [
          "Which area?",
          "بأي منطقة؟"
        ],
        "sample": [
          "QA area",
          "QA area"
        ]
      },
      {
        "key": "time",
        "label": [
          "Preferred day and time",
          "اليوم والوقت المناسب"
        ],
        "sample": [
          "Thursday 16:30",
          "الخميس ٤:٣٠ العصر"
        ]
      }
    ],
    "photo": false
  },
  {
    "slug": "pet-taxi",
    "name": [
      "Pet taxi",
      "تاكسي الحيوانات الأليفة"
    ],
    "fields": [
      {
        "key": "from",
        "label": [
          "Pickup area",
          "منطقة الانطلاق"
        ],
        "sample": [
          "QA from",
          "QA from"
        ]
      },
      {
        "key": "to",
        "label": [
          "Destination area",
          "منطقة الوصول"
        ],
        "sample": [
          "QA to",
          "QA to"
        ]
      },
      {
        "key": "trip",
        "label": [
          "Journey",
          "نوع المشوار"
        ],
        "sample": [
          "One way",
          "ذهاب"
        ]
      },
      {
        "key": "time",
        "label": [
          "Preferred day and time",
          "اليوم والوقت المناسب"
        ],
        "sample": [
          "Thursday 16:30",
          "الخميس ٤:٣٠ العصر"
        ]
      },
      {
        "key": "pet",
        "label": [
          "What kind of pet?",
          "شنو نوع أليفك؟"
        ],
        "sample": [
          "Cat",
          "قطوة"
        ]
      },
      {
        "key": "animal",
        "label": [
          "Which species?",
          "شنو نوع الحيوان؟"
        ],
        "sample": [
          "QA animal",
          "QA animal"
        ]
      },
      {
        "key": "transportSize",
        "label": [
          "Approximate size",
          "الحجم التقريبي"
        ],
        "sample": [
          "QA transportSize",
          "QA transportSize"
        ]
      }
    ],
    "photo": false
  },
  {
    "slug": "dog-walking",
    "name": [
      "Dog walking",
      "تمشية الكلاب"
    ],
    "fields": [
      {
        "key": "area",
        "label": [
          "Which area?",
          "بأي منطقة؟"
        ],
        "sample": [
          "QA area",
          "QA area"
        ]
      },
      {
        "key": "walk",
        "label": [
          "Dates and frequency",
          "الأيام وعدد المرات"
        ],
        "sample": [
          "Monday and Thursday",
          "الاثنين والخميس"
        ]
      },
      {
        "key": "dogsize",
        "label": [
          "Dog size",
          "حجم الكلب"
        ],
        "sample": [
          "QA dogsize",
          "QA dogsize"
        ]
      },
      {
        "key": "handling",
        "label": [
          "Anything the walker should know?",
          "شي لازم يعرفه اللي يمشي كلبك؟"
        ],
        "sample": [
          "QA handling",
          "QA handling"
        ]
      }
    ],
    "photo": false
  },
  {
    "slug": "pet-id",
    "name": [
      "Pet ID",
      "الهوية الرقمية للأليف"
    ],
    "fields": [
      {
        "key": "help",
        "label": [
          "What do you need help with in Pet ID?",
          "شنو تحتاج مساعدة فيه بالهوية الرقمية؟"
        ],
        "sample": [
          "QA help",
          "QA help"
        ]
      }
    ],
    "photo": false
  },
  {
    "slug": "pet-boarding",
    "name": [
      "Cat & dog boarding",
      "فندقة القطط والكلاب"
    ],
    "fields": [
      {
        "key": "boarding",
        "label": [
          "Boarding type",
          "نوع الفندقة"
        ],
        "sample": [
          "Non-medical",
          "غير علاجية"
        ]
      },
      {
        "key": "pet",
        "label": [
          "What kind of pet?",
          "شنو نوع أليفك؟"
        ],
        "sample": [
          "Cat",
          "قطوة"
        ]
      },
      {
        "key": "animal",
        "label": [
          "Which species?",
          "شنو نوع الحيوان؟"
        ],
        "sample": [
          "QA animal",
          "QA animal"
        ]
      },
      {
        "key": "size",
        "label": [
          "Breed and size or weight",
          "السلالة والحجم أو الوزن"
        ],
        "sample": [
          "QA size",
          "QA size"
        ]
      },
      {
        "key": "checkin",
        "label": [
          "Check-in date",
          "تاريخ الدخول"
        ],
        "sample": [
          "2027-01-12",
          "2027-01-12"
        ]
      },
      {
        "key": "checkout",
        "label": [
          "Check-out date",
          "تاريخ الخروج"
        ],
        "sample": [
          "2027-01-15",
          "2027-01-15"
        ]
      },
      {
        "key": "vaccine",
        "label": [
          "Vaccinations",
          "حالة التطعيم"
        ],
        "sample": [
          "Up to date",
          "مكتملة"
        ]
      },
      {
        "key": "medical",
        "label": [
          "What care does your pet need during the stay?",
          "شنو الرعاية العلاجية اللي يحتاجها أليفك؟"
        ],
        "sample": [
          "QA medical",
          "QA medical"
        ]
      },
      {
        "key": "care",
        "label": [
          "Daily routine or care needs",
          "الروتين اليومي أو احتياجات العناية"
        ],
        "sample": [
          "QA care",
          "QA care"
        ]
      }
    ],
    "photo": false
  },
  {
    "slug": "pet-training",
    "name": [
      "Pet training",
      "تدريب الحيوانات الأليفة"
    ],
    "fields": [
      {
        "key": "pet",
        "label": [
          "What kind of pet?",
          "شنو نوع أليفك؟"
        ],
        "sample": [
          "Cat",
          "قطوة"
        ]
      },
      {
        "key": "animal",
        "label": [
          "Which species?",
          "شنو نوع الحيوان؟"
        ],
        "sample": [
          "QA animal",
          "QA animal"
        ]
      },
      {
        "key": "age",
        "label": [
          "Age",
          "العمر"
        ],
        "sample": [
          "QA age",
          "QA age"
        ]
      },
      {
        "key": "goal",
        "label": [
          "Training goal",
          "هدف التدريب"
        ],
        "sample": [
          "QA goal",
          "QA goal"
        ]
      },
      {
        "key": "training",
        "label": [
          "Training location",
          "مكان التدريب"
        ],
        "sample": [
          "At home",
          "بالبيت"
        ]
      },
      {
        "key": "area",
        "label": [
          "Which area?",
          "بأي منطقة؟"
        ],
        "sample": [
          "QA area",
          "QA area"
        ]
      },
      {
        "key": "time",
        "label": [
          "Preferred day and time",
          "اليوم والوقت المناسب"
        ],
        "sample": [
          "Thursday 16:30",
          "الخميس ٤:٣٠ العصر"
        ]
      }
    ],
    "photo": false
  },
  {
    "slug": "lost-and-found",
    "name": [
      "Lost pet search & found reports",
      "البحث عن أليف مفقود"
    ],
    "fields": [
      {
        "key": "lost",
        "label": [
          "Is this pet lost or found?",
          "الأليف ضاع أو لقيته؟"
        ],
        "sample": [
          "Lost",
          "مفقود"
        ]
      },
      {
        "key": "pet",
        "label": [
          "What kind of pet?",
          "شنو نوع أليفك؟"
        ],
        "sample": [
          "Cat",
          "قطوة"
        ]
      },
      {
        "key": "animal",
        "label": [
          "Which species?",
          "شنو نوع الحيوان؟"
        ],
        "sample": [
          "QA animal",
          "QA animal"
        ]
      },
      {
        "key": "area",
        "label": [
          "Area only, without a street or house number",
          "المنطقة بس، بدون شارع أو رقم بيت"
        ],
        "sample": [
          "QA area",
          "QA area"
        ]
      },
      {
        "key": "landmark",
        "label": [
          "Last location or nearby landmark (private)",
          "المكان بالتحديد أو أقرب معلم (خاص)"
        ],
        "sample": [
          "QA landmark",
          "QA landmark"
        ]
      },
      {
        "key": "seen",
        "label": [
          "Date last seen",
          "تاريخ آخر مرة شفته"
        ],
        "sample": [
          "2026-12-20",
          "2026-12-20"
        ]
      },
      {
        "key": "seenTime",
        "label": [
          "Time last seen in Kuwait",
          "الساعة بتوقيت الكويت"
        ],
        "sample": [
          "13:45",
          "13:45"
        ]
      },
      {
        "key": "tag",
        "label": [
          "Was your pet wearing a tag?",
          "كان على أليفك تاق؟"
        ],
        "sample": [
          "Yes",
          "إي"
        ]
      },
      {
        "key": "tagInfo",
        "label": [
          "Tag type or description (private)",
          "نوع التاق أو وصفه (خاص)"
        ],
        "sample": [
          "QA tagInfo",
          "QA tagInfo"
        ]
      },
      {
        "key": "searchHours",
        "label": [
          "Search duration (hours)",
          "مدة البحث (بالساعات)"
        ],
        "sample": [
          "QA searchHours",
          "QA searchHours"
        ]
      },
      {
        "key": "post",
        "label": [
          "Would you like PawApp to share a post?",
          "تبي ننشر بوست؟"
        ],
        "sample": [
          "No, keep it private",
          "لا، بدون نشر"
        ]
      },
      {
        "key": "contact",
        "label": [
          "How should the team relay sightings?",
          "شلون يوصل لك الفريق البلاغات؟"
        ],
        "sample": [
          "Private WhatsApp",
          "واتساب خاص"
        ]
      }
    ],
    "photo": true
  },
  {
    "slug": "adoption",
    "name": [
      "Cat adoption",
      "تبنّي قطط"
    ],
    "fields": [
      {
        "key": "area",
        "label": [
          "Which area?",
          "بأي منطقة؟"
        ],
        "sample": [
          "QA area",
          "QA area"
        ]
      },
      {
        "key": "preference",
        "label": [
          "Preferred cat age",
          "عمر القطوة اللي تفضّله"
        ],
        "sample": [
          "Kitten",
          "قطوة صغيرة"
        ]
      },
      {
        "key": "household",
        "label": [
          "Tell us about your home and any other pets",
          "قول لنا عن البيت وإذا عندك حيوانات ثانية"
        ],
        "sample": [
          "QA household",
          "QA household"
        ]
      },
      {
        "key": "adoptionNotes",
        "label": [
          "Any other preferences?",
          "عندك تفضيلات ثانية؟"
        ],
        "sample": [
          "QA adoptionNotes",
          "QA adoptionNotes"
        ]
      }
    ],
    "photo": false
  },
  {
    "slug": "shops",
    "name": [
      "Pet shops & products",
      "متاجر ومنتجات الحيوانات"
    ],
    "fields": [
      {
        "key": "product",
        "label": [
          "Product name",
          "اسم المنتج"
        ],
        "sample": [
          "QA product",
          "QA product"
        ]
      },
      {
        "key": "variant",
        "label": [
          "Size or variant",
          "الحجم أو النوع"
        ],
        "sample": [
          "QA variant",
          "QA variant"
        ]
      },
      {
        "key": "quantity",
        "label": [
          "Quantity",
          "الكمية"
        ],
        "sample": [
          "QA quantity",
          "QA quantity"
        ]
      }
    ],
    "photo": false
  },
  {
    "slug": "concierge",
    "name": [
      "Other pet requests",
      "طلبات أخرى لأليفك"
    ],
    "fields": [
      {
        "key": "help",
        "label": [
          "What does your pet need?",
          "شنو يحتاج أليفك؟"
        ],
        "sample": [
          "QA help",
          "QA help"
        ]
      }
    ],
    "photo": false
  },
  {
    "slug": "pet-pharmacy",
    "name": [
      "Pet pharmacy delivery",
      "صيدليات بيطرية وتوصيل الأدوية"
    ],
    "fields": [
      {
        "key": "medicine",
        "label": [
          "Medicine name or upload a photo below",
          "اسم الدواء أو ارفع صورته تحت"
        ],
        "sample": [
          "QA medicine",
          "QA medicine"
        ]
      },
      {
        "key": "quantity",
        "label": [
          "Quantity",
          "الكمية"
        ],
        "sample": [
          "QA quantity",
          "QA quantity"
        ]
      },
      {
        "key": "area",
        "label": [
          "Delivery area",
          "منطقة التوصيل"
        ],
        "sample": [
          "QA area",
          "QA area"
        ]
      }
    ],
    "photo": true
  }
];
const html=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const scheduleKeys=new Set(['time','checkin','checkout','walk']);
assert.equal(matrix.length,15);
assert.equal(matrix.filter(m=>m.fields.some(f=>scheduleKeys.has(f.key))).length,8);
assert.equal(matrix.filter(m=>m.photo).length,4);
const signed='https://faireklbtnbcvvgiyyxd.supabase.co/storage/v1/object/sign/test-case-attachments/website-live/fixture/fixture.jpg?token=fixture';
for(let i=0;i<2;i++){
 const t=(ar,en)=>i===0?en:ar;
 const cases=matrix.map((m,j)=>({id:j+1,source:'website',workflow_status:'new_request',requested_service:m.name[i],notes:'[PawApp Website]\n'+m.fields.map(f=>f.label[i]+' • '+f.sample[i]).join('\n'),preferred_date:m.slug==='pet-boarding'?'2027-01-12':null}));
 const ids=new Set(cases.map(c=>String(c.id)));
 assert.equal(W.queue(cases,ids).length,15);
 for(const [j,m] of matrix.entries()){
  const c=cases[j],full=W.requestDetails(c,t,html,true),summary=W.requestDetails(c,t,html,false);
  for(const f of m.fields){assert(full.includes(html(f.label[i]+' • '+f.sample[i])),m.slug+' missing '+f.key);}
  const schedule=m.fields.filter(f=>scheduleKeys.has(f.key));
  for(const f of schedule)assert(summary.includes(html(f.label[i]+' • '+f.sample[i])),m.slug+' missing requested timing '+f.key);
  assert.equal(summary.includes('data-web-requested-time'),schedule.length>0,m.slug+' incorrect timing classification');
  assert.equal(W.calendarTarget(c),null,'unconfirmed request in calendar');
  if(schedule.length){const confirmed={...c,provider_id:'p',employee_id:'e',workflow_status:'provider_confirmed',appointment_at:'2027-01-13T13:30:00Z'};assert.equal(W.calendarTarget(confirmed).day,'2027-01-13');assert(W.requestDetails(confirmed,t,html,true).includes('16:30'));assert(W.requestDetails(confirmed,t,html,true).includes(html(schedule[0].sample[i])));}
  if(m.photo){const filename=m.slug+'-fixture.jpg';const result=W.attachmentMarkup([{case_id:c.id,mime_type:'image/jpeg',file_name:filename,signed_url:signed},{case_id:9999,mime_type:'image/jpeg',file_name:'other-case.jpg',signed_url:signed}],c.id,t,html);assert(result.includes(filename));assert.equal((result.match(/<img /g)||[]).length,1);assert(!result.includes('other-case.jpg'));}
  else assert(!W.attachmentMarkup([],c.id,t,html).includes('<img '));
  console.log('PASS',i===0?'EN':'AR',m.slug,'fields='+m.fields.length,'requested-timing='+schedule.length,'photo='+m.photo);
 }
}
console.log('PASS all 30 bilingual synthetic service contracts; 8 timing services and 4 photo services');
