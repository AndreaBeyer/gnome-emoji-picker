import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {prepare, filterEmojis, normalize, remember, nextIndex, nextCategory, validCategory, CATEGORIES, DEFAULT_CATEGORY} from '../extension/model.js';
const entries = prepare(JSON.parse(execFileSync('/usr/bin/python3', ['extension/emoji-data.py'], {encoding:'utf8'})));
test('Unicode 15.1 catalogue is complete and unique', () => {
    assert.ok(entries.length >= 3700);
    assert.equal(new Set(entries.map(item => item.emoji)).size, entries.length);
    assert.ok(entries.some(item => item.emoji === '👩🏽‍💻'));
    assert.ok(entries.some(item => item.emoji === '🇫🇷'));
});
test('all categories have data', () => {
    for (const [id] of CATEGORIES.filter(([id]) => id !== 'recent'))
        assert.ok(filterEmojis(entries,id,'').length > 0,id);
});
test('French search is accent-insensitive and global', () => {
    assert.equal(normalize('ÉTÉ'), 'ete');
    assert.ok(filterEmojis(entries,'Flags','sourire').some(item => item.emoji === '😀'));
    assert.ok(filterEmojis(entries,'all','coeur').some(item => item.emoji === '❤️'));
});
test('recent list is ordered, deduplicated and bounded', () => {
    assert.deepEqual(remember(['😊','😄'],'😄'),['😄','😊']);
    assert.equal(remember(Array.from({length:50},(_,i)=>String(i)),'😊').length,40);
});
test('grid selects by row and clamps bounds', () => {
    assert.equal(nextIndex(0,'right',64),1);
    assert.equal(nextIndex(0,'down',64),8);
    assert.equal(nextIndex(7,'left',64),6);
    assert.equal(nextIndex(2,'up',64),0);
    assert.equal(nextIndex(60,'down',64),63);
    assert.equal(nextIndex(0,'down',0),-1);
});

test('all emojis are selected on opening', () => {
    assert.equal(DEFAULT_CATEGORY, 'all');
    assert.equal(filterEmojis(entries, DEFAULT_CATEGORY, '').length, entries.length);
});

test('Tab and Shift+Tab move in category order and wrap', () => {
    assert.equal(nextCategory('all', 1), 'Smileys & Emotion');
    assert.equal(nextCategory('all', -1), 'recent');
    assert.equal(nextCategory('recent', -1), 'Component');
    assert.equal(nextCategory('Component', 1), 'recent');
});

test('configured default category accepts recent and falls back safely', () => {
    assert.equal(validCategory('recent'), 'recent');
    assert.equal(validCategory('Flags'), 'Flags');
    assert.equal(validCategory('missing'), 'all');
});
