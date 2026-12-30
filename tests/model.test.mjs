import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {prepare, filterEmojis, normalize, remember, nextIndex, nextCategory, validCategory, CATEGORIES, DEFAULT_CATEGORY, isInsertionTarget, copyQArguments} from '../extension/model.js';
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
test('copy history preserves previous recents and counts repeated copies', () => {
    const first = remember(['😊','😄'], '😄');
    assert.deepEqual(first, {recent:['😄','😊'], usage:{'😄':2}});
    const second = remember(first.recent, '🚀', first.usage);
    assert.deepEqual(second, {recent:['🚀','😄','😊'], usage:{'😄':2,'🚀':1}});
    const third = remember(second.recent, '😄', second.usage);
    assert.equal(third.usage['😄'], 3);
    assert.deepEqual(third.recent, ['😄','🚀','😊']);
});

test('recent category ranks by frequency then last use, other categories stay unchanged', () => {
    const recent = ['🚀','😊','😄','😀'];
    const usage = {'😄':5,'😊':3,'😀':3,'🚀':1};
    assert.deepEqual(filterEmojis(entries,'recent','',recent,usage).map(item=>item.emoji),
        ['😄','😊','😀','🚀']);
    assert.deepEqual(filterEmojis(entries,'recent','',recent).map(item=>item.emoji), recent);
    for (const [id] of CATEGORIES.filter(([id])=>id !== 'recent'))
        assert.deepEqual(filterEmojis(entries,id,'',recent,usage),filterEmojis(entries,id,''));
    assert.deepEqual(filterEmojis(entries,'recent','coeur',recent,usage),
        filterEmojis(entries,'all','coeur'));
});

test('recent category shows the top forty without losing older counts', () => {
    const recent = entries.slice(0,50).map(item=>item.emoji);
    const oldest = recent.at(-1);
    const usage = {[oldest]:10};
    const ranked = filterEmojis(entries,'recent','',recent,usage).map(item=>item.emoji);
    assert.equal(ranked.length,40);
    assert.equal(ranked[0],oldest);
    const history=remember(recent,'🚀',usage);
    assert.ok(history.recent.includes(oldest));
    assert.equal(history.usage[oldest],10);
    assert.equal(filterEmojis(entries,'recent','',history.recent,history.usage)[0].emoji,oldest);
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

test('automatic insertion requires the original focused application and a closed picker', () => {
    const target = {};
    assert.equal(isInsertionTarget(target,target,true,false),true);
    assert.equal(isInsertionTarget(target,{},true,false),false);
    assert.equal(isInsertionTarget(null,null,true,false),false);
    assert.equal(isInsertionTarget(target,target,false,false),false);
    assert.equal(isInsertionTarget(target,target,true,true),false);
});

test('CopyQ paste marks the clipboard content as ignored and keeps Unicode intact', () => {
    assert.deepEqual(copyQArguments('/usr/bin/copyq', '👩🏽‍💻'),
        ['/usr/bin/copyq','copy','text/plain','👩🏽‍💻','application/x-copyq-ignore','1']);
});
