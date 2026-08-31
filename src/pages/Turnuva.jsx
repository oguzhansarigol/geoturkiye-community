import { useCallback, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import Page from "../components/Page.jsx";
import Reveal from "../components/Reveal.jsx";
import Btn from "../components/Btn.jsx";
import AgacGorunum from "../components/AgacGorunum.jsx";
import { Avatar, OyuncuDetay, OyuncuKart, TurnuvaGeri, oyuncuDurumlari } from "../components/TurnuvaOyuncular.jsx";
import { useTurnuvaSayfasi, turnuvaYolu, yayinAdresi } from "../turnuvaSayfa.js";
import { guncelTur, TUR_SIRASI, TORBA_SAYISI, TORBA_BOYU } from "../turnuvaAgaci.js";
import { DISCORD_URL, SPONSOR_EPOSTA } from "../config.js";
import { useLang } from "../i18n.jsx";

// ============================================================
// /turnuva/:kimlik — izleyici sayfası
// Üstte güncel eşleşmeler ve turnuva ağacı (avatarlı), altta tüm
// oyuncuların kartları. Oyuncuya tıklanınca detay penceresi açılır
// (GeoGuessr profili + turnuva yolu). Ağaç yayında değilse "yok" mesajı.
//
// Turnuva bittiğinde (finalin kazananı belli olduğunda) sayfa anı
// sayfasına dönüşür: hero'da şampiyon kartı, "Canlı İzle" yerine yayın
// tekrarı (ağaçtaki yayin_url ya da arşiv satırındaki link) ve
// sponsorluk çağrısı kalkar.
// ============================================================

export default function Turnuva() {
  const { kimlik } = useParams();
  const { t } = useLang();
  const s = t.turnuva;
  const turAdlari = t.etkinlikler.agacTurlar;
  const { durum, agac, turnuva, oyuncular, avatarlar, turlar } = useTurnuvaSayfasi(kimlik);
  const [seciliAd, setSeciliAd] = useState(null);

  const oyuncuMap = useMemo(() => Object.fromEntries(oyuncular.map((o) => [o.ad, o])), [oyuncular]);
  const durumlar = useMemo(
    () => (turlar ? oyuncuDurumlari(turlar, oyuncular.map((o) => o.ad)) : {}),
    [turlar, oyuncular]
  );
  const kapat = useCallback(() => setSeciliAd(null), []);
  const ac = useCallback((ad) => { if (ad) setSeciliAd(ad); }, []);

  if (durum !== "hazir") {
    return (
      <Page title={s.eyebrow} description={s.desc}>
        <section className="page-hero">
          <div className="container">
            <Reveal><p className="eyebrow">{s.eyebrow}</p></Reveal>
            <Reveal delay={0.06}>
              <h1>{durum === "yukleniyor" ? s.yukleniyor : s.yok}</h1>
            </Reveal>
            {durum === "yok" && (
              <Reveal delay={0.12}><p className="lead"><TurnuvaGeri to="/etkinlikler">{s.geri}</TurnuvaGeri></p></Reveal>
            )}
          </div>
        </section>
      </Page>
    );
  }

  const tur = guncelTur(turlar);
  const kuraCekildi = (agac.bolgeler || []).length > 0;
  const sampiyon = turlar.f[0].kazanan;
  const bitti = Boolean(sampiyon);
  const tekrar = bitti ? yayinAdresi(agac, t.etkinlikler.gecmis) : null;
  const secili = seciliAd ? oyuncuMap[seciliAd] || { ad: seciliAd, profil: null, profilUrl: null } : null;

  return (
    <Page title={turnuva.ad} description={bitti ? s.aniLead : turnuva.aciklama || s.desc}>
      {/* ---- Başlık ---- */}
      <section className="page-hero turnuva-hero">
        <div className="container">
          <Reveal><TurnuvaGeri to="/etkinlikler">{s.geri}</TurnuvaGeri></Reveal>
          <Reveal delay={0.04}><p className="eyebrow" style={{ marginTop: 14 }}>{s.eyebrow}</p></Reveal>
          <Reveal delay={0.06}><h1>{turnuva.ad}</h1></Reveal>
          <Reveal delay={0.1}>
            <p className="t-kart-meta turnuva-hero-meta">
              {bitti && <span className="tag turnuva-acik">★ {s.tamamlandiTag}</span>}
              {turnuva.katilim === "davetli" && <span className="tag t-davetli">{t.etkinlikler.tDavetli}</span>}
              {turnuva.tarih && <span className="tag">{bitti ? turnuva.tarih : `${turnuva.tarih} · ${s.saat}`}</span>}
              <span className="t-day">{TORBA_SAYISI * TORBA_BOYU} {s.secilmisOyuncu}</span>
            </p>
          </Reveal>
          {/* Bitince DB'deki (kura tarihi vb.) açıklama yerine anı metni */}
          {(bitti || turnuva.aciklama) && (
            <Reveal delay={0.14}>
              <p className="lead">{bitti ? s.aniLead : turnuva.aciklama}</p>
            </Reveal>
          )}
          {bitti && (
            <Reveal delay={0.16}>
              <button
                type="button"
                className="sampiyon-kart"
                onClick={() => ac(sampiyon)}
                aria-label={`${s.sampiyon}: ${sampiyon}`}
              >
                <Avatar src={avatarlar[sampiyon]} ad={sampiyon} sinif="oyuncu-avatar--buyuk" />
                <span>
                  <span className="eyebrow">{s.sampiyon}</span>
                  <span className="sampiyon-kart-ad">{sampiyon}</span>
                  <span className="sampiyon-kart-not">{s.agacNot}</span>
                </span>
              </button>
            </Reveal>
          )}
          <Reveal delay={0.18}>
            <div className="turnuva-hero-btnler">
              {bitti ? (
                tekrar && <Btn href={tekrar} kind="red" arrow="↗">{s.tekrarBtn}</Btn>
              ) : (
                <Btn to={turnuvaYolu(agac, true)} kind="red" arrow="→">
                  <span className="turnuva-bar-nokta" aria-hidden="true" /> {s.canliBtn}
                </Btn>
              )}
              <Btn href="#agac" kind="ghost" arrow="↓">{s.agacBtn}</Btn>
              <Btn href="#oyuncular" kind="ghost" arrow="↓">{s.oyuncularBtn}</Btn>
              <Btn href={DISCORD_URL} kind="ghost" arrow="↗">Discord</Btn>
              {!bitti && (
                <Btn
                  href={`mailto:${SPONSOR_EPOSTA}?subject=${encodeURIComponent(turnuva.ad + " · " + t.home.bar.sponsor)}`}
                  kind="ghost"
                  arrow="↗"
                >
                  {t.home.bar.sponsor}
                </Btn>
              )}
            </div>
          </Reveal>
        </div>
      </section>

      {/* ---- Ağaç ---- */}
      <section className="section" id="agac" style={{ paddingTop: "clamp(28px, 5vh, 48px)", paddingBottom: 0, scrollMarginTop: "90px" }}>
        <div className="container">
          <Reveal>
            <div className="agac-kart">
              <div className="agac-kart-ust">
                <div>
                  <h3 className="t-kart-ad">{s.agacH2}</h3>
                  <p className="t-kart-meta">
                    {tur && <span className="tag">{turAdlari[TUR_SIRASI.indexOf(tur)]}</span>}
                    {sampiyon && <span className="tag turnuva-acik">★ {s.sampiyon}: {sampiyon}</span>}
                    <span className="t-day">{kuraCekildi ? s.agacNot : s.kuraBekleniyor}</span>
                  </p>
                </div>
              </div>
              <AgacGorunum
                bolgeler={agac.bolgeler}
                sonuclar={agac.sonuclar}
                turAdlari={turAdlari}
                sampiyonEtiket={s.sampiyon}
                avatarlar={avatarlar}
                onOyuncu={ac}
              />
            </div>
          </Reveal>
        </div>
      </section>

      {/* ---- Oyuncular ---- */}
      <section className="section" id="oyuncular" style={{ scrollMarginTop: "90px" }}>
        <div className="container">
          <Reveal className="section-head">
            <p className="eyebrow">{s.oyuncularEyebrow}</p>
            <h2>{s.oyuncularH2}</h2>
          </Reveal>
          {oyuncular.length === 0 && <Reveal><p className="t-day">{s.oyuncuYok}</p></Reveal>}
          <div className="oyuncu-izgara">
            {oyuncular.map((o, i) => (
              <Reveal key={o.ad} delay={Math.min(i * 0.03, 0.4)}>
                <OyuncuKart
                  oyuncu={o}
                  durum={durumlar[o.ad] || "devam"}
                  s={s}
                  onClick={(oy) => ac(oy.ad)}
                />
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {secili && (
        <OyuncuDetay
          oyuncu={secili}
          turlar={turlar}
          turAdlari={turAdlari}
          avatarlar={avatarlar}
          durum={durumlar[secili.ad] || "devam"}
          s={s}
          onKapat={kapat}
          onOyuncu={ac}
        />
      )}
    </Page>
  );
}
