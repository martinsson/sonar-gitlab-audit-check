/*
 * Une page autonome à envoyer : les graphiques déjà calculés, leurs données,
 * et les bibliothèques, dans un seul fichier HTML qui s'ouvre hors ligne.
 *
 * On emporte les specs rendues, pas les données sources ni le code des
 * graphiques : le destinataire reçoit ce qui est tracé et rien de plus, et la
 * page n'a pas besoin de relire des fichiers — ce qu'un navigateur refuse sous
 * file://.
 */
Viz.export = async function () {
  const shown = this.charts.filter(c => this.specs[c.id]);
  if (!shown.length) { alertLike('Aucun graphique à exporter : fournir d\'abord les données.'); return; }

  // Les feuilles de style et les bibliothèques de graphiques (data-lib), recopiées dans la page
  // exportée pour qu'elle s'ouvre hors ligne.
  // Pas les scripts de la source de données (data-source) : la page exportée ne lit rien.
  // Les graphiques portent déjà les couleurs du thème de qui exporte : le style de la page s'y tient.
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  const pinned = css => css.replaceAll('(prefers-color-scheme: dark)', dark ? 'all' : 'not all');
  const styles = await Promise.all([...document.querySelectorAll('link[rel=stylesheet]')].map(
    l => inlined(l.href, css => `<style>${pinned(css)}</style>`, `<link rel="stylesheet" href="${l.href}">`)));
  const scripts = await Promise.all([...document.querySelectorAll('script[data-lib]')].map(
    s => inlined(s.src, js => `<script>${js.replace(/<\/script/gi, '<\\/script')}</script>`,
                 `<script src="${s.src}"></script>`)));

  const date = new Date().toISOString().slice(0, 10);
  const files = source.datasets().filter(k => k.loaded).map(k => k.name).join(', ');
  const payload = shown.map(c => ({ id: c.id, title: c.title, help: c.help || '', spec: this.specs[c.id] }));
  const json = JSON.stringify(payload).replace(/</g, '\\u003c');

  const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Audit Sonar × GitLab — ${date}</title>
${styles.join('\n')}
${scripts.join('\n')}
</head>
<body>
<header>
  <div class="masthead">
    <div class="wrap">
      <h1>Audit Sonar × GitLab</h1>
      <p>Exporté le ${date}, depuis : ${escapeHtml(files)}.
         Namespaces regroupés sur ${this.opts.depth} niveau(x).</p>
    </div>
  </div>
  ${document.getElementById('figures').outerHTML}
</header>
<main id="charts"></main>
<script>
const CHARTS = ${json};
${vegaConfig}
for (const c of CHARTS) {
  const s = document.createElement('section');
  s.innerHTML = '<h2></h2><div class="help"></div><div class="plot"></div>';
  s.querySelector('h2').textContent = c.title;
  s.querySelector('.help').textContent = c.help;
  document.getElementById('charts').append(s);
  vegaEmbed(s.querySelector('.plot'), c.spec,
    { config: vegaConfig(), loader: { target: '_blank', rel: 'noopener' }, actions: { export: true, source: false, editor: false, compiled: false } });
}
</script>
</body>
</html>
`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  a.download = `audit-sonar-gitlab-${date}.html`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  if (location.protocol === 'file:') {
    alertLike('Page ouverte depuis le disque : le fichier exporté renvoie aux fichiers de ce poste, '
      + 'il ne s\'envoie pas tel quel. Pour l\'envoyer, exporter depuis le site publié.');
  }
};

/** Le texte de `url` enveloppé par `wrap` ; `fallback` quand il ne se lit pas (file://). */
async function inlined(url, wrap, fallback) {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(r.status);
    return wrap(await r.text());
  } catch {
    return fallback;
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
}

/** Pas d'alert() : un message dans l'en-tête, qui ne bloque pas la page. */
function alertLike(text) {
  let p = document.getElementById('export-message');
  if (!p) {
    p = document.createElement('p');
    p.id = 'export-message';
    document.getElementById('export').after(p);
  }
  p.textContent = text;
}

document.getElementById('export').addEventListener('click', () => Viz.export());
