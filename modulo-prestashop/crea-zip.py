"""Crea inventpro.zip, da caricare in PrestaShop > Moduli. Lo script è lo stesso del pulsante nei preferiti."""
import os, sys, zipfile
q = os.path.dirname(os.path.abspath(__file__)); src = open(q + '/../public/astemagazine.js', encoding='utf-8').read()
js = """/* Generato da modulo-prestashop/crea-zip.py. Parte solo nella scheda aperta da InventPro. */
(function () {
  if (window.top !== window.self || !window.opener || window.name !== 'astemagazine') { return; }
  function avvia() {
    window.__ipAmagAuto = true;
""" + src.replace('(() => {', ';(() => {', 1) + """
  }
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', avvia); } else { avvia(); }
})();
"""
vuoto = "<?php\nheader('Location: ../');\nexit;\n"
with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED) as z:
    z.write(q + '/inventpro/inventpro.php', 'inventpro/inventpro.php'); z.write(q + '/inventpro/logo.png', 'inventpro/logo.png')
    z.writestr('inventpro/views/js/inventpro.js', js)
    for d in ('', 'views/', 'views/js/'): z.writestr('inventpro/' + d + 'index.php', vuoto)
