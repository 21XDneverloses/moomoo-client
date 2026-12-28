// Message handlers shaped like the game's (only their code is looked at), as
// plain text so a test page can use them too.
module.exports = `
var y, p, Z, Ta = {}, H = {}, N = { list: [] }, H2 = () => null, i1 = function () { this.spawn = this.setData = () => {}; }, fo = () => ({ startAnim() {} }), $u = fo, E = { gatherWiggle: 1 }, yl = 1, U = [],
  Bf = { showText() {} }, yt = { setKinds() {} }, Vu = () => {}, We = { disableBySid() {}, removeAllItems() {}, add() {} }, Mf = { addProjectile: () => ({}) };
H.config = function (e){try{yt.setKinds(e.animals)}catch(x){}};
H.spawn = function D2(e,t){let n=H2(e[0]);n||(n=new i1(e[0])),n.spawn(t?Ta:null),n.setData(e)};
H.move = function q2(e,t,n){for(var o=0;o<e.length;o+=4)p=fo(e[o]),p&&(p.x2=e[o+1]);for(var o=0;o<t.length;o+=10)p=fo(t[o]),p&&(p.weaponIndex=t[o+2])};
H.attack = function h2(e,t,n,o){p=fo(e),p&&p.startAnim(t,n,o)};
H.health = function h3(e,t){p=fo(e),p&&(p.health=t)};
H.value = function G2(e,t,n){y&&(y[e]=t,n&&Vu())};
H.text = function T2(e,t,n,o){Bf.showText(e,t,50,.18,500,Math.abs(n),n>=0?"#fff":"#8ecc51")};
H.death = function c2(){Z=!1,document.body.classList.remove("hud")};
H.animals = function A2(e,t){for(var n=0;n<e.length;n+=8)p=fo(e[n]),p.isBoss=0,p.x2=e[n+2],p.health=e[n+5]};
H.objects = function C2(e){for(let t=0;t<e.length;)We.add(e[t],e[t+1],e[t+2],e[t+3],e[t+4],e[t+5],N.list[e[t+6]],!0,e[t+7]>=0?{sid:e[t+7]}:null),t+=8};
H.killObject = function l2(e){We.disableBySid(e)};
H.killObjects = function r2(e){y&&We.removeAllItems(e)};
H.left = function v2(e){for(let t=0;t<U.length;t++)if(U[t].id==e){U.splice(t,1);break}};
H.turret = function I2(e,t){p=$u(e),p&&(p.dir=t,p.xWiggle+=E.gatherWiggle*Math.cos(t+Math.PI))};
H.projectile = function P2(e,t,n,o,i,s,a,c){yl&&(Mf.addProjectile(e,t,n,o,i,s,null,null,a).sid=c)};
var run = (k, ...a) => { try { H[k].apply(undefined, a); } catch (e) {} };
`;
