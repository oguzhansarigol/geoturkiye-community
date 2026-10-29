import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import CopAdam from "./CopAdam.jsx";
import { DAVET_YOLU } from "../config.js";

// ============================================================
// Boşluğa tıklayınca beliren çöp adam (küçük bir sürpriz).
// Tıklanan noktada belirir, aşağı süzülür, altındaki en yakın yatay
// çizgiye (kenarlık, <hr>, koyu bant sınırı) iner ve çizgi boyunca
// yürür. Çizginin ucundan taşınca bir alttakine düşer; sayfanın
// dibine varınca kenardan çıkıp silinir. Ziyaretçi, sekme oturumu
// başına HAK kadar çöp adam çıkarabilir (sessionStorage) — spam engeli.
// Davet ve admin sayfalarında, bir de "hareketi azalt" tercihinde kapalı.
// ============================================================

const HAK = 10;
const HAK_KEY = "ggtr-dusen";
const YERCEKIMI = 1500; // px/s²
const AZAMI_HIZ = 520; // px/s — süzülme hissi için sınırlı düşüş hızı
const SALINIM = 4; // px — süzülürken yana salınım genliği
const SALINIM_HIZ = 5; // rad/s
const KENAR_PAY = 2; // px — çizginin ucundan bu kadar taşınca düşer
const YER_KONTROL = 0.4; // s — yürürken çizginin yerini yeniden ölçme aralığı
const INIS_SURE = 0.16; // s — iniş ezilmesi
const TARAMA_ONBELLEK = 150; // ms — aynı anda düşen figürler tek taramayı paylaşır
const GECIS_DONMA = 750; // ms — sayfa geçişinde (çıkış + giriş animasyonu) figürler bekler
const GEN = 9.2, YUK = 12; // CopAdam svg kutusu (ölçeksiz)

// Bu ögelerin içine/üstüne tıklamak "boşluk" sayılmaz
const DISLA = [
  "a", "button", "input", "textarea", "select", "label", "summary", "details",
  "iframe", "video", "audio", "form", "[role='button']", "[role='dialog']",
  "[contenteditable='true']", ".leaflet-container", ".site-header", ".mnav",
  ".oyuncu-detay-kapak", ".dusen-katman",
].join(",");
// Yalnızca kap ögelerine (metin taşımayan arka plan) tıklamak boşluktur
const KAPLAR = new Set(["DIV", "SECTION", "MAIN", "BODY", "HTML", "ARTICLE", "HEADER", "FOOTER", "ASIDE", "UL", "OL", "DL", "FIGURE"]);
// Çizgi taramasında atlanan alt ağaçlar (harita karoları, sabit başlık, süsleme svg'leri)
const TARAMA_DISLA = "svg, script, style, .dusen-katman, .site-header, .mnav, .leaflet-container *";

let bellekHak = 0; // sessionStorage kapalıysa yedek sayaç
let sonId = 0;

function hakKullan() {
  let n = bellekHak;
  try { n = Math.max(n, parseInt(sessionStorage.getItem(HAK_KEY), 10) || 0); } catch { /* özel mod */ }
  if (n >= HAK) return false;
  bellekHak = n + 1;
  try { sessionStorage.setItem(HAK_KEY, String(bellekHak)); } catch { /* yok say */ }
  return true;
}

function boslukMu(e) {
  const t = e.target;
  if (!(t instanceof Element) || !KAPLAR.has(t.tagName)) return false;
  if (t.closest(DISLA)) return false;
  const secim = window.getSelection();
  return !(secim && secim.toString());
}

function renkGorunur(r) {
  if (!r || r === "transparent") return false;
  const m = r.match(/^rgba?\(\s*[\d.]+[,\s]+[\d.]+[,\s]+[\d.]+(?:[,\s/]+([\d.]+%?))?\s*\)$/);
  if (!m || m[1] === undefined) return true; // color() vb. modern gösterimler: görünür say
  const a = m[1].endsWith("%") ? parseFloat(m[1]) / 100 : parseFloat(m[1]);
  return a > 0.05;
}

// Sayfanın gerçek boyu. scrollHeight kullanılmaz: figürlerin kendisi
// kaydırma alanını uzatır, dip hep kaçar ve sonsuz düşüş olurdu.
function sayfaBoyu() {
  return Math.max(document.body.offsetHeight, document.documentElement.clientHeight);
}

// Sayfanın dibi: altında çizgi kalmayınca son zemin
function dipCizgi() {
  return { y: sayfaBoyu(), sol: -Infinity, sag: Infinity, el: null, tur: "dip" };
}

let taramaOnbellek = { zaman: -Infinity, liste: [] };

// Sayfadaki tüm yatay çizgileri toplar (kısa süre önbelleklenir).
// Çizgi: görünür üst/alt kenarlık, <hr>, ya da sayfa zemininden farklı
// renkli geniş bir bandın (koyu bölüm, CTA, footer) üst/alt sınırı.
function cizgileriTara() {
  const simdi = performance.now();
  if (simdi - taramaOnbellek.zaman < TARAMA_ONBELLEK) return taramaOnbellek.liste;
  const liste = cizgileriTopla();
  taramaOnbellek = { zaman: simdi, liste };
  return liste;
}

function cizgileriTopla() {
  const sx = window.scrollX, sy = window.scrollY;
  const vw = document.documentElement.clientWidth;
  const govdeBg = getComputedStyle(document.body).backgroundColor;
  const sonuc = [];
  const yuruyucu = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) => (n.matches(TARAMA_DISLA) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  let el;
  while ((el = yuruyucu.nextNode())) {
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height === 0) continue;
    const sol = r.left + sx, sag = r.right + sx;
    const cs = getComputedStyle(el);
    if (cs.position === "fixed" || cs.visibility === "hidden") continue;
    const ust = r.top + sy, alt = r.bottom + sy;
    const ekle = (y, tur) => sonuc.push({ y, sol, sag, el, tur });
    if (el.tagName === "HR") { ekle(ust, "ust"); continue; }
    if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== "none" && renkGorunur(cs.borderTopColor)) ekle(ust, "ust");
    const altK = parseFloat(cs.borderBottomWidth);
    if (altK > 0 && cs.borderBottomStyle !== "none" && renkGorunur(cs.borderBottomColor)) ekle(alt - altK, "altKenar");
    if (r.width >= vw * 0.6 && cs.backgroundColor !== govdeBg && renkGorunur(cs.backgroundColor)) {
      ekle(ust, "ust");
      ekle(alt, "alt");
    }
  }
  return sonuc;
}

// Bir çizgiyi yeniden ölçer; öge DOM'dan kalkmışsa null döner
function cizgiOlc(c) {
  if (c.tur === "dip") return dipCizgi();
  if (!c.el.isConnected) return null;
  const r = c.el.getBoundingClientRect();
  if (r.width < 8 || r.height === 0) return null;
  const sx = window.scrollX, sy = window.scrollY;
  let y = r.top + sy;
  if (c.tur === "alt") y = r.bottom + sy;
  else if (c.tur === "altKenar") y = r.bottom + sy - parseFloat(getComputedStyle(c.el).borderBottomWidth);
  return { ...c, y, sol: r.left + sx, sag: r.right + sx };
}

// x'i kapsayan, enAz'ın altındaki en yakın çizgi
function altindakiCizgi(cizgiler, x, enAz) {
  let enIyi = null;
  for (const c of cizgiler) {
    if (c.y < enAz || x < c.sol || x > c.sag) continue;
    if (!enIyi || c.y < enIyi.y) enIyi = c;
  }
  return enIyi;
}

function sinif(f) {
  if (f.node) f.node.className = "dusen " + f.durum;
}

// Ayak noktası (x, y) sayfa koordinatıdır; sarmalayıcının kökü alt-orta
function ciz(f) {
  if (!f.node) return;
  f.node.style.transform =
    `translate(${(f.x - GEN / 2).toFixed(1)}px, ${(f.y - YUK).toFixed(1)}px) scaleX(${f.yon}) rotate(${f.egim.toFixed(1)}deg)`;
}

function dusmeyeBasla(f, enAz, vx) {
  f.durum = "dus";
  f.t = 0;
  f.vy = 0;
  f.vx = vx;
  f.enAz = enAz;
  f.cizgiler = cizgileriTara();
  sinif(f);
}

function inis(f, c) {
  f.durum = "inis";
  f.t = 0;
  f.y = c.y;
  f.egim = 0;
  f.cizgi = c;
  sinif(f);
}

function yuruBasla(f) {
  f.durum = "yuru";
  f.zaman = 0;
  sinif(f);
}

export default function DusenCopAdamlar() {
  const { pathname } = useLocation();
  const kapali = pathname === DAVET_YOLU || pathname.startsWith("/admin");
  const [figurler, setFigurler] = useState([]); // [{ id, boy, adim }]
  const fizik = useRef(new Map()); // id -> hareket durumu
  const rafRef = useRef(0);
  const katmanRef = useRef(null);
  const donmaRef = useRef(0); // bu zamana kadar fizik durur (sayfa geçişi)

  // Sayfa değişince eski çizgiler kaybolur; yeni sayfa yerleşene kadar
  // figürler bekler, sonra bulundukları yerden yeni çizgilere düşerler.
  useEffect(() => {
    donmaRef.current = performance.now() + GECIS_DONMA;
  }, [pathname]);

  useEffect(() => {
    if (kapali) return undefined;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const durumlar = fizik.current;
    let son = 0;
    let katmanBoy = -1;

    // Katman sayfa boyuna kırpılır: figürler asla sayfayı uzatamaz
    const katmanOlc = () => {
      const boy = sayfaBoyu();
      if (boy !== katmanBoy && katmanRef.current) {
        katmanRef.current.style.height = boy + "px";
        katmanBoy = boy;
      }
      return boy;
    };

    const sil = (id) => {
      durumlar.delete(id);
      setFigurler((d) => d.filter((f) => f.id !== id));
    };

    const adim = (dt) => {
      const sayfaGen = document.documentElement.clientWidth;
      const boy = katmanOlc();
      for (const f of durumlar.values()) {
        if (!f.node) continue;
        // Sayfanın yanından ya da dibinden çıkan figür silinir
        if (f.x < -30 || f.x > sayfaGen + 30 || f.y > boy + 60) { sil(f.id); continue; }
        if (f.durum === "dus") {
          f.t += dt;
          f.vy = Math.min(AZAMI_HIZ, f.vy + YERCEKIMI * dt);
          f.x += (f.vx + SALINIM * SALINIM_HIZ * Math.cos(f.t * SALINIM_HIZ)) * dt;
          f.y += f.vy * dt;
          f.egim = Math.sin(f.t * SALINIM_HIZ) * 9;
          const hedef = altindakiCizgi(f.cizgiler, f.x, f.enAz) || dipCizgi();
          if (f.y >= hedef.y) inis(f, hedef);
        } else if (f.durum === "inis") {
          f.t += dt;
          if (f.t >= INIS_SURE) yuruBasla(f);
        } else {
          f.x += f.yon * f.hiz * dt;
          f.zaman += dt;
          if (f.zaman >= YER_KONTROL) {
            // Sayfa yeniden akmış olabilir (sayfa geçişi, yeniden boyutlama, geç yüklenen içerik)
            f.zaman = 0;
            const c = cizgiOlc(f.cizgi);
            if (c) { f.cizgi = c; f.y = c.y; }
            else dusmeyeBasla(f, f.y - 1, 0);
          }
          if (f.durum === "yuru" && f.cizgi.tur !== "dip" && (f.x < f.cizgi.sol - KENAR_PAY || f.x > f.cizgi.sag + KENAR_PAY)) {
            dusmeyeBasla(f, f.cizgi.y + 2, f.yon * f.hiz * 0.8); // ucundan düşer, hızını korur
          }
        }
        ciz(f);
      }
    };

    const dongu = (t) => {
      const dt = Math.min(0.05, (t - son) / 1000);
      son = t;
      if (t >= donmaRef.current) adim(dt);
      rafRef.current = durumlar.size ? requestAnimationFrame(dongu) : 0;
    };
    const baslat = () => {
      katmanOlc();
      if (rafRef.current) return;
      son = performance.now();
      rafRef.current = requestAnimationFrame(dongu);
    };

    // Sürükleme (metin seçimi vb.) tıklama sayılmasın
    let basla = null;
    const basildi = (e) => { basla = [e.clientX, e.clientY]; };
    const tikla = (e) => {
      if (e.button !== 0) return;
      if (basla && Math.hypot(e.clientX - basla[0], e.clientY - basla[1]) > 6) return;
      if (!boslukMu(e) || !hakKullan()) return;
      const id = ++sonId;
      const f = {
        id, node: null,
        x: e.pageX, y: e.pageY + 7, vx: 0, vy: 0, t: 0, egim: 0,
        yon: Math.random() < 0.5 ? -1 : 1, hiz: 36 + Math.random() * 16,
        durum: "dus", enAz: e.pageY - 1, cizgiler: [], cizgi: null, zaman: 0,
      };
      f.cizgiler = cizgileriTara();
      durumlar.set(id, f);
      setFigurler((d) => [...d, { id, boy: 1.35 + Math.random() * 0.3, adim: 0.42 + Math.random() * 0.12 }]);
      baslat();
    };
    document.addEventListener("pointerdown", basildi);
    document.addEventListener("click", tikla);
    return () => {
      document.removeEventListener("pointerdown", basildi);
      document.removeEventListener("click", tikla);
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      durumlar.clear();
      setFigurler([]);
    };
  }, [kapali]);

  const bagla = (id, node) => {
    const f = fizik.current.get(id);
    if (!f) return;
    f.node = node;
    if (node) { sinif(f); ciz(f); }
  };

  if (kapali) return null;
  return createPortal(
    <div className="dusen-katman" aria-hidden="true" ref={katmanRef}>
      {figurler.map((f) => (
        <span key={f.id} className="dusen" style={{ "--boy": f.boy, "--adim": `${f.adim}s` }} ref={(n) => bagla(f.id, n)}>
          <CopAdam />
        </span>
      ))}
    </div>,
    document.body
  );
}
