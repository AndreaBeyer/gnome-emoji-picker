export const DEFAULT_CATEGORY = 'all';
export const COLUMNS = 8;
export const PAGE_SIZE = 64;
export const RECENT_LIMIT = 40;
export const CATEGORIES = [
    ['recent', 'Récents'], ['all', 'Tout'], ['Smileys & Emotion', 'Smileys'],
    ['People & Body', 'Personnes'], ['Animals & Nature', 'Nature'], ['Food & Drink', 'Repas'],
    ['Travel & Places', 'Voyages'], ['Activities', 'Activités'], ['Objects', 'Objets'],
    ['Symbols', 'Symboles'], ['Flags', 'Drapeaux'], ['Component', 'Tons'],
];

export function normalize(value) {
    return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').trim();
}

export function prepare(entries) {
    return entries.map(item => ({...item, normalized: normalize(item.search)}));
}

export function filterEmojis(entries, category, query, recent = [], usage = {}) {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    if (words.length)
        return entries.filter(item => words.every(word => item.normalized.includes(word) || item.emoji.includes(word)));
    if (category === 'recent') {
        const lookup = new Map(entries.map(item => [item.emoji, item]));
        // The history is most-recent-first; stable sorting breaks frequency ties by recency.
        return [...new Set(recent)]
            .filter(emoji => lookup.has(emoji))
            .sort((a, b) => (usage[b] ?? 1) - (usage[a] ?? 1))
            .slice(0, RECENT_LIMIT)
            .map(emoji => lookup.get(emoji));
    }
    return category === 'all' ? entries : entries.filter(item => item.group === category);
}

export function remember(recent, emoji, usage = {}) {
    // Older versions only stored recency; each known emoji starts with one recorded copy.
    const count = usage[emoji] ?? (recent.includes(emoji) ? 1 : 0);
    return {
        recent: [emoji, ...recent.filter(item => item !== emoji)],
        usage: {...usage, [emoji]: Math.min(count + 1, 0xffffffff)},
    };
}

export function nextIndex(index, direction, length) {
    if (!length)
        return -1;
    const offsets = {left: -1, right: 1, up: -COLUMNS, down: COLUMNS};
    return Math.max(0, Math.min(length - 1, index + (offsets[direction] ?? 0)));
}

export function nextCategory(current, direction) {
    const index = CATEGORIES.findIndex(([id]) => id === current);
    const start = index < 0 ? CATEGORIES.findIndex(([id]) => id === DEFAULT_CATEGORY) : index;
    return CATEGORIES[(start + direction + CATEGORIES.length) % CATEGORIES.length][0];
}

export function validCategory(value) {
    return CATEGORIES.some(([id]) => id === value) ? value : DEFAULT_CATEGORY;
}

// Only insert into the same application window from which the picker was opened.
export function isInsertionTarget(target, focusedWindow, normalMode, pickerOpen) {
    return Boolean(target && target === focusedWindow && normalMode && !pickerOpen);
}

// CopyQ supports a MIME type that excludes a clipboard entry from its history.
export function copyQArguments(executable, emoji) {
    return [executable, 'copy', 'text/plain', emoji, 'application/x-copyq-ignore', '1'];
}
