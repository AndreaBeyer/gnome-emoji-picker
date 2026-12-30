import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import {CATEGORIES, validCategory} from './model.js';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

function convert(value) {
    const parts = value.trim().split('+');
    if (parts.length === 1)
        return parts[0];
    const modifiers = {alt: 'Alt', ctrl: 'Control', control: 'Control', super: 'Super', shift: 'Shift'};
    return parts.slice(0, -1).map(part => '<' + (modifiers[part.trim().toLowerCase()] ?? part.trim()) + '>').join('') + parts.at(-1).trim().toLowerCase();
}

export default class EmojiPickerPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        for (const key of ['toggle-picker', 'default-category', 'auto-insert']) {
            if (!settings.settings_schema.has_key(key))
                throw new Error('Emoji Picker: missing settings key ' + key + '; reinstall and log in again');
        }
        const page = new Adw.PreferencesPage({title: 'Emojis', icon_name: 'face-smile-symbolic'});
        const group = new Adw.PreferencesGroup({title: 'Raccourci clavier',
            description: 'Saisis par exemple Alt+E, Ctrl+Alt+E ou Super+period puis applique. Évite les raccourcis déjà utilisés.'});
        const row = new Adw.EntryRow({title: 'Ouvrir le sélecteur', text: settings.get_strv('toggle-picker')[0] ?? '',
            show_apply_button: true});
        row.connect('apply', () => {
            const [ok, key, mods] = Gtk.accelerator_parse(convert(row.text));
            if (!ok || !key || !mods) {
                row.add_css_class('error');
                return;
            }
            row.remove_css_class('error');
            const value = Gtk.accelerator_name(key, mods);
            settings.set_strv('toggle-picker', [value]);
            row.text = value;
        });
        group.add(row);
        const reset = new Adw.ActionRow({title: 'Rétablir Alt+E'});
        const resetButton = new Gtk.Button({label: 'Rétablir', valign: Gtk.Align.CENTER});
        resetButton.connect('clicked', () => {
            settings.reset('toggle-picker');
            row.text = settings.get_strv('toggle-picker')[0];
            row.remove_css_class('error');
        });
        reset.add_suffix(resetButton);
        group.add(reset);
        page.add(group);
        const display = new Adw.PreferencesGroup({title: 'Affichage'});
        const category = new Adw.ComboRow({title: 'Catégorie par défaut',
            model: Gtk.StringList.new(CATEGORIES.map(([, label]) => label)),
            selected: CATEGORIES.findIndex(([id]) => id === validCategory(settings.get_string('default-category')))});
        category.connect('notify::selected', () => {
            const item = CATEGORIES[category.selected];
            if (item)
                settings.set_string('default-category', item[0]);
        });
        display.add(category);
        page.add(display);
        const insertion = new Adw.PreferencesGroup({title: 'Insertion'});
        const autoInsert = new Adw.SwitchRow({title: 'Insérer directement',
            subtitle: 'Saisie directe si disponible, sinon collage automatique (historique CopyQ ignoré). Désactive pour copier seulement.',
            active: settings.get_boolean('auto-insert')});
        autoInsert.connect('notify::active', () => settings.set_boolean('auto-insert', autoInsert.active));
        insertion.add(autoInsert);
        page.add(insertion);
        window.add(page);
    }
}
