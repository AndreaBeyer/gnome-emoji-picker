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
import {CATEGORIES, COLUMNS, PAGE_SIZE, filterEmojis, nextCategory, nextIndex, prepare, remember, validCategory, isInsertionTarget, copyQArguments} from './model.js';

const DIRECTIONS = new Map([
    [Clutter.KEY_Left, 'left'], [Clutter.KEY_Right, 'right'],
    [Clutter.KEY_Up, 'up'], [Clutter.KEY_Down, 'down'],
]);

export default class EmojiPicker extends Extension {
    enable() {
        this._settings = this.getSettings();
        // Missing keys must raise a JavaScript error, not a fatal GSettings error in GNOME Shell.
        for (const key of ['toggle-picker', 'default-category', 'recent-emojis', 'emoji-usage', 'auto-insert']) {
            if (!this._settings.settings_schema.has_key(key))
                throw new Error('Emoji Picker: missing settings key ' + key + '; reinstall and log in again');
        }
        this._category = validCategory(this._settings.get_string('default-category'));
        this._page = 0;
        this._idle = 0;
        this._insertTimeout = 0;
        this._insertGeneration = 0;
        this._targetWindow = null;
        this._openingWindow = null;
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
            this._cancelInsertion();
            this._targetWindow = this._openingWindow || global.display.focus_window;
            this._openingWindow = null;
            this._search.set_text('');
            this._category = validCategory(this._settings.get_string('default-category'));
            this._page = 0;
            this._refresh();
            this._focusLater(0);
        });
        // A stage-level capture handles Tab before normal focus traversal, and only while our menu is open.
        this._stageKeyId = global.stage.connect('captured-event', (_stage, event) => {
            if (!this._indicator?.menu.isOpen) {
                if (event.type() === Clutter.EventType.BUTTON_PRESS &&
                    this._indicator?.contains(global.stage.get_event_actor(event)))
                    this._openingWindow = global.display.focus_window;
                return Clutter.EVENT_PROPAGATE;
            }
            if (event.type() !== Clutter.EventType.KEY_PRESS)
                return Clutter.EVENT_PROPAGATE;
            return this._tabKey(event);
        });
        Main.wm.addKeybinding('toggle-picker', this._settings, Meta.KeyBindingFlags.NONE,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW, () => {
                if (this._indicator.menu.isOpen)
                    this._indicator.menu.close();
                else {
                    this._openingWindow = global.display.focus_window;
                    this._indicator.menu.open();
                }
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
            if (this._tabKey(event) === Clutter.EVENT_STOP)
                return Clutter.EVENT_STOP;
            if (key === Clutter.KEY_Down && this._buttons.length) {
                this._setSelection(0);
                this._grid.grab_key_focus();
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
                button.connect('clicked', () => this._selectCategory(id));
                this._categoryButtons.push([id, button]);
                row.add_child(button);
            }
            body.add_child(row);
        }
        this._grid = new St.BoxLayout({vertical: true, style_class: 'andrea-emoji-grid', reactive: true, can_focus: true, accessible_name: 'Grille des emojis'});
        this._grid.connect('key-press-event', (_grid, event) => this._gridKey(event, this._index));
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
        this._actionHint = new St.Label({text: '', style_class: 'andrea-emoji-hint'});
        body.add_child(this._actionHint);
        body.add_child(new St.Label({text: 'Tab / Maj+Tab : changer de catégorie', style_class: 'andrea-emoji-hint'}));
        this._buttons = [];
        this._visible = [];
        this._refresh();
    }

    _selectCategory(id) {
        this._category = id;
        this._page = 0;
        if (this._search.get_text())
            this._search.set_text('');
        this._refresh();
        this._focusLater(0);
    }

    _refresh() {
        const query = this._search.get_text();
        this._actionHint.set_text('↑ ↓ ← → Sélection · Entrée ' +
            (this._settings.get_boolean('auto-insert') ? 'Insérer' : 'Copier') + ' · Ctrl+F Rechercher');
        this._filtered = filterEmojis(this._entries, this._category, query, this._settings.get_strv('recent-emojis'),
            this._settings.get_value('emoji-usage').deep_unpack());
        this._pageCount = Math.max(1, Math.ceil(this._filtered.length / PAGE_SIZE));
        this._page = Math.min(this._page, this._pageCount - 1);
        this._visible = this._filtered.slice(this._page * PAGE_SIZE, (this._page + 1) * PAGE_SIZE);
        this._grid.destroy_all_children();
        this._buttons = [];
        for (let offset = 0; offset < this._visible.length; offset += COLUMNS) {
            const row = new St.BoxLayout({style_class: 'andrea-emoji-row', x_expand: true});
            for (let i = offset; i < Math.min(offset + COLUMNS, this._visible.length); i++) {
                const emoji = this._visible[i];
                const button = new St.Button({label: emoji.emoji, can_focus: false,
                    style_class: 'andrea-emoji-cell', accessible_name: emoji.name});
                button.connect('clicked', () => this._copy(emoji));
                button.connect('notify::hover', () => {
                    if (button.hover)
                        this._selectedName.set_text(emoji.name);
                });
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
        this._index = -1;
        this._setSelection(0);
    }

    _setSelection(index) {
        this._buttons[this._index]?.remove_style_pseudo_class('selected');
        this._index = this._buttons.length ? Math.max(0, Math.min(index, this._buttons.length - 1)) : -1;
        this._buttons[this._index]?.add_style_pseudo_class('selected');
        this._selectedName.set_text(this._visible[this._index]?.name ?? '');
    }

    _tabKey(event) {
        const key = event.get_key_symbol();
        if (key !== Clutter.KEY_Tab && key !== Clutter.KEY_ISO_Left_Tab && key !== Clutter.KEY_KP_Tab)
            return Clutter.EVENT_PROPAGATE;
        const state = event.get_state();
        if (state & (Clutter.ModifierType.CONTROL_MASK | Clutter.ModifierType.MOD1_MASK | Clutter.ModifierType.SUPER_MASK))
            return Clutter.EVENT_PROPAGATE;
        const backwards = key === Clutter.KEY_ISO_Left_Tab || (state & Clutter.ModifierType.SHIFT_MASK);
        this._selectCategory(nextCategory(this._category, backwards ? -1 : 1));
        return Clutter.EVENT_STOP;
    }

    _gridKey(event, index) {
        if (this._tabKey(event) === Clutter.EVENT_STOP)
            return Clutter.EVENT_STOP;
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
        this._setSelection(nextIndex(index, dir, this._buttons.length));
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
                this._setSelection(index);
                (this._buttons.length ? this._grid : this._search).grab_key_focus();
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _copy(item) {
        if (!item)
            return;
        const insert = this._settings.get_boolean('auto-insert');
        const target = this._targetWindow;
        if (!insert)
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, item.emoji);
        const history = remember(this._settings.get_strv('recent-emojis'), item.emoji,
            this._settings.get_value('emoji-usage').deep_unpack());
        this._settings.set_value('emoji-usage', new GLib.Variant('a{su}', history.usage));
        this._settings.set_strv('recent-emojis', history.recent);
        this._indicator.menu.close();
        if (insert)
            this._insertEmoji(item.emoji, target);
    }

    _cancelInsertion() {
        this._insertGeneration++;
        if (this._insertTimeout)
            GLib.source_remove(this._insertTimeout);
        this._insertTimeout = 0;
    }

    _insertEmoji(emoji, target) {
        this._cancelInsertion();
        const generation = this._insertGeneration;
        // Wait for the popup grab to be released and the application's input focus to return.
        let attempts = 0;
        this._insertTimeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
            if (++attempts < 2)
                return GLib.SOURCE_CONTINUE;
            const valid = isInsertionTarget(target, global.display.focus_window,
                Main.actionMode === Shell.ActionMode.NORMAL, this._indicator?.menu.isOpen);
            const modifiers = global.get_pointer()[2] & (Clutter.ModifierType.CONTROL_MASK |
                Clutter.ModifierType.MOD1_MASK | Clutter.ModifierType.SHIFT_MASK | Clutter.ModifierType.SUPER_MASK);
            if ((!valid || modifiers) && attempts < 6)
                return GLib.SOURCE_CONTINUE;
            this._insertTimeout = 0;
            if (!valid || modifiers) {
                Main.notify('Sélecteur d’emojis', 'Aucun champ actif : insertion annulée.');
                return GLib.SOURCE_REMOVE;
            }
            try {
                // Use the same input-method commit as GNOME's on-screen emoji keyboard.
                // This keeps both the clipboard and clipboard-manager history untouched.
                if (Main.inputMethod.currentFocus) {
                    Main.inputMethod.commit(emoji);
                } else {
                    // XWayland has no keycodes for arbitrary Unicode emoji. Paste normally instead.
                    this._pasteEmoji(emoji, target, generation);
                }
            } catch (error) {
                console.error('Emoji Picker: ' + error.message);
                Main.notify('Sélecteur d’emojis', 'Insertion impossible. Le mode copie reste disponible dans les options.');
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _pasteEmoji(emoji, target, generation) {
        const copyq = GLib.find_program_in_path('copyq');
        if (copyq) {
            // CopyQ handles the clipboard MIME marker; do not invoke its Wayland paste action.
            const process = Gio.Subprocess.new(copyQArguments(copyq, emoji),
                Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_SILENCE);
            process.wait_check_async(null, (source, result) => {
                if (generation !== this._insertGeneration || !this._indicator)
                    return;
                try {
                    source.wait_check_finish(result);
                    this._schedulePaste(target, generation);
                } catch (error) {
                    console.error('Emoji Picker: CopyQ copy failed: ' + error.message);
                    Main.notify('Sélecteur d’emojis', 'CopyQ ne permet pas le collage protégé. Le mode copie est disponible.');
                }
            });
        } else {
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, emoji);
            this._schedulePaste(target, generation);
        }
    }

    _schedulePaste(target, generation) {
        this._insertTimeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
            this._insertTimeout = 0;
            if (generation !== this._insertGeneration ||
                !isInsertionTarget(target, global.display.focus_window,
                    Main.actionMode === Shell.ActionMode.NORMAL, this._indicator?.menu.isOpen))
                return GLib.SOURCE_REMOVE;
            const modifiers = global.get_pointer()[2] & (Clutter.ModifierType.CONTROL_MASK |
                Clutter.ModifierType.MOD1_MASK | Clutter.ModifierType.SHIFT_MASK | Clutter.ModifierType.SUPER_MASK);
            if (modifiers)
                return GLib.SOURCE_REMOVE;
            try {
                this._virtualKeyboard ??= global.stage.context.get_backend().get_default_seat()
                    .create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
                const key = (symbol, state) =>
                    this._virtualKeyboard.notify_keyval(GLib.get_monotonic_time(), symbol, state);
                key(Clutter.KEY_Control_L, Clutter.KeyState.PRESSED);
                try {
                    key(Clutter.KEY_v, Clutter.KeyState.PRESSED);
                    key(Clutter.KEY_v, Clutter.KeyState.RELEASED);
                } finally {
                    key(Clutter.KEY_Control_L, Clutter.KeyState.RELEASED);
                }
            } catch (error) {
                console.error('Emoji Picker: Paste failed: ' + error.message);
                Main.notify('Sélecteur d’emojis', 'Collage automatique impossible.');
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    disable() {
        this._cancelInsertion();
        this._virtualKeyboard = null;
        this._targetWindow = null;
        this._openingWindow = null;
        Main.wm.removeKeybinding('toggle-picker');
        if (this._stageKeyId)
            global.stage.disconnect(this._stageKeyId);
        this._stageKeyId = 0;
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
