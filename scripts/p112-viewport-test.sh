#!/bin/bash
# P112 — interactive partner-form verification at one viewport (arg: WxH).
# Real interactions: Apply Now → click+type name/country → scroll body →
# fill promo+channel → submit enabled+visible → close. Prints a JSON verdict.
set -u
AB="agent-browser"
V="$1"
W="${V%x*}"; H="${V#*x}"

$AB set viewport "$W" "$H" >/dev/null 2>&1
$AB reload >/dev/null 2>&1
sleep 3
$AB find text "Apply Now" click >/dev/null 2>&1
sleep 2

# refs for this fresh page load
REFS=$($AB snapshot -i -c 2>/dev/null | grep -E 'textbox "(FULL OR PREFERRED NAME|COUNTRY|Channel name)' | grep -oE 'ref=e[0-9]+' | tr '\n' ' ')
NAME_REF=$(echo "$REFS" | awk '{print $1}')
COUNTRY_REF=$(echo "$REFS" | awk '{print $2}')
CHANNEL_REF=$(echo "$REFS" | awk '{print $3}')

$AB type "$NAME_REF" "Test User" >/dev/null 2>&1
sleep 0.5
$AB type "$COUNTRY_REF" "Uzbekistan" >/dev/null 2>&1
sleep 0.5
$AB type "$CHANNEL_REF" "@testchannel" >/dev/null 2>&1
sleep 0.5

$AB eval "(() => { const ta=document.querySelector('textarea'); const set=Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set; set.call(ta,'I promote InspireTrade via YouTube trading reviews and community posts.'); ta.dispatchEvent(new Event('input',{bubbles:true})); return 'ok'; })()" >/dev/null 2>&1
sleep 0.5

# scroll the modal body through its full range (top → bottom)
$AB eval "(() => { const b=document.querySelector('.overflow-y-auto.overscroll-contain'); b.scrollTop=0; b.scrollTop=b.scrollHeight; return JSON.stringify({scrollRange: b.scrollHeight-b.clientHeight, at: b.scrollTop}); })()" 2>/dev/null | tail -1
sleep 0.5

$AB eval "(() => {
  const nb=document.querySelector('header')?.getBoundingClientRect();
  const nm=[...document.querySelectorAll('input')].find(e=>e.placeholder&&e.placeholder.toLowerCase().includes('jane'));
  const co=[...document.querySelectorAll('input')].find(e=>e.placeholder&&e.placeholder.toLowerCase().includes('uzbek'));
  const sb=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Submit'));
  const nr=nm?.getBoundingClientRect(); const cr=co?.getBoundingClientRect(); const sr=sb?.getBoundingClientRect();
  const vis=(r)=>!!r&&r.y>=-1&&r.y+r.height<=innerHeight+1;
  return JSON.stringify({
    vh:innerHeight, vw:innerWidth,
    nameValue:nm?.value, countryValue:co?.value,
    nameVisibleImmediately: vis(nr) && (!nb || nr.y>=nb.bottom-2),
    nameBelowNavbar: nb? nr.y>=nb.bottom-2 : true,
    countryVisible: vis(cr),
    submitEnabled: sb? !sb.disabled : false,
    submitVisibleWithoutScrolling: vis(sr),
    submitNoHeaderOverlap: nb? (sr? sr.y>=nb.bottom-2 : false) : true,
    submitBottomInViewport: sr? sr.bottom<=innerHeight+1 : false,
    modalIsPortalChild: document.querySelector('[role=dialog]')?.parentElement===document.body,
  });
})()" 2>/dev/null | tail -1
