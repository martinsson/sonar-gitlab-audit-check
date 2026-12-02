/*
 * La structure d'un projet Jira : quels statuts sont « à faire », « en cours », « en revue »…, et
 * quels types de ticket comptent comme du travail. Facultative : sans fichier, tout repose sur la
 * catégorie de statut de Jira (new, indeterminate, done), qui vaut pour n'importe quel workflow
 * personnalisé. Avec jira-structure.yaml, fourni avec les données, les mesures se repointent (début et
 * fin du cycle, temps en revue ou en attente) sans toucher au code des mesures : elles ne lisent que
 * les étapes génériques ci-dessous, jamais un nom de statut.
 *
 * Page et Node : pur, sans DOM, `require('./jira-structure.js')` marche.
 */
const JiraStructure = {
  /** Les étapes génériques, dans l'ordre du flux, avec leur libellé. */
  STAGES: [
    ['todo', 'à faire'], ['doing', 'en cours'], ['review', 'en revue'],
    ['test', 'en test'], ['waiting', 'en attente'], ['done', 'terminé'],
  ],

  /** Les étapes où un ticket est commencé et pas fini : le travail en cours. */
  STARTED: ['doing', 'review', 'test', 'waiting'],

  /** Ce que valent les catégories de Jira, quand un statut n'est dans aucune liste. */
  CATEGORY_STAGE: { new: 'todo', indeterminate: 'doing', done: 'done' },

  /** Les réglages d'origine : rien de propre à un workflow. */
  DEFAULTS: {
    stages: {},
    ignore_types: [],
    work_types: null,
    cycle: { start: ['doing', 'review', 'test'], end: ['done'] },
    board: null,
  },

  /**
   * Lit un fichier jira-structure.yaml. Un sous-ensemble de YAML suffit : des clés imbriquées par
   * l'indentation, des listes « [a, b] » ou « - a », des valeurs entre guillemets, des
   * commentaires. Rend un objet ; un texte vide donne {}.
   */
  parse(text) {
    const lines = [];
    for (const raw of String(text).replace(/\r/g, '').split('\n')) {
      const content = JiraStructure.stripComment(raw).trimEnd();
      if (content.trim()) lines.push({ indent: content.length - content.trimStart().length, text: content.trim() });
    }
    const pos = { i: 0 };
    return lines.length ? JiraStructure.block(lines, pos, lines[0].indent) : {};
  },

  /** Un commentaire commence à « # » en début de ligne ou après une espace, hors guillemets. */
  stripComment(line) {
    let quote = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quote) { if (c === quote) quote = null; continue; }
      if (c === '"' || c === "'") quote = c;
      else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
    }
    return line;
  },

  /** Le bloc d'indentation `indent` : une liste si elle commence par « - », sinon une table. */
  block(lines, pos, indent) {
    if (lines[pos.i].text.startsWith('- ') || lines[pos.i].text === '-') {
      const list = [];
      while (pos.i < lines.length && lines[pos.i].indent === indent && lines[pos.i].text.startsWith('-')) {
        list.push(JiraStructure.scalar(lines[pos.i].text.slice(1).trim()));
        pos.i++;
      }
      return list;
    }
    const map = {};
    while (pos.i < lines.length && lines[pos.i].indent >= indent) {
      const line = lines[pos.i];
      if (line.indent > indent) { pos.i++; continue; }
      const m = line.text.match(/^("[^"]*"|'[^']*'|[^:]+?)\s*:(?:\s+(.*))?$/);
      pos.i++;
      if (!m) continue;
      const key = JiraStructure.scalar(m[1]);
      if (m[2] !== undefined && m[2] !== '') map[key] = JiraStructure.value(m[2]);
      else if (pos.i < lines.length && lines[pos.i].indent > indent) map[key] = JiraStructure.block(lines, pos, lines[pos.i].indent);
      else map[key] = null;
    }
    return map;
  },

  /** Une valeur sur la ligne : liste en ligne « [a, "b c"] » ou scalaire. */
  value(text) {
    const t = text.trim();
    if (t.startsWith('[') && t.endsWith(']')) {
      const inner = t.slice(1, -1);
      const items = inner.match(/"[^"]*"|'[^']*'|[^,]+/g) || [];
      return items.map(s => JiraStructure.scalar(s.trim())).filter(s => s !== '');
    }
    return JiraStructure.scalar(t);
  },

  scalar(text) {
    const t = String(text).trim();
    if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1);
    return t;
  },

  /**
   * Les réglages d'un projet : ceux de `default`, recouverts par ceux du projet. Les statuts d'une
   * étape se cumulent (le projet gagne si un statut est dans deux listes) ; les autres listes du
   * projet remplacent celles de `default`.
   * @param parsed la sortie de parse(), ou null sans fichier
   */
  forProject(parsed, key) {
    const D = JiraStructure.DEFAULTS;
    const base = (parsed && parsed.default) || {};
    const own = (parsed && parsed.projects && parsed.projects[key]) || {};
    const stages = new Map();
    for (const src of [base.stages, own.stages]) {
      for (const [stage, names] of Object.entries(src || {})) {
        for (const name of [].concat(names || [])) stages.set(JiraStructure.norm(name), stage);
      }
    }
    const list = (k, fallback) => [].concat(own[k] ?? base[k] ?? fallback);
    const cycle = { ...D.cycle, ...(base.cycle || {}), ...(own.cycle || {}) };
    const lower = xs => new Set([].concat(xs || []).map(JiraStructure.norm));
    const workTypes = own.work_types ?? base.work_types ?? D.work_types;
    return {
      key,
      stages,
      ignoreTypes: lower(list('ignore_types', D.ignore_types)),
      workTypes: workTypes ? lower(workTypes) : null,
      cycleStart: new Set([].concat(cycle.start)),
      cycleEnd: new Set([].concat(cycle.end)),
      board: own.board ?? base.board ?? D.board,
      custom: stages.size > 0,
    };
  },

  norm(s) { return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase(); },

  /** L'étape d'un statut : la liste du projet, sinon la catégorie de Jira, sinon « autre ». */
  stageOf(res, statusName, category) {
    return res.stages.get(JiraStructure.norm(statusName)) || JiraStructure.CATEGORY_STAGE[category] || 'other';
  },

  /**
   * Un ticket est-il du travail ? true ou false si la structure en décide (types ignorés, types de
   * travail), null si elle n'a pas d'avis : l'appelant range alors le type d'après son nom.
   */
  isWork(res, type, subtask) {
    if (subtask) return false;
    const t = JiraStructure.norm(type);
    if (res.ignoreTypes.has(t)) return false;
    if (res.workTypes) return res.workTypes.has(t);
    return null;
  },
};

if (typeof module !== 'undefined') module.exports = JiraStructure;
