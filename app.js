import { firebaseConfig } from "./config.js";
import { SCENES, TABLES } from "./scenes.js";
const pic = s => `<picture>${s.tall ? `<source media="(max-width:600px)" srcset="${esc(s.tall)}">` : ""}<img src="${esc(s.img)}" alt="" loading="lazy" class="${s.portrait ? "portrait" : ""}"></picture>`;
const $ = s => document.querySelector(s), app = $("#app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const IDLE = 5 * 3600e3, DUR = { "25/5": [1500, 300], "50/10": [3000, 600] };
const fmt = s => `${String(s / 60 | 0).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
const hm = ms => `${ms / 3600e3 | 0} sa ${(ms / 60e3 | 0) % 60} dk`;
const day = () => new Date().toLocaleDateString("sv");
const get = k => localStorage.getItem(k), put = (k, v) => localStorage.setItem(k, v);
const studied = () => +get("sure-" + day()) || 0;

let db, F, uid, offset = 0, room = null, scene = null, subs = [], members = {};
let hata = "";
let lastActive = Date.now(), lastTick = Date.now(), sent = 0;
const now = () => Date.now() + offset;
const fresh = (p = "25/5") => ({ p, phase: "work", end: 0, left: DUR[p][0] });
let timer = fresh();
const r = path => F.ref(db, path);

async function connect() {
  if (firebaseConfig.apiKey === "BURAYA") return;
  const base = "https://www.gstatic.com/firebasejs/10.12.2/firebase-";
  const [A, U, D] = await Promise.all(["app", "auth", "database"].map(n => import(base + n + ".js")));
  const fb = A.initializeApp(firebaseConfig);
  uid = (await U.signInAnonymously(U.getAuth(fb))).user.uid;
  F = D; db = D.getDatabase(fb);
  D.onValue(r(".info/serverTimeOffset"), s => offset = s.val() || 0);
  D.onValue(r(".info/connected"), s => { if (s.val() && room) join(); });
}

function me() {
  return { name: get("ad") || "Misafir", goal: get("hedef") || "", day: day(), total: studied(),
    working: !!timer.end && timer.phase === "work", active: now() - (Date.now() - lastActive) };
}
function join() {
  const ref = r(`rooms/${room}/members/${uid}`);
  F.onDisconnect(ref).remove(); F.set(ref, me());
}
const push = () => { if (room) F.set(r(`rooms/${room}/members/${uid}`), me()); };

function leave() {
  subs.forEach(f => f()); subs = [];
  if (room) { F.remove(r(`rooms/${room}/members/${uid}`)); }
  room = scene = null; members = {}; timer = fresh(); rain(false);
}

function lobby(msg = "") {
  leave();
  app.innerHTML = `<p class="muted">${esc(msg)}</p><h1>Bugün nerede odaklanmak istersin?</h1>
  <div class="row" style="justify-content:start"><input id="ad" placeholder="Adın" maxlength="20" value="${esc(get("ad"))}">
  <input id="hedef" placeholder="Bugünkü hedefin" maxlength="80" value="${esc(get("hedef"))}"></div>
  <h2>Solo manzaralı odalar</h2><div class="grid">${SCENES.map(s => `<div class="card">${pic(s)}
  <div class="row"><h3>${esc(s.name)}</h3><button class="p" data-solo="${esc(s.id)}">Odaya gir</button></div></div>`).join("")}</div>
  <h2>Arkadaş masaları</h2>${db ? `<div class="row" style="justify-content:start"><input id="kod" placeholder="Oda kodu"><button id="gir">Masaya katıl</button>
  <input id="yeni" placeholder="Masa adı" maxlength="40"><select id="manzara">${TABLES.map((t, i) => `<option value="${i}">${esc(t.name)}</option>`).join("")}</select><button class="p" id="kur">Yeni masa kur</button></div><div class="grid" id="rooms"></div>`
  : `<p>${hata ? "Firebase bağlantı hatası: " + esc(hata) : "config.js hâlâ boş (BURAYA yazıyor). Yeni dosyayı yükleyip Ctrl + F5 yap."}</p>`}`;
  ["ad", "hedef"].forEach(k => $("#" + k).oninput = e => put(k, e.target.value));
  if (!db) return;
  $("#gir").onclick = () => table($("#kod").value.trim().toUpperCase());
  $("#kur").onclick = async () => {
    const code = "SAKIN-" + Math.random().toString(36).slice(2, 6).toUpperCase();
    await F.set(r(`rooms/${code}/meta`), { name: $("#yeni").value.trim() || "Çalışma masası", img: TABLES[$("#manzara").value].img });
    table(code);
  };
  subs.push(F.onValue(r("rooms"), s => {
    $("#rooms").innerHTML = Object.entries(s.val() || {}).filter(([, v]) => v.meta).map(([c, v]) => {
      sweep(c, v.members);
      const n = Object.values(v.members || {}).filter(m => now() - m.active < IDLE).length;
      return `<div class="card"><img src="${esc(v.meta.img || TABLES[0].img)}" alt="" loading="lazy"><h3>${esc(v.meta.name)}</h3><p>${n} kişi içeride. Kod: ${esc(c)}</p><button class="p" data-room="${esc(c)}">Masaya katıl</button></div>`;
    }).join("");
  }));
}

function sweep(code, list) {
  for (const [id, m] of Object.entries(list || {}))
    if (id !== uid && now() - m.active > IDLE + 60e3) F.remove(r(`rooms/${code}/members/${id}`)).catch(() => {});
}

function view(title, sc, side) {
  app.innerHTML = `<div class="row"><button id="back">← Odalar</button><h2>${esc(title)}</h2>
  <select id="preset"><option>25/5</option><option>50/10</option></select></div>
  <div class="room"><div><div class="scene" id="scene">${pic(sc)}<div class="dock"><div><div id="phase"></div><div class="time" id="time"></div></div>
  <button id="go"></button><button id="reset">Sıfırla</button></div></div>
  <div class="row" style="justify-content:start"><button id="rain">Yağmur sesi</button><button id="full">Tam ekran</button></div></div><aside>${side}</aside></div>`;
  $("#back").onclick = () => lobby();
  $("#go").onclick = () => {
    const left = remaining();
    setTimer(timer.end ? { ...timer, end: 0, left } : { ...timer, end: now() + left * 1000 });
  };
  $("#reset").onclick = () => setTimer(fresh(timer.p));
  $("#preset").onchange = e => setTimer(fresh(e.target.value));
  $("#rain").onclick = e => e.target.classList.toggle("on", rain(!noise));
  $("#full").onclick = () => $("#scene").requestFullscreen?.();
  draw();
}

function solo(id) {
  leave(); scene = SCENES.find(s => s.id === id); lastActive = Date.now();
  view(scene.name, scene, `<div class="card"><h3>Bugünkü hedefin</h3>${esc(get("hedef") || "Henüz hedef yazmadın.")}</div>`);
}

async function table(code) {
  if (!/^SAKIN-[A-Z0-9]+$/.test(code)) return alert("Geçerli bir oda kodu yaz.");
  const meta = (await F.get(r(`rooms/${code}/meta`))).val();
  if (!meta) return alert("Bu kodla bir masa bulunamadı.");
  leave(); room = code; lastActive = Date.now(); join();
  view(meta.name, { img: meta.img || TABLES[0].img }, `<div class="card"><h3>Masadakiler</h3><div id="people"></div><p>Davet kodu: <b>${code}</b></p></div>
  <div class="card"><h3>Masa sohbeti</h3><div class="chat" id="chat"></div><form id="send" class="row"><input id="msg" placeholder="Not bırak" maxlength="300"><button class="p">Gönder</button></form></div>`);
  subs.push(F.onValue(r(`rooms/${code}/members`), s => { members = s.val() || {}; people(); }));
  subs.push(F.onValue(r(`rooms/${code}/timer`), s => { timer = s.val() || fresh(); draw(); }));
  subs.push(F.onValue(F.query(r(`rooms/${code}/chat`), F.limitToLast(50)), s => {
    $("#chat").innerHTML = Object.values(s.val() || {}).map(m => `<p><b>${esc(m.name)}:</b> ${esc(m.text)}</p>`).join("");
    $("#chat").scrollTop = 1e6;
  }));
  $("#send").onsubmit = e => {
    e.preventDefault(); const text = $("#msg").value.trim(); if (!text) return;
    F.push(r(`rooms/${code}/chat`), { name: get("ad") || "Misafir", text }); $("#msg").value = "";
  };
}

function people() {
  sweep(room, members);
  $("#people").innerHTML = Object.values(members).map(m => `<div class="row"><span><b>${esc(m.name)}</b><br><small>${m.working ? "Çalışıyor" : "Çalışmıyor"}${m.goal ? ", " + esc(m.goal) : ""}</small></span><span>${hm(m.day === day() ? m.total : 0)}</span></div>`).join("");
}

function setTimer(t) {
  timer = t; draw();
  if (room) { F.set(r(`rooms/${room}/timer`), t); push(); }
}
const remaining = () => timer.end ? Math.max(0, Math.ceil((timer.end - now()) / 1000)) : timer.left;
function draw() {
  if (!$("#time")) return;
  $("#time").textContent = fmt(remaining());
  $("#phase").textContent = timer.phase === "work" ? "Odak" : "Mola";
  $("#go").textContent = timer.end ? "Duraklat" : "Başlat";
  $("#preset").value = timer.p;
}

let ac, noise;
function beep() {
  ac ||= new AudioContext(); const o = ac.createOscillator(), g = ac.createGain();
  g.gain.value = .1; o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + .4);
}
function rain(on) {
  noise?.stop(); noise = null;
  if (!on) return false;
  ac ||= new AudioContext(); ac.resume();
  const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * .08;
  noise = ac.createBufferSource(); noise.buffer = b; noise.loop = true; noise.connect(ac.destination); noise.start();
  return true;
}

// 5 saat hareketsizlik: odadan çıkar
function checkIdle() {
  if ((room || scene) && Date.now() - lastActive > IDLE) { lobby("5 saat hareket olmadığı için odadan çıkarıldın."); return true; }
}
function activity() {
  if (checkIdle()) return;
  lastActive = Date.now();
  if (lastActive - sent > 60e3) { sent = lastActive; push(); }
}
["pointerdown", "pointermove", "keydown", "touchstart", "wheel"].forEach(e => addEventListener(e, activity, { passive: true }));

let saved = 0;
setInterval(() => {
  const t = Date.now();
  if (checkIdle()) return;
  if ((room || scene) && timer.end && timer.phase === "work") {
    const add = Math.min(now(), timer.end) - (now() - (t - lastTick));
    put("sure-" + day(), studied() + Math.max(0, Math.min(add, 70e3)));
  }
  lastTick = t;
  if (timer.end && now() >= timer.end) {
    const phase = timer.phase === "work" ? "break" : "work";
    beep(); setTimer({ ...timer, phase, end: 0, left: DUR[timer.p][phase === "work" ? 0 : 1] });
  }
  draw(); $("#total").textContent = "Bugün: " + hm(studied());
  if (t - saved > 60e3) { saved = t; push(); if (room) people(); }
}, 1000);

app.onclick = e => {
  const d = e.target.dataset;
  if (d.solo) solo(d.solo);
  if (d.room) table(d.room);
};
connect().catch(e => { console.error(e); hata = e.code || e.message; }).finally(() => lobby());
