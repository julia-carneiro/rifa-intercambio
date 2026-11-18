# Gera as peças de divulgação (story e prévia de link) a partir do mapa e do carimbo do site.
import re, pathlib
raiz = pathlib.Path(__file__).resolve().parent.parent
html = (raiz / 'site/index.html').read_text()
terra = re.search(r'<path class="terra" d="([^"]*)"', html).group(1)
i = html.index('<svg class="carimbo"'); selo = html[i:html.index('</svg>', i) + 6].replace('id="tinta"', 'id="tintaX"').replace('url(#tinta)', 'url(#tintaX)')
plane = re.search(r'<symbol id="plane".*?</symbol>', html).group(0)
ROTA = 'M910 973 Q1010 632 1430 372'

CSS = """
:root { --fir:#23423a; --sage:#a7bea3; --sage-light:#c3d4bd; --paper:#ece8d9; --paper-2:#f6f3e8; --chestnut:#7a4a33; --red:#c8102e; --ink:#1f2b27; --muted:#5d6a63;
  --display:"Caveat Brush", cursive; --body:"Figtree", system-ui, sans-serif; }
* { box-sizing:border-box; margin:0; }
body { width:var(--W); height:var(--H); overflow:hidden; font-family:var(--body); color:var(--ink);
  background: radial-gradient(120% 70% at 15% 0%, #c9d8c3 0%, transparent 60%), radial-gradient(90% 60% at 100% 100%, #8fa98c 0%, transparent 65%), var(--sage); position:relative; }
.mapa { position:absolute; inset:0; width:100%; height:100%; }
.terra { stroke:var(--fir); stroke-width:6.5; stroke-linecap:round; opacity:.15; fill:none; }
.rota { fill:none; stroke:var(--chestnut); stroke-width:3.4; stroke-dasharray:2 12; stroke-linecap:round; opacity:.7; }
.pino circle { fill:var(--red); } .pino .halo { fill:none; stroke:var(--red); stroke-width:3; opacity:.35; }
.pino text { font:700 26px var(--body); fill:var(--fir); opacity:.8; }
.aviao { color:var(--fir); }
.ticket { position:relative; width:100%; display:grid; filter:drop-shadow(0 26px 30px rgba(35,66,58,.35)); }
.main, .stub { background:var(--paper-2);
  -webkit-mask: radial-gradient(circle 16px at var(--n1), #0000 98%, #000), radial-gradient(circle 16px at var(--n2), #0000 98%, #000); -webkit-mask-composite: source-in;
  mask: radial-gradient(circle 16px at var(--n1), #0000 98%, #000), radial-gradient(circle 16px at var(--n2), #0000 98%, #000); mask-composite: intersect; }
.head { display:flex; align-items:center; justify-content:space-between; background:var(--fir); color:var(--paper-2); }
.head h1 { font-family:var(--display); font-weight:400; line-height:1; }
.flag { display:grid; grid-template-rows:repeat(3,1fr); border-radius:6px; overflow:hidden; box-shadow:0 0 0 3px rgba(246,243,232,.9); }
.flag i { background:var(--red); } .flag i:nth-child(2) { background:#fff; }
.route { display:grid; grid-template-columns:auto 1fr auto; align-items:end; gap:16px; }
.city strong { display:block; font-weight:800; color:var(--fir); line-height:1; letter-spacing:.02em; }
.city span { color:var(--muted); } .city.end { text-align:right; }
.linha { width:100%; color:var(--chestnut); overflow:visible; }
dl { display:grid; margin:0; } dt { color:var(--muted); text-transform:uppercase; letter-spacing:.1em; } dd { margin:0; font-weight:800; color:var(--fir); }
.stub { position:relative; border-top:3px dashed rgba(35,66,58,.28); }
.barcode { background:repeating-linear-gradient(90deg, var(--ink) 0 3px, transparent 3px 6px, var(--ink) 6px 8px, transparent 8px 12px, var(--ink) 12px 16px, transparent 16px 18px, var(--ink) 18px 20px, transparent 20px 24px); opacity:.75; }
.carimbo { position:absolute; color:var(--red); opacity:.72; mix-blend-mode:multiply; transform:rotate(-14deg); }
.hand { font-family:var(--display); color:var(--fir); line-height:1.02; }
.pill { display:inline-flex; align-items:center; gap:14px; background:var(--red); color:#fff; font-weight:800; border-radius:999px; box-shadow:0 18px 30px -16px rgba(200,16,46,.9); }
.pill svg { color:#fff; }
.info { color:var(--fir); font-weight:600; }
"""

def bilhete(esc):
    return f"""
<div class="ticket">
  <div class="main" style="--n1:0 100%; --n2:100% 100%; border-radius:{22*esc}px {22*esc}px 0 0; padding:0 {34*esc}px {26*esc}px;">
    <div class="head" style="margin:0 -{34*esc}px {24*esc}px; padding:{22*esc}px {34*esc}px;">
      <h1 style="font-size:{58*esc}px">Rifa de intercâmbio</h1>
      <span class="flag" style="width:{70*esc}px; height:{46*esc}px"><i></i><i></i><i></i></span>
    </div>
    <div class="route">
      <div class="city"><strong style="font-size:{50*esc}px">FSA</strong><span style="font-size:{19*esc}px">Feira de Santana</span></div>
      <svg class="linha" viewBox="0 0 120 30" style="height:{44*esc}px; margin-bottom:{20*esc}px"><path d="M4 24 Q60 -4 116 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 4"/><use href="#plane" x="54" y="1" width="14" height="14" style="color:var(--fir)"/></svg>
      <div class="city end"><strong style="font-size:{50*esc}px">SZG</strong><span style="font-size:{19*esc}px">Salzburg</span></div>
    </div>
    <dl style="grid-template-columns:auto auto auto; justify-content:space-between; gap:{14*esc}px; margin-top:{22*esc}px">
      <div><dt style="font-size:{14*esc}px">Passageira</dt><dd style="font-size:{22*esc}px">Júlia Carneiro</dd></div>
      <div><dt style="font-size:{14*esc}px">Destino</dt><dd style="font-size:{22*esc}px">Salzburg, Áustria</dd></div>
      <div><dt style="font-size:{14*esc}px">Embarque</dt><dd style="font-size:{22*esc}px">FEV 2027</dd></div>
    </dl>
  </div>
  <div class="stub" style="--n1:0 0; --n2:100% 0; border-radius:0 0 {22*esc}px {22*esc}px; padding:{24*esc}px {34*esc}px {28*esc}px;">
    <dl style="grid-template-columns:auto auto; justify-content:start; gap:{12*esc}px {44*esc}px">
      <div><dt style="font-size:{14*esc}px">Número</dt><dd style="font-size:{34*esc}px">R$ 10</dd></div>
      <div><dt style="font-size:{14*esc}px">Prêmio</dt><dd style="font-size:{34*esc}px">R$ 500</dd></div>
      <div style="grid-column:1/-1"><dt style="font-size:{14*esc}px">Sorteio · Loteria Federal</dt><dd style="font-size:{34*esc}px">20/01/2027</dd></div>
    </dl>
    <div class="barcode" style="height:{40*esc}px; width:{300*esc}px; margin-top:{20*esc}px"></div>
    {selo.replace('<svg class="carimbo"', f'<svg class="carimbo" style="width:{190*esc}px; height:{190*esc}px; right:{30*esc}px; top:{22*esc}px"')}
  </div>
</div>"""

def mapa(vb, plano_t=0.55, labels=True, fsa=True):
    return f"""
<svg class="mapa" viewBox="{vb}" preserveAspectRatio="xMidYMid slice">
  <defs>{plane}</defs>
  <path class="terra" d="{terra}"/>
  <path class="rota" id="rota" d="{ROTA}"/>
  {'<g class="pino" transform="translate(910 973)"><circle class="halo" r="24"/><circle r="10"/></g>' if fsa else ''}
  <g class="pino" transform="translate(1430 372)"><circle class="halo" r="24"/><circle r="10"/>{'<text x="-22" y="9" text-anchor="end">Salzburg</text>' if labels else ''}</g>
  <g class="aviao" id="aviao"><use href="#plane" x="-26" y="-26" width="52" height="52"/></g>
</svg>
<script>
  const p = document.getElementById('rota'), L = p.getTotalLength(), t = {plano_t};
  const a = p.getPointAtLength(L * t), b = p.getPointAtLength(L * t + 1);
  document.getElementById('aviao').setAttribute('transform', `translate(${{a.x}} ${{a.y}}) rotate(${{Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI}})`);
</script>"""

def pagina(W, H, corpo):
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Caveat+Brush&family=Figtree:wght@400;600;700;800&display=block" rel="stylesheet">
<style>{CSS} body {{ --W:{W}px; --H:{H}px; }}</style></head><body>{corpo}</body></html>"""

aviao_pill = '<svg width="40" height="40"><use href="#plane"/></svg>'

# Story 1080x1920. Topo e base livres para a interface do Instagram e o adesivo de link.
s = 2.0
vb_story = f"{1430 - 900/s:.1f} {372 - 300/s:.1f} {1080/s:.1f} {1920/s:.1f}"
story = pagina(1080, 1920, mapa(vb_story, .5) + f"""
<div class="hand" style="position:absolute; left:80px; right:80px; top:400px; font-size:100px">Me ajuda a<br>chegar em Salzburg?</div>
<div style="position:absolute; left:70px; right:70px; top:690px">{bilhete(1.18)}</div>
<div style="position:absolute; left:0; right:0; top:1390px; display:grid; justify-items:center; gap:24px">
  <span class="pill" style="font-size:46px; padding:26px 50px">Escolha seus números {aviao_pill}</span>
  <span class="info" style="font-size:34px">500 números · R$ 10 cada · pague no Pix</span>
  <span class="info" style="font-size:38px; font-weight:800">julianaaustria.pages.dev</span>
</div>""")

# Prévia de link 1200x630: bilhete à esquerda, chamada à direita, rota chegando em Salzburg no meio da coluna.
s2 = .9
vb_og = f"{1430 - 1110/s2:.1f} {372 - 330/s2:.1f} {1200/s2:.1f} {630/s2:.1f}"
og = pagina(1200, 630, mapa(vb_og, .8) + f"""
<div style="position:absolute; left:40px; top:40px; width:700px">{bilhete(.66)}</div>
<div class="hand" style="position:absolute; left:780px; top:40px; width:380px; font-size:58px">Me ajuda a chegar em Salzburg?</div>
<div style="position:absolute; left:780px; bottom:44px; display:grid; gap:12px">
  <span class="pill" style="font-size:25px; padding:14px 24px; width:max-content">Escolha seus números {aviao_pill.replace('40', '24')}</span>
  <span class="info" style="font-size:20px">500 números · R$ 10 cada · Pix</span>
</div>""")

src = raiz / 'divulgacao'
(src / 'story.html').write_text(story)
(src / 'og.html').write_text(og)
print('ok')
