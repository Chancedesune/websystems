// secret.js — site-wide Konami-code unlock for db.html
(function(){
  const code = [38,38,40,40,37,39,37,39,66,65]; // ↑↑↓↓←→←→BA
  let pos = 0;
    function reset(){ pos = 0; }
    async function unlocked(){
      const open = await showModal('Secret unlocked! Open admin database?');
      if(open) window.open('db.html','_blank');
    }
  window.addEventListener('keydown', (e)=>{
    if(e.keyCode === code[pos]){ pos++; if(pos === code.length){ reset(); unlocked(); } }
    else { reset(); if(e.keyCode === code[0]) pos = 1; }
  });
    function createModal(){
      if(typeof document === 'undefined') return null;
      if(document.getElementById('secret-modal')) return document.getElementById('secret-modal');
      const overlay = document.createElement('div');
      overlay.id = 'secret-modal';
      overlay.className = 'modal-overlay';
      // inline styles to ensure modal looks and behaves consistently across pages
      overlay.style.position = 'fixed';
      overlay.style.inset = '0';
      overlay.style.display = 'none';
      overlay.style.alignItems = 'center';
      overlay.style.justifyContent = 'center';
      overlay.style.background = 'rgba(0,0,0,0.45)';
      overlay.style.backdropFilter = 'blur(4px)';
      overlay.style.zIndex = '9999';

      const box = document.createElement('div');
      box.className = 'modal-box';
      box.style.background = 'white';
      box.style.padding = '1.25rem 1.5rem';
      box.style.borderRadius = '12px';
      box.style.maxWidth = '360px';
      box.style.width = '90%';
      box.style.textAlign = 'center';
      box.style.boxShadow = '0 8px 24px rgba(0,0,0,0.2)';

      box.innerHTML = `
        <p class="modal-text" style="margin-bottom:1rem;font-size:1.05rem;color:var(--text-dark)"></p>
        <div class="modal-buttons" style="display:flex;gap:0.75rem;justify-content:center">
          <button class="btn" data-secret-action="yes">Yes</button>
          <button class="btn" data-secret-action="no">No</button>
        </div>
      `;
      overlay.appendChild(box);
      document.body.appendChild(overlay);
      return overlay;
    }

    function showModal(text){
      try{
        const modal = createModal(); if(!modal) throw new Error('no-dom');
        modal.querySelector('.modal-text').textContent = text;
        modal.style.display = 'flex';
        return new Promise(resolve=>{
          const yes = modal.querySelector('[data-secret-action="yes"]');
          const no = modal.querySelector('[data-secret-action="no"]');
          function cleanup(){ yes.removeEventListener('click', onYes); no.removeEventListener('click', onNo); modal.style.display = 'none'; }
          function onYes(){ cleanup(); resolve(true); }
          function onNo(){ cleanup(); resolve(false); }
          yes.addEventListener('click', onYes);
          no.addEventListener('click', onNo);
        });
      }catch(e){ // fallback
        return Promise.resolve(confirm(text));
      }
      };
  })();
