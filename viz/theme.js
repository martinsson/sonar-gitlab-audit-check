/*
 * Ce que le JavaScript doit au style : les couleurs qu'il ne peut pas prendre d'une feuille de style
 * (les graphiques Vega). Elles sont toutes dans styles/tokens.css.
 */
const Theme = {
  /** La valeur d'une couleur déclarée en CSS : color('gate-ok') pour --gate-ok. */
  color(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  },
};

/**
 * La configuration Vega tirée du CSS : texte, axes, grille. Une fonction qui ne dépend de rien
 * d'autre que de la page : l'export la recopie telle quelle.
 */
function vegaConfig() {
  const css = getComputedStyle(document.documentElement);
  const v = name => css.getPropertyValue(`--${name}`).trim();
  const font = getComputedStyle(document.body).fontFamily;
  const text = { labelColor: v('muted'), titleColor: v('muted'), labelFont: font, titleFont: font,
                 labelFontSize: 12, titleFontSize: 12, titleFontWeight: 600 };
  return {
    background: 'transparent',
    font,
    axis: { ...text, gridColor: v('line'), domain: false, ticks: false, labelPadding: 8, titlePadding: 12 },
    legend: { ...text, symbolSize: 110, rowPadding: 4 },
    header: { ...text, labelColor: v('fg'), labelFontWeight: 600 },
    title: { color: v('fg'), font },
    view: { stroke: 'transparent' },
    mark: { color: v('chart-bar') },
    bar: { cornerRadiusEnd: 4 },
    text: { color: v('fg'), fontSize: 12 },
  };
}
