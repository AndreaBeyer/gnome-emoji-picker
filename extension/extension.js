import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {CATEGORIES, DEFAULT_CATEGORY, COLUMNS, PAGE_SIZE, filterEmojis, nextIndex, prepare, remember} from './model.js';

const DIRECTIONS = new Map([
    [Clutter.KEY_Left, 'left'], [Clutter.KEY_Right, 'right'],
    [Clutter.KEY_Up, 'up'], [Clutter.KEY_Down, 'down'],
]);

export default class EmojiPicker extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._category = DEFAULT_CATEGORY;
        this._page = 0;
        this._idle = 0;
        this._entries = [];
        this._indicator = new PanelMenu.Button(0.5, 'Sélecteur d’emojis', false);
        this._indicator.add_child(new St.Icon({icon_name: 'face-smile-symbolic', style_class: 'system-status-icon'}));
        Main.panel.addToStatusArea(this.uuid, this._indicator, 0, 'right');

        // Load installed data once; no network access or emoji copies leave this machine.
        try {
            const process = Gio.Subprocess.new(['/usr/bin/python3', GLib.build_filenamev([this.path, 'emoji-data.py'])],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
            const [, stdout, stderr] = process.communicate_utf8(null, null);
            if (!process.get_successful())
                throw new Error(stderr || 'Cannot load emoji data');
            this._entries = prepare(JSON.parse(stdout));
        } catch (error) {
            console.error('Emoji Picker: ' + error.message);
        }
        this._buildMenu();
        this._indicator.menu.connect('open-state-changed', (_menu, isOpen) => {
            if (!isOpen)
                return;
            this._search.set_text('');
            this._category = DEFAULT_CATEGORY;
            this._page = 0;
            this._refresh();
            this._focusLater(0);
        });
        Main.wm.addKeybinding('toggle-picker', this._settings, Meta.KeyBindingFlags.NONE,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW, () => {
                if (this._indicator.menu.isOpen)
                    this._indicator.menu.close();
                else
                    this._indicator.menu.open();
            });
    }

    _buildMenu() {
        const item = new PopupMenu.PopupBaseMenuItem({activate: false, reactive: false, can_focus: false});
        const body = new St.BoxLayout({vertical: true, style_class: 'andrea-emoji-picker', x_expand: true});
        item.add_child(body);
        this._indicator.menu.addMenuItem(item);

        const header = new St.BoxLayout({style_class: 'andrea-emoji-row', x_expand: true});
        this._search = new St.Entry({hint_text: 'Rechercher un emoji…', can_focus: true,
            style_class: 'andrea-emoji-search', x_expand: true});
        this._search.clutter_text.connect('text-changed', () => {
            this._page = 0;
            this._refresh();
        });
        this._search.connect('key-press-event', (_entry, event) => {
            const key = event.get_key_symbol();
            if (key === Clutter.KEY_Down && this._buttons.length) {
                this._buttons[0].grab_key_focus();
                return Clutter.EVENT_STOP;
            }
            if ((key === Clutter.KEY_Return || key === Clutter.KEY_KP_Enter) && this._visible.length) {
                this._copy(this._visible[0]);
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
        header.add_child(this._search);
        const prefs = new St.Button({child: new St.Icon({icon_name: 'emblem-system-symbolic', icon_size: 20}),
            style_class: 'andrea-emoji-control', can_focus: true, accessible_name: 'Modifier le raccourci'});
        prefs.connect('clicked', () => {
            this._indicator.menu.close();
            this.openPreferences();
        });
        header.add_child(prefs);
        body.add_child(header);

        this._categoryButtons = [];
        for (let i = 0; i < CATEGORIES.length; i += 4) {
            const row = new St.BoxLayout({style_class: 'andrea-emoji-row', x_expand: true});
            for (const [id, label] of CATEGORIES.slice(i, i + 4)) {
                const button = new St.Button({label, can_focus: true, x_expand: true, style_class: 'andrea-emoji-category'});
                button.connect('clicked', () => {
                    this._category = id;
                    this._page = 0;
                    this._search.set_text('');
                    this._refresh();
                    this._focusLater(0);
                });
                this._categoryButtons.push([id, button]);
                row.add_child(button);
            }
            body.add_child(row);
        }
        this._grid = new St.BoxLayout({vertical: true, style_class: 'andrea-emoji-grid'});
        body.add_child(this._grid);
        this._footer = new St.BoxLayout({style_class: 'andrea-emoji-row', x_expand: true});
        this._prev = new St.Button({label: '‹', can_focus: true, style_class: 'andrea-emoji-control', accessible_name: 'Page précédente'});
        this._prev.connect('clicked', () => this._changePage(-1, 0));
        this._next = new St.Button({label: '›', can_focus: true, style_class: 'andrea-emoji-control', accessible_name: 'Page suivante'});
        this._next.connect('clicked', () => this._changePage(1, 0));
        this._count = new St.Label({text: '', x_expand: true, y_align: Clutter.ActorAlign.CENTER});
        this._footer.add_child(this._prev);
        this._footer.add_child(this._count);
        this._footer.add_child(this._next);
        body.add_child(this._footer);
        this._selectedName = new St.Label({text: '', style_class: 'andrea-emoji-name'});
        body.add_child(this._selectedName);
        body.add_child(new St.Label({text: '↑ ↓ ← → Sélection · Entrée Copier · Ctrl+F Rechercher', style_class: 'andrea-emoji-hint'}));
        this._buttons = [];
        this._visible = [];
        this._refresh();
    }

    _refresh() {
        const query = this._search.get_text();
        this._filtered = filterEmojis(this._entries, this._category, query, this._settings.get_strv('recent-emojis'));
        this._pageCount = Math.max(1, Math.ceil(this._filtered.length / PAGE_SIZE));
        this._page = Math.min(this._page, this._pageCount - 1);
        this._visible = this._filtered.slice(this._page * PAGE_SIZE, (this._page + 1) * PAGE_SIZE);
        this._grid.destroy_all_children();
        this._buttons = [];
        for (let offset = 0; offset < this._visible.length; offset += COLUMNS) {
            const row = new St.BoxLayout({style_class: 'andrea-emoji-row', x_expand: true});
            for (let i = offset; i < Math.min(offset + COLUMNS, this._visible.length); i++) {
                const emoji = this._visible[i];
                const button = new St.Button({label: emoji.emoji, can_focus: true,
                    style_class: 'andrea-emoji-cell', accessible_name: emoji.name});
                button.connect('clicked', () => this._copy(emoji));
                button.connect('key-focus-in', () => this._selectedName.set_text(emoji.name));
                button.connect('notify::hover', () => {
                    if (button.hover)
                        this._selectedName.set_text(emoji.name);
                });
                button.connect('key-press-event', (_button, event) => this._gridKey(event, i));
                this._buttons.push(button);
                row.add_child(button);
            }
            this._grid.add_child(row);
        }
        if (!this._visible.length)
            this._grid.add_child(new St.Label({text: 'Aucun emoji trouvé', style_class: 'andrea-emoji-empty'}));

        for (const [id, button] of this._categoryButtons) {
            if (!query && id === this._category)
                button.add_style_pseudo_class('checked');
            else
                button.remove_style_pseudo_class('checked');
        }
        this._count.set_text(this._filtered.length ? String(this._page + 1) + ' / ' + String(this._pageCount) + ' · ' + String(this._filtered.length) + ' emojis' : '0 emoji');
        this._prev.reactive = this._page > 0;
        this._next.reactive = this._page + 1 < this._pageCount;
        this._selectedName.set_text(this._visible[0]?.name ?? '');
    }

    _gridKey(event, index) {
        const key = event.get_key_symbol();
        const ctrl = event.get_state() & Clutter.ModifierType.CONTROL_MASK;
        if (ctrl && (key === Clutter.KEY_f || key === Clutter.KEY_F)) {
            this._search.grab_key_focus();
            return Clutter.EVENT_STOP;
        }
        if (key === Clutter.KEY_Return || key === Clutter.KEY_KP_Enter) {
            this._copy(this._visible[index]);
            return Clutter.EVENT_STOP;
        }
        const dir = DIRECTIONS.get(key);
        if (!dir)
            return Clutter.EVENT_PROPAGATE;
        if ((dir === 'right' && index === this._visible.length - 1) ||
            (dir === 'down' && index + COLUMNS >= this._visible.length)) {
            if (this._page + 1 < this._pageCount) {
                this._changePage(1, dir === 'down' ? index % COLUMNS : 0);
                return Clutter.EVENT_STOP;
            }
        }
        if (dir === 'up' && index < COLUMNS) {
            if (this._page > 0)
                this._changePage(-1, PAGE_SIZE - COLUMNS + index);
            else
                this._search.grab_key_focus();
            return Clutter.EVENT_STOP;
        }
        if (dir === 'left' && index === 0 && this._page > 0) {
            this._changePage(-1, PAGE_SIZE - 1);
            return Clutter.EVENT_STOP;
        }
        this._buttons[nextIndex(index, dir, this._buttons.length)]?.grab_key_focus();
        return Clutter.EVENT_STOP;
    }

    _changePage(delta, index) {
        const page = this._page + delta;
        if (page < 0 || page >= this._pageCount)
            return;
        this._page = page;
        this._refresh();
        this._focusLater(index);
    }

    _focusLater(index) {
        if (this._idle)
            GLib.source_remove(this._idle);
        this._idle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idle = 0;
            if (this._indicator?.menu.isOpen) {
                const button = this._buttons[Math.min(index, this._buttons.length - 1)];
                (button ?? this._search).grab_key_focus();
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _copy(item) {
        if (!item)
            return;
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, item.emoji);
        this._settings.set_strv('recent-emojis', remember(this._settings.get_strv('recent-emojis'), item.emoji));
        this._indicator.menu.close();
    }

    disable() {
        Main.wm.removeKeybinding('toggle-picker');
        if (this._idle)
            GLib.source_remove(this._idle);
        this._idle = 0;
        this._indicator?.destroy();
        this._indicator = null;
        this._settings = null;
        this._entries = [];
        this._buttons = [];
    }
}
