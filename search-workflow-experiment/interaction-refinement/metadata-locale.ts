const locales = ['en', 'ar', 'es', 'fr', 'de', 'it', 'pt', 'hi', 'ja', 'zh'];
const episodeLabels = ['Episode {n}', 'الحلقة {n}', 'Episodio {n}', 'Épisode {n}', 'Folge {n}', 'Episodio {n}',
  'Episódio {n}', 'एपिसोड {n}', '第{n}話', '第{n}集'];
const genres = [
  ['Action', 'أكشن', 'Acción', 'Action', 'Action', 'Azione', 'Ação', 'एक्शन', 'アクション', '动作'],
  ['Adventure', 'مغامرة', 'Aventura', 'Aventure', 'Abenteuer', 'Avventura', 'Aventura', 'रोमांच', 'アドベンチャー', '冒险'],
  ['Animation', 'رسوم متحركة', 'Animación', 'Animation', 'Animation', 'Animazione', 'Animação', 'एनीमेशन', 'アニメーション', '动画'],
  ['Comedy', 'كوميديا', 'Comedia', 'Comédie', 'Komödie', 'Commedia', 'Comédia', 'कॉमेडी', 'コメディ', '喜剧'],
  ['Crime', 'جريمة', 'Crimen', 'Crime', 'Krimi', 'Crime', 'Crime', 'अपराध', '犯罪', '犯罪'],
  ['Documentary', 'وثائقي', 'Documental', 'Documentaire', 'Dokumentation', 'Documentario', 'Documentário', 'वृत्तचित्र', 'ドキュメンタリー', '纪录片'],
  ['Drama', 'دراما', 'Drama', 'Drame', 'Drama', 'Dramma', 'Drama', 'ड्रामा', 'ドラマ', '剧情'],
  ['Family', 'عائلي', 'Familia', 'Famille', 'Familie', 'Famiglia', 'Família', 'पारिवारिक', 'ファミリー', '家庭'],
  ['Fantasy', 'فانتازيا', 'Fantasía', 'Fantastique', 'Fantasy', 'Fantasy', 'Fantasia', 'फंतासी', 'ファンタジー', '奇幻'],
  ['History', 'تاريخ', 'Historia', 'Histoire', 'Historie', 'Storia', 'História', 'इतिहास', '歴史', '历史'],
  ['Horror', 'رعب', 'Terror', 'Horreur', 'Horror', 'Horror', 'Terror', 'हॉरर', 'ホラー', '恐怖'],
  ['Music', 'موسيقى', 'Música', 'Musique', 'Musik', 'Musica', 'Música', 'संगीत', '音楽', '音乐'],
  ['Mystery', 'غموض', 'Misterio', 'Mystère', 'Mystery', 'Mistero', 'Mistério', 'रहस्य', 'ミステリー', '悬疑'],
  ['Reality', 'تلفزيون الواقع', 'Telerrealidad', 'Téléréalité', 'Reality-TV', 'Reality', 'Reality show', 'रियलिटी टीवी', 'リアリティ', '真人秀'],
  ['Romance', 'رومانسية', 'Romance', 'Romance', 'Liebesfilm', 'Romantico', 'Romance', 'रोमांस', 'ロマンス', '爱情'],
  ['Science Fiction', 'خيال علمي', 'Ciencia ficción', 'Science-fiction', 'Science-Fiction', 'Fantascienza', 'Ficção científica', 'विज्ञान कथा', 'SF', '科幻'],
  ['Sport', 'رياضة', 'Deportes', 'Sport', 'Sport', 'Sport', 'Esporte', 'खेल', 'スポーツ', '体育'],
  ['Thriller', 'إثارة', 'Suspense', 'Thriller', 'Thriller', 'Thriller', 'Suspense', 'थ्रिलर', 'スリラー', '惊悚'],
  ['War', 'حرب', 'Bélica', 'Guerre', 'Krieg', 'Guerra', 'Guerra', 'युद्ध', '戦争', '战争'],
  ['Western', 'غربي', 'Wéstern', 'Western', 'Western', 'Western', 'Faroeste', 'वेस्टर्न', '西部劇', '西部'],
  ['Politics', 'سياسة', 'Política', 'Politique', 'Politik', 'Politica', 'Política', 'राजनीति', '政治', '政治'],
  ['News', 'أخبار', 'Noticias', 'Actualités', 'Nachrichten', 'Notizie', 'Notícias', 'समाचार', 'ニュース', '新闻'],
  ['Kids', 'أطفال', 'Infantil', 'Enfants', 'Kinder', 'Bambini', 'Infantil', 'बच्चे', 'キッズ', '儿童'],
  ['Talk', 'برنامج حواري', 'Entrevistas', 'Talk-show', 'Talkshow', 'Talk show', 'Entrevistas', 'टॉक शो', 'トーク', '访谈'],
];
const key = (text: string) => text.normalize('NFKD').toLowerCase().replace(/\p{M}|[\s_-]/gu, '').replace(/[أإآ]/g, 'ا');
const lookup = new Map(genres.flatMap((row) => row.map((value) => [key(value), row] as const)));
for (const [alias, canonical] of [
  ['Sci-Fi', 'Science Fiction'], ['Science-fiction', 'Science Fiction'], ['History Drama', 'History'],
  ['حركة', 'Action'], ['حركه', 'Action'], ['وثائقيات', 'Documentary'], ['عائلة', 'Family'],
  ['تشويق', 'Thriller'], ['كوميدي', 'Comedy'], ['مغامرات', 'Adventure'], ['جنايات', 'Crime'],
] as const) {
  lookup.set(key(alias), lookup.get(key(canonical))!);
}

export function genreLabel(values: string[] | string | undefined, locale: string) {
  const index = Math.max(0, locales.indexOf(locale));
  const source = typeof values === 'string' ? [values] : values ?? [];
  const words = source.flatMap((genre) => genre.split(/\s*(?:[/|؛;,،&]|\b(?:and|et|und|y)\b)\s*/iu))
    .flatMap(arabicGenres).map((genre) => genre.trim()).filter(Boolean);
  const unique = [...new Set(words.map((genre) => lookup.get(key(genre))?.[index] ?? genre))];
  return unique.length ? new Intl.ListFormat(locale, { type: 'conjunction', style: 'short' }).format(unique) : undefined;
}

function arabicGenres(value: string): string[] {
  if (lookup.has(key(value))) return [value];
  const boundary = value.search(/\s+و/u);
  if (boundary < 0) return [value];
  const left = value.slice(0, boundary);
  const right = value.slice(boundary).trimStart();
  if (!lookup.has(key(left))) return [value];
  const rest = arabicGenres(right);
  return [left, ...(lookup.has(key(rest[0])) ? rest : arabicGenres(right.replace(/^و\s*/u, '')))];
}

export function localizedNumber(value: number | undefined, locale: string) {
  return value === undefined ? undefined : new Intl.NumberFormat(locale, { useGrouping: false }).format(value);
}

export function numberedEpisode(value: number, locale = 'en') {
  return episodeLabels[Math.max(0, locales.indexOf(locale))].replace('{n}', localizedNumber(value, locale)!);
}

export function isEpisodePlaceholder(title: string, season: number, episode: number) {
  const generic = key(title);
  return episodeLabels.some((label, index) => generic === key(label.replace('{n}', String(episode))) ||
      generic === key(numberedEpisode(episode, locales[index]))) ||
    new RegExp(`^(?:s(?:eason|eries)?0*${season}[,،.:]?)?e(?:p(?:isode)?\.?)?[#.:]?0*${episode}$`).test(generic);
}
