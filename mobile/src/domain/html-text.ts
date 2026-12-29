const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', times: '×', deg: '°',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', frac12: '½', frac13: '⅓', frac23: '⅔', frac14: '¼', frac34: '¾', frac18: '⅛', frac38: '⅜',
  frac58: '⅝', frac78: '⅞', frasl: '⁄', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', ntilde: 'ñ',
  uuml: 'ü', ouml: 'ö', auml: 'ä', icirc: 'î', ocirc: 'ô', oacute: 'ó', iacute: 'í', aacute: 'á', uacute: 'ú', reg: '®', trade: '™',
};
const MAX_CODE_POINT = 0x10ffff;

function decodeOnce(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+\d*));/gi, (entity, decimal?: string, hex?: string, name?: string) => {
    if (name) return NAMED_ENTITIES[name] ?? NAMED_ENTITIES[name.toLowerCase()] ?? entity;
    const code = decimal ? Number(decimal) : parseInt(hex ?? '', 16);
    return code <= MAX_CODE_POINT ? String.fromCodePoint(code) : entity;
  });
}

/** Removes tags and decodes entities. Some sites encode twice, as in "&amp;frac12;". */
export function htmlToText(html: string): string {
  return decodeOnce(decodeOnce(html)).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function htmlToLines(html: string): string[] {
  return decodeOnce(html).split(/\r?\n|<\/(?:p|li|div)>|<br\s*\/?>/i).map(htmlToText).filter(Boolean);
}
