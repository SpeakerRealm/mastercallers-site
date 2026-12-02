// Keep the pre-rendered catalog and email inquiry route usable if the office is offline.
(async function syncTrainingOffice() {
  const office = 'https://mastercallers-training-office.orignial-spa-8509.chatgpt.site';
  let data;
  try {
    const response = await fetch(office + '/api/catalog', {credentials:'omit', signal:AbortSignal.timeout(4500)});
    if (!response.ok) return;
    data = await response.json();
    if (!Array.isArray(data.courses)) return;
  } catch { return; }
  const published = new Set(data.courses.map(course => course.id));
  for (const entry of document.querySelectorAll('.course[id^="listing-"]')) {
    const id = entry.id.slice(8);
    if (!published.has(id)) {
      entry.remove();
      document.getElementById(id)?.remove();
    }
  }
  const source = new URLSearchParams(location.search).get('source') || 'catalog';
  for (const course of data.courses) {
    const container = document.getElementById(course.category);
    if (!container) continue;
    let card = document.getElementById('listing-' + course.id);
    let detail = document.getElementById(course.id);
    if (!card || !detail) {
      card = document.createElement('article'); card.className='course'; card.id='listing-'+course.id;
      card.innerHTML='<p class="course-kicker"></p><h3></h3><p class="course-meta"><span></span><span class="price"></span></p><p class="course-outcome"></p><a class="view-class">View class</a>';
      card.querySelector('a').href='#'+encodeURIComponent(course.id);
      detail=document.createElement('article'); detail.className='course-detail';detail.id=course.id;
      detail.innerHTML='<a class="back">Back to category</a><p class="course-kicker"></p><h2></h2><p class="price"></p><p class="course-outcome"></p><a class="action action-dark">Ask about the next class</a>';
    }
    if(card.parentElement!==container.querySelector('.course-list'))container.querySelector('.course-list').append(card);
    if(detail.parentElement!==container)container.append(detail);
    const price=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2,minimumFractionDigits:0}).format(course.price)+' per '+course.unit;
    for(const entry of [card,detail]){
      entry.querySelector('h2,h3').textContent=course.title;
      entry.querySelector('.price').textContent=price;
      entry.querySelector('.course-outcome').textContent=course.outcome;
    }
    card.querySelector('.course-kicker').textContent=course.level;
    card.querySelector('.course-meta span').textContent=course.duration;
    detail.querySelector('.back').href='#'+course.category;
    detail.querySelector('.course-kicker').textContent=course.level+' · '+course.duration;
    const cta=detail.querySelector('.action');
    cta.href=office+'/?'+new URLSearchParams({course:course.id,source})+'#Find%20a%20class';
    if(data.sessions?.some(s=>s.course===course.id))cta.textContent='View scheduled class';
  }
})();
