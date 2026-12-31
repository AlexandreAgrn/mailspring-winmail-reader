"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.locale = locale;
exports.t = t;
const mailspring_exports_1 = require("mailspring-exports");
const STRINGS = {
    en: {
        oneFile: '1 file found in %1',
        files: '%2 files found in %1',
        nothing: '%1 only holds Outlook formatting: no file is missing.',
        textOnly: 'Text found in %1',
        truncated: 'The file is incomplete: something may be missing.',
        failed: 'The content of %1 could not be read.',
        saveAll: 'Save all',
        original: 'Save the original',
        meeting: 'Meeting invitation',
        cancelled: 'Meeting cancelled',
        response: 'Reply to a meeting invitation',
        recurring: 'Repeats: %1 only holds the first date.',
        addToCalendar: 'Add to calendar',
        addHint: 'Opens the event in your default calendar app.',
    },
    fr: {
        oneFile: '1 fichier trouvé dans %1',
        files: '%2 fichiers trouvés dans %1',
        nothing: "%1 ne contient que la mise en forme d'Outlook : aucun fichier ne manque.",
        textOnly: 'Texte trouvé dans %1',
        truncated: 'Le fichier est incomplet : il manque peut-être quelque chose.',
        failed: "Le contenu de %1 n'a pas pu être lu.",
        saveAll: 'Tout enregistrer',
        original: "Enregistrer l'original",
        meeting: 'Invitation à une réunion',
        cancelled: 'Réunion annulée',
        response: 'Réponse à une invitation',
        recurring: 'Se répète : %1 ne contient que la première date.',
        addToCalendar: "Ajouter à l'agenda",
        addHint: "Ouvre l'évènement dans votre application d'agenda par défaut.",
    },
    de: {
        oneFile: '1 Datei in %1 gefunden',
        files: '%2 Dateien in %1 gefunden',
        nothing: '%1 enthält nur Outlook-Formatierung: es fehlt keine Datei.',
        textOnly: 'Text in %1 gefunden',
        truncated: 'Die Datei ist unvollständig: möglicherweise fehlt etwas.',
        failed: 'Der Inhalt von %1 konnte nicht gelesen werden.',
        saveAll: 'Alle speichern',
        original: 'Original speichern',
        meeting: 'Besprechungseinladung',
        cancelled: 'Besprechung abgesagt',
        response: 'Antwort auf eine Einladung',
        recurring: 'Wiederholt sich: %1 enthält nur den ersten Termin.',
        addToCalendar: 'Zum Kalender hinzufügen',
        addHint: 'Öffnet den Termin in Ihrer Standard-Kalender-App.',
    },
};
function locale() {
    let value = '';
    try {
        value = (0, mailspring_exports_1.getCurrentLocale)() || '';
    }
    catch (err) {
        value = '';
    }
    if (!value && typeof navigator !== 'undefined')
        value = navigator.language || '';
    return value || 'en';
}
function t(key, ...subs) {
    const lang = locale().slice(0, 2).toLowerCase();
    const table = lang in STRINGS ? STRINGS[lang] : STRINGS.en;
    return table[key].replace(/%(\d)/g, (whole, n) => subs[n - 1] === undefined ? whole : String(subs[n - 1]));
}
