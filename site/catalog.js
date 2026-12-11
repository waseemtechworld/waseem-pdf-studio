const cards=[...document.querySelectorAll('.card')], filters=[...document.querySelectorAll('.filters button')];
let selected='All tools';
function filter(){
 const query=document.querySelector('#search').value.trim().toLowerCase();
 for(const card of cards) card.hidden=!(selected==='All tools'||card.dataset.group===selected)||!card.textContent.toLowerCase().includes(query);
 document.querySelector('#empty').hidden=cards.some(card=>!card.hidden);
}
for(const button of filters)button.onclick=()=>{selected=button.textContent;for(const item of filters)item.setAttribute('aria-pressed',item===button);filter();};
document.querySelector('#search').oninput=filter;
